@echo off
echo ========================================================
echo   Starting Oldy Buddy Backend and Mobile App Together
echo ========================================================
echo.
echo 1. Launching Backend API server on http://0.0.0.0:8000...
if exist "%~dp0..\..\backend\.venv\Scripts\python.exe" (
    start "Oldy Buddy - Backend API" cmd /k "cd /d ""%~dp0..\..\backend"" && "".venv\Scripts\python.exe"" -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
) else (
    start "Oldy Buddy - Backend API" cmd /k "cd /d ""%~dp0..\..\backend"" && python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
)

echo 2. Launching Expo Mobile App Dev Server (Expo Go)...
start "Oldy Buddy - Mobile App" cmd /k "cd /d ""%~dp0..\..\mobile-app"" && npx expo start -c --go"

echo.
echo Both services have launched in their own terminal windows!

