@echo off
title GigaChad AI - Local Server Deployment
echo ===================================================
echo   Deploying GigaChad AI Notes Agent Locally
echo ===================================================
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at venv!
    echo Please make sure the venv is installed.
    pause
    exit /b 1
)

echo Starting Flask server on http://localhost:5000 ...
start "" "http://127.0.0.1:5000"
venv\Scripts\python.exe backend\app.py
pause
