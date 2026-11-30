<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Services\DatabaseBackupService;

class DatabaseBackupCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'nina:db-backup 
                            {--trigger=SCHEDULED_6H : Trigger type: SCHEDULED_6H, DAILY, or MANUAL} 
                            {--user= : User or operator who initiated the backup} 
                            {--manual : Flag indicating manual execution}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Create a database backup snapshot across 3 locations (local, external drive, and daily archive) with 6-hour logging';

    /**
     * Execute the console command.
     */
    public function handle(DatabaseBackupService $backupService)
    {
        $isManual = (bool) $this->option('manual');
        $trigger = $isManual ? 'MANUAL' : (string) $this->option('trigger');
        $user = $this->option('user') ?: ($isManual ? 'Admin Operator' : 'Automated 6-Hour Scheduler');

        $this->info("Starting Nina ERP Database Backup ({$trigger})...");

        try {
            $backup = $backupService->runBackup($trigger, $user, '127.0.0.1');

            $this->info("--------------------------------------------------");
            $this->info("Backup Status:       {$backup->status}");
            $this->info("Archive File:        {$backup->filename}");
            $this->info("Compressed Size:     {$backup->file_size_formatted}");
            $this->info("Duration:            {$backup->duration_seconds}s");
            $this->info("Destinations:        {$backup->destinations_summary}");
            if ($backup->error_message) {
                $this->warn("Notice:              {$backup->error_message}");
            }
            $this->info("--------------------------------------------------");
            $this->info("Database backup completed successfully.");

            return Command::SUCCESS;
        } catch (\Throwable $e) {
            $this->error("Backup failed: " . $e->getMessage());
            return Command::FAILURE;
        }
    }
}
