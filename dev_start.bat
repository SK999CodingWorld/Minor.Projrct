@echo off
title GigaChad AI - Development Server (Hot Reload)
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at venv!
    pause
    exit /b 1
)

venv\Scripts\python.exe check_env.py
set FLASK_ENV=development
set TEMPLATES_AUTO_RELOAD=1
echo Starting Flask development server with hot reload on http://127.0.0.1:5000 ...
venv\Scripts\python.exe backend\app.py
pause
