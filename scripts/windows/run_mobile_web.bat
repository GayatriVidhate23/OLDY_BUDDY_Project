@echo off
echo Starting Oldy Buddy Mobile App in Web Browser...
cd /d "%~dp0..\..\mobile-app"
npx expo start --web
pause
