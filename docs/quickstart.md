# Quickstart: Publicar e Instalar un Aspecto

En 5 pasos, aprende a crear, publicar e instalar un aspecto en SGAS.

## Paso 1: Instalar el CLI

```bash
# Desde el directorio cli/
cd cli
npm install
npm link

# Verificar
sgas --help
```

## Paso 2: Generar Claves SSH

```bash
# Generar par de claves para firma
sgas keygen

# Salida esperada:
# ✅ Par de claves generado exitosamente!
#   Clave privada: ~/.sgas/keys/sgas_ed25519
#   Clave pública: ~/.sgas/keys/sgas_ed25519.pub
```

## Paso 3: Crear un Aspecto

```bash
# Crear nuevo proyecto de aspecto
sgas init

# Responder las preguntas:
# ? Nombre del aspecto: mi-aspecto
# ? Tipo de aspecto: Backend (MBE)
# ? Descripción: Mi primer aspecto SGAS
# ? Autor: tu-usuario

# Entrar al directorio
cd mi-aspecto

# Estructura creada:
# mi-aspecto/
# ├── sgas.json     # Manifest del aspecto
# ├── README.md
# └── .gitignore
```

## Paso 4: Publicar el Aspecto

```bash
# Autenticarse primero
sgas login
# Seleccionar método de autenticación

# Publicar con firma
sgas publish --sign

# Salida esperada:
# ✅ Aspecto publicado exitosamente!
#   URL: http://localhost:3010/aspects/mi-aspecto
#   Versión: 0.1.0
#
#   Instalar: sgas install tu-usuario/mi-aspecto@0.1.0
```

## Paso 5: Instalar el Aspecto

Desde otro proyecto u otra máquina:

```bash
# Instalar
sgas install tu-usuario/mi-aspecto@0.1.0

# Salida esperada:
# ✅ Aspecto instalado exitosamente!
#   Ubicación: ./node_modules/.sgas/mi-aspecto
#   Versión: 0.1.0
```

---

## Resumen de Comandos

| Paso | Comando |
|------|---------|
| Generar claves | `sgas keygen` |
| Crear aspecto | `sgas init` |
| Login | `sgas login` |
| Publicar | `sgas publish --sign` |
| Buscar | `sgas search <query>` |
| Instalar | `sgas install <owner>/<name>@<version>` |
| Verificar firma | `sgas verify <owner>/<name>@<version>` |

## Próximos Pasos

- Leer [Guía de Publicación](publish-guide.md) para opciones avanzadas
- Leer [Guía de Seguridad](security-guide.md) para manejo de claves
- Revisar [Arquitectura](architecture.md) para entender el sistema
