# Demo Aspect

Este es un aspecto de demostración para SGAS que muestra la estructura básica de un MBE (Micro Backend).

## Estructura

```
demo-aspect/
├── sgas.json           # Manifest del aspecto
├── README.md          # Esta documentación
├── src/
│   ├── Program.cs     # Punto de entrada
│   ├── Controllers/   # Controladores API
│   ├── Services/      # Lógica de negocio
│   └── Events/        # Consumidores de eventos
├── Dockerfile
└── tests/
```

## Eventos

### Publica
- `demo.created` - Cuando se crea un recurso demo
- `demo.updated` - Cuando se actualiza un recurso demo
- `demo.deleted` - Cuando se elimina un recurso demo

### Consume
(ninguno)

## Endpoints

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/demo` | Listar recursos |
| GET | `/api/demo/:id` | Obtener recurso |
| POST | `/api/demo` | Crear recurso |
| PUT | `/api/demo/:id` | Actualizar recurso |
| DELETE | `/api/demo/:id` | Eliminar recurso |
| GET | `/health` | Health check |

## Instalación

```bash
# Desde el Marketplace
sgas install demo/demo-aspect@1.0.0

# O directamente
git clone <repo-url>
cd demo-aspect
dotnet run
```

## Desarrollo

```bash
# Restaurar dependencias
dotnet restore

# Ejecutar en modo desarrollo
dotnet watch run

# Ejecutar tests
dotnet test
```

## Publicación

```bash
# Generar claves SSH (primera vez)
sgas keygen

# Publicar con firma
sgas publish --sign
```

## Configuración

Variables de entorno:

| Variable | Descripción | Default |
|----------|-------------|---------|
| `ASPNETCORE_ENVIRONMENT` | Entorno | `Development` |
| `ConnectionStrings__DefaultConnection` | PostgreSQL | (requerido) |
| `RabbitMQ__Host` | Host de RabbitMQ | `localhost` |

## Licencia

MIT
