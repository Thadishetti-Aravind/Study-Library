@echo off
title Study Library - Local Server
echo ===================================================
echo   Study Library (Google Drive Academic Library)
echo ===================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies for the first time...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection and retry.
    pause
    exit /b 1
  )
)

echo.
echo Local laptop URL:
echo   http://localhost:3000
echo.
echo Detected local network IPv4 addresses (for mobile hotspot reference):
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
  echo   http://%%a:3000
)
echo.
echo NOTE: Press Ctrl+C in this window to stop Study Library.
echo       All uploaded documents stay permanently in your Google Drive.
echo.

call npm run dev
pause
