#!/bin/bash
# SGAS - Firmar artefacto
#
# Uso: ./sign_artifact.sh <archivo> <clave_privada>
# Ejemplo: ./sign_artifact.sh aspecto.tar.gz ~/.sgas/keys/sgas_ed25519

set -e

# Colores
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

if [ $# -lt 2 ]; then
    echo "Uso: $0 <archivo> <clave_privada>"
    echo ""
    echo "Ejemplo:"
    echo "  $0 mi-aspecto.tar.gz ~/.sgas/keys/sgas_ed25519"
    exit 1
fi

FILE="$1"
PRIVATE_KEY="$2"

echo -e "${BLUE}🔐 Firmando $FILE...${NC}"

# Firmar con SSH
ssh-keygen -Y sign -f "$PRIVATE_KEY" -n sgas-aspect "$FILE"

# La firma se guarda en $FILE.sig
if [ -f "$FILE.sig" ]; then
    echo -e "${GREEN}✅ Firma creada: $FILE.sig${NC}"
    echo ""
    echo "Contenido de la firma:"
    cat "$FILE.sig"
else
    echo "❌ Error creando firma"
    exit 1
fi
