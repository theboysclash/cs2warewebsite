@echo off
rem Starts the Vite dev server on http://localhost:5173
pushd "%~dp0frontend"
if not exist node_modules (
    echo [*] installing frontend deps (first run)...
    call npm install
)
call npm run dev
popd
