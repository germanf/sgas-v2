# 🎯 OBSERVABILIDAD MCP - Setup Completo

**Objetivo**: Dashboard en Grafana mostrando validación MCP en tiempo real

---

## 📊 Arquitectura

```
┌─────────────────────────────────────────────────────┐
│  SGAS Orchestrator                                  │
│  ✅ Métricas Prometheus                             │
│  ├─ mcp_validation_attempts_total                   │
│  ├─ mcp_cache_hits_total                            │
│  ├─ mcp_event_processing_duration_seconds           │
│  └─ ... (8+ métricas)                               │
└────────────┬────────────────────────────────────────┘
             │ Scrape cada 15s
             ▼
┌─────────────────────────────────────────────────────┐
│  Prometheus                                         │
│  ✅ Time-series DB                                  │
│  /metrics endpoint: http://localhost:9090/api/v1/  │
└────────────┬────────────────────────────────────────┘
             │ Query + Store
             ▼
┌─────────────────────────────────────────────────────┐
│  Grafana                                            │
│  ✅ Dashboard Visual                                │
│  /dashboards: http://localhost:3001                 │
└─────────────────────────────────────────────────────┘
```

---

## 🚀 SETUP - 5 MINUTOS

### Paso 1: Docker Compose (Prometheus + Grafana)

```yaml
# infra/docker-compose.observability.yml
version: '3.8'

services:
  prometheus:
    image: prom/prometheus:latest
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus-storage:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
    networks:
      - sgas-network

  grafana:
    image: grafana/grafana:latest
    ports:
      - "3001:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
      - GF_USERS_ALLOW_SIGN_UP=false
    volumes:
      - grafana-storage:/var/lib/grafana
      - ./grafana/provisioning:/etc/grafana/provisioning
    depends_on:
      - prometheus
    networks:
      - sgas-network

volumes:
  prometheus-storage:
  grafana-storage:

networks:
  sgas-network:
    external: true
```

### Paso 2: Prometheus Config

```yaml
# infra/prometheus/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    cluster: 'sgas-prod'
    service: 'orchestrator'

scrape_configs:
  - job_name: 'sgas-orchestrator'
    static_configs:
      - targets: ['localhost:3000']
    metrics_path: '/metrics'
    scrape_interval: 15s
```

### Paso 3: Lanzar Stack

```bash
cd infra
docker-compose -f docker-compose.observability.yml up -d

# Espera ~2 minutos para que se estabilice
sleep 120

# Verificar Prometheus está scrapeando
curl http://localhost:9090/api/v1/targets
```

---

## 📊 DASHBOARD EN GRAFANA

### Acceso
```
URL: http://localhost:3001
Usuario: admin
Contraseña: admin
```

### Crear Dashboard: MCP Validation Monitor

#### Panel 1: Validation Attempts Rate

```
Query: rate(mcp_validation_attempts_total[5m])
Type: Graph
Title: "Validation Attempts (requests/sec)"
Legend: {{ contract }} - {{ result }}
Y-axis: Requests/sec
```

#### Panel 2: Cache Hit Rate

```
Query: 
  cache_hits = rate(mcp_cache_hits_total[5m])
  cache_misses = rate(mcp_cache_misses_total[5m])
  hit_rate = cache_hits / (cache_hits + cache_misses)

Type: Stat
Title: "Cache Hit Rate (%)"
Format: Percent (0-100)
Threshold: 
  - Green > 80%
  - Yellow 50-80%
  - Red < 50%
```

#### Panel 3: Validation Duration (Percentiles)

```
Query:
  p50 = histogram_quantile(0.50, mcp_validation_duration_seconds)
  p95 = histogram_quantile(0.95, mcp_validation_duration_seconds)
  p99 = histogram_quantile(0.99, mcp_validation_duration_seconds)

Type: Graph
Title: "Validation Duration Percentiles"
Legend: {{ quantile }}
Y-axis: Seconds
```

#### Panel 4: Errors by Type

```
Query: mcp_validation_failures_total
Type: Pie chart
Title: "Validation Errors"
Legend: {{ error_type }}
```

#### Panel 5: Supported Contracts

```
Query: count(mcp_supported_contracts_total)
Type: Gauge
Title: "Active Contracts"
Min: 0, Max: 50
Threshold:
  - Green > 10
  - Yellow 5-10
  - Red < 5
```

#### Panel 6: Event Processing Duration

```
Query: histogram_quantile(0.95, mcp_event_processing_duration_seconds)
Type: Graph
Title: "E2E Event Processing Duration (p95)"
Legend: {{ contract }} - {{ status }}
Y-axis: Seconds
```

---

## 💻 EXPORTAR DASHBOARD COMO JSON

Para importar a otros ambientes:

1. En Grafana: Dashboard → Share → Export → Export as JSON
2. Guardar: `infra/grafana/provisioning/dashboards/mcp-monitor.json`
3. Auto-provisionar en startup (Grafana auto-carga)

---

## 🔔 ALERTAS RECOMENDADAS

### Alert 1: Cache Hit Rate Bajo

```yaml
# infra/prometheus/alerts.yml
groups:
  - name: mcp_alerts
    interval: 30s
    rules:
      - alert: MCPCacheLowHitRate
        expr: |
          (rate(mcp_cache_hits_total[5m]) / 
           (rate(mcp_cache_hits_total[5m]) + rate(mcp_cache_misses_total[5m]))) < 0.5
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "MCP cache hit rate below 50%"
          description: "Cache hit rate: {{ $value | humanizePercentage }}"
```

### Alert 2: Validación Lenta

```yaml
      - alert: MCPSlowValidation
        expr: |
          histogram_quantile(0.95, mcp_validation_duration_seconds) > 0.1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "MCP validation p95 > 100ms"
          description: "Duration: {{ $value | humanizeDuration }}"
```

### Alert 3: Tasa Alta de Errores

```yaml
      - alert: MCPHighErrorRate
        expr: |
          (rate(mcp_validation_failures_total[5m]) / rate(mcp_validation_attempts_total[5m])) > 0.1
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "MCP validation error rate > 10%"
          description: "Error rate: {{ $value | humanizePercentage }}"
```

---

## 📈 MÉTRICAS DISPONIBLES

### Counters (Totales acumulados)

```
mcp_validation_attempts_total{contract, version, result}
  - result: valid, protocol_error, version_error, business_error

mcp_validation_failures_total{contract, error_type}
  - error_type: missing_correlation_id, invalid_actor, etc.

mcp_cache_hits_total{contract}
mcp_cache_misses_total{contract}
mcp_cache_evictions_total{reason}

mcp_event_processing_total{contract, status}
  - status: accepted, rejected, error

mcp_incompatible_versions_total{contract, requested_version}
```

### Histograms (Distribuciones)

```
mcp_validation_duration_seconds{contract, result}
  - Buckets: 1ms, 5ms, 10ms, 50ms, 100ms, 500ms, 1s
  - Quantiles disponibles: p50, p95, p99

mcp_event_processing_duration_seconds{contract, status}
  - Buckets: 1ms, 10ms, 50ms, 100ms, 500ms, 1s, 5s
```

### Gauges (Valores instantáneos)

```
mcp_cache_size_bytes
  - Current cache memory usage

mcp_supported_contracts_total
  - Number of active supported contracts
```

---

## 🔍 QUERIES ÚTILES

### PromQL: Top 10 Contratos por Validaciones

```promql
topk(10, rate(mcp_validation_attempts_total[5m]))
```

### PromQL: Tasa de Éxito Global

```promql
(rate(mcp_validation_attempts_total{result="valid"}[5m]) /
 rate(mcp_validation_attempts_total[5m])) * 100
```

### PromQL: Contratos Problemáticos

```promql
rate(mcp_validation_failures_total[5m]) > 0.1
```

### PromQL: Cache Efficiency por Contrato

```promql
label_replace(
  rate(mcp_cache_hits_total[5m]) / 
  (rate(mcp_cache_hits_total[5m]) + rate(mcp_cache_misses_total[5m])),
  "efficiency",
  "{{ value }}",
  "",
  ""
)
```

---

## 🚀 INTEGRATION EN ORCHESTRATOR

```typescript
// orchestrator/src/index.ts

import { mcpValidationMetrics, recordCacheMetrics } from './middleware/mcp-metrics'

// En bootstrap(), después de cache initialization:
setInterval(() => {
    const cacheStats = toonParser.getCacheStats()
    
    // Record cache metrics in Prometheus
    recordCacheMetrics(cacheStats)
    
    // Log for debugging
    logger.debug(`📊 Cache: Hits=${cacheStats.hits}, HitRate=${cacheStats.hitRate}`)
}, 60000) // Every minute
```

---

## 🏗️ PRODUCCIÓN

### Security
```yaml
# Prometheus
  - Proteger /metrics endpoint con autenticación
  - Configurar firewall para Prometheus port (9090)
  - SSL/TLS para Grafana

# Grafana
  - Cambiar contraseña default admin
  - Habilitar OAuth/LDAP
  - Restricción de datasources por rol
```

### Retention
```yaml
# Prometheus
  - Retention: 15 días (ajustable)
  - --storage.tsdb.retention.time=15d
  - Considerar Remote Storage para >1 año
```

### High Availability
```yaml
# Para HA:
  1. Prometheus: Config multiplicada + loadbalancer
  2. Grafana: Usar BD externa (PostgreSQL)
  3. Alertmanager: Para enrutamiento de alertas
```

---

## 📞 TROUBLESHOOTING

### Prometheus no scrapeando

```bash
# 1. Ver targets
curl http://localhost:9090/api/v1/targets

# 2. Ver logs Prometheus
docker logs prometheus

# 3. Validar config
docker exec prometheus promtool check config /etc/prometheus/prometheus.yml
```

### Métricas no aparecen

```bash
# 1. Verificar endpoint /metrics en Orchestrator
curl http://localhost:3000/metrics

# 2. Hacer request a validación
curl -X POST http://localhost:3000/api/events/validate \
  -H "Content-Type: application/json" \
  -d '{"event_name":"login.request","event_version":"1","message":{...}}'

# 3. Ver nuevas métricas
curl http://localhost:3000/metrics | grep mcp_
```

### Grafana sin datos

```bash
# 1. Verificar datasource Prometheus está conectada
# En Grafana: Configuration → Data Sources

# 2. Esperar 2 minutos mínimo para que Prometheus scrapeé

# 3. Test query en Prometheus:
curl 'http://localhost:9090/api/v1/query?query=up{job="sgas-orchestrator"}'
```

---

## 📊 EJEMPLO: Dashboard JSON

```json
{
  "dashboard": {
    "title": "SGAS MCP Validation Monitor",
    "panels": [
      {
        "title": "Validation Attempts",
        "targets": [
          {
            "expr": "rate(mcp_validation_attempts_total[5m])"
          }
        ],
        "type": "graph"
      }
    ],
    "refresh": "30s",
    "time": { "from": "now-6h", "to": "now" }
  }
}
```

---

**Status**: ✅ Ready to monitor  
**Next**: Lanzar `docker-compose.observability.yml` e importar dashboard

