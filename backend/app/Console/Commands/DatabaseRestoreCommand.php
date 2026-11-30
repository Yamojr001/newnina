<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Services\DatabaseBackupService;
use Illuminate\Support\Facades\File;

class DatabaseRestoreCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'nina:db-restore 
                            {file? : Path to the .sql.gz or .sql backup file} 
                            {--latest : Automatically restore the latest backup snapshot} 
                            {--force : Bypass interactive safety confirmation prompt}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Restore MySQL database from a .sql.gz or .sql snapshot file';

    /**
     * Execute the console command.
     */
    public function handle(DatabaseBackupService $backupService)
    {
        $filePath = $this->argument('file');
        $useLatest = (bool) $this->option('latest');
        $force = (bool) $this->option('force');

        if ($useLatest) {
            $filePath = $backupService->getLatestBackupFilePath();
            if (!$filePath) {
                $this->error("No backup snapshot files found on local storage or external drive.");
                return Command::FAILURE;
            }
            $this->info("Found latest backup snapshot: {$filePath}");
        }

        if (empty($filePath)) {
            $this->error("Please specify a backup file path or pass --latest to restore the most recent snapshot.");
            $this->line("Example: php artisan nina:db-restore storage/app/backups/local/nina_db_backup_2026-11-08_192529.sql.gz");
            $this->line("Example: php artisan nina:db-restore --latest");
            return Command::FAILURE;
        }

        if (!File::exists($filePath)) {
            $this->error("Backup file does not exist: {$filePath}");
            return Command::FAILURE;
        }

        $filename = basename($filePath);
        $fileSize = $backupService->formatBytes(filesize($filePath));

        $this->warn("==================================================");
        $this->warn("        CRITICAL DATABASE RESTORATION NOTICE       ");
        $this->warn("==================================================");
        $this->line("Target Database:  " . config('database.connections.mysql.database'));
        $this->line("Backup Snapshot:  {$filename} ({$fileSize})");
        $this->line("File Path:        {$filePath}");
        $this->warn("Restoring will OVERWRITE and REPLACE existing database tables and records!");

        if (!$force && !$this->confirm('Are you ABSOLUTELY SURE you want to restore and overwrite the database?', false)) {
            $this->info("Database restore aborted by user.");
            return Command::SUCCESS;
        }

        $this->info("Restoring database from {$filename}... Please wait.");

        try {
            $result = $backupService->restoreBackup($filePath, 'CLI Operator (' . get_current_user() . ')', '127.0.0.1');

            $this->info("--------------------------------------------------");
            $this->info("Restore Status:   SUCCESS");
            $this->info("Snapshot File:    {$result['file']}");
            $this->info("Duration:         {$result['duration']}s");
            $this->info("--------------------------------------------------");
            $this->info("Database restoration completed successfully.");

            return Command::SUCCESS;
        } catch (\Throwable $e) {
            $this->error("Database restoration failed: " . $e->getMessage());
            return Command::FAILURE;
        }
    }
}
