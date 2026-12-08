@echo off
:: Check for Administrator privileges and elevate if needed
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Requesting Administrator privileges...
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo ========================================================
echo   Configuring Firewall for Oldy Buddy Mobile App
echo ========================================================
echo.

echo 1. Allowing Port 8000 (FastAPI Backend) on all network profiles...
netsh advfirewall firewall delete rule name="Oldy Buddy Backend 8000" >nul 2>&1
netsh advfirewall firewall add rule name="Oldy Buddy Backend 8000" dir=in action=allow protocol=TCP localport=8000 profile=any

echo 2. Allowing Port 8081 (Expo Metro Bundler) on all network profiles...
netsh advfirewall firewall delete rule name="Oldy Buddy Metro 8081" >nul 2>&1
netsh advfirewall firewall add rule name="Oldy Buddy Metro 8081" dir=in action=allow protocol=TCP localport=8081 profile=any

echo 3. Setting Wi-Fi network to Private...
powershell -Command "Get-NetConnectionProfile | Where-Object { $_.InterfaceAlias -eq 'Wi-Fi' } | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue"

echo.
echo ========================================================
echo   SUCCESS! Ports 8000 and 8081 are now open to your phone!
echo ========================================================
echo.
pause
