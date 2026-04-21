@echo off
setlocal enabledelayedexpansion

rem ──────────────────────────────────────────────────────────────────
rem  cs2ware backend → Fly.io
rem
rem  usage:  deploy-to-fly.bat <admin_password>
rem  example: deploy-to-fly.bat hunter2
rem ──────────────────────────────────────────────────────────────────

if "%~1"=="" (
    echo usage: deploy-to-fly.bat ^<admin-password^>
    echo example: deploy-to-fly.bat hunter2
    echo.
    echo the password is for logging into /admin on your website.
    exit /b 1
)

set ADMIN_PW=%~1

rem ── 0. check flyctl is installed ──────────────────────────────────
where flyctl >nul 2>nul
if errorlevel 1 (
    echo [-] flyctl is not installed.
    echo     install it with:
    echo       iwr https://fly.io/install.ps1 -useb ^| iex
    echo     then open a new PowerShell and run this script again.
    exit /b 1
)

rem ── 1. make sure we're logged in ──────────────────────────────────
flyctl auth whoami >nul 2>nul
if errorlevel 1 (
    echo [*] you need to sign in to Fly.io first
    flyctl auth login
    if errorlevel 1 exit /b 1
)

rem ── 2. create the app (re-runnable: errors if it exists, that's OK) ──
echo.
echo [*] creating the Fly app (skip if already created)
flyctl launch --no-deploy --copy-config --yes --name cs2ware-api
if errorlevel 1 (
    echo [!] if the name was taken, edit fly.toml and change 'app = ...' to something unique, then re-run.
    echo     continuing in case the app already exists...
)

rem ── 3. create the persistent volume (1 GB) ────────────────────────
echo.
echo [*] creating the persistent volume cs2ware_data (1 GB)
flyctl volumes list | findstr /I "cs2ware_data" >nul
if errorlevel 1 (
    flyctl volumes create cs2ware_data --size 1 --region ord --yes
) else (
    echo     volume already exists, skipping
)

rem ── 4. generate a JWT secret if we don't have one ─────────────────
echo.
echo [*] setting secrets
for /f "delims=" %%a in ('powershell -NoProfile -Command "[Convert]::ToBase64String((1..48 ^| ForEach-Object {Get-Random -Maximum 256}))"') do set JWT=%%a

flyctl secrets set ^
    JWT_SECRET="!JWT!" ^
    ADMIN_BOOTSTRAP_PASSWORD="%ADMIN_PW%" ^
    ALLOWED_ORIGINS=""
if errorlevel 1 exit /b 1

rem ── 5. deploy ─────────────────────────────────────────────────────
echo.
echo [*] deploying
flyctl deploy --yes
if errorlevel 1 exit /b 1

rem ── 6. done ───────────────────────────────────────────────────────
echo.
echo ──────────────────────────────────────────────────────────────────
for /f "delims=" %%a in ('flyctl status --json ^| powershell -NoProfile -Command "$j=$input | ConvertFrom-Json; \"https://$($j.Hostname)\""') do set HOST=%%a
echo [+] deployed:  !HOST!
echo [+] health  :  !HOST!/api/health
echo.
echo next steps:
echo   1. open  !HOST!/api/health  in your browser — expect {ok:true,...}
echo   2. deploy the frontend on Vercel with VITE_API_URL=!HOST!
echo   3. come back and run:
echo        flyctl secrets set ALLOWED_ORIGINS="https://your-vercel-url.vercel.app"
echo   4. rebuild the loader:
echo        cd ..\loader  ^&^&  build-prod.bat !HOST:https://=!
echo ──────────────────────────────────────────────────────────────────

endlocal
