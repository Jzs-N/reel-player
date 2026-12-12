@echo off
setlocal
cd /d "%~dp0"

set "PY=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if not exist "%PY%" set "PY=python"

if not exist "bin\ffmpeg.exe" (
  echo Missing bin\ffmpeg.exe. Please restore the bin folder.
  pause
  exit /b 1
)

start "" /min "%PY%" "%~dp0app\server.py" --open
exit /b 0
