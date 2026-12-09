@echo off
echo Starting Oldy Buddy Voice Companion (Terminal Text + Soft Female Voice)...
cd /d "%~dp0..\..\backend"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" scripts\test_voice_speaker.py
) else (
    python scripts\test_voice_speaker.py
)
pause
