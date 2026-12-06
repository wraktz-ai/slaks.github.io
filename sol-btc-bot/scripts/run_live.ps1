# LIVE mode — places REAL orders with REAL money.
# Requires EXCHANGE_API_KEY / EXCHANGE_API_SECRET (and EXCHANGE_API_PASSWORD for
# OKX) set as Windows environment variables. Keys are NEVER stored in this file.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not $env:EXCHANGE_API_KEY -or -not $env:EXCHANGE_API_SECRET) {
    Write-Host "Set EXCHANGE_API_KEY and EXCHANGE_API_SECRET first (see WINDOWS.md)." -ForegroundColor Red
    exit 1
}

Write-Host "LIVE MODE — real orders will be placed. Ctrl+C to stop." -ForegroundColor Yellow
$env:LIVE_MODE = "true"
python -m sol_btc_bot live --symbol SOL/USDT
