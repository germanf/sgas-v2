# SGAS Development Iterations Spec

> Especificación de iteraciones para generación de posts diarios del desarrollo del Sistema Gestor de Aspectos (SGAS). Incorpora el **SGAS Message & Control Protocol (MCP)** basado en **TOON**.

---

## 📋 Metadata del Proyecto

| Campo | Valor |
|-------|-------|
| **Nombre** | Sistema Gestor de Aspectos (SGAS) |
| **Autor** | [@germanf](https://github.com/germanf) |
| **Repositorio** | [github.com/germanf/sgas-v2](https://github.com/germanf/sgas-v2) |
| **Fecha Inicio** | 22 de Diciembre, 2024 |
| **Tecnologías** | Node.js, .NET 8, React, TypeScript, PostgreSQL, RabbitMQ |
| **Protocolo** | **SGAS MCP** definido en **[TOON](https://github.com/toon-format/toon)** |
| **Arquitectura** | Contract-First Event-Driven Architecture |
| **Principio Rector** | "La plataforma orquesta, los aspectos ejecutan. El contrato (TOON) es la ley." |

---

## 📡 SGAS Message & Control Protocol (MCP)

El núcleo de la comunicación en SGAS no son "eventos JSON arbitrarios", sino un protocolo semántico, versionado y agnóstico del transporte llamado **MCP**.

### Definición del Protocolo
- **Lenguaje de Contrato**: [TOON](https://github.com/toon-format/toon)
- **Naturaleza**: Contract-First, Semantic, Typed.
- **Transportes**:
    - **RabbitMQ**: Transporte primario de mensajes MCP.
    - **WebSocket**: Streaming de mensajes MCP a clientes.
    - **HTTP**: Publicación de mensajes MCP al Gateway.

### Ejemplo de Contrato TOON
```toon
event login.request v1 {
  correlation_id: uuid
  issued_at: timestamp
  actor {
    id: uuid
    type: user | service
  }
  payload {
    email: string
    password_hash: string
  }
}
```

---

## 🔄 Iteración 1: Fundamentos y Arquitectura

### Fecha: Día 1 - Sesión 1

### Objetivo
Establecer las bases arquitectónicas y definir **TOON** como el lenguaje de contrato universal.

### Entregables
1. **Plan de Implementación** (`implementation_plan.md`)
2. **Definición de Contratos Core** (`contracts/`)
   - `core/auth.toon`
   - `core/system.toon`

### Decisiones Clave
- **Node.js**: Gateway agnóstico que enruta MCP.
- **.NET**: Ejecutores de lógica de negocio que implementan contratos TOON.
- **TOON**: Lenguaje formal para todos los eventos y mensajes de control.
- **RabbitMQ**: Bus de mensajes para transporte MCP.

### Principio de Responsabilidad de Contratos
> "Un servicio que publica un evento MCP es dueño del contrato TOON. Los consumidores pueden validar compatibilidad, pero no pueden reinterpretar el contrato."

### Hashtags
`#arquitectura #contractfirst #toon #protocol #eventdriven`

---

## 🔄 Iteración 2: Infraestructura Base

### Fecha: Día 1 - Sesión 2

### Objetivo
Crear infraestructura capaz de soportar el protocolo MCP.

### Entregables
1. **docker-compose.yml** (RabbitMQ, Postgres, Redis, Keycloak)
2. **Infraestructura de Validación**
   - Configuración de RabbitMQ para routing keys basadas en verbos MCP.

---

## 🔄 Iteración 3: Core Orchestrator (Node.js)

### Fecha: Día 1 - Sesión 3

### Objetivo
Implementar el gateway central con capacidad de parsing y validación de MCP/TOON.

### Entregables
1. **MCP Parsing Layer**
   - Parser de mensajes TOON.
   - Validación estructural (headers, correlation_id obligatorio).
   
2. **Servicios Core**
   - `event-bus.ts` - Enrutamiento de mensajes MCP.
   - `contracts/` - Directorio de definiciones TOON conocidas.

3. **Restricciones**
   - El Orchestrator **NO define contratos**.
   - El Orchestrator **NO interpreta payloads** de negocio. Solo valida estructura MCP.

### Código Destacado
```typescript
// Validación de estructura MCP
if (!toon.validate(message, 'login.request', 'v1')) {
  throw new ProtocolError('Invalid MCP contract format');
}
```

### Hashtags
`#nodejs #toon #protocol-design #gateway #validation`

---

## 🔄 Iteración 4: Login Service (.NET)

### Fecha: Día 1 - Sesión 4

### Objetivo
Primer Micro-Backend implementando estrictamente contratos MCP.

### Entregables
1. **Contratos TOON**
   - `contracts/login.toon` (Define `login.request`, `login.response`, `login.failed`)

2. **Validación en Consumidor**
   - `LoginEventConsumer.cs`: Valida mensajes entrantes contra `login.toon`.
   - Rechazo automático de versiones incompatibles de MCP.

3. **Publicación Tipada**
   - Todos los eventos salientes declaran explícitamente su versión MCP.

### Flujo MCP
```
MCP(login.request v1) → LoginService[Validate TOON] → Logic → MCP(login.response v1)
```

---

## 🔄 Iteración 5: CLI Multiplataforma

### Fecha: Día 1 - Sesión 5

### Objetivo
Herramienta para desarrolladores que asegura cumplimiento de contratos antes de publicar.

### Entregables
1. **Validación de Publicación (`sgas publish`)**
   - Parsea archivos `.toon` incluidos en el aspecto.
   - Valida sintaxis TOON.
   - Rechaza publicación si no hay contratos válidos.

2. **Verificación de Integridad (`sgas verify`)**
   - Verifica firma criptográfica del artefacto.
   - Verifica integridad de los contratos TOON incluidos.

### Integración TOON
```bash
$ sgas publish
> Validating aspect manifest... OK
> Parsing TOON contracts... OK
> Signing artifact... OK
> Publising to Marketplace...
```

---

## 🔄 Iteración 6: Micro-Backends Adicionales (.NET)

### Fecha: Día 1 - Sesión 6

### Objetivo
Expansión del ecosistema respetando contratos MCP en Profile, Notifications, Logs y Emails.

### Entregables
- **Profile Service**: Dueño de `contracts/profile.toon`.
- **Notifications Service**: Dueño de `contracts/notification.toon`.
- **Logs Service**: Consumidor universal de MCP.
    - **Regla Especial**: Consume todos los eventos MCP *sin* interpretar el payload, solo registrando metadatos y contrato.

### Hashtags
`#dotnet #contracts #microservices #interoperability`

---

## 🔄 Iteración 7: Marketplace Completo

### Fecha: Día 1 - Sesión 7

### Objetivo
Repositorio central de confianza para artefactos y sus contratos MCP.

### Entregables
1. **Persistencia de Contratos**
   - Almacenamiento de archivos `.toon` asociados a cada versión de aspecto.
   - Validación de hashes de contratos.

2. **Evento MCP de Publicación**
   - `aspect.published` incluye:
     - Hash del contrato TOON.
     - Versiones MCP soportadas.

### Principio de Marketplace
> "El Marketplace es la fuente de la verdad para los contratos. Si no está en el Marketplace, el contrato no es oficial."

---

## 🔄 Iteración 8: Login UI (Micro-Frontend)

### Fecha: Día 1 - Sesión 8

### Objetivo
Frontend que consume y respeta tipos generados desde TOON.

---

## 🔄 Iteración 9: Kubernetes y GitOps

### Fecha: Día 1 - Sesión 9

### Objetivo
Despliegue de la plataforma MCP en Kubernetes.

---

## 🔄 Iteración 10: Documentación y Seguridad

### Fecha: Día 1 - Sesión 10

### Objetivo
Documentación del protocolo y seguridad de contratos.

---

## 📜 MCP Versioning & Compatibility

El protocolo MCP evoluciona bajo reglas estrictas para garantizar la estabilidad del sistema.

1. **Versionado Semántico**: Todos los contratos TOON tienen versión (v1, v2).
2. **Regla de Consumo**: Los consumidores DEBEN ignorar campos desconocidos en payloads MCP.
3. **Deprecación**:
    - Un campo o mensaje deprecated debe mantenerse soportado por N versiones menores.
    - El Orchestrator puede rechazar versiones de protocolo obsoletas (End-of-Life).
4. **Coexistencia**: Múltiples versiones de un mismo contrato (ej. `login.request v1` y `v2`) pueden coexistir en el bus RabbitMQ.

---

## 📊 Resumen Global

### Stack Tecnológico
- **Protocolo**: SGAS MCP (TOON)
- **Broker**: RabbitMQ
- **Core**: Node.js & .NET

### Principios
1. ✅ **Contract-First**: Todo empieza con un archivo `.toon`.
2. ✅ **Protocol-Driven**: La arquitectura sirve al protocolo MCP.
3. ✅ **Transport-Agnostic**: MCP viaja sobre AMQP, WS, HTTP.

---

## 📝 Template para Posts

```markdown
# 🚀 SGAS Día X: [Título de la Iteración]

## 📡 Protocol Update: MCP & TOON
[Cambios o definiciones de contrato relevantes]

## 🛠️ Entregables
- [Lista de componentes]
- [Contratos TOON definidos]

## 💡 Decisión Arquitectónica
> "El contrato es la ley. MCP define la verdad del sistema."

## 📸 Código destacado (TOON)
```toon
[Ejemplo de contrato]
```

## 🔗 Próximos pasos
...
```
