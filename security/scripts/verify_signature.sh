#!/bin/bash
# SGAS - Verificador de firmas SSH
#
# Uso: ./verify_signature.sh <archivo> <firma> <clave_publica>
# Ejemplo: ./verify_signature.sh aspecto.tar.gz aspecto.sig owner.pub

set -e

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

if [ $# -lt 3 ]; then
    echo "Uso: $0 <archivo> <firma> <clave_publica>"
    echo ""
    echo "Ejemplo:"
    echo "  $0 mi-aspecto.tar.gz mi-aspecto.sig ~/.sgas/keys/sgas_ed25519.pub"
    exit 1
fi

FILE="$1"
SIGNATURE="$2"
PUBLIC_KEY="$3"

echo -e "${BLUE}╔════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   SGAS Signature Verifier              ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════╝${NC}"
echo ""

# Verificar que los archivos existen
if [ ! -f "$FILE" ]; then
    echo -e "${RED}❌ Archivo no encontrado: $FILE${NC}"
    exit 1
fi

if [ ! -f "$SIGNATURE" ]; then
    echo -e "${RED}❌ Firma no encontrada: $SIGNATURE${NC}"
    exit 1
fi

if [ ! -f "$PUBLIC_KEY" ]; then
    echo -e "${RED}❌ Clave pública no encontrada: $PUBLIC_KEY${NC}"
    exit 1
fi

echo "Archivo:      $FILE"
echo "Firma:        $SIGNATURE"
echo "Clave:        $PUBLIC_KEY"
echo ""

# Crear archivo de allowed_signers temporal
ALLOWED_SIGNERS=$(mktemp)
PUB_KEY_CONTENT=$(cat "$PUBLIC_KEY")
echo "sgas-aspect $PUB_KEY_CONTENT" > "$ALLOWED_SIGNERS"

echo -e "${BLUE}🔍 Verificando firma...${NC}"
echo ""

# Verificar firma
if ssh-keygen -Y verify \
    -f "$ALLOWED_SIGNERS" \
    -I sgas-aspect \
    -n sgas-aspect \
    -s "$SIGNATURE" < "$FILE" 2>/dev/null; then
    
    echo ""
    echo -e "${GREEN}╔════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║   ✅ FIRMA VÁLIDA                      ║${NC}"
    echo -e "${GREEN}╚════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "${GREEN}Este archivo fue firmado por el propietario de la clave.${NC}"
    echo -e "${GREEN}Es seguro proceder con la instalación.${NC}"
    
    # Limpiar
    rm -f "$ALLOWED_SIGNERS"
    exit 0
else
    echo ""
    echo -e "${RED}╔════════════════════════════════════════╗${NC}"
    echo -e "${RED}║   ❌ FIRMA INVÁLIDA                    ║${NC}"
    echo -e "${RED}╚════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "${RED}⚠️  El archivo puede haber sido modificado.${NC}"
    echo -e "${RED}⚠️  NO instale este aspecto.${NC}"
    
    # Limpiar
    rm -f "$ALLOWED_SIGNERS"
    exit 1
fi
