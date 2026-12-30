# Windows: finds this PC's LAN address, writes it to .env and starts the game.
# Other address:  .\start-docker.ps1 -Ip 192.168.1.50     Other port:  -Port 8080
param([string]$Ip = "", [int]$Port = 0)
Set-Location $PSScriptRoot
docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker nebezi. Zapni Docker Desktop a skus znova."; exit 1 }
if (-not $Ip) {
  $cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" -and $_.InterfaceAlias -notmatch "vEthernet|VPN|VirtualBox|VMware" } |
    Sort-Object { (Get-NetIPInterface -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4).InterfaceMetric } | Select-Object -First 1
  if ($cfg) { $Ip = @($cfg.IPv4Address)[0].IPAddress }
}
if (-not $Ip) { Write-Host "IP adresu som nezistil. Zadaj ju: .\start-docker.ps1 -Ip 192.168.1.50"; exit 1 }
$old = @(); if (Test-Path .env) { $old = @(Get-Content .env) }
if ($Port -eq 0) { $m = $old | Where-Object { $_ -match "^HTTP_PORT=(\d+)" } | Select-Object -Last 1; if ($m) { $Port = [int]($m -replace "\D", "") } else { $Port = 80 } }
$sfx = ""; if ($Port -ne 80) { $sfx = ":$Port" }
$new = @($old | Where-Object { $_ -notmatch "^(PUBLIC_URL|HTTP_PORT)=" }) + "PUBLIC_URL=http://$Ip$sfx" + "HTTP_PORT=$Port"
[IO.File]::WriteAllLines((Join-Path $PSScriptRoot ".env"), [string[]]$new)
docker compose up -d --build --wait
if ($LASTEXITCODE -ne 0) { Write-Host "Nepodarilo sa spustit. Ak je obsadeny port ${Port}: .\start-docker.ps1 -Port 8080"; exit 1 }
Write-Host ""
Write-Host "  Telefony:         http://$Ip$sfx"
Write-Host "  Velka obrazovka:  http://localhost$sfx/tv"
Write-Host "  Vypnutie:         docker compose down"
Start-Process "http://localhost$sfx/tv"
