@echo off
rem ──────────────────────────────────────────────────────────────────
rem  build a production loader that talks to your live API
rem
rem  usage:   build-prod.bat <api-host>
rem  example: build-prod.bat cs2ware-api.onrender.com
rem ──────────────────────────────────────────────────────────────────

if "%~1"=="" (
    echo usage: build-prod.bat ^<api-host^>
    echo example: build-prod.bat cs2ware-api.onrender.com
    exit /b 1
)

set API_HOST=%~1

call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat"
if not exist out mkdir out

cl /nologo /std:c++17 /EHsc /O2 /W3 /DUNICODE /D_UNICODE /D_CRT_SECURE_NO_WARNINGS ^
   /DCS2W_API_HOST=L\"%API_HOST%\" /DCS2W_API_PORT=443 /DCS2W_USE_HTTPS=1 ^
   /Fe:out\cs2ware_loader.exe /Fo:out\ loader.cpp ^
   /link /SUBSYSTEM:WINDOWS /ENTRY:wWinMainCRTStartup

if %errorlevel% neq 0 exit /b %errorlevel%

echo [+] built production loader pointing at https://%API_HOST%
echo     out\cs2ware_loader.exe
copy /Y out\cs2ware_loader.exe "%~dp0..\backend\public\download\cs2ware_loader.exe" >nul
echo [+] copied to backend\public\download\
