@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ==================================================
echo    Plant Stake Printer - Windows Launcher
echo ==================================================
echo.

if not exist "dist\label-live-app\browser\index.html" if not exist "dist\plant-stake-printer\browser\index.html" (
    echo [INFO] First-time build setup required...
    where npm >nul 2>nul
    if %errorlevel% neq 0 (
        echo [ERROR] Node.js and npm are required for first-time build.
        echo Please install Node.js from https://nodejs.org/
        pause
        exit /b 1
    )
    if not exist "node_modules" (
        echo [INFO] Installing dependencies (npm install)...
        call npm install
    )
    echo [INFO] Building application (npm run build)...
    call npm run build
)

set PORT=4200

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Python 3 is required to run the local server.
    echo Please install Python from https://www.python.org/
    pause
    exit /b 1
)

echo [INFO] Launching Plant Stake Printer on http://localhost:%PORT%...
start "Plant Stake Printer Server" python "%~dp0server.py" %PORT%

timeout /t 2 >nul
start http://localhost:%PORT%

echo.
echo ==================================================
echo    Application is running at http://localhost:%PORT%
echo ==================================================
echo.
