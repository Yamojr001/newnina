@echo off
rem ==============================================================================
rem  Nina Plast ERP - Windows Automated Database Backup Scheduler Runner
rem ==============================================================================
cd /d "%~dp0"
php artisan schedule:run >> storage\logs\database_backup_console.log 2>&1
