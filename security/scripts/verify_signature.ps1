# SGAS - Verificador de firmas SSH para Windows (PowerShell)
#
# Uso: .\verify_signature.ps1 -File "archivo.tar.gz" -Signature "archivo.sig" -PublicKey "clave.pub"

param(
    [Parameter(Mandatory=$true)]
    [string]$File,
    [Parameter(Mandatory=$true)]
    [string]$Signature,
    [Parameter(Mandatory=$true)]
    [string]$PublicKey
)

$ErrorActionPreference = "Stop"

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   SGAS Signature Verifier (Windows)    ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Verificar que los archivos existen
if (-not (Test-Path $File)) {
    Write-Host "❌ Archivo no encontrado: $File" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $Signature)) {
    Write-Host "❌ Firma no encontrada: $Signature" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $PublicKey)) {
    Write-Host "❌ Clave pública no encontrada: $PublicKey" -ForegroundColor Red
    exit 1
}

Write-Host "Archivo:      $File"
Write-Host "Firma:        $Signature"
Write-Host "Clave:        $PublicKey"
Write-Host ""

# Crear archivo temporal de allowed_signers
$allowedSigners = [System.IO.Path]::GetTempFileName()
$pubKeyContent = Get-Content $PublicKey -Raw
"sgas-aspect $pubKeyContent" | Set-Content $allowedSigners

Write-Host "🔍 Verificando firma..." -ForegroundColor Blue
Write-Host ""

try {
    $fileContent = Get-Content $File -Raw
    $result = $fileContent | & ssh-keygen -Y verify -f $allowedSigners -I sgas-aspect -n sgas-aspect -s $Signature 2>&1
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Green
        Write-Host "║   ✅ FIRMA VÁLIDA                      ║" -ForegroundColor Green
        Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Green
        Write-Host ""
        Write-Host "Este archivo fue firmado por el propietario de la clave." -ForegroundColor Green
        Write-Host "Es seguro proceder con la instalación." -ForegroundColor Green
    } else {
        throw "Firma inválida"
    }
} catch {
    Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Red
    Write-Host "║   ❌ FIRMA INVÁLIDA                    ║" -ForegroundColor Red
    Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Red
    Write-Host ""
    Write-Host "⚠️  El archivo puede haber sido modificado." -ForegroundColor Red
    Write-Host "⚠️  NO instale este aspecto." -ForegroundColor Red
    exit 1
} finally {
    Remove-Item $allowedSigners -ErrorAction SilentlyContinue
}
