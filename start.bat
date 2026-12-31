@echo off
title 3D Ski Resort - Local Server

cd /d "%~dp0"
set "URL=http://127.0.0.1:5173"

if not exist "package.json" goto :MISSING_DIR

netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul
if %errorlevel%==0 goto :ALREADY_RUNNING

if exist "node_modules\.bin\vite.cmd" goto :START_SERVER
echo Installing npm dependencies (first run)...
call npm install
if errorlevel 1 goto :INSTALL_FAILED

:START_SERVER
echo Starting 3D Ski Resort local server at %URL% ...
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start "" "%URL%""
call npm run dev -- --port 5173 --strictPort
pause
exit /b 0

:ALREADY_RUNNING
echo Server is already running on port 5173. Opening browser...
start "" "%URL%"
exit /b 0

:INSTALL_FAILED
echo [ERROR] npm install failed.
pause
exit /b 1

:MISSING_DIR
echo [ERROR] package.json not found in: %~dp0
pause
exit /b 1


