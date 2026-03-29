# SGAS AI Coding Agent Instructions

## Architecture Overview

**SGAS** is an event-driven microservices platform for managing "Aspectos" - autonomous, versionable service modules combining micro-backends (.NET) and micro-frontends (React).

### Core Principle
> **"La plataforma orquesta, los aspectos ejecutan. El contrato es la ley."**
> The platform orchestrates, aspects execute. Domain logic lives in aspects, not the core.

### Tech Stack
- **Orchestrator**: Node.js (Express, Socket.IO) - gateway, WebSocket, event routing
- **Micro-Backends (MBEs)**: .NET 8 (ASP.NET Core) - business logic, domain models, event consumers
- **Micro-Frontends (MFEs)**: React - UI components via Module Federation
- **Event Bus**: RabbitMQ (AMQP) - asynchronous communication
- **Database**: PostgreSQL - persistence layer
- **Auth**: Keycloak (OAuth2/OIDC)
- **Cache**: Redis
- **Contract Format**: TOON (semantic, versioned message protocol)

## Responsibility Boundaries

### Node.js (Orchestrator) ✅ Can Do
- HTTP routing and REST APIs
- WebSocket/SSE real-time communication
- Event dispatch and subscription management
- Rate limiting, caching, authentication proxy
- Request/response transformation and aggregation
- Service discovery and aspect registry

### Node.js (Orchestrator) ❌ Cannot Do
- Business logic validation
- Complex calculations or domain rules
- Direct database persistence
- Critical transactional operations

### .NET (Micro-Backends) ✅ Can Do
- All business logic and validation
- Domain model enforcement
- Database transactions (Entity Framework)
- Event consumption and processing
- Background workers and scheduled jobs
- Complex calculations

### .NET (Micro-Backends) ❌ Cannot Do
- HTTP gateway/proxy functionality
- WebSocket server (use Node.js)
- Request routing to other services
- Primary authentication (proxy only)

## Communication Patterns

### MCP (Message & Control Protocol)

All events follow the **SGAS MCP** based on TOON contracts:

```json
{
  "correlation_id": "uuid",     // Trace across services - MANDATORY
  "issued_at": "2024-12-22T...",// When event created
  "actor": {
    "id": "uuid",
    "type": "user|service|system"
  },
  "payload": { /* Business data */ }
}
```

**Critical**: `correlation_id` and `actor` are protocol-level - validated by Orchestrator. Payload is service-specific.

### Event Flow (Example: Login)
```
Login UI (React)
  ↓ POST /login (correlation_id in headers)
Orchestrator (Node.js)
  ↓ Validate MCP structure
  ↓ publish login.request v1
RabbitMQ
  ↓ consume
Login Service (.NET)
  ↓ Validate MCP protocol + version
  ↓ Validate business logic
  ↓ Process (create session, tokens)
RabbitMQ
  ↓ publish login.response v1
Orchestrator (Node.js)
  ↓ Validate MCP structure
  ↓ WebSocket event
UI (real-time update)
```

### Key Patterns
1. **Contract-First**: Define TOON contract before any implementation
2. **Protocol Validation**: Orchestrator validates `correlation_id`, `actor`, `issued_at`
3. **Service Validation**: Services validate payload against contract + business rules
4. **No Direct HTTP**: Services only communicate via RabbitMQ + MCP events
5. **Versioning**: All events versioned (e.g., `login.request v1`, `v2`)
6. **Tracing**: Use `correlation_id` in all logs for distributed tracing

## Project Structure Essentials

### `/docs/contracts` - TOON Contract Definitions (NEW)
- `core/auth.toon` - Authentication events (login, logout, token, user.registered)
- `core/system.toon` - System events (health, aspect.published, audit.log)
- `aspects/` - Future contracts for Profile, Notifications, Logs services

**Key Rule**: Contracts are source of truth. Services implement to contracts, not vice versa.

### `/orchestrator` - Node.js Gateway
- `src/config/` - environment config, service discovery
- `src/services/` - EventBus (RabbitMQ), AspectRegistry, WebSocketManager, RedisClient, **TOONParser** (NEW)
- `src/routes/` - REST endpoints (aspects, events, health, proxy, marketplace)
- `src/middleware/` - auth, error handling, metrics, **mcp-validation** (NEW)

**MCP Responsibility**: Validates ONLY `correlation_id`, `actor`, `issued_at`. Does NOT interpret payload.

### `/microservices/*-service-dotnet` - Each MBE follows pattern
- `Program.cs` - service initialization, dependency injection
- `Models/` - domain entities
- `Data/` - DbContext, migrations
- `Services/` - business logic interfaces and implementations
- `Events/` - RabbitMQ consumer/publisher
- `Controllers/` - HTTP endpoints (minimal, expose service contracts)
- `DTOs/` - request/response contracts
- **`Contracts/`** (NEW) - MCP event records (MCPEvent, LoginRequest, etc.)
- **`Validation/`** (NEW) - MCPValidator for protocol compliance

**Service Responsibility**: Validates contract version + payload business logic.

### `/cli` - oclif CLI (Node.js)
- `src/commands/` - keygen, aspect init, publish, install, verify
- `bin/run.js` - entry point
- `src/utils/` - **toon-validator** (NEW) - validates contracts before publish
- Uses Ed25519 SSH keys for signing artifacts

**CLI Validation**: Rejects `sgas publish` if TOON contracts invalid.

### `/marketplace` - Backend (.NET) + Frontend (React)
- `backend-dotnet/`
  - `Models/` - **MCPContractModels** (NEW) - AspectVersion, TOONContract, AspectPublishedEvent
  - `Services/` - **ContractService** (NEW) - registers, searches, verifies TOON contracts
  - `Controllers/` - API endpoints
- `bff-node/` - BFF with caching
- `frontend-react/` - Marketplace UI

**Marketplace Role**: Central repository for contract definitions. Source of truth for aspect compatibility.

### `/infra` - Docker Compose & Kubernetes
- `docker-compose.yml` - base services (RabbitMQ, PostgreSQL, Redis, Keycloak, MinIO)
- `docker-compose.observability.yml` - Prometheus, Grafana, ELK, Jaeger
- `helm/` - Kubernetes charts for each service
- `argocd/` - GitOps configuration

### `/docs` - Architecture Documentation
- `architecture.md` - system diagrams and component relationships
- `architecture-principles.md` - design decisions and responsibility boundaries
- `dev-setup.md` - local development environment
- `iterations-spec.md` - SGAS development iterations and MCP evolution
- `MCP-IMPLEMENTATION-GUIDE.md` - How to implement MCP consumers/publishers
- `security-guide.md` - SSH key management, artifact signing
- `quickstart.md` - aspect creation workflow

## Developer Workflows

### Starting Local Development
```bash
cd infra && docker-compose up -d           # Start infrastructure
cd ../orchestrator && npm run dev          # Start gateway
# In separate terminals:
cd microservices/login-service-dotnet && dotnet run
cd microservices/profile-service-dotnet && dotnet run
# Services auto-register with orchestrator via health checks
```

### Creating a New Micro-Backend
1. Copy an existing service template (`login-service-dotnet`)
2. Update `Program.cs` with new service name and dependencies
3. Implement domain logic in `Services/` and `Models/`
4. Create RabbitMQ consumer in `Events/`
5. Add endpoints in `Controllers/` (keep thin - call services)
6. Define TOON contracts in `docs/contracts/`
7. Add Docker build and Kubernetes helm chart

### Publishing/Installing an Aspect
```bash
cd cli && npm link                          # Make sgas command available
sgas keygen                                 # Generate SSH keys (~/.sgas/keys/)
sgas init                                   # Create new aspect with sgas.json
sgas login                                  # Authenticate to marketplace
sgas publish --sign                         # Sign and publish to marketplace
# Other machines:
sgas install owner/aspectname@version      # Install aspect with signature verification
```

### Testing Strategy
- **Node.js**: vitest for unit tests, use `npm test`
- **.NET**: xUnit for unit tests, use `dotnet test`
- Integration: Docker Compose + docker network for service testing
- No E2E tests shared; each service tests independently

## Coding Patterns & Conventions

### Aspect Autonomy
- Each aspect (Login, Profile, Notifications) is independently deployable
- Aspects define own TOON contracts and schemas
- No aspect knows about other aspects internally
- Cross-aspect coordination only via published events and marketplace

### Event Naming Convention
```
<domain>.<action>.<version>
Example: login.request v1, user.created v1, payment.completed v1
```

### TOON Contract Definition Pattern
```toon
/**
 * Event: domain.action v1
 * Published by: ServiceName
 * Consumed by: OtherService, AnotherService
 */
event domain.action v1 {
  correlation_id: uuid              // MCP mandatory
  issued_at: timestamp              // MCP mandatory
  actor {                            // MCP mandatory
    id: uuid
    type: user | service            // actor type
  }
  payload {
    field1: string
    field2: uuid
    optional_field: int64 | null     // Optional with null
  }
}
```

### .NET Service Pattern - Event Consumer

```csharp
public class MyEventConsumer : BackgroundService
{
    private readonly IConnection _connection;
    private readonly IMCPValidator _mcpValidator;  // Injected
    private readonly IMyServiceLogic _logic;
    private readonly ILogger<MyEventConsumer> _logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var channel = _connection.CreateModel();
        
        channel.ExchangeDeclare("sgas.events", ExchangeType.Topic, durable: true);
        var queue = channel.QueueDeclare("my-service.events", durable: true).QueueName;
        channel.QueueBind(queue, "sgas.events", "domain.*");

        var consumer = new AsyncEventingBasicConsumer(channel);
        consumer.Received += async (model, ea) =>
        {
            try
            {
                var json = System.Text.Encoding.UTF8.GetString(ea.Body.ToArray());
                var message = JsonSerializer.Deserialize<MyEvent>(json);

                // 1. PROTOCOL validation (MCP headers)
                var protocolResult = _mcpValidator.ValidateEvent(message);
                if (!protocolResult.IsValid)
                {
                    _logger.LogError("MCP protocol error: {Error}", protocolResult.Message);
                    channel.BasicNack(ea.DeliveryTag, false, false);  // Dead letter
                    return;
                }

                // 2. VERSION validation
                var versionResult = _mcpValidator.ValidateEventVersion("domain.action", 1, message);
                if (!versionResult.IsValid)
                {
                    _logger.LogError("Incompatible version: {Error}", versionResult.Message);
                    channel.BasicNack(ea.DeliveryTag, false, false);
                    return;
                }

                // 3. BUSINESS logic processing
                await _logic.ProcessAsync(message.Payload);

                // 4. ACKNOWLEDGE success
                channel.BasicAck(ea.DeliveryTag, false);
                _logger.LogInformation(
                    "Processed: domain.action (correlation_id: {Id})",
                    message.CorrelationId
                );
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing message");
                channel.BasicNack(ea.DeliveryTag, false, false);
            }
        };

        channel.BasicConsume(queue, autoAck: false, consumerTag: "my-service", consumer: consumer);
        await Task.Delay(Timeout.Infinite, stoppingToken);
    }
}
```

### .NET Service Pattern - Publishing Events

```csharp
public class MyServiceLogic : IMyServiceLogic
{
    private readonly IEventBus _eventBus;

    public async Task CreateResourceAsync(CreateRequest req, Guid userId)
    {
        // 1. VALIDATE business logic
        if (string.IsNullOrWhiteSpace(req.Name))
            throw new ValidationException("Name required");

        // 2. PERSIST to database
        var resource = new Resource { Id = Guid.NewGuid(), Name = req.Name };
        await _db.SaveChangesAsync();

        // 3. PUBLISH MCP event with headers
        var @event = new ResourceCreated
        {
            CorrelationId = req.CorrelationId,  // From HTTP header
            IssuedAt = DateTime.UtcNow,
            Actor = new Actor { Id = userId, Type = "user" },
            Payload = new ResourceCreatedPayload
            {
                ResourceId = resource.Id,
                Name = resource.Name
            }
        };

        await _eventBus.PublishAsync("domain.action", @event, 1);
        _logger.LogInformation(
            "Published: domain.action (correlation_id: {Id})",
            @event.CorrelationId
        );
    }
}
```

### Node.js Route Pattern - MCP Validation

```typescript
router.post('/api/events/publish', (req, res, next) => {
    try {
        const { event_name, event_version, message } = req.body;

        // Validate against TOON contract
        const validation = validateMCPMessage(
            message,
            event_name,
            event_version,
            toonParser
        );

        if (!validation.valid) {
            return res.status(400).json({
                error: 'INVALID_MCP_MESSAGE',
                contract: event_name,
                details: validation.errors
            });
        }

        // Dispatch to RabbitMQ (don't wait)
        await eventBus.publish(event_name, message);
        
        res.status(202).json({ 
            correlationId: message.correlation_id,
            status: 'processing'
        });

    } catch (err) {
        next(err);  // Error middleware
    }
});
```

### Error Handling
- **Node.js**: Use middleware error handler, return appropriate HTTP status codes
- **.NET**: Use FluentValidation for input, throw specific exceptions, middleware catches and maps to responses
- Log with correlation IDs for tracing across services
- MCP violations (missing correlation_id) → return 400 Bad Request immediately

### Testing Patterns
- Unit tests test services/logic in isolation with mocks
- Integration tests use docker-compose network for service collaboration
- Never commit with `console.log` - use Winston (Node.js) or Serilog (.NET)
- Test MCP validation independently from business logic
- Mock IMCPValidator in service unit tests

### Contract Validation in Testing

```csharp
[Fact]
public void ValidateEvent_WithValidMCP_ReturnsSuccess()
{
    var @event = new LoginResponse
    {
        CorrelationId = Guid.NewGuid(),
        IssuedAt = DateTime.UtcNow,
        Actor = new Actor { Id = Guid.NewGuid(), Type = "service" },
        Payload = new LoginResponsePayload { /* ... */ }
    };

    var result = _validator.ValidateEvent(@event);
    
    Assert.True(result.IsValid);
}
```

## Key Files to Know

| File | Purpose |
|------|---------|
| [orchestrator/src/index.ts](orchestrator/src/index.ts) | Gateway entry point - services initialization |
| [docs/architecture.md](docs/architecture.md) | System architecture diagrams |
| [docs/architecture-principles.md](docs/architecture-principles.md) | Design decisions (Node vs .NET split) |
| [microservices/login-service-dotnet/Program.cs](microservices/login-service-dotnet/Program.cs) | MBE service template |
| [docs/iterations-spec.md](docs/iterations-spec.md) | SGAS development iterations & MCP protocol |
| [docs/MCP-IMPLEMENTATION-GUIDE.md](docs/MCP-IMPLEMENTATION-GUIDE.md) | How to implement MCP consumers/publishers |
| [docs/contracts/core/auth.toon](docs/contracts/core/auth.toon) | Authentication contract definitions |
| [docs/contracts/core/system.toon](docs/contracts/core/system.toon) | System contract definitions |
| [infra/docker-compose.yml](infra/docker-compose.yml) | Development infrastructure |

## Red Flags & Anti-Patterns

🚫 **Don't**:
- Add business logic to Node.js gateway (violates "domain lives in aspects")
- Make services call each other directly (use RabbitMQ events)
- Store domain entities/state in Redis (that's PostgreSQL's job)
- Skip TOON contract definition before implementing events
- Hardcode service URLs - use aspect registry
- Commit without tests passing locally

✅ **Do**:
- Keep Node.js routes thin and delegate to services
- Use correlation IDs for request tracing across services
- Validate inputs at entry point (controllers)
- Publish domain events after successful operations
- Test services independently before integration
- Document TOON contracts and API changes in contracts/ folder

## Troubleshooting Commands

```bash
# Check services health
curl http://localhost:3000/health

# Monitor RabbitMQ events
curl http://localhost:15672/ # admin/admin

# View Redis keys
redis-cli keys '*'

# Check Docker Compose status
docker-compose ps -a

# View service logs
docker-compose logs -f service-name

# Rebuild a .NET service
cd microservices/service-name && dotnet clean && dotnet build

# Restart Node.js orchestrator with tsx watch
npm run dev
```

## Deployment & GitOps

- **Local**: docker-compose up (dev-setup.md)
- **Kubernetes**: Helm charts in infra/helm/
- **GitOps**: ArgoCD configuration in infra/argocd/ - pull-based deployment
- **Secrets**: Use K8s secrets or HashiCorp Vault, never commit credentials
- **Observability**: OTEL collector (infra/otel/) sends traces to Jaeger, metrics to Prometheus

---

**Last Updated**: December 22, 2024

## MCP Protocol Evolution

**Current Version**: 1.0.0
**Status**: ✅ Fully Implemented

### What Changed in Latest Update
- Added TOON contract definitions in `/docs/contracts/`
- Implemented TOONParser in Orchestrator for contract validation
- Added MCPValidator in services for MCP compliance checking
- Updated CLI with contract validation before publish
- Enhanced Marketplace with contract persistence and integrity verification
- Created comprehensive MCP implementation guide

### Key Files Added/Modified
- `docs/contracts/core/{auth,system}.toon` - Contract definitions
- `orchestrator/src/services/toon-parser.ts` - Contract parsing
- `orchestrator/src/middleware/mcp-validation.ts` - MCP validation middleware
- `microservices/login-service-dotnet/Contracts/MCPEvents.cs` - Event records
- `microservices/login-service-dotnet/Validation/MCPValidator.cs` - Validation logic
- `cli/src/utils/toon-validator.ts` - CLI contract validation
- `marketplace/backend-dotnet/Models/MCPContractModels.cs` - Contract models
- `marketplace/backend-dotnet/Services/ContractService.cs` - Contract service
- `docs/MCP-IMPLEMENTATION-GUIDE.md` - Implementation guide
