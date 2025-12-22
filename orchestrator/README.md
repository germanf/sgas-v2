# SGAS Orchestrator

Orquestador central del Sistema Gestor de Aspectos (SGAS). Actúa como API Gateway, WebSocket server y dispatcher de eventos.

> **Principio**: El Orchestrator es un gateway técnico, NO contiene lógica de negocio. La plataforma orquesta, los aspectos ejecutan.

## Características

- ✅ API REST para registro y gestión de aspectos
- ✅ WebSocket/SSE para eventos en tiempo real
- ✅ Conexión a RabbitMQ como bus de eventos
- ✅ Proxy hacia micro-backends (MBE)
- ✅ Autenticación OAuth2/OIDC con Keycloak
- ✅ Métricas Prometheus
- ✅ Health checks para Kubernetes

## Requisitos

- Node.js 20+
- RabbitMQ
- Redis
- Keycloak (opcional en desarrollo)

## Instalación

```bash
npm install
```

## Desarrollo

```bash
# Iniciar en modo desarrollo con hot-reload
npm run dev
```

## Configuración

Variables de entorno:

| Variable | Descripción | Default |
|----------|-------------|---------|
| `PORT` | Puerto del servidor | `3000` |
| `NODE_ENV` | Entorno | `development` |
| `RABBITMQ_URL` | URL de RabbitMQ | `amqp://sgas:sgas_secret@localhost:5672/sgas` |
| `REDIS_URL` | URL de Redis | `redis://:sgas_secret@localhost:6379` |
| `KEYCLOAK_URL` | URL de Keycloak | `http://localhost:8080` |
| `KEYCLOAK_REALM` | Realm de Keycloak | `sgas` |

## API Endpoints

### Health
- `GET /health` - Health check
- `GET /health/live` - Liveness probe
- `GET /health/ready` - Readiness probe

### Aspectos
- `GET /api/aspects` - Listar aspectos
- `POST /api/aspects` - Registrar aspecto
- `GET /api/aspects/:name` - Obtener aspecto
- `PUT /api/aspects/:name/:version` - Actualizar
- `DELETE /api/aspects/:name/:version` - Eliminar

### Eventos
- `POST /api/events/publish` - Publicar evento
- `GET /api/events/types` - Tipos de eventos

### Marketplace
- `GET /api/marketplace/aspects` - Buscar en marketplace
- `POST /api/marketplace/install` - Instalar aspecto

## WebSocket

Conectar a `ws://localhost:3000` y usar los siguientes eventos:

```javascript
// Autenticar
socket.emit('authenticate', { token: '<jwt>' });

// Suscribirse a eventos
socket.emit('subscribe', { eventType: 'login.response' });

// Recibir eventos
socket.on('event', (event) => {
  console.log('Evento recibido:', event);
});
```

## Tests

```bash
npm test
```

## Build

```bash
npm run build
npm start
```

## Docker

```bash
docker build -t sgas-orchestrator .
docker run -p 3000:3000 sgas-orchestrator
```
