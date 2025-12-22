# Principios de Arquitectura SGAS

## Principio Rector

> **SGAS es un sistema de composición. La plataforma orquesta, los aspectos ejecutan. El dominio vive en los aspectos, no en el core.**

Este documento explica las decisiones arquitectónicas fundamentales de SGAS.

---

## 1. Separación Node.js vs .NET

### Por qué Node.js para el Orchestrator

| Ventaja | Explicación |
|---------|-------------|
| **Event Loop** | Ideal para I/O no bloqueante y miles de conexiones concurrentes |
| **WebSockets** | Socket.IO proporciona una abstracción robusta con fallbacks |
| **Ecosystem** | NPM tiene las mejores herramientas para BFFs y gateways |
| **JSON native** | Manejo natural de JSON sin serialización |
| **Hot reload** | Desarrollo ágil |

### Por qué .NET para los MBEs

| Ventaja | Explicación |
|---------|-------------|
| **Tipado fuerte** | Seguridad en tiempo de compilación para lógica crítica |
| **Performance** | ASP.NET Core es uno de los frameworks más rápidos |
| **Entity Framework** | ORM maduro con migraciones robustas |
| **Transacciones** | Mejor soporte para operaciones ACID |
| **Threading** | Workers y jobs background robustos |

### División de Responsabilidades

```
┌──────────────────────────────────────────────────────────────┐
│                        NODE.JS                               │
│                                                              │
│  ✅ Permitido:                    ❌ Prohibido:             │
│  - HTTP routing                   - Validación de negocio    │
│  - WebSocket/SSE                  - Cálculos críticos        │
│  - Event dispatch                 - Transacciones complejas  │
│  - Rate limiting                  - Procesamiento pesado     │
│  - Auth proxy                     - Reglas de dominio        │
│  - Request/Response transform     - Persistencia directa     │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                         .NET                                 │
│                                                              │
│  ✅ Permitido:                    ❌ Prohibido:             │
│  - Lógica de negocio              - HTTP gateway             │
│  - Validación de dominio          - WebSocket servidor       │
│  - Transacciones DB               - Routing frontend         │
│  - Event consumers                - Auth primario            │
│  - Workers background                                        │
│  - Cálculos complejos                                        │
└──────────────────────────────────────────────────────────────┘
```

---

## 2. El Dominio Vive en los Aspectos

### Qué es "dominio"

El dominio incluye:
- Reglas de negocio
- Validaciones
- Cálculos
- Estado de la aplicación
- Flujos transaccionales

### Dónde vive

| Componente | ¿Tiene dominio? | Ejemplo |
|------------|-----------------|---------|
| Orchestrator | ❌ NO | Solo rutea y propaga |
| Login Service | ✅ SÍ | Validar credenciales, emitir tokens |
| Profile Service | ✅ SÍ | CRUD de perfiles con validación |
| Login UI | ❌ NO | Solo presenta y envía datos |

### Por qué esta separación

1. **Independencia**: Cada aspecto puede evolucionar sin afectar otros
2. **Testing**: La lógica está aislada y es fácil de probar
3. **Escalabilidad**: Cada MBE escala independientemente
4. **Reemplazo**: Un aspecto puede reemplazarse sin tocar el core

---

## 3. Node.js como Gateway

### El Orchestrator NO decide

El Orchestrator:
- ✅ Recibe requests
- ✅ Publica eventos
- ✅ Redirige a MBEs
- ✅ Mantiene conexiones WebSocket
- ❌ NO toma decisiones de negocio
- ❌ NO valida datos de dominio
- ❌ NO procesa transacciones

### Ejemplo: Login

```javascript
// ❌ INCORRECTO - Lógica en Node.js
app.post('/login', async (req, res) => {
  const user = await db.findUser(req.body.username);
  if (!user || !bcrypt.compare(req.body.password, user.hash)) {
    return res.status(401).json({ error: 'Invalid' });
  }
  const token = jwt.sign({ id: user.id }, secret);
  res.json({ token });
});

// ✅ CORRECTO - Solo enrutamiento
app.post('/login', async (req, res) => {
  const event = await eventBus.publish('login.request', req.body);
  res.status(202).json({ 
    message: 'Processing',
    correlationId: event.correlationId 
  });
});
```

---

## 4. Comunicación por Eventos

### Por qué eventos

1. **Desacoplamiento**: Emisor y receptor no se conocen
2. **Escalabilidad**: Múltiples consumers paralelos
3. **Resiliencia**: Mensajes persisten si un servicio falla
4. **Auditoría**: Historial completo de interacciones

### Patrón de eventos SGAS

```
┌────────────────────┐
│  Event Structure   │
├────────────────────┤
│ id: string         │  ← UUID único
│ type: string       │  ← "login.request"
│ source: string     │  ← "orchestrator"
│ timestamp: string  │  ← ISO 8601
│ correlationId: str │  ← Para tracing
│ payload: object    │  ← Datos del evento
│ metadata: object   │  ← Info adicional
└────────────────────┘
```

### Convención de nombres

```
{aspecto}.{acción}

Ejemplos:
- login.request
- login.response
- login.failed
- profile.created
- profile.updated
- notification.send
- email.sent
```

---

## 5. Flujos de Ejemplo

### Login Flow

1. **MFE** → POST `/api/proxy/login` → **Orchestrator**
2. **Orchestrator** → publish `login.request` → **RabbitMQ**
3. **RabbitMQ** → consume → **Login MBE (.NET)**
4. **Login MBE** → Validar credenciales (LÓGICA)
5. **Login MBE** → publish `login.response` → **RabbitMQ**
6. **RabbitMQ** → consume → **Orchestrator**
7. **Orchestrator** → WebSocket event → **MFE**

### Notification Flow

1. **Profile MBE** → publish `profile.updated` → **RabbitMQ**
2. **Notifications MBE** → consume → Crear notificación
3. **Notifications MBE** → publish `notification.created` → **RabbitMQ**
4. **Orchestrator** → consume → WebSocket push → **MFE**

### Publish Aspect Flow

1. **Developer** → `sgas publish --sign` → **CLI**
2. **CLI** → Sign with SSH key
3. **CLI** → POST `/api/aspects/publish` → **Marketplace API**
4. **Marketplace** → Verify signature
5. **Marketplace** → Store in MinIO
6. **Marketplace** → publish `aspect.published` → **RabbitMQ**

---

## 6. Reglas Inmutables

### Para el Orchestrator

1. ❌ NUNCA contener `if` de lógica de negocio
2. ❌ NUNCA acceder directamente a base de datos
3. ❌ NUNCA validar datos más allá de formato
4. ✅ SIEMPRE delegar a eventos o MBEs

### Para los MBEs

1. ✅ SIEMPRE contener la lógica de dominio
2. ✅ SIEMPRE responder mediante eventos
3. ❌ NUNCA conocer otros MBEs directamente
4. ❌ NUNCA exponer WebSockets (solo HTTP)

### Para los MFEs

1. ✅ SIEMPRE comunicarse con el Orchestrator
2. ❌ NUNCA llamar directamente a MBEs
3. ✅ SIEMPRE escuchar eventos vía WebSocket
4. ❌ NUNCA contener lógica de negocio

---

## Conclusión

SGAS implementa una arquitectura donde:

- **Node.js** es el gateway inteligente pero sin lógica
- **.NET** contiene toda la inteligencia de negocio
- **Eventos** conectan todo de forma desacoplada
- **Aspectos** son unidades autónomas y reemplazables

Esta separación permite:
- Escalar cada parte independientemente
- Reemplazar tecnologías sin afectar otras
- Mantener el código organizado y testeable
- Evolucionar la plataforma de forma segura
