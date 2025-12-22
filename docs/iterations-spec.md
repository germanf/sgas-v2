# SGAS Development Iterations Spec

> Especificación de iteraciones para generación de posts diarios del desarrollo del Sistema Gestor de Aspectos (SGAS).

---

## 📋 Metadata del Proyecto

| Campo | Valor |
|-------|-------|
| **Nombre** | Sistema Gestor de Aspectos (SGAS) |
| **Autor** | [@germanf](https://github.com/germanf) |
| **Repositorio** | [github.com/germanf/sgas-v2](https://github.com/germanf/sgas-v2) |
| **Fecha Inicio** | 22 de Diciembre, 2024 |
| **Tecnologías** | Node.js, .NET 8, React, TypeScript, PostgreSQL, RabbitMQ, Redis, Keycloak, MinIO |
| **Arquitectura** | Microservicios + Micro-frontends con Event-Driven Architecture |
| **Principio Rector** | "La plataforma orquesta, los aspectos ejecutan. El dominio vive en los aspectos, no en el core." |

---

## 🔄 Iteración 1: Fundamentos y Arquitectura

### Fecha: Día 1 - Sesión 1

### Objetivo
Establecer las bases arquitectónicas del proyecto y definir la estrategia tecnológica "Best of Both Worlds".

### Entregables
1. **Plan de Implementación** (`implementation_plan.md`)
   - Estructura de directorios del proyecto
   - División de responsabilidades Node.js vs .NET
   - Reglas de arquitectura

2. **Plan de Tareas** (`task.md`)
   - 14 fases de desarrollo identificadas
   - Priorización de componentes
   - Dependencias entre servicios

### Decisiones Clave
- **Node.js**: Gateway, WebSockets, BFF, orquestación HTTP
- **.NET**: Lógica de dominio, procesamiento pesado, workers
- **RabbitMQ**: Comunicación asíncrona entre servicios
- **Keycloak**: OAuth2/OIDC centralizado

### Fragmento de Código Destacado
```
Principio: Node.js NO contiene lógica de negocio crítica.
La lógica de negocio vive exclusivamente en MBEs .NET.
```

### Hashtags
`#arquitectura #microservicios #nodejs #dotnet #eventdriven`

---

## 🔄 Iteración 2: Infraestructura Base

### Fecha: Día 1 - Sesión 2

### Objetivo
Crear toda la infraestructura de desarrollo local con Docker Compose.

### Entregables
1. **docker-compose.yml**
   - RabbitMQ (mensajería)
   - PostgreSQL (persistencia)
   - Redis (cache/sesiones)
   - Keycloak (autenticación)
   - MinIO (almacenamiento S3)

2. **docker-compose.observability.yml**
   - Prometheus (métricas)
   - Grafana (dashboards)
   - Elasticsearch + Kibana (logs)
   - Jaeger (tracing distribuido)
   - OpenTelemetry Collector

3. **Scripts de Inicialización**
   - `init-scripts/postgres/01-init-databases.sql`
   - `keycloak/realm-export.json` (realm SGAS con roles)
   - `prometheus/prometheus.yml`
   - `otel/otel-collector-config.yaml`

### Configuración Destacada
```yaml
# 6 bases de datos PostgreSQL
sgas_main, sgas_login, sgas_profile, 
sgas_notifications, sgas_logs, sgas_marketplace

# 3 roles Keycloak
admin, publisher, consumer
```

### Hashtags
`#docker #devops #observability #prometheus #keycloak`

---

## 🔄 Iteración 3: Core Orchestrator (Node.js)

### Fecha: Día 1 - Sesión 3

### Objetivo
Implementar el gateway central que orquesta toda la comunicación.

### Entregables
1. **Configuración del Proyecto**
   - `package.json` con 25+ dependencias
   - `tsconfig.json` para TypeScript estricto
   - `Dockerfile` multi-stage optimizado

2. **Servicios Core**
   - `event-bus.ts` - Conexión RabbitMQ con retry y dead-letter queues
   - `aspect-registry.ts` - Registro y descubrimiento de aspectos
   - `websocket-manager.ts` - Socket.IO con autenticación
   - `redis-client.ts` - Cliente Redis con helpers de caching

3. **Middleware**
   - `auth.ts` - Validación JWT con Keycloak + modo mock
   - `error-handler.ts` - Manejo centralizado de errores
   - `metrics.ts` - Métricas Prometheus (requests, latencia, conexiones)

4. **Rutas REST**
   - `/api/aspects` - CRUD de aspectos
   - `/api/events` - Publicación y webhooks
   - `/api/proxy/*` - Gateway a micro-backends
   - `/api/marketplace` - Integración con Marketplace
   - `/health` - Probes liveness/readiness

### Código Destacado
```typescript
// El Orchestrator NO decide, solo enruta
app.post('/login', async (req, res) => {
  const event = await eventBus.publish('login.request', req.body);
  res.status(202).json({ correlationId: event.correlationId });
});
```

### Métricas Expuestas
- `sgas_http_requests_total`
- `sgas_http_request_duration_seconds`
- `sgas_websocket_connections`
- `sgas_aspects_registered`

### Hashtags
`#nodejs #express #socketio #rabbitmq #gateway`

---

## 🔄 Iteración 4: Login Service (.NET)

### Fecha: Día 1 - Sesión 4

### Objetivo
Primer micro-backend con lógica de dominio completa de autenticación.

### Entregables
1. **Estructura del Proyecto**
   - `LoginService.csproj` (.NET 8)
   - Integración con EF Core, RabbitMQ, JWT, BCrypt
   - OpenTelemetry + Prometheus

2. **Capa de Datos**
   - `LoginDbContext.cs` con 4 entidades
   - Modelos: `User`, `RefreshToken`, `LoginAttempt`, `Session`
   - Seeding de usuario admin inicial

3. **Servicios de Dominio**
   - `AuthService.cs` - Login, registro, refresh, logout
   - `TokenService.cs` - Generación JWT + refresh tokens
   - `PasswordService.cs` - Hashing BCrypt

4. **Eventos**
   - `RabbitMQEventBus.cs` - Publicación de eventos
   - `LoginEventConsumer.cs` - Background service que consume `login.request`

5. **API REST**
   - `POST /api/auth/login`
   - `POST /api/auth/register`
   - `POST /api/auth/refresh`
   - `POST /api/auth/logout`
   - `GET /api/auth/me`

### Flujo de Eventos
```
login.request → LoginEventConsumer → AuthService.LoginAsync() → login.response
```

### Seguridad Implementada
- Contraseñas hasheadas con BCrypt (cost 12)
- JWT con expiración configurable
- Refresh tokens almacenados en DB
- Registro de intentos de login fallidos

### Hashtags
`#dotnet #aspnetcore #jwt #authentication #efcore`

---

## 🔄 Iteración 5: CLI Multiplataforma

### Fecha: Día 1 - Sesión 5

### Objetivo
Crear herramienta de línea de comandos para desarrolladores de aspectos.

### Entregables
1. **Framework oclif**
   - 8 comandos implementados
   - Soporte Windows, macOS, Linux
   - Configuración persistente en `~/.sgas/`

2. **Comandos Implementados**
   | Comando | Descripción |
   |---------|-------------|
   | `sgas init` | Inicializar proyecto de aspecto |
   | `sgas login` | Autenticarse (OAuth2 o token) |
   | `sgas keygen` | Generar claves SSH Ed25519/RSA |
   | `sgas publish` | Empaquetar y publicar con firma |
   | `sgas install` | Descargar e instalar aspecto |
   | `sgas verify` | Verificar firma SSH |
   | `sgas list` | Listar aspectos disponibles |
   | `sgas search` | Buscar en Marketplace |

3. **Utilidades**
   - `config-store.ts` - Almacenamiento seguro de configuración
   - `signature.ts` - Firma y verificación SSH con `ssh-keygen`

### Flujo de Publicación
```bash
sgas keygen           # Genera ~/.sgas/keys/sgas_ed25519
sgas login            # Autentica con Marketplace
sgas init             # Crea sgas.json
sgas publish --sign   # Firma y sube artefacto
```

### Manifest de Aspecto (sgas.json)
```json
{
  "name": "mi-aspecto",
  "version": "1.0.0",
  "type": "backend",
  "events": {
    "publishes": ["mi-aspecto.created"],
    "subscribes": []
  }
}
```

### Hashtags
`#cli #oclif #ssh #firma #developer-tools`

---

## 🔄 Iteración 6: Micro-Backends Adicionales (.NET)

### Fecha: Día 1 - Sesión 6

### Objetivo
Completar los 4 micro-backends restantes con lógica de dominio.

### Entregables

#### Profile Service
- CRUD de perfiles de usuario
- Preferencias configurable
- Auto-creación al registrar usuario (consume `user.registered`)
- Publicación de `profile.created`, `profile.updated`

#### Notifications Service
- Notificaciones in-app, email, push
- Cola de notificaciones por usuario
- Conteo de no leídas
- Consume `login.response`, `notification.send`

#### Logs Service
- Auditoría de todas las acciones
- Integración con Elasticsearch
- Estadísticas por servicio/acción
- Consume TODOS los eventos (`#` wildcard)

#### Emails Service
- Templates Razor (welcome, password-reset)
- Sistema de cola con reintentos
- Integración SMTP (MailKit)
- Background processor cada 10s

### Patrón Común
```csharp
// Todos los servicios siguen esta estructura
├── Program.cs
├── Data/*DbContext.cs
├── Models/*.cs
├── Services/*Service.cs
├── Controllers/*Controller.cs
├── Events/*EventConsumer.cs
└── Dockerfile
```

### Eventos del Ecosistema
```
user.registered → ProfileService → profile.created
                → EmailsService → welcome email
                
login.response → NotificationsService → notificación in-app

* (todos) → LogsService → audit log
```

### Hashtags
`#microservices #dotnet #events #cqrs #auditing`

---

## 🔄 Iteración 7: Marketplace Completo

### Fecha: Día 1 - Sesión 7

### Objetivo
Implementar el sistema completo de publicación y consumo de aspectos.

### Entregables

#### Backend (.NET)
- `MarketplaceDbContext` - Aspects, Versions, Ratings, Downloads
- `AspectService` - CRUD, búsqueda, publicación
- `SignatureService` - Verificación SSH con `ssh-keygen`
- `StorageService` - Integración MinIO (S3-compatible)
- `AspectsController` - API completa con upload multipart
- `RatingsController` - Sistema de valoraciones 1-5 estrellas

#### BFF (Node.js)
- Proxy con cache Redis (TTL configurable)
- Agregación de endpoints para homepage
- Rate limiting y CORS

#### Frontend (React)
- Página principal con featured/recent/popular
- Búsqueda integrada
- Cards de aspectos con badges
- Diseño dark mode premium

### Flujo de Publicación
```
CLI → BFF → Backend → Verificar firma → MinIO → PostgreSQL → aspect.published
```

### Features del Marketplace
- Firma SSH obligatoria para publicar
- Checksum SHA256 de artefactos
- Conteo de descargas
- Sistema de ratings con reviews
- Tags y categorización
- Aspectos destacados (featured)

### Hashtags
`#marketplace #minio #s3 #react #fullstack`

---

## 🔄 Iteración 8: Login UI (Micro-Frontend)

### Fecha: Día 1 - Sesión 8

### Objetivo
Crear el primer micro-frontend con Module Federation.

### Entregables
1. **React + Vite + Module Federation**
   - Expone `App` y `LoginForm` como remotes
   - Formulario con react-hook-form + zod
   - Conexión WebSocket para respuestas async

2. **Flujo de Autenticación**
   ```
   Usuario → Formulario → POST /api/proxy/login
                       ↓
              Orchestrator → RabbitMQ → LoginService
                       ↓
              WebSocket ← login.response
                       ↓
              UI actualiza estado
   ```

3. **Diseño Premium**
   - Dark mode con gradientes
   - Glassmorphism
   - Animaciones de éxito/error
   - Responsive design

### Código WebSocket
```typescript
socket.on('event', (event) => {
  if (event.type === 'login.response' && 
      event.correlationId === correlationId) {
    // Actualizar UI con resultado
  }
});
```

### Hashtags
`#microfrontend #react #modulefederation #websocket #ux`

---

## 🔄 Iteración 9: Kubernetes y GitOps

### Fecha: Día 1 - Sesión 9

### Objetivo
Preparar despliegue a Kubernetes con Helm y ArgoCD.

### Entregables

#### Helm Charts
- **orchestrator/**
  - Chart.yaml, values.yaml
  - values.dev.yaml, values.staging.yaml, values.prod.yaml
  - templates/: deployment, service, ingress, hpa, serviceaccount

- **login-service/**
  - Configuración para .NET con EF migrations
  - Secrets externos para DB y RabbitMQ

#### ArgoCD
- `application.yaml` - App principal
- `applicationset.yaml` - Genera apps para cada servicio
- `appproject.yaml` - Proyecto con RBAC

#### GitHub Actions
- Build multi-servicio paralelo
- Tests y linting
- Escaneo de seguridad (Trivy)
- Push a GHCR
- Firma con cosign
- Deploy a staging automático

### Configuración de Producción
```yaml
autoscaling:
  enabled: true
  minReplicas: 3
  maxReplicas: 20
  targetCPU: 70%

ingress:
  tls:
    - secretName: sgas-api-tls
      hosts: [api.sgas.example.com]
```

### Hashtags
`#kubernetes #helm #argocd #gitops #cicd`

---

## 🔄 Iteración 10: Documentación y Seguridad

### Fecha: Día 1 - Sesión 10

### Objetivo
Completar documentación y scripts de seguridad.

### Entregables

#### Documentación
| Archivo | Contenido |
|---------|-----------|
| `architecture.md` | Diagramas ASCII de arquitectura |
| `architecture-principles.md` | Principios Node.js vs .NET |
| `dev-setup.md` | Guía de desarrollo local |
| `quickstart.md` | Tutorial de 5 pasos |
| `security-guide.md` | Claves SSH, Vault, cosign |
| `publish-guide.md` | Cómo publicar aspectos |
| `aspect.schema.json` | JSON Schema de sgas.json |

#### Scripts de Seguridad
- `generate_ssh_key.sh` / `.ps1`
- `verify_signature.sh` / `.ps1`
- `sign_artifact.sh`

#### Ejemplos
- `demo-aspect/` - Aspecto de ejemplo completo
- `run_demo.sh` - Script de demostración E2E

### Diagrama de Arquitectura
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

### Hashtags
`#documentation #security #ssh #devex #opensource`

---

## 📊 Resumen Global

### Estadísticas Finales
| Métrica | Valor |
|---------|-------|
| **Total de Archivos** | 161 |
| **Servicios .NET** | 6 |
| **Servicios Node.js** | 2 |
| **Micro-frontends** | 1 |
| **Comandos CLI** | 8 |
| **Helm Charts** | 2 |
| **Documentos** | 8 |

### Stack Tecnológico Completo
```
Frontend:    React, Vite, Module Federation, Socket.IO
Backend:     Node.js (Express), .NET 8 (ASP.NET Core)
Database:    PostgreSQL, Elasticsearch, Redis
Messaging:   RabbitMQ (AMQP)
Auth:        Keycloak (OAuth2/OIDC), JWT
Storage:     MinIO (S3)
Observ.:     Prometheus, Grafana, Jaeger, ELK
Infra:       Docker, Kubernetes, Helm, ArgoCD
CI/CD:       GitHub Actions, cosign
Security:    SSH signing, TLS, RBAC
```

### Principios Aplicados
1. ✅ Separación clara Node.js (orquestación) vs .NET (dominio)
2. ✅ Event-Driven Architecture con RabbitMQ
3. ✅ Micro-frontends con Module Federation
4. ✅ GitOps con ArgoCD
5. ✅ Observabilidad completa (métricas, logs, traces)
6. ✅ Seguridad por capas (TLS, JWT, SSH signing)
7. ✅ Developer Experience (CLI, docs, ejemplos)

---

## 🏷️ Hashtags por Tema

### Arquitectura
`#microservicios #eventdriven #ddd #cleanarchitecture`

### Backend
`#dotnet #aspnetcore #nodejs #express #rabbitmq`

### Frontend
`#react #typescript #microfrontend #websocket`

### DevOps
`#docker #kubernetes #helm #argocd #gitops #cicd`

### Observabilidad
`#prometheus #grafana #jaeger #opentelemetry #elk`

### Seguridad
`#oauth2 #jwt #keycloak #ssh #cosign`

---

## 📝 Template para Posts

```markdown
# 🚀 SGAS Día X: [Título de la Iteración]

## ¿Qué construimos hoy?
[Descripción del objetivo de la iteración]

## 🛠️ Entregables
- [Lista de componentes creados]

## 💡 Decisión clave
> [Quote con la decisión arquitectónica más importante]

## 📸 Código destacado
```[language]
[Fragmento de código representativo]
```

## 🔗 Próximos pasos
[Qué viene en la siguiente iteración]

---

#SGAS #OpenSource [hashtags específicos de la iteración]
```
