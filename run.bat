@echo off
cd /d "%~dp0"
if exist "dist\win-unpacked\Nova.exe" (
  start "" "dist\win-unpacked\Nova.exe"
) else (
  start "" "node_modules\electron\dist\electron.exe" .
)
