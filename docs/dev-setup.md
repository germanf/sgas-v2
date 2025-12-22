# Configuración de Desarrollo Local

Guía para levantar todo el entorno SGAS en local.

## Requisitos Previos

- Docker Desktop (con Docker Compose v2)
- Node.js 20+
- .NET SDK 8.0
- Git

## Paso 1: Clonar el Repositorio

```bash
git clone https://github.com/sgas/sgas-v2.git
cd sgas-v2
```

## Paso 2: Levantar Infraestructura

```bash
cd infra

# Levantar servicios base (RabbitMQ, PostgreSQL, Redis, Keycloak, MinIO)
docker-compose up -d

# Verificar que todos están corriendo
docker-compose ps
```

Servicios disponibles:

| Servicio | URL | Credenciales |
|----------|-----|--------------|
| RabbitMQ | http://localhost:15672 | sgas / sgas_secret |
| Keycloak | http://localhost:8080 | admin / admin |
| MinIO | http://localhost:9001 | sgas_admin / sgas_secret_key |
| PostgreSQL | localhost:5432 | sgas / sgas_secret |
| Redis | localhost:6379 | password: sgas_secret |

## Paso 3: Iniciar Orchestrator

```bash
cd ../orchestrator

# Instalar dependencias
npm install

# Ejecutar en desarrollo
npm run dev
```

El Orchestrator estará en http://localhost:3000

## Paso 4: Iniciar Login Service (.NET)

```bash
cd ../microservices/login-service-dotnet

# Restaurar dependencias
dotnet restore

# Ejecutar migraciones (primera vez)
dotnet ef database update

# Ejecutar
dotnet run
```

El Login Service estará en http://localhost:5001

## Paso 5: Iniciar MFEs (Opcional)

```bash
# Login UI (React)
cd ../microfrontends/login-ui-react
npm install
npm run dev
# Disponible en http://localhost:3020

# Profile UI (Angular)
cd ../microfrontends/profile-ui-angular
npm install
npm start
# Disponible en http://localhost:3021
```

## Paso 6: Instalar CLI

```bash
cd ../cli
npm install
npm link

# Verificar instalación
sgas --help
```

## Levantar Todo con Docker Compose

Alternativa para levantar todo en contenedores:

```bash
cd infra

# Build y levantar todos los servicios
docker-compose -f docker-compose.yml up --build -d

# Ver logs
docker-compose logs -f orchestrator

# Detener todo
docker-compose down
```

## Verificación

1. **Health Check del Orchestrator**:
   ```bash
   curl http://localhost:3000/health
   ```

2. **Abrir Keycloak** y verificar realm `sgas`:
   - http://localhost:8080
   - Usuario: admin / admin

3. **Verificar RabbitMQ**:
   - http://localhost:15672
   - Usuario: sgas / sgas_secret
   - Verificar exchange `sgas.events`

4. **Probar Login API**:
   ```bash
   curl -X POST http://localhost:3000/api/proxy/login \
     -H "Content-Type: application/json" \
     -d '{"username":"admin","password":"admin123"}'
   ```

## Comandos Útiles

```bash
# Ver logs de todos los servicios
docker-compose logs -f

# Reiniciar un servicio específico
docker-compose restart orchestrator

# Reconstruir un servicio
docker-compose up --build login-service-dotnet

# Limpiar todo (incluyendo volúmenes)
docker-compose down -v

# Ver uso de recursos
docker stats
```

## Solución de Problemas

### RabbitMQ no conecta
```bash
# Verificar que está corriendo
docker-compose ps rabbitmq

# Ver logs
docker-compose logs rabbitmq
```

### PostgreSQL no conecta
```bash
# Verificar que está saludable
docker-compose exec postgres pg_isready -U sgas

# Conectar manualmente
docker-compose exec postgres psql -U sgas -d sgas_main
```

### Keycloak no inicia
Keycloak puede tardar 1-2 minutos en inicializar. Verificar:
```bash
docker-compose logs -f keycloak
# Esperar hasta ver "Keycloak ... started"
```

### Puertos en uso
Si algún puerto está ocupado, editar `docker-compose.yml` y cambiar:
```yaml
ports:
  - "NUEVO_PUERTO:PUERTO_INTERNO"
```

## Siguiente Paso

Una vez levantado, continúa con el [Quickstart](quickstart.md) para publicar tu primer aspecto.
