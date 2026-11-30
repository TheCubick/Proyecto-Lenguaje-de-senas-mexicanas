# Pruebas del motor del navegador en un Android por USB, sin desplegar a Vercel:
#   1. En el teléfono: Opciones de desarrollador > Depuración por USB; conéctalo y acepta "Permitir depuración".
#   2. Desde la raíz:  powershell -ExecutionPolicy Bypass -File web\pruebas\android.ps1  [-Espejo] [-Puerto 8000]
# Hace adb reverse (el celular abre http://localhost:8000 = esta laptop), abre chrome://inspect/#devices, con -Espejo
# lanza scrcpy, y deja corriendo web\pruebas\servir.py (sin caché) hasta Ctrl+C. adb y scrcpy: winget install Genymobile.scrcpy
param([switch]$Espejo, [int]$Puerto = 8000)
$ErrorActionPreference = "Stop"
$raiz = Resolve-Path "$PSScriptRoot\..\.."

function Buscar-Programa($nombre) {
    $c = Get-Command $nombre -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    $p = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Filter "$nombre.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($p) { return $p.FullName }
    throw "No encuentro $nombre. Instálalo con: winget install Genymobile.scrcpy"
}

$adb = Buscar-Programa "adb"
& $adb start-server | Out-Null
$equipos = & $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\S" }
if (-not $equipos) { throw "No hay ningún Android conectado. Revisa el cable y la Depuración por USB." }
if ($equipos -match "unauthorized") { throw "El teléfono no ha autorizado esta laptop: acepta 'Permitir depuración por USB' en su pantalla y vuelve a correr el script." }
if (@($equipos).Count -gt 1) { Write-Host "Hay más de un equipo; se usa el primero: $(@($equipos)[0])" }
$serie = (@($equipos)[0] -split "\s+")[0]
$modelo = (& $adb -s $serie shell getprop ro.product.model).Trim()
& $adb -s $serie reverse "tcp:$Puerto" "tcp:$Puerto" | Out-Null
Write-Host "Conectado: $modelo ($serie). adb reverse tcp:$Puerto listo." -ForegroundColor Green

$base = "http://localhost:$Puerto/pagina_dinamica/index.html?motor=navegador&perf=1"
Write-Host ""
Write-Host "Abre en el Chrome del CELULAR (o tócalo en la pestaña que abre este script):"
Write-Host "  Configuración automática : $base"
Write-Host "  Forzar modelo completo   : $base&modelo=completo"
Write-Host "  Forzar modelo ligero     : $base&modelo=ligero"
Write-Host "  Delegado / entrada / modo: $base&delegado=cpu|gpu  &entrada=256|320|480  &rendimiento=1|0"
Write-Host "En la laptop: chrome://inspect/#devices > Inspect. La consola muestra [motor] (modelo y delegado) y cada 5 s [perf]."
Write-Host ""
& $adb -s $serie shell am start -a android.intent.action.VIEW -d "'$base'" com.android.chrome | Out-Null
try { Start-Process "chrome.exe" "chrome://inspect/#devices" } catch { Write-Host "Abre a mano chrome://inspect/#devices en la laptop." }
if ($Espejo) { Start-Process (Buscar-Programa "scrcpy") "-s $serie --stay-awake" }

& "$raiz\venv\Scripts\python.exe" "$raiz\web\pruebas\servir.py" $Puerto
