@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS first.
  pause
  exit /b 1
)
if not exist "node_modules\next\dist\bin\next" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run db:generate
if errorlevel 1 goto failed
call npm.cmd run local
if errorlevel 1 goto failed
exit /b 0
:failed
echo Check the error above. See README.md for local setup.
pause
exit /b 1
