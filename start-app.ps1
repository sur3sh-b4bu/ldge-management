# Lodge Application One-Click Starter for PowerShell
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  Starting Lodge Management App (Tuticorin Edition)" -ForegroundColor Green
Write-Host "===================================================" -ForegroundColor Cyan

# 1. Start Backend in separate window
Write-Host "[1/2] Starting Node.js Backend Server (Port 3000)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\server'; node server.js"

# 2. Start Frontend in separate window
Write-Host "[2/2] Starting Angular Frontend (Port 4200)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\client'; npm start"

Write-Host "`nBoth servers are running!" -ForegroundColor Green
Write-Host "- Backend:            http://localhost:3000" -ForegroundColor Cyan
Write-Host "- First Load (Login): http://localhost:4200" -ForegroundColor Cyan
Write-Host "- Dashboard (Next):   http://localhost:4200/dashboard" -ForegroundColor Cyan
