@echo off
rem ──────────────────────────────────────────────────────────────────
rem  push cs2ware to GitHub for the first time
rem
rem  usage: push-to-github.bat <github-username> <repo-name>
rem  example: push-to-github.bat evan cs2ware
rem ──────────────────────────────────────────────────────────────────

if "%~1"=="" goto usage
if "%~2"=="" goto usage

set USER=%~1
set REPO=%~2
set URL=https://github.com/%USER%/%REPO%.git

echo.
echo [ cs2ware push-to-github ]
echo   user : %USER%
echo   repo : %REPO%
echo   url  : %URL%
echo.

git remote remove origin >nul 2>&1
git remote add origin %URL%
if errorlevel 1 (
    echo [-] could not set remote
    exit /b 1
)

git branch -M main
git push -u origin main
if errorlevel 1 (
    echo.
    echo [-] push failed. most common fixes:
    echo     1. create the repo first at https://github.com/new (name it %REPO%, keep it empty)
    echo     2. sign in via  git credential-manager configure  or browser prompt
    exit /b 1
)

echo.
echo [+] pushed to %URL%
echo     next: https://dashboard.render.com/blueprints  (pick this repo)
exit /b 0

:usage
echo usage: push-to-github.bat ^<github-username^> ^<repo-name^>
echo example: push-to-github.bat evan cs2ware
exit /b 1
