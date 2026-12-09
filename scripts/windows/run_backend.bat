@echo off
echo Starting Oldy Buddy FastAPI Backend on http://0.0.0.0:8000...
cd /d "%~dp0..\..\backend"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
) else (
    python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
)
pause
