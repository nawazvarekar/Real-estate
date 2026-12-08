@echo off
cd /d "%~dp0"
echo Starting Wow Infratech CRM...
start "CRM backend (Django)" /min cmd /k "cd backend && ..\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000"
if not exist frontend\node_modules (cd frontend && call npm install && cd ..)
start "CRM frontend (React)" /min cmd /k "cd frontend && npm run dev"
timeout /t 6 /nobreak >nul
start "" http://127.0.0.1:5173
