@echo off
title LectureLens Local Server
color 0b
cls
echo ==========================================================
echo        LECTURELENS -- AI STUDY NOTE & QUIZ ENGINE
echo ==========================================================
echo.
echo  Starting production server...
echo.
echo  Access URLs:
echo    - Localhost:   http://localhost:5000/
echo    - Wi-Fi / LAN: http://192.168.0.101:5000/
echo.
echo  Opening in your default browser...
start http://localhost:5000/
echo.
echo  Press Ctrl+C anytime to stop the server.
echo ==========================================================
echo.
set PORT=5000
set HOST=0.0.0.0
node server.js
pause
