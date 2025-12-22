# SGAS Login Service (.NET)

Micro-backend de autenticación para SGAS. Implementa toda la lógica de negocio de login, registro y gestión de sesiones.

> **Principio**: El dominio vive en los aspectos, no en el core. Este servicio contiene la lógica de autenticación completa.

## Características

- ✅ Login con username/email y contraseña
- ✅ Registro de usuarios
- ✅ JWT access tokens + refresh tokens
- ✅ Integración con RabbitMQ (eventos)
- ✅ Cambio de contraseña
- ✅ Cierre de sesión (individual y todas)
- ✅ Rate limiting implícito vía intentos fallidos
- ✅ Auditoría de intentos de login

## Requisitos

- .NET 8.0 SDK
- PostgreSQL
- RabbitMQ

## Desarrollo

```bash
# Restaurar dependencias
dotnet restore

# Ejecutar migraciones
dotnet ef database update

# Iniciar en desarrollo
dotnet run
```

## Configuración

Variables de entorno / appsettings:

| Variable | Descripción | Default |
|----------|-------------|---------|
| `ConnectionStrings__DefaultConnection` | PostgreSQL | Ver appsettings |
| `RabbitMQ__Host` | Host de RabbitMQ | `localhost` |
| `RabbitMQ__Port` | Puerto | `5672` |
| `Jwt__Secret` | Secreto para firmar tokens | (requerido) |
| `Jwt__ExpirationMinutes` | Expiración de access token | `60` |

## API Endpoints

| Método | Ruta | Descripción | Auth |
|--------|------|-------------|------|
| POST | `/api/auth/login` | Iniciar sesión | No |
| POST | `/api/auth/register` | Registrar usuario | No |
| POST | `/api/auth/refresh` | Renovar token | No |
| POST | `/api/auth/logout` | Cerrar sesión | Sí |
| POST | `/api/auth/logout-all` | Cerrar todas | Sí |
| GET | `/api/auth/me` | Usuario actual | Sí |
| POST | `/api/auth/change-password` | Cambiar contraseña | Sí |
| GET | `/api/auth/verify` | Verificar token | Sí |

## Eventos

### Publicados
- `login.response` - Respuesta a solicitud de login
- `login.failed` - Login fallido
- `user.registered` - Nuevo usuario registrado
- `user.logout` - Sesión cerrada
- `user.password_changed` - Contraseña cambiada

### Consumidos
- `login.request` - Solicitud de login desde el Orchestrator

## Docker

```bash
docker build -t sgas-login-service .
docker run -p 5001:8080 sgas-login-service
```

## Tests

```bash
dotnet test
```
