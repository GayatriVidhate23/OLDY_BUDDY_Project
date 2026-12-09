@echo off
echo Starting Oldy Buddy Mobile App for Expo Go...
cd /d "%~dp0..\..\mobile-app"
npx expo start -c --go
pause
