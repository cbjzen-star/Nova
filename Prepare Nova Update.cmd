@echo off
setlocal
cd /d "%~dp0"
if not exist "scripts\town-release.mjs" (
 echo Extract the entire ZIP before running this file.
 pause
 exit /b 1
)
node "%~dp0scripts\town-release.mjs"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
