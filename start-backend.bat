@echo off
rem Starts the backend API on http://localhost:4000
pushd "%~dp0backend"
if not exist node_modules (
    echo [*] installing backend deps (first run)...
    call npm install
)
if not exist .env (
    echo [*] creating .env from .env.example
    copy /Y .env.example .env >nul
)
call npm run start
popd
