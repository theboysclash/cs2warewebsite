@echo off
rem Builds the C++ loader and copies it to backend\public\download
pushd "%~dp0loader"
call build.bat
set RC=%ERRORLEVEL%
popd
exit /b %RC%
