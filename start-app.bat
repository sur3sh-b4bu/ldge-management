@echo off
title Lodge App Launcher
echo ===================================================
echo   Starting Lodge Management App (Tuticorin Edition)
echo ===================================================
echo.
echo [1/2] Launching Backend Server on port 3000...
start "LodgePro Backend (Port 3000)" cmd /k "cd /d ""%~dp0server"" && node server.js"

echo [2/2] Launching Angular Frontend on port 4200...
start "LodgePro Frontend (Port 4200)" cmd /k "cd /d ""%~dp0client"" && npm start"

echo.
echo ===================================================
echo   Both Servers are launching!
echo   - Backend API:       http://localhost:3000
echo   - First Load (Login): http://localhost:4200
echo   - Admin Dashboard:    http://localhost:4200/dashboard
echo ===================================================
echo You can close this launcher window.
pause
