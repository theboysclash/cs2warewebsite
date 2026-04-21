@echo off
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat"
if not exist out mkdir out
cl /nologo /std:c++17 /EHsc /O2 /W3 /DUNICODE /D_UNICODE /D_CRT_SECURE_NO_WARNINGS ^
   /Fe:out\cs2ware_loader.exe /Fo:out\ loader.cpp ^
   /link /SUBSYSTEM:WINDOWS /ENTRY:wWinMainCRTStartup
if %errorlevel% neq 0 exit /b %errorlevel%
echo [+] built out\cs2ware_loader.exe
copy /Y out\cs2ware_loader.exe "%~dp0..\backend\public\download\cs2ware_loader.exe" >nul
echo [+] copied to backend\public\download\
