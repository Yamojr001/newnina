@echo off
rem ==============================================================================
rem  Nina Plast ERP - Windows Task Scheduler Auto-Installer
rem  Registers a Windows Task to execute 'php artisan schedule:run' every 5 mins.
rem ==============================================================================
echo ==============================================================================
echo   Nina Plast ERP - Windows Automated Backup Task Installer
echo ==============================================================================
echo.

set TASK_NAME=NinaERP_DatabaseBackup
set BATCH_PATH=%~dp0run-backup-schedule.bat

echo Setting up scheduled task: %TASK_NAME%
echo Runner script: %BATCH_PATH%
echo.

schtasks /create /tn "%TASK_NAME%" /tr "\"%BATCH_PATH%\"" /sc minute /mo 5 /f /rl HIGHEST

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ==============================================================================
    echo [SUCCESS] Windows Task '%TASK_NAME%' has been successfully registered!
    echo The Windows Task Scheduler will run the backup runner every 5 minutes.
    echo Backups will execute automatically at 00:00, 06:00, 12:00, and 18:00 daily.
    echo ==============================================================================
) else (
    echo.
    echo [NOTICE] If permission was denied, please right-click this batch file
    echo and select 'Run as administrator'.
)

echo.
pause
