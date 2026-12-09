@echo off
echo ===================================================
echo Starting Oldy Buddy on Android Studio Emulator...
echo ===================================================

set ANDROID_HOME=C:\Users\pimpa\AppData\Local\Android\Sdk
set ANDROID_SDK_ROOT=C:\Users\pimpa\AppData\Local\Android\Sdk
set PATH=%PATH%;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator

:: Check if an emulator or device is already running
"%ANDROID_HOME%\platform-tools\adb.exe" get-state >nul 2>&1
if errorlevel 1 (
    echo No running Android emulator detected.
    echo Starting your Android Studio AVD (Medium_Phone_API_37.0)...
    start "" "%ANDROID_HOME%\emulator\emulator.exe" -avd Medium_Phone_API_37.0
    echo Waiting for emulator to initialize...
    "%ANDROID_HOME%\platform-tools\adb.exe" wait-for-device
    echo Emulator is now online!
)

echo Configuring reverse port forwarding for Expo (8081) and Backend (8000)...
"%ANDROID_HOME%\platform-tools\adb.exe" reverse tcp:8081 tcp:8081
"%ANDROID_HOME%\platform-tools\adb.exe" reverse tcp:8000 tcp:8000

echo Launching Oldy Buddy on Android Studio...
cd /d "%~dp0..\..\mobile-app"
npx expo start -c --android
pause
