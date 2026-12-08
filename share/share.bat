@echo off
rem Puts a COPY of the CRM on a public internet link. Close both windows to stop sharing.
cd /d "%~dp0"
set "PY=%~dp0..\.venv\Scripts\python.exe"

pushd ..\frontend
call npx vite build --outDir "%~dp0build" --emptyOutDir || (popd & pause & exit /b 1)
popd

"%PY%" setup_share.py || (pause & exit /b 1)

set "PYTHONPATH=%~dp0;%~dp0..\backend"
start "CRM shared server - close to stop" /min "%PY%" -m waitress --listen=127.0.0.1:8770 --trusted-proxy=127.0.0.1 --trusted-proxy-headers=x-forwarded-proto share_wsgi:application

echo.
echo Your public link is the https://....trycloudflare.com address shown below.
echo Logins are in %~dp0LOGINS.txt
echo.
"%~dp0bin\cloudflared.exe" tunnel --url http://127.0.0.1:8770 --logfile "%~dp0tunnel.log"
pause
