# 🎯 LISTADO DE PENDIENTES - REVISIÓN COMPLETA

**Fecha**: 22 de Diciembre, 2024  
**Versión**: MCP Protocol v1.0.0  
**Estado**: ✅ Código Completo | ⏳ Integración Pendiente

---

## 📋 PENDIENTES CATEGORIZADOS

### 🔴 CRÍTICA - Próximas 2 Horas

| # | Tarea | Archivo | Tiempo | Estado |
|---|-------|---------|--------|--------|
| **T1** | Cargar contratos TOON en Orchestrator startup | `orchestrator/src/index.ts` | 30 min | ⏳ |
| **T2** | Aplicar middleware MCP en Express pipeline | `orchestrator/src/index.ts` | 15 min | ⏳ |
| **T3** | Inyectar IMCPValidator en LoginService DI | `microservices/login-service-dotnet/Program.cs` | 20 min | ⏳ |
| **T4** | Usar validador en LoginEventConsumer | `microservices/login-service-dotnet/Events/LoginEventConsumer.cs` | 15 min | ⏳ |
| **T5** | Verificar E2E: validación cascada completa | `docker-compose up` | 20 min | ⏳ |

**Subtotal Crítica**: 1.5 horas  
**Impacto**: Sistema MCP funcional end-to-end

---

### 🟡 IMPORTANTE - Próximas 24 Horas

| # | Tarea | Archivo | Tiempo | Estado |
|---|-------|---------|--------|--------|
| **T6** | Validar contratos TOON antes de publish | `cli/src/commands/publish.ts` | 20 min | ⏳ |
| **T7** | Mostrar resultados validación en CLI | `cli/src/commands/publish.ts` | 15 min | ⏳ |
| **T8** | Crear EF Core migrations para MCP | `marketplace/backend-dotnet/` | 30 min | ⏳ |
| **T9** | Registrar contratos al publicar aspecto | `marketplace/backend-dotnet/Services/AspectService.cs` | 25 min | ⏳ |
| **T10** | Tests unitarios: TOONParser | `orchestrator/src/services/__tests__/` | 30 min | ⏳ |
| **T11** | Tests unitarios: MCPValidator | `microservices/login-service-dotnet/Validation/__tests__/` | 30 min | ⏳ |

**Subtotal Importante**: 2.5 horas  
**Impacto**: Sistema robusto con validación testeable

---

### 🟢 NICE-TO-HAVE - Semana 2+

| # | Tarea | Archivo | Tiempo | Estado |
|---|-------|---------|--------|--------|
| **T12** | Tests CLI: aspectos válido/inválido | `cli/src/commands/__tests__/` | 20 min | ⏳ |
| **T13** | Performance tuning: cache de contratos | `orchestrator/src/services/` | 40 min | ⏳ |
| **T14** | Observability: métricas MCP validation | `orchestrator/src/middleware/` | 30 min | ⏳ |
| **T15** | Multi-version support: v1 + v2 simultáneamente | `docs/contracts/` | 60 min | ⏳ |

**Subtotal Nice-to-Have**: 2.5 horas  
**Impacto**: Optimización y features avanzadas

---

## 🔗 DEPENDENCIAS Y ORDEN DE EJECUCIÓN

```
START: T1 + T2 + T3 + T4
        ↓
      CHECK: T5 (E2E pass)
        ↓
      PARALLEL:
      ├─ T6 + T7 (CLI)
      ├─ T8 + T9 (Marketplace)
      └─ T10 + T11 (Tests)
        ↓
      FINAL: T12-T15 (Polish)
```

**Camino Crítico**: T1 → T2 → T3 → T4 → T5 = 1.5 horas  
**No hay bloqueos después de T5**

---

## 📝 TAREAS DETALLADAS

### T1: Cargar Contratos TOON en Orchestrator

**Ubicación**: [orchestrator/src/index.ts](orchestrator/src/index.ts) línea ~50

**Qué Agregar**:
```typescript
import { TOONParser } from './services/toon-parser.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toonParser = new TOONParser();

// En bootstrap(), después de "Create Express app":
const authContent = await fs.readFile(
  path.join(__dirname, '../../docs/contracts/core/auth.toon'),
  'utf-8'
);
const systemContent = await fs.readFile(
  path.join(__dirname, '../../docs/contracts/core/system.toon'),
  'utf-8'
);

toonParser.parseContractFile(authContent);
toonParser.parseContractFile(systemContent);

logger.info(`✅ Contratos MCP cargados: ${toonParser.listContracts().length} eventos`);
```

**Verificación**:
```bash
npm run dev
# Debe mostrar: "✅ Contratos MCP cargados: 16 eventos"
```

---

### T2: Aplicar Middleware MCP

**Ubicación**: [orchestrator/src/index.ts](orchestrator/src/index.ts) línea ~90

**Qué Agregar**:
```typescript
import { mcpValidationMiddleware, mcpErrorHandler } from './middleware/mcp-validation.js';

// Después de metricsMiddleware:
app.use(mcpValidationMiddleware(toonParser));

// Antes de app.listen():
app.use(mcpErrorHandler);
```

**Verificación**:
```bash
curl -X POST http://localhost:3000/api/events/validate \
  -H "Content-Type: application/json" \
  -d '{"event_name":"login.request","event_version":"1","message":{"correlation_id":"uuid","issued_at":"2024-12-22T10:00:00Z","actor":{"id":"1","type":"user"},"payload":{}}}'
# Debe retornar HTTP 200
```

---

### T3: Inyectar MCPValidator en DI

**Ubicación**: [microservices/login-service-dotnet/Program.cs](microservices/login-service-dotnet/Program.cs) línea ~65

**Qué Agregar**:
```csharp
using SGAS.LoginService.Validation;
using SGAS.LoginService.Contracts;

// Después de builder.Services.AddScoped<IPasswordService>():
builder.Services.AddScoped<IMCPValidator, MCPValidator>();
```

**Verificación**:
```bash
dotnet build microservices/login-service-dotnet/
# Debe compilar sin errores
```

---

### T4: Usar Validador en Consumidor

**Ubicación**: [microservices/login-service-dotnet/Events/LoginEventConsumer.cs](microservices/login-service-dotnet/Events/LoginEventConsumer.cs) línea ~35

**Qué Cambiar**:
```csharp
// En constructor: agregar parámetro
private readonly IMCPValidator _mcpValidator;

public LoginEventConsumer(
    IEventBus eventBus,
    IServiceProvider serviceProvider,
    ILogger<LoginEventConsumer> logger,
    IMCPValidator mcpValidator)  // AGREGAR
{
    _eventBus = eventBus;
    _serviceProvider = serviceProvider;
    _logger = logger;
    _mcpValidator = mcpValidator;  // AGREGAR
}

// En HandleLoginRequest, después de deserializar:
var @event = JsonSerializer.Deserialize<LoginRequest>(messageBody);

// 1. VALIDACIÓN PROTOCOLO
var protocolResult = _mcpValidator.ValidateEvent(@event);
if (!protocolResult.IsValid)
{
    _logger.LogError("MCP protocol error: {Error}", protocolResult.Message);
    _eventBus.Nack(deliveryTag);
    return;
}

// 2. VALIDACIÓN VERSIÓN
var versionResult = _mcpValidator.ValidateEventVersion("login.request", 1, @event);
if (!versionResult.IsValid)
{
    _logger.LogError("Incompatible version: {Error}", versionResult.Message);
    _eventBus.Nack(deliveryTag);
    return;
}

// 3. LÓGICA (existente, sin cambios)
var payload = @event.Payload;
// ... resto
```

**Verificación**:
```bash
dotnet run
# Logs deben mostrar validaciones sin errores
```

---

### T5: E2E Tests

**Ubicación**: Terminal

**Verificación Completa**:
```bash
# 1. Start infrastructure
docker-compose up -d

# 2. Start Orchestrator
cd orchestrator && npm run dev &

# 3. Start LoginService
cd microservices/login-service-dotnet && dotnet run &

# 4. Test valid MCP message
curl -X POST http://localhost:3000/api/events/validate \
  -H "Content-Type: application/json" \
  -d '{
    "event_name": "login.request",
    "event_version": "1",
    "message": {
      "correlation_id": "550e8400-e29b-41d4-a716-446655440000",
      "issued_at": "2024-12-22T10:00:00Z",
      "actor": { "id": "user-1", "type": "user" },
      "payload": { "email": "test@test.com", "password": "hash" }
    }
  }'
# Espera: HTTP 200

# 5. Test invalid (missing correlation_id)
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
# Espera: HTTP 400 MCP_PROTOCOL_ERROR

# 6. Check logs
docker logs orchestrator | grep "Validación"
docker logs login-service | grep "Protocol"

# SUCCESS: Si todo pasa
```

---

## 📊 RESUMEN POR TECNOLOGÍA

### Node.js (TypeScript)
```
✅ Código: TOONParser.ts (200 LOC), mcp-validation.ts (120 LOC)
⏳ Integración T1-T2: 45 min

Archivos a editar:
- orchestrator/src/index.ts (imports + parser init + middleware)
```

### .NET (C#)
```
✅ Código: MCPValidator.cs (220 LOC), MCPEvents.cs (250 LOC)
⏳ Integración T3-T4: 35 min

Archivos a editar:
- Program.cs (DI)
- LoginEventConsumer.cs (validación)
```

### CLI (Node.js)
```
✅ Código: toon-validator.ts (300 LOC)
⏳ Integración T6-T7: 35 min

Archivos a editar:
- cli/src/commands/publish.ts
```

### Marketplace (.NET)
```
✅ Código: ContractService.cs (280 LOC), MCPContractModels.cs (250 LOC)
⏳ Integración T8-T9: 55 min

Archivos a editar:
- Program.cs (DI)
- AspectService.cs (wiring)
```

---

## 📚 REFERENCIAS RÁPIDAS

| Pregunta | Respuesta |
|----------|-----------|
| ¿Dónde está el código? | Todos los archivos están en sus ubicaciones finales |
| ¿Necesito compilar? | No, todo está listo. Solo integración (imports + wiring) |
| ¿Cuánto tiempo? | Crítica: 1.5h, Completa: 6h, Con QA: 1-2 weeks |
| ¿Qué leer primero? | QUICK-START.md (desarrolladores) o INDICE.md (todos) |
| ¿Cuál es el riesgo? | Bajo (cambios aislados, bien documentado) |
| ¿Puedo hacer en paralelo? | Sí, Node.js + .NET se pueden hacer simultáneamente |
| ¿Qué si falla? | Git permite rollback, cambios son localizados |

---

## ✅ CHECKLIST ANTES DE EMPEZAR

- [ ] Leí QUICK-START.md
- [ ] Verificé que archivos de código existen
- [ ] Git branch es `feature/feat-mcp-toon-format`
- [ ] docker-compose.yml existe y funciona
- [ ] Node.js v18+ instalado
- [ ] .NET 8 SDK instalado
- [ ] PostgreSQL corriendo
- [ ] Entiendo validación cascada (3 capas)
- [ ] Tengo copias de los snippets de código

✅ Si todo = Listo para integrar

---

## 🚀 EJECUCIÓN RECOMENDADA

**Día 1, Mañana (1 hora)**:
1. T1 - Cargar contratos (30 min)
2. T2 - Middleware MCP (15 min)
3. Verificación: npm run dev (15 min)

**Día 1, Tarde (1 hora)**:
1. T3 - Inyectar MCPValidator (20 min)
2. T4 - Usar en consumidor (15 min)
3. T5 - E2E tests (25 min)

**Día 2 (2.5 horas)**:
1. T6-T7 - CLI (35 min)
2. T8-T9 - Marketplace (55 min)
3. T10-T11 - Unit tests (60 min)

**Semana 2 (Polish)**:
1. T12-T15 - Performance + features

---

**Documentación Relacionada**:
- [QUICK-START.md](QUICK-START.md) - Copy-paste ready code
- [PENDIENTES-INTEGRACION.md](PENDIENTES-INTEGRACION.md) - Detalles completos
- [ESTADO-ACTUAL.md](ESTADO-ACTUAL.md) - Status overview
- [INDICE.md](INDICE.md) - Navigation guide
- [RESUMEN-EJECUTIVO.md](RESUMEN-EJECUTIVO.md) - Vision & timeline

---

**Generado**: 22 de Diciembre, 2024  
**Versión**: MCP Protocol v1.0.0  
**Status**: ✅ Código Listo | ⏳ Integración Iniciada
