# Tek komutla başlatma (donma, 18.12.2026): npm run baslat
# Veritabanını açar, sağlıklı olmasını bekler, bekleyen tabloları kurar (migration), API'yi ve arayüzü ayrı pencerelerde başlatır.
# Önkoşul: ilk kurulum yapılmış olmalı (README: npm install, .env, Python ortamı, belge yükleme). Docker Desktop açık olmalı.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path ".env")) { Write-Host "HATA: .env yok. 'copy .env.example .env' yapıp değerleri doldurun (README)." -ForegroundColor Red; exit 1 }
if (-not (Test-Path "node_modules")) { Write-Host "HATA: node_modules yok. Önce 'npm install' çalıştırın." -ForegroundColor Red; exit 1 }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "HATA: Docker çalışmıyor. Docker Desktop'ı açıp motorun yeşil olmasını bekleyin." -ForegroundColor Red; exit 1 }

Write-Host "1/4 Veritabanı başlatılıyor..."
docker compose up -d db
if ($LASTEXITCODE -ne 0) { exit 1 }
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
  $h = docker inspect -f "{{.State.Health.Status}}" bitirme-rag-db 2>$null
  if ($h -eq "healthy") { $ok = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ok) { Write-Host "HATA: veritabanı 2 dakikada hazır olmadı (docker logs bitirme-rag-db)." -ForegroundColor Red; exit 1 }

Write-Host "2/4 Bekleyen migration'lar..."
npm run -s db:migrate
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host "3/4 API ve arayüz ayrı pencerelerde başlatılıyor..."
Start-Process powershell.exe -ArgumentList '-NoExit', '-Command', "`$Host.UI.RawUI.WindowTitle='RAG-API'; Set-Location '$root'; npm run api"
Start-Process powershell.exe -ArgumentList '-NoExit', '-Command', "`$Host.UI.RawUI.WindowTitle='RAG-WEB'; Set-Location '$root'; npm run web"

Write-Host "4/4 API sağlık kontrolü bekleniyor (ilk açılışta gömme modeli yüklenir)..."
$port = 3000
$line = Get-Content .env | Where-Object { $_ -match '^API_PORT=\d+' } | Select-Object -First 1
if ($line) { $port = [int]($line -split '=')[1] }
for ($i = 0; $i -lt 90; $i++) {
  try {
    $r = Invoke-RestMethod -Uri "http://localhost:$port/api/v1/health" -TimeoutSec 3
    Write-Host ("API hazır: durum={0}" -f $r.status) -ForegroundColor Green
    Write-Host "Arayüz: http://localhost:5173   API: http://localhost:$port/api/v1"
    Write-Host "Kapatmak için: RAG-API ve RAG-WEB pencerelerinde Ctrl+C, sonra 'npm run db:down'."
    exit 0
  } catch { Start-Sleep -Seconds 2 }
}
Write-Host "UYARI: API 3 dakikada yanıt vermedi; RAG-API penceresindeki hatayı okuyun." -ForegroundColor Yellow
exit 1