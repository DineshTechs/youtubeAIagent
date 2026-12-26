@echo off
rem Pushes all changes to GitHub without asking anything.
rem Double-click it (Claude runs it after writing files to this PC).
rem First catches up with commits Claude pushed from its cloud copy (see auto-pull.bat).
rem "auto-push.bat quiet" (used by the scheduled task): never waits for a key press.
rem Same safety checks as push-to-github.bat. The result is written to auto-push.log.
rem Commit message: first line of .claude-commit-msg.txt if present (the file is then deleted),
rem otherwise "Update from Claude <date> <time>".
setlocal EnableDelayedExpansion
title Auto push YouTube AI Agent to GitHub
cd /d "%~dp0"
set "QUIET=%~1"
set "GIT_TERMINAL_PROMPT=0"
set "LOG=%~dp0auto-push.log"

where git >nul 2>nul || (> "%LOG%" echo [ERROR] Git is not installed or not on PATH. & goto :fail)
for /f %%B in ('git branch --show-current') do set "BRANCH=%%B"

rem Commits Claude pushed from its cloud copy come first, so this PC never pushes over them.
git fetch -q origin %BRANCH% 2>nul
set "BEHIND=0"
for /f %%N in ('git rev-list --count HEAD..@{u} 2^>nul') do set "BEHIND=%%N"
if not "!BEHIND!"=="0" (
  git pull -q --ff-only origin %BRANCH% > "%TEMP%\yta-pull.txt" 2>&1 || (> "%LOG%" echo [ERROR] This PC is !BEHIND! commits behind GitHub and could not catch up. Nothing was pushed: & type "%TEMP%\yta-pull.txt" >> "%LOG%" & goto :fail)
)

rem Nothing changed and nothing waiting to be pushed: stop here (keeps the last log).
git add -A
git diff --cached --quiet
if not errorlevel 1 (
  set "AHEAD=0"
  for /f %%N in ('git rev-list --count @{u}..HEAD 2^>nul') do set "AHEAD=%%N"
  if "!AHEAD!"=="0" exit /b 0
)

> "%LOG%" echo Auto push started %DATE% %TIME%
>>"%LOG%" echo Branch: %BRANCH%

rem Safety: secrets must never be committed.
git check-ignore -q server/.env || (>>"%LOG%" echo [ERROR] server\.env is NOT ignored by .gitignore. Nothing was pushed. & git reset -q & goto :fail)

set "MSG=Update from Claude %DATE% %TIME%"
if exist ".claude-commit-msg.txt" (
  set /p MSG=<".claude-commit-msg.txt"
  del ".claude-commit-msg.txt"
  git add -A
)

rem .env.example only holds empty placeholders, so it is allowed; any other .env / key file is refused.
git diff --cached --name-only | findstr /i /r "\.env$ \.env\. \.pem$ \.key$" | findstr /v /i /r "\.env\.example$" > "%TEMP%\yta-secrets.txt"
for %%F in ("%TEMP%\yta-secrets.txt") do if %%~zF GTR 0 (
  >>"%LOG%" echo [ERROR] A secrets file is staged. Nothing was pushed:
  type "%TEMP%\yta-secrets.txt" >> "%LOG%"
  del "%TEMP%\yta-secrets.txt"
  git reset -q
  goto :fail
)
del "%TEMP%\yta-secrets.txt" >nul 2>nul

git diff --cached --quiet
if errorlevel 1 (
  git status --short >> "%LOG%"
  git commit -q -m "!MSG!" >> "%LOG%" 2>&1 || (>>"%LOG%" echo [ERROR] Commit failed. & goto :fail)
) else (
  >>"%LOG%" echo No new changes to commit - pushing existing commits.
)

git push -u origin %BRANCH% >> "%LOG%" 2>&1 || (>>"%LOG%" echo [ERROR] Push failed. & goto :fail)
git log -1 --format="Pushed %%h %%s" >> "%LOG%"
>>"%LOG%" echo DONE %DATE% %TIME%
if /i not "%QUIET%"=="quiet" timeout /t 5 >nul
exit /b 0

:fail
>>"%LOG%" echo FAILED %DATE% %TIME%
if /i "%QUIET%"=="quiet" exit /b 1
type "%LOG%"
pause
exit /b 1
