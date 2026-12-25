@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0setup-env.bat" call "%~dp0setup-env.bat"
python tools\build.py
if errorlevel 1 (
  pause
  exit /b 1
)
python tools\run_beeb.py
if errorlevel 1 pause
