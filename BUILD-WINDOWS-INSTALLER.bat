@echo off
setlocal
cd /d "%~dp0"
title Build DestinyHub Live Studio 0.6 Windows Installer

echo ================================================
echo   DESTINYHUB LIVE STUDIO 0.6 - WINDOWS BUILDER
echo ================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed.
  echo Install Node.js 22 LTS from https://nodejs.org/ then run this file again.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Reinstall Node.js 22 LTS and ensure PATH is enabled.
  pause
  exit /b 1
)

echo [1/5] Checking Node.js and npm...
node --version
npm --version

echo.
echo [2/5] Installing project dependencies...
call npm install
if errorlevel 1 goto failed

echo.
echo [3/5] Downloading and verifying the offline KJV Bible...
call npm run download-bible
if errorlevel 1 goto failed

echo.
echo [4/5] Downloading the LGPL FFmpeg helper for Windows...
call npm run download-ffmpeg
if errorlevel 1 goto failed

echo.
echo [5/5] Running project checks...
call npm run check
if errorlevel 1 goto failed

echo.
echo Building the Windows x64 NSIS installer...
call npm run dist
if errorlevel 1 goto failed

echo.
echo ================================================
echo BUILD COMMANDS COMPLETED.
echo Look in the dist folder for the DestinyHub .exe installer.
echo ================================================
echo.
explorer "%~dp0dist"
pause
exit /b 0

:failed
echo.
echo BUILD FAILED. Read the error above, take a screenshot, and send it for troubleshooting.
pause
exit /b 1
