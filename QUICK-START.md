# ⚡ QUICK START - Próximos Pasos

## 🔥 TOP 3 PRIORIDADES (Próximas 2 horas)

### 1. Integración Orchestrator
```bash
cd orchestrator/src/

# Editar: index.ts
# ✅ Import TOONParser
# ✅ Instanciar en bootstrap()
# ✅ Parse auth.toon + system.toon
# ✅ Aplicar middleware MCP

npm run dev
# Verifica: "✅ Contratos MCP cargados: 16 eventos"
```

**Archivo**: [orchestrator/src/index.ts](orchestrator/src/index.ts)  
**Línea**: ~50 (en función bootstrap)

---

### 2. Integración LoginService
```bash
cd microservices/login-service-dotnet/

# Editar: Program.cs
# ✅ Inyectar IMCPValidator

# Editar: Events/LoginEventConsumer.cs
# ✅ Recibir MCPValidator en constructor
# ✅ Validar en HandleLoginRequest()

dotnet run
# Verifica: Logs de validación exitosa
```

**Archivos**:
- [Program.cs](microservices/login-service-dotnet/Program.cs) (línea ~65)
- [LoginEventConsumer.cs](microservices/login-service-dotnet/Events/LoginEventConsumer.cs) (línea ~35)

---

### 3. Tests End-to-End
```bash
cd infra/

# ✅ Verificar docker-compose.yml
docker-compose up -d

# ✅ Test validación MCP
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

# Espera: HTTP 200 { status: "valid", contract: "login.request" }
```

---

## 📋 Código a Agregar (Copy-Paste Ready)

### Orchestrator (index.ts)
```typescript
// ===== AGREGAR EN IMPORTS (top) =====
import { TOONParser } from './services/toon-parser.js';
import path from 'path';
import { fileURLToPath } from 'url';

// ===== AGREGAR EN bootstrap() después de "Create Express app" =====
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize TOON Parser
const toonParser = new TOONParser();

try {
    const authContractPath = path.join(__dirname, '../../docs/contracts/core/auth.toon');
    const systemContractPath = path.join(__dirname, '../../docs/contracts/core/system.toon');

    const authContent = await fs.readFile(authContractPath, 'utf-8');
    const systemContent = await fs.readFile(systemContractPath, 'utf-8');

    toonParser.parseContractFile(authContent);
    toonParser.parseContractFile(systemContent);

    const contracts = toonParser.listContracts();
    logger.info(`✅ Contratos MCP cargados: ${contracts.length} eventos`);
    contracts.forEach(c => {
        logger.debug(`   - ${c.name} v${c.version}`);
    });
} catch (err) {
    logger.error('Error al cargar contratos TOON:', err);
    process.exit(1);
}

// ===== AGREGAR EN middleware (después de metricsMiddleware) =====
import { mcpValidationMiddleware, mcpErrorHandler } from './middleware/mcp-validation.js';

app.use(mcpValidationMiddleware(toonParser));

// ===== AGREGAR EN error handling (antes de app.listen) =====
app.use(mcpErrorHandler);
```

**Verificación**:
```bash
npm run dev
# Debe mostrar: "✅ Contratos MCP cargados: 16 eventos"
```

---

### LoginService (Program.cs)
```csharp
// ===== AGREGAR EN IMPORTS =====
using SGAS.LoginService.Validation;
using SGAS.LoginService.Contracts;

// ===== AGREGAR DESPUÉS DE builder.Services.AddScoped<IPasswordService>(); =====
builder.Services.AddScoped<IMCPValidator, MCPValidator>();

// Optional: Registrar versiones soportadas
var supportedVersions = new Dictionary<string, int[]> 
{
    { "login.request", new[] { 1 } },
    { "login.response", new[] { 1 } },
    { "login.failed", new[] { 1 } },
    { "user.registered", new[] { 1 } }
};
builder.Services.AddSingleton(supportedVersions);
```

---

### LoginEventConsumer (Events/LoginEventConsumer.cs)
```csharp
// ===== MODIFICAR CONSTRUCTOR =====
private readonly IMCPValidator _mcpValidator;  // AGREGAR

public LoginEventConsumer(
    IEventBus eventBus,
    IServiceProvider serviceProvider,
    ILogger<LoginEventConsumer> logger,
    IMCPValidator mcpValidator)  // AGREGAR ESTE PARÁMETRO
{
    _eventBus = eventBus;
    _serviceProvider = serviceProvider;
    _logger = logger;
    _mcpValidator = mcpValidator;  // AGREGAR ESTA LÍNEA
}

// ===== MODIFICAR HandleLoginRequest (después de deserializar) =====
var @event = JsonSerializer.Deserialize<LoginRequest>(messageBody);

// 1. VALIDACIÓN PROTOCOLO MCP
var protocolResult = _mcpValidator.ValidateEvent(@event);
if (!protocolResult.IsValid)
{
    _logger.LogError("MCP protocol error: {Error}", protocolResult.Message);
    // Nack a dead letter queue
    _eventBus.Nack(deliveryTag);
    return;
}

// 2. VALIDACIÓN VERSIÓN
var versionResult = _mcpValidator.ValidateEventVersion("login.request", 1, @event);
if (!versionResult.IsValid)
{
    _logger.LogError("Incompatible event version: {Error}", versionResult.Message);
    _eventBus.Nack(deliveryTag);
    return;
}

// 3. LÓGICA NEGOCIO (existente, no cambiar)
var payload = @event.Payload;
// ... resto del código existente
```

---

## 📊 Archivos Ya Listos (Solo Importar)

| Archivo | Ubicación | Uso |
|---------|-----------|-----|
| **TOONParser** | `orchestrator/src/services/toon-parser.ts` | Parse TOON, validar MCP |
| **MCP Middleware** | `orchestrator/src/middleware/mcp-validation.ts` | Express middleware |
| **MCPValidator** | `microservices/login-service-dotnet/Validation/MCPValidator.cs` | Validar eventos |
| **MCPEvents** | `microservices/login-service-dotnet/Contracts/MCPEvents.cs` | Records tipados |
| **auth.toon** | `docs/contracts/core/auth.toon` | Definiciones de eventos |
| **system.toon** | `docs/contracts/core/system.toon` | Eventos de sistema |

**Todos listos para usar. No requieren cambios.**

---

## ✅ Checklist de Verificación

### Después de Integración Orchestrator
```
□ npm run dev muestra "✅ Contratos MCP cargados: 16 eventos"
□ GET http://localhost:3000/health retorna 200
□ POST /api/events/validate con MCP válido retorna 200
□ POST /api/events/validate sin correlation_id retorna 400
```

### Después de Integración LoginService
```
□ dotnet run no tiene errores de compilación
□ Logs muestran "MCPValidator inyectado"
□ Al recibir evento: muestra validación de protocolo
□ Al recibir evento sin correlation_id: rechaza y loguea error
```

### Después de Tests E2E
```
□ docker-compose up -d está healthy
□ Orchestrator y LoginService se comunican
□ Validación cascada funciona completa
```

---

## 🐛 Debugging

### Si TOONParser no carga contratos:
```bash
# 1. Verificar archivos existen
ls -la docs/contracts/core/
# Debe mostrar: auth.toon, system.toon

# 2. Verificar parsing
node -e "import('./orchestrator/src/services/toon-parser.ts').then(m => {
  const p = new m.TOONParser();
  p.parseContractFile(fs.readFileSync('docs/contracts/core/auth.toon', 'utf-8'));
  console.log(p.listContracts());
})"
```

### Si MCPValidator no se inyecta:
```bash
# 1. Verificar clase existe
find microservices/ -name MCPValidator.cs

# 2. Verificar import en Program.cs
grep -n "using.*MCPValidator" microservices/login-service-dotnet/Program.cs

# 3. Compilar y verificar errores
dotnet build microservices/login-service-dotnet/
```

### Si validación MCP falla:
```bash
# 1. Ver logs del Orchestrator
docker logs orchestrator

# 2. Verificar estructura del mensaje
echo '{ payload con todos los campos MCP }' | jq .

# 3. Comparar con definición en auth.toon
cat docs/contracts/core/auth.toon | grep -A20 "login.request"
```

---

## 📞 Referencia Rápida

**MCP Headers OBLIGATORIOS**:
```json
{
  "correlation_id": "uuid",        // REQUERIDO
  "issued_at": "ISO-8601 datetime",// REQUERIDO
  "actor": {                        // REQUERIDO
    "id": "uuid",                   // REQUERIDO
    "type": "user|service|system"   // REQUERIDO
  },
  "payload": { /* contract-specific */ }  // REQUERIDO (no vacío)
}
```

**Contract Naming**:
```
domain.action vN
Ej: login.request v1, user.registered v1
```

**Archivos de Referencia**:
- MCP Structure: `docs/contracts/core/auth.toon`
- Parser Code: `orchestrator/src/services/toon-parser.ts`
- Validator Code: `microservices/login-service-dotnet/Validation/MCPValidator.cs`
- Patterns: `docs/MCP-IMPLEMENTATION-GUIDE.md`
- AI Guidance: `.github/copilot-instructions.md`

---

## 🎯 Success Criteria

✅ **DONE** cuando:
1. Orchestrator carga 16 contratos sin errores
2. LoginService inyecta MCPValidator sin errores
3. LoginEventConsumer valida eventos con cascada completa
4. E2E test validación MCP pass
5. Logs muestran validaciones de protocolo y versión

---

**Tiempo estimado**: 1-2 horas  
**Complejidad**: 🟡 Media (copy-paste + verificación)  
**Riesgo**: 🟢 Bajo (cambios localizados, bien documentado)

---

**¿Preguntas?** Ver `PENDIENTES-INTEGRACION.md` para detalles completos.
