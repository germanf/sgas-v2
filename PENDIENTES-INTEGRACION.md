# 📋 Pendientes de Integración - Protocolo MCP v1.0.0

**Estado**: Implementación completada ✅ | Integración en progreso 🔄

**Commits realizados**:
- `5147ffa` - feat: implement MCP protocol v1.0.0 with TOON contracts (14 files, 3279 insertions)
- `653245e` - docs: add comprehensive MCP changes summary and documentation (334 insertions)

---

## 📊 Resumen de Tareas

| Estado | Categoría | Tareas | Prioridad |
|--------|-----------|--------|-----------|
| ✅ Completo | Contratos TOON | 2/2 | Alta |
| ✅ Completo | Parser MCP (Orchestrator) | 2/2 | Alta |
| ✅ Completo | Validador MCP (LoginService) | 2/2 | Alta |
| ✅ Completo | Validador CLI (TOON) | 1/1 | Media |
| ✅ Completo | Modelos Marketplace | 2/2 | Alta |
| 🔄 Pendiente | Integración en Orchestrator | 3 | **CRÍTICA** |
| 🔄 Pendiente | Integración en LoginService | 3 | **CRÍTICA** |
| 🔄 Pendiente | CLI Publish Integration | 2 | Media |
| 🔄 Pendiente | Marketplace Backend | 2 | Media |
| 🔄 Pendiente | Testing & QA | 5 | Media |

---

## 🎯 FASE 1: INTEGRACIÓN ORQUESTADOR (CRÍTICA)

### 📌 T1.1: Cargar Contratos en Startup del Orchestrator
**Archivo**: [orchestrator/src/index.ts](orchestrator/src/index.ts)

**Qué falta**:
```typescript
// Agregar import
import { TOONParser } from './services/toon-parser.js';

// En función bootstrap(), después de crear app:
const toonParser = new TOONParser();

// Cargar contratos desde docs/contracts/core/
const authContractPath = path.join(process.cwd(), 'docs/contracts/core/auth.toon');
const systemContractPath = path.join(process.cwd(), 'docs/contracts/core/system.toon');

const authContent = await fs.readFile(authContractPath, 'utf-8');
const systemContent = await fs.readFile(systemContractPath, 'utf-8');

toonParser.parseContractFile(authContent);
toonParser.parseContractFile(systemContent);

logger.info(`✅ Contratos MCP cargados: ${toonParser.listContracts().length} eventos`);
```

**Impacto**: ✅ TOONParser disponible en memoria para validaciones
**Dependencias**: `fs/promises`, `path`

---

### 📌 T1.2: Inyectar TOONParser en Middleware MCP
**Archivo**: [orchestrator/src/index.ts](orchestrator/src/index.ts)

**Qué falta**:
```typescript
// Import middleware
import { mcpValidationMiddleware, mcpErrorHandler } from './middleware/mcp-validation.js';

// Después de middleware básico (cors, auth, etc.)
app.use(mcpValidationMiddleware(toonParser));

// Al final de middleware (antes de error handler)
app.use(mcpErrorHandler);
```

**Impacto**: ✅ Todas las rutas pueden validar mensajes MCP
**Dependencias**: middleware ya existe

---

### 📌 T1.3: Endpoint para Validar Eventos MCP
**Archivo**: [orchestrator/src/routes/events.ts](orchestrator/src/routes/events.ts) (o crear nuevo)

**Qué falta**:
```typescript
router.post('/api/events/validate', (req, res) => {
    const { event_name, event_version, message } = req.body;
    
    const validation = validateMCPMessage(
        message,
        event_name,
        event_version,
        (req as any).toonParser
    );

    if (!validation.valid) {
        return res.status(400).json({
            error: 'INVALID_MCP_MESSAGE',
            contract: event_name,
            details: validation.errors
        });
    }

    res.status(200).json({
        status: 'valid',
        contract: event_name,
        version: event_version
    });
});
```

**Impacto**: ✅ Punto de debugging para validación MCP
**Dependencias**: middleware MCP ya existe

---

## 🎯 FASE 2: INTEGRACIÓN LOGIN SERVICE (CRÍTICA)

### 📌 T2.1: Inyectar IMCPValidator en Program.cs
**Archivo**: [microservices/login-service-dotnet/Program.cs](microservices/login-service-dotnet/Program.cs)

**Qué falta**:
```csharp
// Agregar imports
using SGAS.LoginService.Validation;
using SGAS.LoginService.Contracts;

// Después de builder.Services.AddScoped<IPasswordService>():
builder.Services.AddScoped<IMCPValidator, MCPValidator>();

// Registrar versiones de eventos soportadas (en MCPValidator constructor)
var supportedVersions = new Dictionary<string, int[]> 
{
    { "login.request", new[] { 1 } },
    { "login.response", new[] { 1 } },
    { "login.failed", new[] { 1 } },
    { "user.registered", new[] { 1 } }
};
```

**Impacto**: ✅ MCPValidator disponible para inyectar en consumidores
**Dependencias**: MCPValidator.cs existe, MCPEvents.cs existe

---

### 📌 T2.2: Usar Validador en LoginEventConsumer
**Archivo**: [microservices/login-service-dotnet/Events/LoginEventConsumer.cs](microservices/login-service-dotnet/Events/LoginEventConsumer.cs)

**Qué falta**:
```csharp
// Agregar campo y constructor
private readonly IMCPValidator _mcpValidator;

public LoginEventConsumer(
    IEventBus eventBus,
    IServiceProvider serviceProvider,
    ILogger<LoginEventConsumer> logger,
    IMCPValidator mcpValidator)  // NUEVO
{
    _eventBus = eventBus;
    _serviceProvider = serviceProvider;
    _logger = logger;
    _mcpValidator = mcpValidator;  // NUEVO
}

// En HandleLoginRequest, después de parsear:
var @event = JsonSerializer.Deserialize<LoginRequest>(messageBody);

// 1. VALIDACIÓN PROTOCOLO MCP
var protocolResult = _mcpValidator.ValidateEvent(@event);
if (!protocolResult.IsValid)
{
    _logger.LogError("MCP protocol error: {Error}", protocolResult.Message);
    // Nack con dead letter queue
    channel.BasicNack(ea.DeliveryTag, false, false);
    return;
}

// 2. VALIDACIÓN VERSIÓN
var versionResult = _mcpValidator.ValidateEventVersion("login.request", 1, @event);
if (!versionResult.IsValid)
{
    _logger.LogError("Incompatible version: {Error}", versionResult.Message);
    channel.BasicNack(ea.DeliveryTag, false, false);
    return;
}

// 3. LÓGICA NEGOCIO (existente)
var payload = @event.Payload;
// ... resto del código
```

**Impacto**: ✅ Validación en cascada activa en consumidores
**Dependencias**: MCPValidator.cs, LoginRequest record

---

### 📌 T2.3: Publicar Eventos con Headers MCP
**Archivo**: [microservices/login-service-dotnet/Services/AuthService.cs](microservices/login-service-dotnet/Services/AuthService.cs)

**Qué falta**:
```csharp
// Al publicar login.response:
var @event = new LoginResponse
{
    CorrelationId = correlationId,  // From HTTP header
    IssuedAt = DateTime.UtcNow,
    Actor = new Actor { Id = userId, Type = "service" },
    Payload = new LoginResponsePayload
    {
        Success = true,
        AccessToken = tokens.Access,
        RefreshToken = tokens.Refresh,
        ExpiresAt = tokens.ExpiryTime
    }
};

await _eventBus.PublishAsync("login.response", @event, 1);
_logger.LogInformation(
    "Published: login.response (correlation_id: {Id})",
    @event.CorrelationId
);
```

**Impacto**: ✅ Eventos salientes cumplen protocolo MCP
**Dependencias**: LoginResponse record, IEventBus

---

## 🎯 FASE 3: INTEGRACIÓN CLI (MEDIA)

### 📌 T3.1: Validar Contratos en Comando Publish
**Archivo**: [cli/src/commands/publish.ts](cli/src/commands/publish.ts) (línea ~150)

**Qué falta**:
```typescript
// Agregar import
import { TOONContractValidator } from '../utils/toon-validator.js';

// En task de validación (antes de firma):
{
    title: 'Validar contratos TOON',
    task: async () => {
        const validator = new TOONContractValidator();
        const result = validator.validateAspect(aspectPath);
        
        if (result.hasErrors) {
            throw new Error(
                `Contratos inválidos:\n${formatter.formatValidationResults(result)}`
            );
        }
        
        logger.info(`✅ ${result.contractsFound} contratos validados`);
    }
}

// Este task debe ejecutarse ANTES de:
// - Firma SSH
// - Tar.gz
// - Upload a Marketplace
```

**Impacto**: ✅ Rechazar aspectos con contratos inválidos antes de publicar
**Dependencias**: TOONValidator.ts existe

---

### 📌 T3.2: Mostrar Resultados Validación en CLI Output
**Archivo**: [cli/src/commands/publish.ts](cli/src/commands/publish.ts)

**Qué falta**:
```typescript
// Si validación tiene warnings:
if (result.hasWarnings) {
    logger.warn('\n⚠️ Warnings en contratos:');
    result.warnings.forEach(w => {
        logger.warn(`  - ${w.contract}: ${w.message}`);
    });
}

// Si validación OK:
logger.info('\n✅ Contratos válidos:');
result.contracts.forEach(c => {
    logger.info(`  - ${c.name} v${c.version} (${c.events} eventos)`);
});
```

**Impacto**: ✅ Feedback visual para desarrolladores
**Dependencias**: TOONValidator.ts

---

## 🎯 FASE 4: INTEGRACIÓN MARKETPLACE (MEDIA)

### 📌 T4.1: Crear Migraciones EF Core para MCP
**Archivo**: [marketplace/backend-dotnet](marketplace/backend-dotnet)

**Qué falta**:
```bash
cd marketplace/backend-dotnet

# Crear migration
dotnet ef migrations add AddMCPContracts

# Archivo generado: Migrations/[timestamp]_AddMCPContracts.cs
# Debe crear tablas:
# - toon_contracts (Id, AspectVersionId, ContractName, Version, Definition, DefinitionHash, IsDeprecated)
# - aspect_version_metadata (opcional para campos adicionales)

# Aplicar migration
dotnet ef database update
```

**Impacto**: ✅ Base de datos lista para persistir contratos
**Dependencias**: MCPContractModels.cs existe, MarketplaceDbContext

---

### 📌 T4.2: Registrar Contratos al Publicar Aspecto
**Archivo**: [marketplace/backend-dotnet/Services/AspectService.cs](marketplace/backend-dotnet/Services/AspectService.cs)

**Qué falta**:
```csharp
// Inyectar IContractService
private readonly IContractService _contractService;

// En método PublishAspectAsync():
var contracts = ExtractContractsFromAspect(aspectPackage);

// Registrar contratos en BD
await _contractService.RegisterContractsAsync(aspectVersion.Id, contracts);

// Publicar evento aspect.published CON info de contratos
var publishedEvent = new AspectPublishedEvent
{
    CorrelationId = Guid.NewGuid(),
    IssuedAt = DateTime.UtcNow,
    Actor = new Actor { Id = userId, Type = "user" },
    Payload = new AspectPublishedPayload
    {
        AspectName = aspect.Name,
        Version = aspect.Version,
        Contracts = contracts.Select(c => new ContractInfo
        {
            Name = c.ContractName,
            Version = c.Version,
            Type = c.Type,
            Hash = c.DefinitionHash
        }).ToList()
    }
};

await _eventBus.PublishAsync("aspect.published", publishedEvent);
```

**Impacto**: ✅ Contratos persistidos y públicos
**Dependencias**: ContractService.cs existe, AspectPublishedEvent record

---

## 🎯 FASE 5: TESTING & QA (MEDIA)

### 📌 T5.1: Tests Unitarios - TOONParser
**Archivo**: `orchestrator/src/services/__tests__/toon-parser.test.ts` (CREAR)

**Qué falta**:
```typescript
describe('TOONParser', () => {
    it('should parse valid TOON contract', () => {
        const content = `event login.request v1 { ... }`;
        const parser = new TOONParser();
        parser.parseContractFile(content);
        expect(parser.getContract('login.request', 1)).toBeDefined();
    });

    it('should validate MCP with valid headers', () => {
        const message = {
            correlation_id: '123',
            issued_at: new Date(),
            actor: { id: '1', type: 'user' },
            payload: {}
        };
        const result = parser.validateMessage(message, 'login.request', '1');
        expect(result.valid).toBe(true);
    });

    it('should reject MCP without correlation_id', () => {
        const message = {
            issued_at: new Date(),
            actor: { id: '1', type: 'user' },
            payload: {}
        };
        const result = parser.validateMessage(message, 'login.request', '1');
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('correlation_id required');
    });
});
```

**Impacto**: ✅ Parser validado y confiable
**Dependencias**: vitest (ya existe)

---

### 📌 T5.2: Tests Unitarios - MCPValidator (.NET)
**Archivo**: `microservices/login-service-dotnet/Validation/__tests__/MCPValidatorTests.cs` (CREAR)

**Qué falta**:
```csharp
[Collection("MCP Validator")]
public class MCPValidatorTests
{
    private readonly MCPValidator _validator = new();

    [Fact]
    public void ValidateEvent_WithValidMCP_ReturnsSuccess()
    {
        var @event = new LoginRequest
        {
            CorrelationId = Guid.NewGuid(),
            IssuedAt = DateTime.UtcNow,
            Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
            Payload = new LoginRequestPayload { Email = "test@test.com", PasswordHash = "hash" }
        };

        var result = _validator.ValidateEvent(@event);
        Assert.True(result.IsValid);
    }

    [Fact]
    public void ValidateEvent_WithoutCorrelationId_ReturnsFail()
    {
        var result = _validator.ValidateEvent(new LoginRequest { /* sin CorrelationId */ });
        Assert.False(result.IsValid);
        Assert.Contains("correlation_id", result.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ValidateEventVersion_WithCompatibleVersion_ReturnsSuccess()
    {
        var @event = new LoginRequest { /* ... */ };
        var result = _validator.ValidateEventVersion("login.request", 1, @event);
        Assert.True(result.IsValid);
    }

    [Fact]
    public void ValidateEventVersion_WithIncompatibleVersion_ReturnsFail()
    {
        var @event = new LoginRequest { /* ... */ };
        var result = _validator.ValidateEventVersion("login.request", 99, @event);
        Assert.False(result.IsValid);
    }
}
```

**Impacto**: ✅ Validador testeado en todos los casos
**Dependencias**: xUnit (ya existe)

---

### 📌 T5.3: Integración End-to-End (docker-compose)
**Archivo**: `infra/docker-compose.yml` (YA EXISTE)

**Qué falta**:
```bash
# 1. Verificar que todos los servicios están en docker-compose.yml:
docker-compose up -d

# 2. Test de validación MCP en Orchestrator:
curl -X POST http://localhost:3000/api/events/validate \
  -H "Content-Type: application/json" \
  -d '{
    "event_name": "login.request",
    "event_version": "1",
    "message": {
      "correlation_id": "123e4567-e89b-12d3-a456-426614174000",
      "issued_at": "2024-12-22T10:00:00Z",
      "actor": { "id": "user-1", "type": "user" },
      "payload": { "email": "test@test.com", "password": "hash" }
    }
  }'

# 3. Test de evento sin correlation_id (debe fallar):
curl -X POST http://localhost:3000/api/events/validate \
  -H "Content-Type: application/json" \
  -d '{
    "event_name": "login.request",
    "event_version": "1",
    "message": {
      "issued_at": "2024-12-22T10:00:00Z",
      "actor": { "id": "user-1", "type": "user" },
      "payload": {}
    }
  }'
# Debe retornar 400 con error MCP_PROTOCOL_ERROR
```

**Impacto**: ✅ Sistema end-to-end validando MCP
**Dependencias**: Todo de fases anteriores integrado

---

### 📌 T5.4: Test de CLI - Validar Contratos
**Archivo**: `cli/src/commands/__tests__/publish.test.ts` (AMPLIAR)

**Qué falta**:
```typescript
describe('publish command', () => {
    it('should reject aspect with invalid TOON contracts', async () => {
        // Crear aspecto con contrato TOON mal formado
        const invalidAspect = {
            sgas: {
                name: 'test-aspect',
                contracts: {
                    'invalid event without version': { }  // Inválido
                }
            }
        };

        expect(() => {
            new TOONContractValidator().validateAspect(tempPath);
        }).toThrow(/contract.*invalid/i);
    });

    it('should accept aspect with valid TOON contracts', async () => {
        // Crear aspecto con contrato TOON válido
        const validAspect = {
            contracts: {
                'test.event v1': {
                    correlation_id: 'uuid',
                    issued_at: 'timestamp',
                    actor: { id: 'uuid', type: 'user|service' },
                    payload: { field: 'type' }
                }
            }
        };

        const result = new TOONContractValidator().validateAspect(tempPath);
        expect(result.hasErrors).toBe(false);
        expect(result.contractsFound).toBe(1);
    });
});
```

**Impacto**: ✅ CLI testeado con escenarios reales
**Dependencias**: vitest

---

## 📈 Roadmap de Ejecución

```
SEMANA 1 (CRÍTICO):
├─ Lunes: T1.1 + T1.2 + T1.3 (Orchestrator live)
├─ Martes: T2.1 + T2.2 + T2.3 (LoginService live)
├─ Miércoles: T5.1 + T5.3 (Tests E2E)
└─ Jueves: T5.2 (Tests .NET)

SEMANA 2 (MEDIO):
├─ Lunes: T3.1 + T3.2 (CLI)
├─ Martes: T4.1 + T4.2 (Marketplace)
├─ Miércoles: T5.4 (Tests CLI)
└─ Jueves: Validación completa + Bugfixes

SEMANA 3 (OPTIMIZACIÓN):
├─ Performance testing
├─ Security audit
├─ Documentation
└─ Release prep
```

---

## 🚨 Dependencias Críticas

```mermaid
graph TD
    T1.1[T1.1: Load Contracts]
    T1.2[T1.2: Middleware MCP]
    T1.3[T1.3: Validate Endpoint]
    
    T2.1[T2.1: DI MCPValidator]
    T2.2[T2.2: Use in Consumer]
    T2.3[T2.3: Publish Events]
    
    T5.1[T5.1: Parser Tests]
    T5.3[T5.3: E2E Tests]
    
    T1.1 --> T1.2
    T1.2 --> T1.3
    T1.2 --> T5.1
    T1.3 --> T5.3
    
    T2.1 --> T2.2
    T2.2 --> T2.3
    T2.1 --> T5.3
    
    T3.1[T3.1: CLI Validate]
    T4.1[T4.1: DB Migrations]
    T4.2[T4.2: Register Contracts]
    
    T1.3 -.-> T3.1
    T4.1 --> T4.2
    T4.2 --> T5.3
```

---

## ✅ Checklist Verificación

### Orchestrator
- [ ] TOONParser instanciado en bootstrap
- [ ] Contratos cargados desde `/docs/contracts/core/`
- [ ] Middleware MCP aplicado globalmente
- [ ] Endpoint `/api/events/validate` funcional
- [ ] Logs muestran "Contratos MCP cargados: X eventos"

### LoginService
- [ ] IMCPValidator inyectado en Program.cs
- [ ] LoginEventConsumer recibe MCPValidator en constructor
- [ ] Validación protocolo activa en HandleLoginRequest
- [ ] Eventos salientes incluyen MCP headers
- [ ] Logs muestran validaciones exitosas

### CLI
- [ ] `sgas publish` valida contratos TOON
- [ ] Rechaza con error si contratos inválidos
- [ ] Muestra lista de contratos validados
- [ ] Test E2E: publish con aspecto válido → success
- [ ] Test E2E: publish con contratos inválidos → error

### Marketplace
- [ ] Migrations creadas para MCPContractModels
- [ ] TablasTOON_CONTRACT + ASPECT_VERSION_METADATA creadas
- [ ] AspectService registra contratos al publicar
- [ ] EventBus publica aspect.published con contract info
- [ ] ContractService: RegisterAsync funciona

### Testing
- [ ] ✅ TOONParser: válido + inválido + sin correlation_id
- [ ] ✅ MCPValidator: válido + falta actor + versión incompatible
- [ ] ✅ E2E: validación cascada completa
- [ ] ✅ CLI: aspecto válido acepta, inválido rechaza
- [ ] ✅ Cobertura > 80%

---

## 📞 Puntos de Contacto

| Componente | Responsable | File |
|-----------|------------|------|
| TOONParser | Node.js | `orchestrator/src/services/toon-parser.ts` ✅ |
| MCP Middleware | Node.js | `orchestrator/src/middleware/mcp-validation.ts` ✅ |
| MCPValidator | .NET | `microservices/login-service-dotnet/Validation/MCPValidator.cs` ✅ |
| MCPEvents | .NET | `microservices/login-service-dotnet/Contracts/MCPEvents.cs` ✅ |
| TOON Contracts | Docs | `docs/contracts/core/{auth,system}.toon` ✅ |
| ContractService | .NET | `marketplace/backend-dotnet/Services/ContractService.cs` ✅ |
| CLI Validator | Node.js | `cli/src/utils/toon-validator.ts` ✅ |

---

**Última actualización**: 22/12/2024  
**Rama**: `feature/feat-mcp-toon-format`  
**Estado General**: 🟡 En Integración (14 archivos creados, 5 pendientes de integración)
