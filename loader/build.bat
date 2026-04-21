@echo off
rem =====================================================================
rem  Builds cs2ware_loader.exe using MSVC (cl.exe) — run from any
rem  Developer Command Prompt for VS, or this script will auto-locate
rem  one via vswhere if available.
rem =====================================================================
setlocal enableextensions

where cl >nul 2>&1
if %errorlevel% neq 0 (
    set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
    if not exist "%VSWHERE%" (
        echo [-] cl.exe not found and vswhere.exe is missing.
        echo     Open a "Developer Command Prompt for VS" and re-run build.bat
        exit /b 1
    )
    for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSINSTALL=%%i"
    if "%VSINSTALL%"=="" (
        echo [-] No VS install with C++ build tools found.
        exit /b 1
    )
    call "%VSINSTALL%\VC\Auxiliary\Build\vcvars64.bat" >nul
)

if not exist out  mkdir out
if not exist "%~dp0..\backend\public\download" mkdir "%~dp0..\backend\public\download"

cl /nologo /std:c++17 /EHsc /O2 /W3 ^
   /DUNICODE /D_UNICODE ^
   /Fe:out\cs2ware_loader.exe ^
   /Fo:out\ ^
   loader.cpp

if %errorlevel% neq 0 (
    echo [-] build failed.
    exit /b 1
)

copy /Y out\cs2ware_loader.exe "%~dp0..\backend\public\download\cs2ware_loader.exe" >nul
echo [+] built out\cs2ware_loader.exe  ^&  copied to backend\public\download\
