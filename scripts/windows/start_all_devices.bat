@echo off
echo ========================================================
echo   Oldy Buddy: Dual Device Runner (Mobile + Emulator)
echo ========================================================
echo.

set ANDROID_HOME=C:\Users\pimpa\AppData\Local\Android\Sdk
set PATH=%PATH%;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator

echo 1. Launching Backend API server on http://0.0.0.0:8000...
if exist "%~dp0..\..\backend\.venv\Scripts\python.exe" (
    start "Oldy Buddy - Backend API" cmd /k "cd /d ""%~dp0..\..\backend"" && .venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
) else (
    start "Oldy Buddy - Backend API" cmd /k "cd /d ""%~dp0..\..\backend"" && python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
)

echo 2. Checking Android Studio Emulator (Medium_Phone_API_37.0)...
"%ANDROID_HOME%\platform-tools\adb.exe" get-state >nul 2>&1
if errorlevel 1 (
    echo Starting Android Studio Emulator in the background...
    start "" "%ANDROID_HOME%\emulator\emulator.exe" -avd Medium_Phone_API_37.0
    echo Waiting for emulator to connect...
    "%ANDROID_HOME%\platform-tools\adb.exe" wait-for-device
    echo Emulator is now online!
) else (
    echo Emulator is already running!
)

echo 3. Setting up port forwarding...
"%ANDROID_HOME%\platform-tools\adb.exe" reverse tcp:8081 tcp:8081
"%ANDROID_HOME%\platform-tools\adb.exe" reverse tcp:8000 tcp:8000

echo.
echo ========================================================
echo 4. Starting Expo Metro Server:
echo    - SCAN the QR code with your Physical Phone (Expo Go)
echo    - PRESS 'a' in this window to open on the Emulator!
echo ========================================================
echo.
cd /d "%~dp0..\..\mobile-app"
npx expo start -c --go
pause
