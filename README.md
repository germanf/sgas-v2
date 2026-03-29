# SGAS - Sistema Gestor de Aspectos

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![.NET](https://img.shields.io/badge/.NET-8.0-512BD4)](https://dotnet.microsoft.com/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6)](https://www.typescriptlang.org/)

> **"La plataforma orquesta, los aspectos ejecutan."**

SGAS es una plataforma de microservicios event-driven para gestionar "aspectos" - unidades modulares de funcionalidad que pueden ser micro-backends (.NET) o micro-frontends (React/Angular).

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENTES                                 │
│   ┌───────────┐   ┌───────────┐   ┌───────────┐                 │
│   │ Shell MFE │   │ React MFE │   │Angular MFE│                 │
└───────────────┼───────────────┼───────────────┼─────────────────┘
                │               │               │
                └───────────────┼───────────────┘
                                │
                    ┌───────────▼───────────┐
                    │     ORCHESTRATOR      │
                    │      (Node.js)        │
                    └───────────┬───────────┘
                                │
            ┌───────────────────┼───────────────────┐
            ▼                   ▼                   ▼
    ┌───────────────┐   ┌───────────────┐   ┌───────────────┐
    │   RabbitMQ    │   │   Keycloak    │   │    Redis      │
    └───────┬───────┘   └───────────────┘   └───────────────┘
            │
    ┌───────▼───────────────────────────────────────────────┐
    │                MICRO-BACKENDS (.NET)                  │
    │  Login │ Profile │ Notif. │ Logs │ Emails │ Market.   │
    └───────────────────────────────────────────────────────┘
```

### Principio "Best of Both Worlds"

| Node.js (Orquestación) | .NET (Dominio) |
|------------------------|----------------|
| Gateway HTTP/WS | Lógica de negocio |
| BFF para frontends | Procesamiento pesado |
| Agregaciones simples | Event consumers |
| Proxy y cache | Validaciones complejas |

## 📁 Estructura del Proyecto

```
SGAS-V2/
├── orchestrator/           # Gateway Node.js (Express + Socket.IO)
├── microservices/
│   ├── login-service-dotnet/
│   ├── profile-service-dotnet/
│   ├── notifications-service-dotnet/
│   ├── logs-service-dotnet/
│   └── emails-service-dotnet/
├── marketplace/
│   ├── backend-dotnet/     # API del Marketplace
│   ├── bff-node/           # BFF con cache
│   └── frontend-react/     # UI del Marketplace
├── microfrontends/
│   └── login-ui-react/     # MFE con Module Federation
├── cli/                    # CLI multiplataforma (oclif)
├── infra/
│   ├── docker-compose.yml
│   ├── helm/               # Charts Kubernetes
│   └── argocd/             # GitOps
├── docs/                   # Documentación
├── security/scripts/       # SSH key management
└── examples/               # Aspectos de ejemplo
```

## 🚀 Quick Start

### Prerrequisitos

- Docker & Docker Compose
- Node.js 20+
- .NET SDK 8.0
- Git

### 1. Clonar el repositorio

```bash
git clone https://github.com/germanf/sgas-v2.git
cd sgas-v2
```

### 2. Levantar infraestructura

```bash
cd infra
docker-compose up -d
```

### 3. Iniciar el Orchestrator

```bash
cd ../orchestrator
npm install
npm run dev
```

### 4. Instalar el CLI

```bash
cd ../cli
npm install
npm link
sgas --help
```

### 5. Crear tu primer aspecto

```bash
sgas keygen                    # Generar claves SSH
sgas init mi-aspecto           # Crear proyecto
sgas publish --sign            # Publicar al Marketplace
```

## 📖 Documentación

| Documento | Descripción |
|-----------|-------------|
| [Arquitectura](docs/architecture.md) | Diagramas y componentes |
| [Principios](docs/architecture-principles.md) | Node.js vs .NET |
| [Dev Setup](docs/dev-setup.md) | Configuración local |
| [Quick Start](docs/quickstart.md) | Tutorial de 5 pasos |
| [Seguridad](docs/security-guide.md) | SSH, TLS, Keycloak |
| [Publicación](docs/publish-guide.md) | Cómo publicar aspectos |

## 🔐 Seguridad

- **SSH Signing**: Todos los aspectos se firman con claves Ed25519/RSA
- **OAuth2/OIDC**: Autenticación centralizada con Keycloak
- **JWT**: Tokens con rotación automática
- **TLS**: HTTPS obligatorio en producción
- **COSIGN**: Firma de imágenes Docker

## 🛠️ CLI Commands

```bash
sgas init [name]       # Inicializar proyecto de aspecto
sgas login             # Autenticarse
sgas keygen            # Generar par de claves SSH
sgas publish           # Publicar aspecto
sgas install <aspect>  # Instalar aspecto
sgas verify <file>     # Verificar firma
sgas list              # Listar aspectos locales
sgas search <query>    # Buscar en Marketplace
```

## 🤝 Contribuir

1. Fork el repositorio
2. Crea una branch (`git checkout -b feature/amazing-feature`)
3. Commit tus cambios (`git commit -m 'Add amazing feature'`)
4. Push a la branch (`git push origin feature/amazing-feature`)
5. Abre un Pull Request

## 📄 Licencia

Este proyecto está licenciado bajo la Licencia MIT - ver el archivo [LICENSE](LICENSE) para más detalles.

## 👤 Autor

**German F** - [@germanf](https://github.com/germanf)

---

⭐ Si este proyecto te resulta útil, considera darle una estrella en GitHub!
