@echo off
echo ========================================================
echo Installing Oldy Buddy Signed APK to Android Emulator...
echo ========================================================

set ANDROID_HOME=C:\Users\pimpa\AppData\Local\Android\Sdk
set PATH=%PATH%;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator

:: Check if device is connected
"%ANDROID_HOME%\platform-tools\adb.exe" get-state >nul 2>&1
if errorlevel 1 (
    echo Starting Android Studio Emulator (Medium_Phone_API_37.0)...
    start "" "%ANDROID_HOME%\emulator\emulator.exe" -avd Medium_Phone_API_37.0
    echo Waiting for emulator to start...
    "%ANDROID_HOME%\platform-tools\adb.exe" wait-for-device
)

echo Port forwarding backend API (8000)...
"%ANDROID_HOME%\platform-tools\adb.exe" reverse tcp:8000 tcp:8000

echo Installing OldyBuddy.apk...
cd /d "%~dp0..\..\releases"
"%ANDROID_HOME%\platform-tools\adb.exe" install -r OldyBuddy.apk
echo.
echo Launching Oldy Buddy on emulator...
"%ANDROID_HOME%\platform-tools\adb.exe" shell monkey -p com.oldybuddy.app -c android.intent.category.LAUNCHER 1
echo.
echo Done! App is now running on your Android Studio emulator.
pause
