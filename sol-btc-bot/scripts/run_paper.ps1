# Paper mode — simulated, NO real orders, no keys needed.
# Right-click > Run with PowerShell, or run:  powershell -File scripts\run_paper.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
python -m sol_btc_bot paper --symbol SOL/USDT
