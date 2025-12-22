# SGAS - Generador de claves SSH para Windows (PowerShell)
#
# Uso: .\generate_ssh_key.ps1 [-KeyName "sgas_signing"] [-KeyType "ed25519"]

param(
    [string]$KeyName = "sgas_signing",
    [string]$KeyType = "ed25519"
)

$ErrorActionPreference = "Stop"

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   SGAS SSH Key Generator (Windows)     ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Crear directorio
$SgasDir = "$env:USERPROFILE\.sgas"
$KeysDir = "$SgasDir\keys"

if (-not (Test-Path $KeysDir)) {
    New-Item -ItemType Directory -Path $KeysDir -Force | Out-Null
    Write-Host "Directorio creado: $KeysDir" -ForegroundColor Green
}

$KeyPath = "$KeysDir\$KeyName"

# Verificar si ya existe
if (Test-Path $KeyPath) {
    Write-Host "⚠️  La clave '$KeyName' ya existe." -ForegroundColor Yellow
    $confirm = Read-Host "¿Desea sobrescribirla? (s/N)"
    if ($confirm -ne "s" -and $confirm -ne "S") {
        Write-Host "Operación cancelada."
        exit 0
    }
}

# Solicitar passphrase
$passphrase = Read-Host "Ingrese una passphrase (dejar vacío para ninguna)" -AsSecureString
$passphraseText = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($passphrase)
)

# Generar clave
Write-Host "🔐 Generando par de claves $KeyType..." -ForegroundColor Blue

$comment = "sgas-signing@$($env:COMPUTERNAME)-$(Get-Date -Format 'yyyyMMdd')"

if ($KeyType -eq "ed25519") {
    $args = @("-t", "ed25519", "-f", $KeyPath, "-N", $passphraseText, "-C", $comment, "-q")
} else {
    $args = @("-t", "rsa", "-b", "4096", "-f", $KeyPath, "-N", $passphraseText, "-C", $comment, "-q")
}

& ssh-keygen @args

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Error generando claves" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "✅ Par de claves generado exitosamente!" -ForegroundColor Green
Write-Host ""
Write-Host "  Clave privada: $KeyPath" -ForegroundColor White
Write-Host "  Clave pública: $KeyPath.pub" -ForegroundColor White
Write-Host ""
Write-Host "Clave pública:" -ForegroundColor Blue
Get-Content "$KeyPath.pub"
Write-Host ""
Write-Host "⚠️  Guarde la clave privada de forma segura." -ForegroundColor Yellow
Write-Host "   Nunca la comparta ni la suba a un repositorio." -ForegroundColor Yellow
Write-Host ""
Write-Host "Para usar con el CLI de SGAS:"
Write-Host "  sgas publish --sign --key $KeyName"
