#!/bin/bash
# SGAS - Generador de claves SSH para firma de aspectos
#
# Uso: ./generate_ssh_key.sh [nombre] [tipo]
# Ejemplo: ./generate_ssh_key.sh mi-clave ed25519

set -e

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Valores por defecto
KEY_NAME="${1:-sgas_signing}"
KEY_TYPE="${2:-ed25519}"
SGAS_DIR="$HOME/.sgas"
KEYS_DIR="$SGAS_DIR/keys"

echo -e "${BLUE}╔════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   SGAS SSH Key Generator               ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════╝${NC}"
echo ""

# Crear directorio si no existe
mkdir -p "$KEYS_DIR"
chmod 700 "$KEYS_DIR"

KEY_PATH="$KEYS_DIR/$KEY_NAME"

# Verificar si ya existe
if [ -f "$KEY_PATH" ]; then
    echo -e "${YELLOW}⚠️  La clave '$KEY_NAME' ya existe.${NC}"
    read -p "¿Desea sobrescribirla? (s/N): " CONFIRM
    if [ "$CONFIRM" != "s" ] && [ "$CONFIRM" != "S" ]; then
        echo "Operación cancelada."
        exit 0
    fi
fi

# Solicitar passphrase
echo -e "${BLUE}Ingrese una passphrase para proteger la clave (dejar vacío para ninguna):${NC}"
read -s PASSPHRASE
echo ""

if [ -n "$PASSPHRASE" ]; then
    echo -e "${BLUE}Confirme la passphrase:${NC}"
    read -s PASSPHRASE_CONFIRM
    echo ""
    
    if [ "$PASSPHRASE" != "$PASSPHRASE_CONFIRM" ]; then
        echo -e "${RED}❌ Las passphrases no coinciden.${NC}"
        exit 1
    fi
fi

# Generar clave
echo -e "${BLUE}🔐 Generando par de claves $KEY_TYPE...${NC}"

COMMENT="sgas-signing@$(hostname)-$(date +%Y%m%d)"

if [ "$KEY_TYPE" = "ed25519" ]; then
    ssh-keygen -t ed25519 -f "$KEY_PATH" -N "$PASSPHRASE" -C "$COMMENT" -q
elif [ "$KEY_TYPE" = "rsa" ]; then
    ssh-keygen -t rsa -b 4096 -f "$KEY_PATH" -N "$PASSPHRASE" -C "$COMMENT" -q
else
    echo -e "${RED}❌ Tipo de clave no soportado: $KEY_TYPE${NC}"
    echo "Tipos soportados: ed25519, rsa"
    exit 1
fi

# Establecer permisos
chmod 600 "$KEY_PATH"
chmod 644 "$KEY_PATH.pub"

# Mostrar resultados
echo ""
echo -e "${GREEN}✅ Par de claves generado exitosamente!${NC}"
echo ""
echo "  Clave privada: $KEY_PATH"
echo "  Clave pública: $KEY_PATH.pub"
echo ""
echo -e "${BLUE}Clave pública:${NC}"
cat "$KEY_PATH.pub"
echo ""
echo -e "${YELLOW}⚠️  Guarde la clave privada de forma segura.${NC}"
echo -e "${YELLOW}   Nunca la comparta ni la suba a un repositorio.${NC}"
echo ""
echo "Para usar con el CLI de SGAS:"
echo "  sgas publish --sign --key $KEY_NAME"
echo ""
