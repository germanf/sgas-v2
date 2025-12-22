# Guía de Seguridad SGAS

## Resumen

SGAS implementa múltiples capas de seguridad:

1. **Transporte**: TLS/HTTPS
2. **Autenticación**: OAuth2/OIDC (Keycloak)
3. **Autorización**: RBAC
4. **Firma de Artefactos**: SSH keys
5. **Firma de Imágenes**: cosign/Sigstore
6. **Gestión de Secretos**: HashiCorp Vault / K8s Secrets

---

## Claves SSH

### Generación

```bash
# Generar clave Ed25519 (recomendado)
sgas keygen

# Generar clave RSA 4096
sgas keygen --type rsa --bits 4096

# Especificar passphrase
sgas keygen --passphrase "mi-passphrase-segura"
```

### Almacenamiento

Las claves se almacenan en `~/.sgas/keys/`:

```
~/.sgas/
├── config.json          # Configuración cifrada
└── keys/
    ├── sgas_ed25519     # Clave privada (chmod 600)
    └── sgas_ed25519.pub # Clave pública (chmod 644)
```

### Rotación de Claves

1. Generar nueva clave:
   ```bash
   sgas keygen --output ~/.sgas/keys/sgas_ed25519_new
   ```

2. Registrar en el Marketplace:
   ```bash
   sgas keygen register --key sgas_ed25519_new
   ```

3. Actualizar aspectos publicados (opcional):
   ```bash
   sgas publish --sign --key sgas_ed25519_new
   ```

4. Eliminar clave antigua después de período de gracia

### Backup de Claves

```bash
# Exportar claves cifradas
sgas keygen export --output backup.enc --password

# Importar claves
sgas keygen import --input backup.enc --password
```

---

## Firma de Artefactos

### Firmar al Publicar

```bash
# Firma automática con clave por defecto
sgas publish --sign

# Firma con clave específica
sgas publish --sign --key mi-clave
```

### Verificar Firma

```bash
# Verificar aspecto remoto
sgas verify owner/aspecto@1.0.0

# Verificar archivo local
sgas verify ./aspecto.tar.gz \
  --signature ./aspecto.sig \
  --key ~/.sgas/keys/owner.pub
```

### Flujo de Firma

```
                    Desarrollador
                         │
                         ▼
               ┌─────────────────┐
               │ sgas publish    │
               │ --sign          │
               └────────┬────────┘
                        │
            ┌───────────┴───────────┐
            │                       │
            ▼                       ▼
    ┌───────────────┐      ┌───────────────┐
    │ Crear tarball │      │ Calcular hash │
    │ de aspecto    │      │ SHA256        │
    └───────┬───────┘      └───────┬───────┘
            │                      │
            └──────────┬───────────┘
                       │
                       ▼
              ┌─────────────────┐
              │ ssh-keygen -Y   │
              │ sign -n sgas    │
              └────────┬────────┘
                       │
                       ▼
              ┌─────────────────┐
              │ Upload a        │
              │ Marketplace     │
              └────────┬────────┘
                       │
                       ▼
              ┌─────────────────┐
              │ Verificar       │
              │ firma en CI     │
              └─────────────────┘
```

---

## HashiCorp Vault

### Configuración

```yaml
# infra/vault/config.hcl
storage "postgresql" {
  connection_url = "postgres://vault:vault@postgres:5432/vault"
}

listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = true  # Solo para desarrollo
}

api_addr = "http://vault:8200"
```

### Almacenar Claves en Vault

```bash
# Habilitar engine de secrets
vault secrets enable -path=sgas kv-v2

# Almacenar clave privada
vault kv put sgas/keys/mi-usuario \
  private_key="$(cat ~/.sgas/keys/sgas_ed25519)" \
  public_key="$(cat ~/.sgas/keys/sgas_ed25519.pub)"

# Leer clave
vault kv get sgas/keys/mi-usuario
```

### Política de Vault

```hcl
# policies/sgas-cli.hcl
path "sgas/keys/*" {
  capabilities = ["read"]
}

path "sgas/config/*" {
  capabilities = ["read", "list"]
}
```

---

## Kubernetes Secrets

### Crear Secret

```yaml
# k8s/secrets/sgas-keys.yaml
apiVersion: v1
kind: Secret
metadata:
  name: sgas-signing-keys
  namespace: sgas
type: Opaque
stringData:
  private-key: |
    -----BEGIN OPENSSH PRIVATE KEY-----
    ...
    -----END OPENSSH PRIVATE KEY-----
  public-key: |
    ssh-ed25519 AAAA... sgas-ci@example.com
```

```bash
kubectl apply -f k8s/secrets/sgas-keys.yaml
```

### Usar en Deployment

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: sgas-ci
spec:
  template:
    spec:
      containers:
      - name: ci
        volumeMounts:
        - name: keys
          mountPath: /etc/sgas/keys
          readOnly: true
      volumes:
      - name: keys
        secret:
          secretName: sgas-signing-keys
          defaultMode: 0400
```

---

## Firma de Imágenes (cosign)

### Instalación

```bash
# macOS
brew install cosign

# Windows
scoop install cosign
```

### Firmar Imagen Docker

```bash
# Generar par de claves cosign
cosign generate-key-pair

# Firmar imagen
cosign sign --key cosign.key ghcr.io/sgas/login-service:1.0.0

# Verificar
cosign verify --key cosign.pub ghcr.io/sgas/login-service:1.0.0
```

### Pipeline CI/CD

```yaml
# .github/workflows/build.yml
- name: Sign container image
  env:
    COSIGN_KEY: ${{ secrets.COSIGN_KEY }}
  run: |
    cosign sign --key env://COSIGN_KEY \
      ghcr.io/sgas/${{ matrix.service }}:${{ github.sha }}
```

---

## HTTPS/TLS

### Desarrollo (Certificados Auto-firmados)

```bash
# Generar CA
openssl genrsa -out ca.key 4096
openssl req -new -x509 -days 365 -key ca.key -out ca.crt

# Generar certificado de servidor
openssl genrsa -out server.key 2048
openssl req -new -key server.key -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key \
  -CAcreateserial -out server.crt -days 365
```

### Producción (Let's Encrypt)

```yaml
# k8s/cert-manager/issuer.yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: admin@sgas.example.com
    privateKeySecretRef:
      name: letsencrypt-prod-key
    solvers:
    - http01:
        ingress:
          class: nginx
```

---

## RBAC

### Roles en Keycloak

| Rol | Permisos |
|-----|----------|
| `admin` | Todo |
| `publisher` | Publicar aspectos, ver todos |
| `consumer` | Instalar, ver públicos |

### Configurar en Keycloak

1. Ir a Realm Settings → Roles
2. Crear roles: admin, publisher, consumer
3. Asignar a usuarios en Users → Role Mappings

### Verificar en Código (.NET)

```csharp
[Authorize(Roles = "admin,publisher")]
public async Task<IActionResult> PublishAspect() { }

[Authorize(Roles = "admin")]
public async Task<IActionResult> DeleteAspect() { }
```

---

## Checklist de Seguridad

- [ ] Claves SSH generadas con passphrase
- [ ] Claves respaldadas de forma segura
- [ ] HTTPS habilitado en todos los servicios
- [ ] Keycloak configurado con RBAC
- [ ] Imágenes Docker firmadas con cosign
- [ ] Secrets en Vault o K8s Secrets (no en código)
- [ ] Rate limiting habilitado
- [ ] Audit logging activo
- [ ] Escaneo de vulnerabilidades en CI
