@echo off
title Echoza Notifier setup
echo.
echo   [Echoza] Notification app setup
echo   ---------------------------------
echo   This installs the Echoza Notifier - a tiny background app
echo   that shows your Echoza messages as Windows notifications,
echo   even when Chrome is fully closed.
echo.
echo   It only creates files in your AppData\Echoza folder and
echo   one entry that starts it at login. No other changes.
echo   This file deletes itself when done.
echo.

set "ECHOZA_DIR=%APPDATA%\Echoza"
if not exist "%ECHOZA_DIR%" mkdir "%ECHOZA_DIR%"

echo   Downloading the notifier...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { Invoke-WebRequest -Uri 'https://echozachat.com/echoza-notifier.ps1' -OutFile \"$env:APPDATA\Echoza\echoza-notifier.ps1" -UseBasicParsing; Write-Host 'DOWNLOADED' } catch { Write-Host ('DOWNLOAD FAILED: ' + $_.Exception.Message); exit 1 }"
if errorlevel 1 (
  echo.
  echo   [!] Could not download the notifier. Check your internet and try again.
  echo.
  pause
  exit /b 1
)

echo   Adding auto-start entry...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$run='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Set-ItemProperty -Path $run -Name 'EchozaNotifier' -Value 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%APPDATA%\Echoza\echoza-notifier.ps1\"'; Write-Host 'AUTOSTART SET'"
if errorlevel 1 (
  echo.
  echo   [!] Could not set the auto-start entry.
  echo.
  pause
  exit /b 1
)

echo.
echo   Now enter your Echoza username and password in the next
echo   window. This connects the notifier to your account.
echo   The password is never saved.
echo.
pause
echo   Opening setup...
start "" powershell -NoProfile -ExecutionPolicy Bypass -File "%ECHOZA_DIR%\echoza-notifier.ps1" -Setup
echo   Done! Echoza Notifier is installed and will start with Windows.
echo   You can close this window.
echo.
start /b cmd /c "timeout /t 3 /nobreak >nul & del /f /q ""%~f0"""
exit /b 0
