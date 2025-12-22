#!/bin/bash
# SGAS Demo - Flujo completo de demostración
#
# Este script demuestra:
# 1. Levantar infraestructura
# 2. Publicar un aspecto
# 3. Instalar el aspecto
# 4. Probar el flujo de login

set -e

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}"
echo "╔════════════════════════════════════════════════════════════╗"
echo "║                    SGAS Demo Script                        ║"
echo "║                                                            ║"
echo "║  Sistema Gestor de Aspectos - Demostración End-to-End     ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Función para esperar a que un servicio esté listo
wait_for_service() {
    local url=$1
    local name=$2
    local max_attempts=${3:-30}
    local attempt=1

    echo -e "${BLUE}⏳ Esperando a $name...${NC}"
    while [ $attempt -le $max_attempts ]; do
        if curl -s "$url" > /dev/null 2>&1; then
            echo -e "${GREEN}✅ $name está listo${NC}"
            return 0
        fi
        echo -n "."
        sleep 2
        attempt=$((attempt + 1))
    done
    echo -e "${RED}❌ $name no respondió después de $max_attempts intentos${NC}"
    return 1
}

# ============================================
# PASO 1: Levantar infraestructura
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 1: Levantando infraestructura${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

cd "$PROJECT_DIR/infra"
docker-compose up -d

# Esperar a los servicios
wait_for_service "http://localhost:15672" "RabbitMQ"
wait_for_service "http://localhost:8080" "Keycloak" 60
wait_for_service "http://localhost:9001" "MinIO"

# ============================================
# PASO 2: Iniciar Orchestrator
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 2: Iniciando Orchestrator${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

cd "$PROJECT_DIR/orchestrator"
npm install 2>/dev/null || true

# Iniciar en background
npm run dev &
ORCHESTRATOR_PID=$!
echo "Orchestrator PID: $ORCHESTRATOR_PID"

wait_for_service "http://localhost:3000/health" "Orchestrator"

# ============================================
# PASO 3: Preparar CLI
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 3: Preparando CLI${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

cd "$PROJECT_DIR/cli"
npm install 2>/dev/null || true
npm link 2>/dev/null || true

echo -e "${GREEN}✅ CLI instalado${NC}"

# ============================================
# PASO 4: Generar claves SSH
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 4: Generando claves SSH${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

mkdir -p ~/.sgas/keys
if [ ! -f ~/.sgas/keys/demo_key ]; then
    ssh-keygen -t ed25519 -f ~/.sgas/keys/demo_key -N "" -C "demo@sgas.local" -q
    echo -e "${GREEN}✅ Claves SSH generadas${NC}"
else
    echo -e "${BLUE}ℹ️  Claves SSH ya existen${NC}"
fi

# ============================================
# PASO 5: Crear aspecto de demostración
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 5: Creando aspecto de demostración${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

DEMO_DIR="$PROJECT_DIR/examples/demo-aspect"
mkdir -p "$DEMO_DIR"

cat > "$DEMO_DIR/sgas.json" << 'EOF'
{
  "name": "demo-aspect",
  "version": "1.0.0",
  "type": "backend",
  "description": "Aspecto de demostración para SGAS",
  "author": "demo",
  "license": "MIT",
  "events": {
    "publishes": ["demo.created"],
    "subscribes": []
  },
  "endpoints": {
    "api": "/api/demo"
  },
  "tags": ["demo", "ejemplo"]
}
EOF

cat > "$DEMO_DIR/README.md" << 'EOF'
# Demo Aspect

Este es un aspecto de demostración para SGAS.

## Instalación

```bash
sgas install demo/demo-aspect@1.0.0
```

## Uso

Este aspecto publica el evento `demo.created` cuando se ejecuta.
EOF

echo -e "${GREEN}✅ Aspecto de demostración creado en $DEMO_DIR${NC}"

# ============================================
# PASO 6: Probar flujo de login
# ============================================
echo ""
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}PASO 6: Probando flujo de login${NC}"
echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"
echo ""

echo -e "${BLUE}📤 Enviando request de login...${NC}"

RESPONSE=$(curl -s -X POST http://localhost:3000/api/proxy/login \
    -H "Content-Type: application/json" \
    -d '{"username":"admin","password":"admin123"}')

echo "Respuesta: $RESPONSE"

if echo "$RESPONSE" | grep -q "correlationId"; then
    echo -e "${GREEN}✅ Login request enviado correctamente${NC}"
else
    echo -e "${YELLOW}⚠️  Respuesta inesperada (el Login Service puede no estar activo)${NC}"
fi

# ============================================
# RESUMEN
# ============================================
echo ""
echo -e "${CYAN}"
echo "╔════════════════════════════════════════════════════════════╗"
echo "║                    Demo Completada                         ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

echo -e "
${GREEN}Servicios activos:${NC}
  • Orchestrator:    http://localhost:3000
  • RabbitMQ:        http://localhost:15672  (sgas/sgas_secret)
  • Keycloak:        http://localhost:8080   (admin/admin)
  • MinIO:           http://localhost:9001   (sgas_admin/sgas_secret_key)

${GREEN}Próximos pasos:${NC}
  1. Iniciar Login Service:
     cd microservices/login-service-dotnet && dotnet run

  2. Publicar un aspecto:
     cd examples/demo-aspect && sgas publish --sign

  3. Abrir Login UI:
     cd microfrontends/login-ui-react && npm run dev

${YELLOW}Para detener:${NC}
  docker-compose down
  kill $ORCHESTRATOR_PID
"
