@echo off
echo ========================================================
echo   Starting Oldy Buddy Backend and Mobile App Together
echo ========================================================
echo.
echo 1. Launching Backend API server on http://localhost:8000...
start "Oldy Buddy - Backend API" cmd /k "cd /d ""%~dp0backend"" && python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"

echo 2. Launching Expo Mobile App Dev Server (Expo Go)...
start "Oldy Buddy - Mobile App" cmd /k "cd /d ""%~dp0mobile-app"" && npx expo start -c --go"

echo.
echo Both services have launched in their own terminal windows!

