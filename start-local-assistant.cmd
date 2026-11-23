@echo off
setlocal
where.exe node.exe >nul 2>&1
if errorlevel 1 goto nodeRequired
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 goto nodeRequired
node.exe "%~dp0scripts\start-local-assistant.mjs"
set "qinglanExitCode=%ERRORLEVEL%"
if not "%qinglanExitCode%"=="0" pause
exit /b %qinglanExitCode%

:nodeRequired
echo Install Node.js 24 LTS and open this file again.
pause
exit /b 1
