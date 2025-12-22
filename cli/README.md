# SGAS CLI

CLI oficial del Sistema Gestor de Aspectos (SGAS). Permite crear, publicar, buscar e instalar aspectos con firma SSH.

## Instalación

```bash
npm install -g @sgas/cli
```

## Comandos

| Comando | Descripción |
|---------|-------------|
| `sgas init` | Crear nuevo proyecto de aspecto |
| `sgas login` | Autenticarse con el Marketplace |
| `sgas keygen` | Generar par de claves SSH |
| `sgas publish` | Publicar aspecto con firma |
| `sgas install <module>` | Instalar aspecto |
| `sgas list` | Listar aspectos |
| `sgas search <query>` | Buscar aspectos |
| `sgas verify <module>` | Verificar firma |

## Uso

### Crear proyecto

```bash
sgas init
# Responda las preguntas interactivas

# O con flags
sgas init --name mi-aspecto --type backend --template dotnet-mbe
```

### Autenticación

```bash
# Login interactivo
sgas login

# Login con token (CI/CD)
sgas login --token <api-token>
```

### Generar claves SSH

```bash
sgas keygen
# Se guarda en ~/.sgas/keys/sgas_ed25519

# Especificar tipo y salida
sgas keygen --type rsa --bits 4096 --output ~/.sgas/keys/custom
```

### Publicar aspecto

```bash
# Desde el directorio del proyecto
sgas publish --sign

# Especificar ruta y clave
sgas publish ./mi-aspecto --key my-custom-key

# Simular sin subir
sgas publish --dry-run
```

### Instalar aspecto

```bash
sgas install owner/login-ui@1.0.0
sgas install login-ui  # última versión
```

### Verificar firma

```bash
# Verificar aspecto remoto
sgas verify owner/login-ui@1.0.0

# Verificar archivo local
sgas verify ./aspecto.tar.gz --signature ./aspecto.sig --key ~/.sgas/keys/key.pub
```

## Configuración

La configuración se almacena en `~/.sgas/`:

```
~/.sgas/
├── config.json     # Configuración del CLI
└── keys/           # Claves SSH
    ├── sgas_ed25519
    └── sgas_ed25519.pub
```

## Seguridad

- Las claves privadas se almacenan cifradas localmente
- Todas las publicaciones requieren firma SSH
- La instalación verifica firmas automáticamente
- Soporte para OAuth2/OIDC con Keycloak

## Desarrollo

```bash
# Clonar repositorio
git clone https://github.com/sgas/cli
cd cli

# Instalar dependencias
npm install

# Ejecutar en desarrollo
npm run dev -- <comando>

# Build
npm run build
```
