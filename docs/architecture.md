# Arquitectura SGAS

> **Principio Rector**: SGAS es un sistema de composición. La plataforma orquesta, los aspectos ejecutan. El dominio vive en los aspectos, no en el core.

## Estrategia Tecnológica

### Best of Both Worlds

| Responsabilidad | Tecnología | Justificación |
|-----------------|------------|---------------|
| Core domain, lógica crítica, workers | **.NET (ASP.NET Core)** | Tipado fuerte, performance, ecosistema empresarial |
| BFF, gateways, orquestación HTTP | **Node.js** | Event loop, WebSockets, ecosistema frontend |
| Realtime, sockets, streams | **Node.js** | Socket.IO, SSE nativos |
| Procesamiento de eventos | **.NET** | Workers robustos, threading |

⚠️ **Node.js NO contiene lógica de negocio crítica.**
⚠️ **La lógica de negocio vive exclusivamente en MBEs .NET.**

## Componentes Principales

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENTES                                  │
│   ┌───────────┐   ┌───────────┐   ┌───────────┐               │
│   │ Shell MFE │   │ React MFE │   │Angular MFE│               │
│   └─────┬─────┘   └─────┬─────┘   └─────┬─────┘               │
└─────────┼───────────────┼───────────────┼───────────────────────┘
          │               │               │
          └───────────────┼───────────────┘
                          │ HTTP / WebSocket
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│                    ORCHESTRATOR (Node.js)                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │ API REST │  │WebSocket │  │  Proxy   │  │  Auth    │       │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘       │
│       └─────────────┴─────────────┴─────────────┘              │
└───────────────────────────────┬─────────────────────────────────┘
                                │
          ┌─────────────────────┼─────────────────────┐
          │                     │                     │
          ▼                     ▼                     ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  RabbitMQ       │  │   Keycloak      │  │    Redis        │
│  (Event Bus)    │  │   (OAuth2)      │  │   (Cache)       │
└────────┬────────┘  └─────────────────┘  └─────────────────┘
         │
         │ Eventos AMQP
         ▼
┌─────────────────────────────────────────────────────────────────┐
│                    MICRO-BACKENDS (.NET)                         │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐│
│  │ Login   │  │ Profile │  │ Notif.  │  │  Logs   │  │ Emails  ││
│  │ Service │  │ Service │  │ Service │  │ Service │  │ Service ││
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘│
│       └─────────────┴─────────────┴─────────────┴─────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
                    ┌─────────────────────┐
                    │    PostgreSQL       │
                    │    (Persistence)    │
                    └─────────────────────┘
```

## Flujo de Eventos: Login

```
┌──────────────┐      ┌─────────────┐      ┌───────────┐      ┌─────────────┐
│ Login UI     │      │ Orchestrator│      │ RabbitMQ  │      │ Login MBE   │
│   (React)    │      │  (Node.js)  │      │           │      │   (.NET)    │
└──────┬───────┘      └──────┬──────┘      └─────┬─────┘      └──────┬──────┘
       │                     │                   │                   │
       │ 1. POST /login      │                   │                   │
       │────────────────────>│                   │                   │
       │                     │                   │                   │
       │                     │ 2. publish        │                   │
       │                     │    login.request  │                   │
       │                     │──────────────────>│                   │
       │                     │                   │                   │
       │                     │                   │ 3. consume        │
       │                     │                   │────────────────>  │
       │                     │                   │                   │
       │                     │                   │            4. Validar
       │                     │                   │               credenciales
       │                     │                   │               (NEGOCIO)
       │                     │                   │                   │
       │                     │                   │ 5. publish        │
       │                     │                   │    login.response │
       │                     │                   │<─────────────────│
       │                     │                   │                   │
       │                     │ 6. consume        │                   │
       │                     │<─────────────────│                   │
       │                     │                   │                   │
       │ 7. WebSocket event  │                   │                   │
       │    login.response   │                   │                   │
       │<────────────────────│                   │                   │
       │                     │                   │                   │
```

## Concepto: Aspectos

Un **Aspecto** representa una feature funcional autónoma:

- Login
- Perfil
- Notificaciones
- Configuración
- Logs / Auditoría
- Emails

### Reglas de Aspectos

1. ✅ Cada aspecto es **autónomo**, versionado y desplegable independientemente
2. ❌ Un aspecto **NO conoce** a otros aspectos
3. ❌ La plataforma central **NO conoce** la lógica interna de ningún aspecto
4. ✅ Coordinación **solo** mediante eventos y APIs contractuales

### Composición de Aspectos

```
┌─────────────────────────────────────────────────────────────┐
│                      ASPECTO: Login                          │
│                                                              │
│  ┌────────────────────┐       ┌────────────────────┐       │
│  │   login-ui-react   │       │ login-service-dotnet│       │
│  │       (MFE)        │       │       (MBE)         │       │
│  │                    │       │                     │       │
│  │ - Formulario login │       │ - Validación        │       │
│  │ - OAuth buttons    │       │ - JWT tokens        │       │
│  │ - 2FA UI           │       │ - Refresh tokens    │       │
│  └────────────────────┘       │ - Session mgmt      │       │
│                               │ - Audit logging     │       │
│                               └────────────────────┘       │
│                                                              │
│  Eventos:                                                    │
│  - publishes: login.response, login.failed, user.registered │
│  - subscribes: login.request                                 │
└─────────────────────────────────────────────────────────────┘
```

## Marketplace

El Marketplace permite publicar, buscar e instalar aspectos:

```
┌─────────────────────────────────────────────────────────────────┐
│                       MARKETPLACE                                │
│                                                                  │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐  │
│  │ Frontend (React) │  │  BFF (Node.js)   │  │Backend (.NET)│  │
│  │                  │  │                  │  │              │  │
│  │ - Búsqueda       │  │ - Agregación     │  │ - Lógica     │  │
│  │ - Detalles       │◄─┤ - Cache          │◄─┤ - Firmas     │  │
│  │ - Valoraciones   │  │ - Auth           │  │ - Storage    │  │
│  └──────────────────┘  └──────────────────┘  └──────────────┘  │
│                                                   │              │
│                                          ┌────────┴────────┐    │
│                                          │   PostgreSQL    │    │
│                                          │   MinIO (S3)    │    │
│                                          └─────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

## Despliegue Kubernetes

```
┌─────────────────────────────────────────────────────────────────┐
│                      KUBERNETES CLUSTER                          │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │ Ingress Controller (NGINX)                                  │ │
│  │   - TLS termination                                         │ │
│  │   - Routing                                                 │ │
│  └────────────────────────────────┬────────────────────────────┘ │
│                                   │                              │
│  ┌──────────────────────────────┐ │ ┌────────────────────────┐  │
│  │ Orchestrator Deployment      │ │ │ MBE Deployments        │  │
│  │ - 3 replicas                 │◄┼─┤ - login-service        │  │
│  │ - HPA enabled                │ │ │ - profile-service      │  │
│  └──────────────────────────────┘ │ │ - notifications        │  │
│                                   │ │ - logs                 │  │
│  ┌──────────────────────────────┐ │ │ - emails               │  │
│  │ MFE Deployments (Nginx)      │◄┘ └────────────────────────┘  │
│  │ - shell-container            │                               │
│  │ - login-ui                   │   ┌────────────────────────┐  │
│  │ - profile-ui                 │   │ StatefulSets           │  │
│  └──────────────────────────────┘   │ - RabbitMQ             │  │
│                                     │ - PostgreSQL           │  │
│  ┌──────────────────────────────┐   │ - Redis                │  │
│  │ Marketplace                  │   └────────────────────────┘  │
│  │ - backend                    │                               │
│  │ - bff                        │   ┌────────────────────────┐  │
│  │ - frontend                   │   │ External Services      │  │
│  └──────────────────────────────┘   │ - Keycloak             │  │
│                                     │ - MinIO                │  │
│                                     │ - Prometheus/Grafana   │  │
│                                     └────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## Observabilidad

| Componente | Herramientas |
|------------|--------------|
| Métricas | Prometheus + Grafana |
| Logs | ELK Stack (Elasticsearch, Logstash, Kibana) |
| Tracing | OpenTelemetry + Jaeger |
| Alertas | Alertmanager |

## Seguridad

### Capas de Seguridad

1. **Transporte**: TLS/HTTPS obligatorio
2. **Autenticación**: OAuth2/OIDC con Keycloak
3. **Autorización**: RBAC (admin, publisher, consumer)
4. **Firma**: SSH signing para artefactos
5. **Imágenes**: Cosign/Sigstore para containers
6. **Secretos**: HashiCorp Vault o K8s Secrets

### Flujo de Publicación Segura

```
Developer → CLI (sgas publish) → Sign with SSH key
                                       │
                                       ▼
                              Marketplace Backend
                                       │
                              ┌────────┴────────┐
                              │ Verify signature │
                              │ Run security scan│
                              │ Store artifact   │
                              └────────┬────────┘
                                       │
                                       ▼
                              Available in Registry
```
