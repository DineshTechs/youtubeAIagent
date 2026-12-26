@echo off
rem Brings the newest commits from GitHub to this PC.
rem Claude runs it after pushing from its cloud copy (when this PC is on), or double-click it.
rem It never overwrites your work: if files were changed here and not pushed, nothing is pulled.
rem The result is written to auto-pull.log.
setlocal
title Auto pull YouTube AI Agent from GitHub
cd /d "%~dp0"
set "GIT_TERMINAL_PROMPT=0"
set "LOG=%~dp0auto-pull.log"
> "%LOG%" echo Auto pull started %DATE% %TIME%
where git >nul 2>nul || (>>"%LOG%" echo [ERROR] Git is not installed or not on PATH. & goto :fail)
for /f %%B in ('git branch --show-current') do set "BRANCH=%%B"
>>"%LOG%" echo Branch: %BRANCH%
git diff --quiet && git diff --cached --quiet || (>>"%LOG%" echo [STOPPED] Files were changed on this PC and not pushed yet, so nothing was pulled: & git status --short >> "%LOG%" & goto :fail)
git pull --ff-only origin %BRANCH% >> "%LOG%" 2>&1 || (>>"%LOG%" echo [ERROR] Pull failed. & goto :fail)
git fetch -q --prune origin >nul 2>nul
git log -1 --format="Now at %%h %%s" >> "%LOG%"
>>"%LOG%" echo DONE %DATE% %TIME%
exit /b 0

:fail
>>"%LOG%" echo FAILED %DATE% %TIME%
exit /b 1
