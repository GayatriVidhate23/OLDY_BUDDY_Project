@echo off
cd /d "%~dp0..\..\backend"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" scripts\get_code.py
) else (
    python scripts\get_code.py
)
pause
