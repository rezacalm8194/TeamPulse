@echo off
setlocal EnableExtensions
set "STAGING_SSH=pachim@85.198.53.38"
set "RESULT=1"
set "STATUS_FILE="
cd /d "%~dp0"
if errorlevel 1 (
  echo ERROR: Could not open the staging checkout.
  goto finish
)

set "BRANCH="
for /f "delims=" %%B in ('git branch --show-current') do set "BRANCH=%%B"
if not "%BRANCH%"=="staging" (
  echo ERROR: Deploy requires the staging branch.
  goto finish
)

set "STATUS_FILE=%TEMP%\teampulse-staging-%RANDOM%-%RANDOM%.status"
git status --porcelain --ignore-submodules=none -- . ":(top,exclude,literal)teampulse" > "%STATUS_FILE%"
if errorlevel 1 goto status_error
rem Ignore edits inside teampulse, but still check its gitlink and any staged changes.
git status --porcelain --ignore-submodules=dirty -- teampulse >> "%STATUS_FILE%"
if errorlevel 1 goto status_error
for %%F in ("%STATUS_FILE%") do if not "%%~zF"=="0" (
  echo ERROR: Commit or remove the changes below before deploying staging.
  type "%STATUS_FILE%"
  goto finish
)

set "RELEASE="
for /f "delims=" %%H in ('git rev-parse --verify HEAD') do set "RELEASE=%%H"
if not defined RELEASE (
  echo ERROR: Could not determine the staging commit.
  goto finish
)

echo Pushing %RELEASE% to origin/staging...
git push --no-force --no-follow-tags --recurse-submodules=no origin "%RELEASE%:refs/heads/staging"
if errorlevel 1 (
  echo ERROR: Push to origin/staging failed. Nothing was deployed.
  goto finish
)

echo Deploying %RELEASE% to /home/pachim/staging.teampulse.ir...
ssh -o BatchMode=yes -o ConnectTimeout=20 %STAGING_SSH% "bash -s -- %RELEASE%" < "%~dp0scripts\pachim-deploy-staging.sh"
if errorlevel 1 (
  echo ERROR: The commit was pushed, but the staging deployment failed.
  goto finish
)
echo Staging deployment completed.
set "RESULT=0"
goto finish

:status_error
echo ERROR: Could not verify that the staging checkout is clean.

:finish
if defined STATUS_FILE if exist "%STATUS_FILE%" del /q "%STATUS_FILE%"
echo.
pause
exit /b %RESULT%
