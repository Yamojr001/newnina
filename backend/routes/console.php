<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Automated 6-Hour Database Backup Schedule (00:00, 06:00, 12:00, 18:00)
// Generates 3-way backup copies (local storage, external USB drive, and daily archive) with full logging
Schedule::command('nina:db-backup --trigger=SCHEDULED_6H')
    ->everySixHours()
    ->appendOutputTo(storage_path('logs/database_backup_console.log'));
