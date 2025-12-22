# Guía de Publicación de Aspectos

## Estructura de un Aspecto

Todo aspecto debe contener un archivo `sgas.json` en la raíz:

```json
{
  "$schema": "https://sgas.local/schemas/aspect.json",
  "name": "mi-aspecto",
  "version": "1.0.0",
  "type": "backend",
  "description": "Descripción del aspecto",
  "author": "tu-usuario",
  "license": "MIT",
  "events": {
    "publishes": ["mi-aspecto.created", "mi-aspecto.updated"],
    "subscribes": ["otro.evento"]
  },
  "endpoints": {
    "api": "/api/mi-aspecto",
    "health": "/health"
  },
  "dependencies": [],
  "tags": ["utilidad", "backend"]
}
```

## Requisitos para Publicar

1. ✅ Archivo `sgas.json` válido
2. ✅ Versión semver (ej: 1.0.0)
3. ✅ Estar autenticado (`sgas login`)
4. ✅ Tener clave SSH (`sgas keygen`)

## Flujo de Publicación

### 1. Preparar el Proyecto

```bash
# Estructura mínima
mi-aspecto/
├── sgas.json
├── README.md
├── Dockerfile        # Si es desplegable
├── src/
│   └── ...
└── tests/
    └── ...
```

### 2. Validar Localmente

```bash
# Verificar que sgas.json es válido
sgas validate

# Ejecutar tests
npm test  # o dotnet test
```

### 3. Publicar

```bash
# Publicar con firma
sgas publish --sign

# Publicar como borrador
sgas publish --sign --draft

# Simular sin subir
sgas publish --dry-run
```

### 4. Verificar en Marketplace

```bash
# Buscar tu aspecto
sgas search mi-aspecto

# Ver detalles
sgas info tu-usuario/mi-aspecto@1.0.0
```

## Opciones de Publicación

| Flag | Descripción |
|------|-------------|
| `--sign` | Firmar con clave SSH (requerido) |
| `--key <name>` | Usar clave específica |
| `--draft` | Publicar como borrador |
| `--tag <tag>` | Agregar tags adicionales |
| `--dry-run` | Simular sin subir |

## Versionado

Seguir [Semantic Versioning](https://semver.org/):

- `1.0.0` → Primera versión estable
- `1.0.1` → Patch (fix compatible)
- `1.1.0` → Minor (feature compatible)
- `2.0.0` → Major (breaking changes)

```bash
# Incrementar versión antes de publicar
npm version patch  # o minor / major
sgas publish --sign
```

## Pipeline CI/CD

### GitHub Actions

```yaml
# .github/workflows/publish.yml
name: Publish Aspect

on:
  push:
    tags:
      - 'v*'

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
      
      - name: Install SGAS CLI
        run: npm install -g @sgas/cli
      
      - name: Configure SSH Key
        run: |
          mkdir -p ~/.sgas/keys
          echo "${{ secrets.SGAS_PRIVATE_KEY }}" > ~/.sgas/keys/sgas_ed25519
          chmod 600 ~/.sgas/keys/sgas_ed25519
      
      - name: Login
        run: sgas login --token ${{ secrets.SGAS_TOKEN }}
      
      - name: Publish
        run: sgas publish --sign --key sgas_ed25519
```

## Estados de Publicación

| Estado | Descripción |
|--------|-------------|
| `draft` | Borrador, no visible públicamente |
| `pending` | Esperando verificación |
| `published` | Público y disponible |
| `deprecated` | Obsoleto, no recomendado |

## Deprecar una Versión

```bash
sgas deprecate tu-usuario/mi-aspecto@1.0.0 \
  --message "Use v2.0.0 en su lugar"
```

## Eliminar Publicación

Solo posible para borradores o con rol admin:

```bash
sgas unpublish tu-usuario/mi-aspecto@1.0.0
```
