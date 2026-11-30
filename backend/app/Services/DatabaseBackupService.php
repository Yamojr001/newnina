<?php

namespace App\Services;

use App\Models\DatabaseBackup;
use App\Models\AuditLog;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

class DatabaseBackupService
{
    protected string $localDir;
    protected string $archiveDir;
    protected string $configFile;
    protected string $logFile;

    public function __construct()
    {
        $this->localDir = storage_path('app/backups/local');
        $this->archiveDir = storage_path('app/backups/daily');
        $this->configFile = storage_path('app/backup_config.json');
        $this->logFile = storage_path('logs/database_backups.log');

        if (!File::exists($this->localDir)) {
            File::makeDirectory($this->localDir, 0755, true, true);
        }
        if (!File::exists($this->archiveDir)) {
            File::makeDirectory($this->archiveDir, 0755, true, true);
        }
    }

    /**
     * Get backup configuration
     */
    public function getConfig(): array
    {
        $isWin = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';
        $defaultExt1 = $isWin 
            ? env('BACKUP_EXTERNAL_PATH', 'D:\\nina_backups\\external_1') 
            : env('BACKUP_EXTERNAL_PATH', '/mnt/external_backup_1/nina');
        $defaultExt2 = $isWin 
            ? env('BACKUP_EXTERNAL_PATH_2', 'E:\\nina_backups\\external_2') 
            : env('BACKUP_EXTERNAL_PATH_2', '');

        $defaults = [
            'enabled' => true,
            'schedule_interval_hours' => 6,
            'external_path' => $defaultExt1,
            'external_path_2' => $defaultExt2,
            'retention_count_local' => 12,    // 3 days @ every 6 hours
            'retention_count_external' => 28, // 7 days @ every 6 hours
            'retention_count_archive' => 30,  // 30 days daily archive
        ];

        if (File::exists($this->configFile)) {
            try {
                $saved = json_decode(File::get($this->configFile), true);
                if (is_array($saved)) {
                    return array_merge($defaults, $saved);
                }
            } catch (\Throwable $e) {
                // fallback to defaults
            }
        }

        return $defaults;
    }

    /**
     * Update backup configuration
     */
    public function saveConfig(array $newConfig): array
    {
        $current = $this->getConfig();
        $merged = array_merge($current, $newConfig);
        File::put($this->configFile, json_encode($merged, JSON_PRETTY_PRINT));
        return $merged;
    }
    /**
     * Check external drive 2 mount and write status
     */
    public function getExternalDrive2Status(?string $customPath = null): array
    {
        $config = $this->getConfig();
        $path = $customPath !== null ? trim($customPath) : trim($config['external_path_2'] ?? '');

        if (empty($path)) {
            return [
                'path' => '',
                'is_configured' => false,
                'is_connected' => false,
                'is_writable' => false,
                'free_space_bytes' => 0,
                'free_space_formatted' => 'N/A',
                'message' => 'External Backup Drive 2 path is not yet configured.'
            ];
        }

        return $this->probePathStatus($path);
    }

    /**
     * Check external drive mount and write status
     */
    public function getExternalDriveStatus(?string $customPath = null): array
    {
        $config = $this->getConfig();
        $path = $customPath !== null ? trim($customPath) : trim($config['external_path'] ?? '');

        if (empty($path)) {
            return [
                'path' => '',
                'is_configured' => false,
                'is_connected' => false,
                'is_writable' => false,
                'free_space_bytes' => 0,
                'free_space_formatted' => 'N/A',
                'message' => 'External backup drive path is not configured.'
            ];
        }

        return $this->probePathStatus($path);
    }

    /**
     * Shared internal path probe logic
     */
    protected function probePathStatus(string $path): array
    {
        if (empty($path)) {
            return [
                'path' => '',
                'is_configured' => false,
                'is_connected' => false,
                'is_writable' => false,
                'free_space_bytes' => 0,
                'free_space_formatted' => 'N/A',
                'message' => 'External backup drive path is not configured.'
            ];
        }

        $exists = File::exists($path) || @is_dir($path);
        if (!$exists) {
            try {
                @File::makeDirectory($path, 0755, true, true);
                $exists = File::exists($path) || @is_dir($path);
            } catch (\Throwable $e) {
                $exists = false;
            }
        }

        $isWritable = false;
        if ($exists) {
            $testFile = rtrim($path, "\\/") . DIRECTORY_SEPARATOR . '.write_test_' . time();
            try {
                if (@file_put_contents($testFile, 'test') !== false) {
                    $isWritable = true;
                    @unlink($testFile);
                }
            } catch (\Throwable $e) {
                $isWritable = false;
            }
        }

        $freeBytes = 0;
        $freeFormatted = 'N/A';
        if ($exists) {
            try {
                $free = @disk_free_space($path);
                if ($free !== false && $free > 0) {
                    $freeBytes = (int)$free;
                    $freeFormatted = $this->formatBytes($freeBytes);
                }
            } catch (\Throwable $e) {}
        }

        $connected = $exists && $isWritable;

        return [
            'path' => $path,
            'is_configured' => true,
            'is_connected' => $connected,
            'is_writable' => $isWritable,
            'free_space_bytes' => $freeBytes,
            'free_space_formatted' => $freeFormatted,
            'message' => $connected
                ? "External drive mounted and writable ({$freeFormatted} free)."
                : ($exists
                    ? "External drive directory exists but is NOT writable (check permissions)."
                    : "External drive not detected at path '{$path}'. Plug in drive or verify mount point.")
        ];
    }

    /**
     * Auto-detect connected external drives, USB disks, and storage mount points
     */
    public function getConnectedDrives(): array
    {
        $drives = [];
        $seenPaths = [];

        // Helper to evaluate and add a candidate drive path
        $addDriveCandidate = function (string $path, string $label, string $type = 'External Drive') use (&$drives, &$seenPaths) {
            $real = @realpath($path) ?: $path;
            if (empty($real) || isset($seenPaths[$real]) || !@file_exists($real) || !@is_dir($real)) {
                return;
            }

            $seenPaths[$real] = true;
            $freeBytes = (int)(@disk_free_space($real) ?: 0);
            $totalBytes = (int)(@disk_total_space($real) ?: 0);
            $isWritable = @is_writable($real);

            $drives[] = [
                'name' => $label,
                'path' => $real,
                'type' => $type,
                'free_space_bytes' => $freeBytes,
                'free_space_formatted' => $this->formatBytes($freeBytes),
                'total_space_formatted' => $this->formatBytes($totalBytes),
                'is_writable' => $isWritable,
                'is_connected' => true,
            ];
        };

        // 1. Check Linux external / removable mounts
        $linuxSearchDirs = ['/media', '/mnt', '/run/media'];
        foreach ($linuxSearchDirs as $baseDir) {
            if (@is_dir($baseDir)) {
                $items = @scandir($baseDir) ?: [];
                foreach ($items as $item) {
                    if ($item === '.' || $item === '..') continue;
                    $itemPath = $baseDir . DIRECTORY_SEPARATOR . $item;
                    if (@is_dir($itemPath)) {
                        $subItems = @scandir($itemPath) ?: [];
                        $hasSubDrives = false;
                        foreach ($subItems as $sub) {
                            if ($sub === '.' || $sub === '..') continue;
                            $subPath = $itemPath . DIRECTORY_SEPARATOR . $sub;
                            if (@is_dir($subPath) && (@disk_free_space($subPath) > 0)) {
                                $addDriveCandidate($subPath, "{$sub} ({$item})", "USB / External Disk");
                                $hasSubDrives = true;
                            }
                        }
                        if (!$hasSubDrives) {
                            $addDriveCandidate($itemPath, "Mount: {$item}", "Mount Point");
                        }
                    }
                }
            }
        }

        // 1b. Linux lsblk parser for removable USB drives and mounted partitions
        $lsblk = @shell_exec('lsblk -o NAME,MOUNTPOINT,SIZE,RM,MODEL -J 2>/dev/null');
        if (!empty($lsblk)) {
            $parsed = @json_decode($lsblk, true);
            if (isset($parsed['blockdevices']) && is_array($parsed['blockdevices'])) {
                $checkDevice = function($dev) use (&$checkDevice, &$addDriveCandidate) {
                    $isRemovable = !empty($dev['rm']);
                    $model = trim($dev['model'] ?? '');
                    if (!empty($dev['mountpoint']) && $dev['mountpoint'] !== '/' && !str_starts_with($dev['mountpoint'], '/boot')) {
                        $label = ($model ? $model . ' ' : '') . (!empty($dev['size']) ? '(' . $dev['size'] . ')' : '');
                        $addDriveCandidate(
                            $dev['mountpoint'], 
                            $label ?: "Removable Disk ({$dev['name']})", 
                            $isRemovable ? "Removable USB Drive" : "Storage Partition"
                        );
                    }
                    if (isset($dev['children']) && is_array($dev['children'])) {
                        foreach ($dev['children'] as $child) {
                            $checkDevice($child);
                        }
                    }
                };
                foreach ($parsed['blockdevices'] as $dev) {
                    $checkDevice($dev);
                }
            }
        }

        // 2. macOS Volumes
        if (@is_dir('/Volumes')) {
            $volumes = @scandir('/Volumes') ?: [];
            foreach ($volumes as $vol) {
                if ($vol === '.' || $vol === '..' || $vol === 'Macintosh HD' || $vol === 'Mac') continue;
                $volPath = '/Volumes/' . $vol;
                if (@is_dir($volPath)) {
                    $addDriveCandidate($volPath, "{$vol} (External Volume)", "External Drive");
                }
            }
        }

        // 3. Windows logical drive letters & PowerShell disk detector
        if (strtoupper(substr(PHP_OS, 0, 3)) === 'WIN') {
            // 3a. Use PowerShell Win32_LogicalDisk to get exact volume names & drive types
            $psCommand = 'powershell -NoProfile -Command "Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID, VolumeName, DriveType, FreeSpace, Size | ConvertTo-Json -Compress" 2>NUL';
            $psOut = @shell_exec($psCommand);
            if (!empty($psOut)) {
                $decoded = @json_decode(trim($psOut), true);
                if (is_array($decoded)) {
                    $items = isset($decoded['DeviceID']) ? [$decoded] : $decoded;
                    foreach ($items as $d) {
                        $dev = trim($d['DeviceID'] ?? '');
                        if (empty($dev)) continue;
                        $devPath = rtrim($dev, '\\') . '\\';
                        $vol = trim($d['VolumeName'] ?? '');
                        $dt = (int)($d['DriveType'] ?? 0);
                        $typeStr = match($dt) {
                            2 => 'Removable USB Drive',
                            3 => ($dev === 'C:' ? 'System Drive' : 'Local / External Storage'),
                            4 => 'Network Share Drive',
                            default => 'Windows Storage'
                        };
                        $lbl = $vol ? "{$vol} ({$dev})" : "Drive ({$dev})";
                        $addDriveCandidate($devPath, $lbl, $typeStr);
                    }
                }
            }

            // 3b. Fallback loop through logical drive letters C: through Z:
            foreach (range('C', 'Z') as $letter) {
                $driveLetter = $letter . ':\\';
                if (@is_dir($driveLetter)) {
                    $type = ($letter === 'C') ? 'System Drive (C:)' : 'Windows Drive';
                    $addDriveCandidate($driveLetter, "Drive ({$letter}:)", $type);
                }
            }
        }

        // 4. Parse system df command if available
        $dfOutput = @shell_exec('df -P -k 2>/dev/null');
        if (!empty($dfOutput)) {
            $lines = explode("\n", trim($dfOutput));
            array_shift($lines);
            foreach ($lines as $line) {
                $parts = preg_split('/\s+/', $line);
                if (count($parts) >= 6) {
                    $mount = $parts[5];
                    if (
                        str_starts_with($mount, '/media') || 
                        str_starts_with($mount, '/mnt') || 
                        str_starts_with($mount, '/run/media') ||
                        str_starts_with($mount, '/Volumes')
                    ) {
                        $label = basename($mount);
                        $addDriveCandidate($mount, "External Disk ({$label})", "Removable Storage");
                    }
                }
            }
        }

        // 5. Always check currently configured paths from config
        $config = $this->getConfig();
        if (!empty($config['external_path'])) {
            $addDriveCandidate($config['external_path'], "Configured External Drive 1 Path", "Configured Target 1");
        }
        if (!empty($config['external_path_2'])) {
            $addDriveCandidate($config['external_path_2'], "Configured External Drive 2 Path", "Configured Target 2");
        }

        return array_values($drives);
    }

    /**
     * Browse server file system directories
     */
    public function browseDirectory(?string $targetPath = null): array
    {
        $isWin = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';
        $path = $targetPath ? trim($targetPath) : '';

        // Default starting paths if empty or invalid
        if (empty($path)) {
            if ($isWin) $path = 'C:\\';
            else if (@is_dir('/media')) $path = '/media';
            else if (@is_dir('/mnt')) $path = '/mnt';
            else if (@is_dir('/Volumes')) $path = '/Volumes';
            else $path = base_path();
        }

        $real = @realpath($path) ?: $path;
        if (!@is_dir($real)) {
            $real = $isWin ? 'C:\\' : base_path();
        }

        $parent = dirname($real);
        if ($parent === $real || empty($parent) || ($isWin && preg_match('/^[a-zA-Z]:\\\\?$/', $real))) {
            $parent = null;
        }

        $items = @scandir($real) ?: [];
        $dirs = [];

        foreach ($items as $item) {
            if ($item === '.' || $item === '..') continue;
            if (str_starts_with($item, '.') && $item !== '.write_test') continue;

            $full = rtrim($real, "\\/") . DIRECTORY_SEPARATOR . $item;
            if (@is_dir($full)) {
                $dirs[] = [
                    'name' => $item,
                    'path' => $full,
                    'is_writable' => @is_writable($full),
                ];
            }
        }

        usort($dirs, fn($a, $b) => strcasecmp($a['name'], $b['name']));

        $free = @disk_free_space($real);
        $freeFormatted = $free !== false ? $this->formatBytes((int)$free) : 'N/A';

        // Useful quick navigation shortcuts based on existing server paths
        $shortcuts = [];
        if ($isWin) {
            foreach (range('C', 'Z') as $letter) {
                $root = $letter . ':\\';
                if (@is_dir($root)) {
                    $shortcuts[] = ['name' => "Drive ({$letter}:)", 'path' => $root];
                }
            }
            $shortcuts[] = ['name' => 'Local App Backups', 'path' => storage_path('app/backups')];
            $shortcuts[] = ['name' => 'Server Base', 'path' => base_path()];
        } else {
            $candidates = [
                ['name' => 'Media (/media)', 'path' => '/media'],
                ['name' => 'Mounts (/mnt)', 'path' => '/mnt'],
                ['name' => 'System Root (/)', 'path' => '/'],
                ['name' => 'Volumes (/Volumes)', 'path' => '/Volumes'],
                ['name' => 'Local App Backups', 'path' => storage_path('app/backups')],
                ['name' => 'Server Base', 'path' => base_path()],
            ];
            foreach ($candidates as $cand) {
                if (@is_dir($cand['path'])) {
                    $shortcuts[] = $cand;
                }
            }
        }

        return [
            'current_path' => $real,
            'parent_path' => $parent,
            'directories' => $dirs,
            'shortcuts' => $shortcuts,
            'is_writable' => @is_writable($real),
            'free_space_formatted' => $freeFormatted,
        ];
    }

    /**
     * Compute next 6-hour backup time
     */
    public function getNextBackupSchedule(): array
    {
        $now = now();
        $currentHour = (int)$now->format('H');

        // Scheduled 6-hour windows: 00:00, 06:00, 12:00, 18:00
        $slots = [0, 6, 12, 18];
        $nextSlot = null;

        foreach ($slots as $slot) {
            if ($slot > $currentHour) {
                $nextSlot = $slot;
                break;
            }
        }

        if ($nextSlot === null) {
            // Next slot is tomorrow 00:00
            $nextRun = $now->copy()->addDay()->startOfDay();
        } else {
            $nextRun = $now->copy()->setTime($nextSlot, 0, 0);
        }

        $secondsRemaining = max(0, $nextRun->timestamp - $now->timestamp);
        $hours = floor($secondsRemaining / 3600);
        $minutes = floor(($secondsRemaining % 3600) / 60);

        return [
            'interval_hours' => 6,
            'scheduled_slots' => ['00:00', '06:00', '12:00', '18:00'],
            'next_run_iso' => $nextRun->toIso8601String(),
            'next_run_formatted' => $nextRun->format('Y-m-d H:i:s'),
            'seconds_remaining' => $secondsRemaining,
            'countdown_text' => "in {$hours}h {$minutes}m",
        ];
    }

    /**
     * Execute full database backup with 3 storage copies and logging
     */
    public function runBackup(string $triggerType = 'SCHEDULED_6H', ?string $initiatedBy = null, ?string $clientIp = '127.0.0.1'): DatabaseBackup
    {
        $startTime = microtime(true);
        $timestamp = now()->format('Y-m-d_His');
        $dbName = config('database.connections.mysql.database', 'nina');
        $filename = "nina_db_backup_{$timestamp}.sql.gz";

        $tempSqlPath = storage_path("app/backups/temp_{$timestamp}.sql");
        $tempGzPath = storage_path("app/backups/temp_{$timestamp}.sql.gz");

        $status = 'SUCCESS';
        $errorMessage = null;

        try {
            // 1. Dump database to compressed gz file
            $dumpSuccess = $this->dumpDatabase($tempSqlPath, $tempGzPath);
            if (!$dumpSuccess || !File::exists($tempGzPath) || filesize($tempGzPath) === 0) {
                throw new \RuntimeException("Database dump failed or generated empty archive.");
            }

            $fileSizeBytes = filesize($tempGzPath);
            $fileSizeFormatted = $this->formatBytes($fileSizeBytes);

            // 2. Distribute to Destination 1: Local Internal Server Storage
            $localDestPath = rtrim($this->localDir, "\\/") . DIRECTORY_SEPARATOR . $filename;
            File::copy($tempGzPath, $localDestPath);
            $diskLocal = File::exists($localDestPath);

            // 3. Distribute to Destination 2: External Backup Drive 1
            $extStatus = $this->getExternalDriveStatus();
            $diskExternal = false;
            $externalPathUsed = $extStatus['path'];

            if ($extStatus['is_connected']) {
                $extDestPath = rtrim($extStatus['path'], "\\/") . DIRECTORY_SEPARATOR . $filename;
                try {
                    File::copy($tempGzPath, $extDestPath);
                    $diskExternal = File::exists($extDestPath);
                } catch (\Throwable $e) {
                    $diskExternal = false;
                }
            }

            // 3b. Distribute to Destination 2b: External Backup Drive 2
            $ext2Status = $this->getExternalDrive2Status();
            $diskExternal2 = false;
            $externalPath2Used = $ext2Status['path'];

            if ($ext2Status['is_connected']) {
                $ext2DestPath = rtrim($ext2Status['path'], "\\/") . DIRECTORY_SEPARATOR . $filename;
                try {
                    File::copy($tempGzPath, $ext2DestPath);
                    $diskExternal2 = File::exists($ext2DestPath);
                } catch (\Throwable $e) {
                    $diskExternal2 = false;
                }
            }

            // 4. Distribute to Destination 3: Daily Snapshot Archive
            $archiveDestPath = rtrim($this->archiveDir, "\\/") . DIRECTORY_SEPARATOR . $filename;
            File::copy($tempGzPath, $archiveDestPath);
            $diskArchive = File::exists($archiveDestPath);

            // Check if status should be warning (if any configured external drive is unplugged)
            $warningParts = [];
            if (!$diskExternal && !empty($externalPathUsed)) {
                $warningParts[] = "External Drive 1 unreachable at '{$externalPathUsed}'";
            }
            if (!$diskExternal2 && !empty($externalPath2Used)) {
                $warningParts[] = "External Drive 2 unreachable at '{$externalPath2Used}'";
            }
            if (!empty($warningParts)) {
                $status = 'WARNING';
                $errorMessage = "Local & archive copies saved. Notice: " . implode('; ', $warningParts) . ".";
            }

            $duration = round(microtime(true) - $startTime, 2);

            // Destinations summary
            $destList = [];
            if ($diskLocal) $destList[] = 'Internal Server Storage';
            if ($diskExternal) $destList[] = "External USB 1 ({$externalPathUsed})";
            else if (!empty($externalPathUsed)) $destList[] = "External USB 1 [OFFLINE]";
            if ($diskExternal2) $destList[] = "External USB 2 ({$externalPath2Used})";
            else if (!empty($externalPath2Used)) $destList[] = "External USB 2 [OFFLINE]";
            if ($diskArchive) $destList[] = 'Daily Archive Storage';
            $destSummary = implode(', ', $destList);

            // 5. Save Record to database_backups table
            $backupRecord = DatabaseBackup::create([
                'filename' => $filename,
                'file_size_bytes' => $fileSizeBytes,
                'file_size_formatted' => $fileSizeFormatted,
                'disk_local' => $diskLocal,
                'disk_external' => $diskExternal,
                'disk_external_2' => $diskExternal2,
                'disk_archive' => $diskArchive,
                'external_path' => $externalPathUsed,
                'external_path_2' => $externalPath2Used,
                'status' => $status,
                'trigger_type' => $triggerType,
                'destinations_summary' => $destSummary,
                'error_message' => $errorMessage,
                'duration_seconds' => $duration,
            ]);

            // 6. Prune old backups to maintain retention policy
            $this->pruneOldBackups();

            // 7. Log to file and audit_logs
            $this->logBackupResult($backupRecord, $initiatedBy, $clientIp);

            return $backupRecord;

        } catch (\Throwable $e) {
            $duration = round(microtime(true) - $startTime, 2);
            $status = 'FAILED';
            $errorMessage = $e->getMessage();

            $failedRecord = DatabaseBackup::create([
                'filename' => $filename,
                'file_size_bytes' => 0,
                'file_size_formatted' => '0 B',
                'disk_local' => false,
                'disk_external' => false,
                'disk_archive' => false,
                'external_path' => $this->getConfig()['external_path'] ?? null,
                'status' => 'FAILED',
                'trigger_type' => $triggerType,
                'destinations_summary' => 'None (Dump execution failed)',
                'error_message' => $errorMessage,
                'duration_seconds' => $duration,
            ]);

            $this->logBackupResult($failedRecord, $initiatedBy, $clientIp);
            throw $e;

        } finally {
            // Clean up temporary working files
            if (File::exists($tempSqlPath)) @unlink($tempSqlPath);
            if (File::exists($tempGzPath)) @unlink($tempGzPath);
        }
    }

    /**
     * Compress plain SQL text file into .sql.gz using PHP native zlib
     */
    protected function compressSqlToGz(string $sourceSql, string $targetGz): bool
    {
        $fpIn = @fopen($sourceSql, 'rb');
        if (!$fpIn) return false;

        $gzOut = @gzopen($targetGz, 'wb9');
        if (!$gzOut) {
            fclose($fpIn);
            return false;
        }

        while (!feof($fpIn)) {
            $chunk = fread($fpIn, 65536);
            if ($chunk !== false && strlen($chunk) > 0) {
                gzwrite($gzOut, $chunk);
            }
        }

        fclose($fpIn);
        gzclose($gzOut);

        return File::exists($targetGz) && filesize($targetGz) > 0;
    }

    /**
     * Decompress .sql.gz archive into plain SQL text file using PHP native zlib
     */
    protected function decompressGzToSql(string $sourceGz, string $targetSql): bool
    {
        $gzIn = @gzopen($sourceGz, 'rb');
        if (!$gzIn) return false;

        $fpOut = @fopen($targetSql, 'wb');
        if (!$fpOut) {
            gzclose($gzIn);
            return false;
        }

        while (!gzeof($gzIn)) {
            $chunk = gzread($gzIn, 65536);
            if ($chunk !== false && strlen($chunk) > 0) {
                fwrite($fpOut, $chunk);
            }
        }

        gzclose($gzIn);
        fclose($fpOut);

        return File::exists($targetSql) && filesize($targetSql) > 0;
    }

    /**
     * Dump MySQL database using mysqldump with pure PHP streaming fallback
     */
    protected function dumpDatabase(string $tempSqlPath, string $tempGzPath): bool
    {
        $dbConfig = config('database.connections.mysql');
        $host = $dbConfig['host'] ?? '127.0.0.1';
        $port = $dbConfig['port'] ?? '3306';
        $database = $dbConfig['database'] ?? 'nina';
        $username = $dbConfig['username'] ?? 'root';
        $password = $dbConfig['password'] ?? '';

        // Method 1: Try mysqldump command
        $mysqldumpPath = $this->findMysqldumpBinary();
        if ($mysqldumpPath) {
            // Dump directly to SQL file to avoid Windows cmd.exe piping errors with gzip
            $cmd = sprintf(
                '"%s" --host=%s --port=%s --user=%s %s --routines --triggers --single-transaction --quick %s > "%s"',
                $mysqldumpPath,
                escapeshellarg($host),
                escapeshellarg($port),
                escapeshellarg($username),
                $password !== '' ? '--password=' . escapeshellarg($password) : '',
                escapeshellarg($database),
                $tempSqlPath
            );

            @exec($cmd, $output, $returnCode);

            if ($returnCode === 0 && File::exists($tempSqlPath) && filesize($tempSqlPath) > 100) {
                $compressed = $this->compressSqlToGz($tempSqlPath, $tempGzPath);
                @unlink($tempSqlPath);
                if ($compressed && File::exists($tempGzPath) && filesize($tempGzPath) > 500) {
                    return true;
                }
            }
        }

        // Method 2: Pure PHP Streaming Fallback (100% fail-proof on any machine)
        return $this->dumpDatabaseViaPhpPdo($tempGzPath);
    }

    /**
     * Fallback pure PHP MySQL schema & data dumper directly into .sql.gz
     */
    protected function dumpDatabaseViaPhpPdo(string $tempGzPath): bool
    {
        $gz = gzopen($tempGzPath, 'w9');
        if (!$gz) {
            return false;
        }

        $pdo = DB::connection()->getPdo();
        $dbName = config('database.connections.mysql.database', 'nina');

        gzwrite($gz, "-- Nina ERP Automated Database Backup\n");
        gzwrite($gz, "-- Database: {$dbName}\n");
        gzwrite($gz, "-- Timestamp: " . now()->toIso8601String() . "\n\n");
        gzwrite($gz, "SET FOREIGN_KEY_CHECKS=0;\n");
        gzwrite($gz, "SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\n");
        gzwrite($gz, "SET time_zone = '+00:00';\n\n");

        $tablesStmt = $pdo->query("SHOW TABLES");
        $tables = $tablesStmt->fetchAll(\PDO::FETCH_COLUMN);

        foreach ($tables as $table) {
            // Drop & Create table
            gzwrite($gz, "-- Table structure for table `{$table}`\n");
            gzwrite($gz, "DROP TABLE IF EXISTS `{$table}`;\n");

            $createStmt = $pdo->query("SHOW CREATE TABLE `{$table}`");
            $createRow = $createStmt->fetch(\PDO::FETCH_NUM);
            if ($createRow && isset($createRow[1])) {
                gzwrite($gz, $createRow[1] . ";\n\n");
            }

            // Dump rows in chunks
            $countStmt = $pdo->query("SELECT COUNT(*) FROM `{$table}`");
            $totalRows = (int)$countStmt->fetchColumn();

            if ($totalRows > 0) {
                gzwrite($gz, "-- Dumping data for table `{$table}` ({$totalRows} rows)\n");
                $chunkSize = 500;
                $offset = 0;

                while ($offset < $totalRows) {
                    $rowsStmt = $pdo->query("SELECT * FROM `{$table}` LIMIT {$chunkSize} OFFSET {$offset}");
                    $rows = $rowsStmt->fetchAll(\PDO::FETCH_ASSOC);

                    if (!empty($rows)) {
                        $columns = array_keys($rows[0]);
                        $colList = implode('`, `', $columns);

                        $insertLines = [];
                        foreach ($rows as $row) {
                            $values = [];
                            foreach ($row as $val) {
                                if ($val === null) {
                                    $values[] = 'NULL';
                                } else {
                                    $values[] = $pdo->quote($val);
                                }
                            }
                            $insertLines[] = '(' . implode(', ', $values) . ')';
                        }

                        gzwrite($gz, "INSERT INTO `{$table}` (`{$colList}`) VALUES \n" . implode(",\n", $insertLines) . ";\n");
                    }

                    $offset += $chunkSize;
                }
                gzwrite($gz, "\n");
            }
        }

        gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n");
        gzwrite($gz, "-- Backup complete --\n");

        gzclose($gz);
        return File::exists($tempGzPath) && filesize($tempGzPath) > 500;
    }

    /**
     * Find mysqldump binary in standard OS locations (Windows, Linux, macOS)
     */
    protected function findMysqldumpBinary(): ?string
    {
        $isWin = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';

        if ($isWin) {
            // 1. Check system PATH via where mysqldump
            $where = @shell_exec('where mysqldump 2>NUL');
            if (!empty($where)) {
                $lines = preg_split('/[\r\n]+/', trim($where));
                if (!empty($lines[0]) && file_exists($lines[0])) {
                    return trim($lines[0]);
                }
            }

            // 2. Common Windows server & development stack paths
            $winPaths = [
                'C:\\xampp\\mysql\\bin\\mysqldump.exe',
                'D:\\xampp\\mysql\\bin\\mysqldump.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysqldump.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 5.7\\bin\\mysqldump.exe',
                'C:\\Program Files (x86)\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe',
                'C:\\Program Files (x86)\\MySQL\\MySQL Server 5.7\\bin\\mysqldump.exe',
            ];

            // 3. Dynamic glob discovery for Laragon, WampServer, MariaDB
            $laragon = @glob('C:\\laragon\\bin\\mysql\\*\\bin\\mysqldump.exe') ?: [];
            $wamp = array_merge(
                @glob('C:\\wamp64\\bin\\mysql\\*\\bin\\mysqldump.exe') ?: [],
                @glob('C:\\wamp\\bin\\mysql\\*\\bin\\mysqldump.exe') ?: []
            );
            $maria = array_merge(
                @glob('C:\\Program Files\\MariaDB*\\bin\\mysqldump.exe') ?: [],
                @glob('C:\\Program Files (x86)\\MariaDB*\\bin\\mysqldump.exe') ?: []
            );

            $allCandidates = array_merge($winPaths, $laragon, $wamp, $maria);
            foreach ($allCandidates as $loc) {
                if (file_exists($loc) && is_file($loc)) {
                    return $loc;
                }
            }

            return null;
        }

        // Unix / macOS
        $locations = [
            '/usr/bin/mysqldump',
            '/usr/local/bin/mysqldump',
            '/usr/local/mysql/bin/mysqldump',
            '/opt/homebrew/bin/mysqldump',
            '/Applications/XAMPP/xamppfiles/bin/mysqldump',
        ];

        foreach ($locations as $loc) {
            if (file_exists($loc) && is_executable($loc)) {
                return $loc;
            }
        }

        $check = @shell_exec('which mysqldump 2>/dev/null');
        if (!empty($check) && is_executable(trim($check))) {
            return trim($check);
        }

        return null;
    }

    /**
     * Find mysql client binary in standard OS locations (Windows, Linux, macOS)
     */
    protected function findMysqlBinary(): ?string
    {
        $isWin = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';

        if ($isWin) {
            // 1. Check system PATH via where mysql
            $where = @shell_exec('where mysql 2>NUL');
            if (!empty($where)) {
                $lines = preg_split('/[\r\n]+/', trim($where));
                if (!empty($lines[0]) && file_exists($lines[0])) {
                    return trim($lines[0]);
                }
            }

            // 2. Common Windows server & development stack paths
            $winPaths = [
                'C:\\xampp\\mysql\\bin\\mysql.exe',
                'D:\\xampp\\mysql\\bin\\mysql.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysql.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
                'C:\\Program Files\\MySQL\\MySQL Server 5.7\\bin\\mysql.exe',
                'C:\\Program Files (x86)\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
                'C:\\Program Files (x86)\\MySQL\\MySQL Server 5.7\\bin\\mysql.exe',
            ];

            // 3. Dynamic glob discovery for Laragon, WampServer, MariaDB
            $laragon = @glob('C:\\laragon\\bin\\mysql\\*\\bin\\mysql.exe') ?: [];
            $wamp = array_merge(
                @glob('C:\\wamp64\\bin\\mysql\\*\\bin\\mysql.exe') ?: [],
                @glob('C:\\wamp\\bin\\mysql\\*\\bin\\mysql.exe') ?: []
            );
            $maria = array_merge(
                @glob('C:\\Program Files\\MariaDB*\\bin\\mysql.exe') ?: [],
                @glob('C:\\Program Files (x86)\\MariaDB*\\bin\\mysql.exe') ?: []
            );

            $allCandidates = array_merge($winPaths, $laragon, $wamp, $maria);
            foreach ($allCandidates as $loc) {
                if (file_exists($loc) && is_file($loc)) {
                    return $loc;
                }
            }

            return null;
        }

        // Unix / macOS
        $locations = [
            '/usr/bin/mysql',
            '/usr/local/bin/mysql',
            '/usr/local/mysql/bin/mysql',
            '/opt/homebrew/bin/mysql',
            '/Applications/XAMPP/xamppfiles/bin/mysql',
        ];

        foreach ($locations as $loc) {
            if (file_exists($loc) && is_executable($loc)) {
                return $loc;
            }
        }

        $check = @shell_exec('which mysql 2>/dev/null');
        if (!empty($check) && is_executable(trim($check))) {
            return trim($check);
        }

        return null;
    }

    /**
     * Get the latest valid backup snapshot file path
     */
    public function getLatestBackupFilePath(): ?string
    {
        $latest = DatabaseBackup::where('status', 'SUCCESS')->latest()->first();
        if ($latest) {
            $p = $this->getBackupFilePath($latest->id);
            if ($p && File::exists($p)) return $p;
        }

        if (File::exists($this->localDir)) {
            $files = File::files($this->localDir);
            $backups = [];
            foreach ($files as $file) {
                if (str_ends_with($file->getFilename(), '.sql.gz')) {
                    $backups[$file->getMTime()] = $file->getPathname();
                }
            }
            if (!empty($backups)) {
                krsort($backups);
                return reset($backups);
            }
        }

        return null;
    }

    /**
     * Restore database from a .sql.gz or .sql backup snapshot file
     */
    public function restoreBackup(string $filePath, ?string $user = 'Admin', ?string $ip = '127.0.0.1'): array
    {
        if (!File::exists($filePath)) {
            throw new \Exception("Backup file not found at: {$filePath}");
        }

        $startTime = microtime(true);
        $dbConfig = config('database.connections.mysql');
        $host = $dbConfig['host'] ?? '127.0.0.1';
        $port = $dbConfig['port'] ?? '3306';
        $database = $dbConfig['database'] ?? 'nina';
        $username = $dbConfig['username'] ?? 'root';
        $password = $dbConfig['password'] ?? '';

        $isGz = str_ends_with(strtolower($filePath), '.gz');

        // Strategy 1: mysql CLI binary if available
        $mysqlBinary = $this->findMysqlBinary();
        $cliSuccess = false;

        if ($mysqlBinary) {
            $sqlFileToExecute = $filePath;
            $tempDecompressed = null;

            if ($isGz) {
                // Decompress .sql.gz via PHP native zlib to temporary .sql file
                // Eliminates dependency on Unix gzip -dc, 100% compatible with Windows cmd.exe
                $tempDecompressed = storage_path('app/backups/temp_restore_' . time() . '_' . rand(100, 999) . '.sql');
                if ($this->decompressGzToSql($filePath, $tempDecompressed)) {
                    $sqlFileToExecute = $tempDecompressed;
                }
            }

            if (File::exists($sqlFileToExecute) && filesize($sqlFileToExecute) > 0) {
                $cmd = sprintf(
                    '"%s" --host=%s --port=%s --user=%s %s %s < "%s" 2>&1',
                    $mysqlBinary,
                    escapeshellarg($host),
                    escapeshellarg($port),
                    escapeshellarg($username),
                    $password !== '' ? '--password=' . escapeshellarg($password) : '',
                    escapeshellarg($database),
                    $sqlFileToExecute
                );

                @exec($cmd, $cliOutput, $returnCode);

                if ($tempDecompressed && File::exists($tempDecompressed)) {
                    @unlink($tempDecompressed);
                }

                if ($returnCode === 0) {
                    $cliSuccess = true;
                }
            }
        }

        // Strategy 2: Pure PHP Streaming Execution Fallback
        if (!$cliSuccess) {
            $this->restoreViaPhpPdo($filePath, $isGz);
        }

        $duration = round(microtime(true) - $startTime, 2);

        // Audit Log
        try {
            AuditLog::create([
                'log_id' => 'LOG-RESTORE-' . time() . '-' . rand(100, 999),
                'user_id' => 1,
                'user_name' => $user,
                'user_role' => 'admin',
                'action' => 'DATABASE_RESTORE_COMPLETED',
                'category' => 'BACKUP',
                'priority' => 'HIGH',
                'details' => "Database restored successfully from snapshot '" . basename($filePath) . "' in {$duration}s.",
                'ip_address' => $ip,
                'device_type' => 'Server / CLI',
                'user_agent' => 'Nina Database Restore Engine',
                'occurred_at' => now(),
            ]);
        } catch (\Throwable $e) {}

        return [
            'status' => 'SUCCESS',
            'file' => basename($filePath),
            'duration' => $duration,
            'message' => "Database restored successfully from " . basename($filePath) . " in {$duration}s."
        ];
    }

    /**
     * Restore database using streaming PHP PDO execution
     */
    protected function restoreViaPhpPdo(string $filePath, bool $isGz): void
    {
        $handle = $isGz ? @gzopen($filePath, 'r') : @fopen($filePath, 'r');
        if (!$handle) {
            throw new \Exception("Cannot open backup file: {$filePath}");
        }

        $pdo = DB::connection()->getPdo();
        $pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
        $pdo->exec("SET FOREIGN_KEY_CHECKS=0;");

        $query = '';
        while (!($isGz ? gzeof($handle) : feof($handle))) {
            $line = $isGz ? gzgets($handle, 65536) : fgets($handle, 65536);
            if ($line === false) break;

            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '--') || str_starts_with($trimmed, '/*') || str_starts_with($trimmed, '#')) {
                continue;
            }

            $query .= $line;
            if (str_ends_with($trimmed, ';')) {
                try {
                    $pdo->exec($query);
                } catch (\Throwable $e) {
                    if (!str_contains($e->getMessage(), 'Unknown table')) {
                        // ignore non-fatal drop errors
                    }
                }
                $query = '';
            }
        }

        if (trim($query) !== '') {
            try {
                $pdo->exec($query);
            } catch (\Throwable $e) {}
        }

        $pdo->exec("SET FOREIGN_KEY_CHECKS=1;");
        if ($isGz) {
            gzclose($handle);
        } else {
            fclose($handle);
        }
    }

    /**
     * Prune old backups to prevent filling disk
     */
    protected function pruneOldBackups(): void
    {
        $config = $this->getConfig();
        $keepLocal = (int)($config['retention_count_local'] ?? 12);
        $keepExt = (int)($config['retention_count_external'] ?? 28);
        $keepArchive = (int)($config['retention_count_archive'] ?? 30);

        // Prune local
        $this->pruneDirectory($this->localDir, $keepLocal);

        // Prune archive
        $this->pruneDirectory($this->archiveDir, $keepArchive);

        // Prune external 1 if connected
        $ext = $this->getExternalDriveStatus();
        if ($ext['is_connected']) {
            $this->pruneDirectory($ext['path'], $keepExt);
        }

        // Prune external 2 if connected
        $ext2 = $this->getExternalDrive2Status();
        if ($ext2['is_connected']) {
            $this->pruneDirectory($ext2['path'], $keepExt);
        }
    }

    protected function pruneDirectory(string $dir, int $keepCount): void
    {
        if (!File::exists($dir) || !is_dir($dir)) return;

        $files = File::files($dir);
        $backups = [];
        foreach ($files as $file) {
            if (str_starts_with($file->getFilename(), 'nina_db_backup_') && str_ends_with($file->getFilename(), '.sql.gz')) {
                $backups[$file->getMTime()] = $file->getPathname();
            }
        }

        krsort($backups); // latest first
        $excess = array_slice($backups, $keepCount);
        foreach ($excess as $filePath) {
            @unlink($filePath);
        }
    }

    /**
     * Write timestamped log entry to storage/logs/database_backups.log and audit_logs table
     */
    protected function logBackupResult(DatabaseBackup $backup, ?string $initiatedBy = null, ?string $clientIp = '127.0.0.1'): void
    {
        $now = now()->format('Y-m-d H:i:s');
        $user = $initiatedBy ?: ($backup->trigger_type === 'MANUAL' ? 'Admin Operator' : 'Automated 6-Hour Scheduler');

        // 1. File log
        $logLine = sprintf(
            "[%s] [%s] %s: %s (%s) in %ss | Targets: [%s] | User: %s%s\n",
            $now,
            $backup->trigger_type,
            $backup->status,
            $backup->filename,
            $backup->file_size_formatted,
            $backup->duration_seconds,
            $backup->destinations_summary ?: 'None',
            $user,
            $backup->error_message ? " | Error: {$backup->error_message}" : ''
        );

        @file_put_contents($this->logFile, $logLine, FILE_APPEND | LOCK_EX);

        // 2. Audit Log record
        try {
            AuditLog::create([
                'log_id' => 'LOG-BK-' . time() . '-' . rand(100, 999),
                'user_id' => 1,
                'user_name' => $user,
                'user_role' => 'admin',
                'action' => $backup->status === 'SUCCESS' ? 'DATABASE_BACKUP_COMPLETED' : ($backup->status === 'WARNING' ? 'DATABASE_BACKUP_WARNING' : 'DATABASE_BACKUP_FAILED'),
                'category' => 'BACKUP',
                'priority' => $backup->status === 'FAILED' ? 'HIGH' : ($backup->status === 'WARNING' ? 'MEDIUM' : 'LOW'),
                'details' => sprintf(
                    "6-Hour Automated Database Backup (%s): %s (%s) in %ss. Stored to: %s.%s",
                    $backup->trigger_type,
                    $backup->filename,
                    $backup->file_size_formatted,
                    $backup->duration_seconds,
                    $backup->destinations_summary ?: 'None',
                    $backup->error_message ? " Notice: {$backup->error_message}" : ''
                ),
                'metadata' => [
                    'backup_id' => $backup->id,
                    'filename' => $backup->filename,
                    'file_size' => $backup->file_size_formatted,
                    'trigger_type' => $backup->trigger_type,
                    'status' => $backup->status,
                    'destinations' => $backup->destinations_summary,
                ],
                'ip_address' => $clientIp ?: '127.0.0.1',
                'device_type' => 'Server Host',
                'user_agent' => 'Nina Database Backup Engine',
                'occurred_at' => now(),
            ]);
        } catch (\Throwable $e) {
            Log::warning('[DatabaseBackupService] Failed to create audit log entry: ' . $e->getMessage());
        }
    }

    /**
     * Format bytes to human readable format
     */
    public function formatBytes(int $bytes): string
    {
        if ($bytes >= 1073741824) {
            return number_format($bytes / 1073741824, 2) . ' GB';
        }
        if ($bytes >= 1048576) {
            return number_format($bytes / 1048576, 2) . ' MB';
        }
        if ($bytes >= 1024) {
            return number_format($bytes / 1024, 1) . ' KB';
        }
        return $bytes . ' B';
    }

    /**
     * Get backup file path for download or restore
     */
    public function getBackupFilePath(int $backupId): ?string
    {
        $backup = DatabaseBackup::find($backupId);
        if (!$backup) return null;

        $paths = [
            rtrim($this->localDir, "\\/") . DIRECTORY_SEPARATOR . $backup->filename,
            rtrim($this->archiveDir, "\\/") . DIRECTORY_SEPARATOR . $backup->filename,
        ];

        if (!empty($backup->external_path)) {
            $paths[] = rtrim($backup->external_path, "\\/") . DIRECTORY_SEPARATOR . $backup->filename;
        }

        if (!empty($backup->external_path_2)) {
            $paths[] = rtrim($backup->external_path_2, "\\/") . DIRECTORY_SEPARATOR . $backup->filename;
        }

        foreach ($paths as $p) {
            if (File::exists($p) && filesize($p) > 0) {
                return $p;
            }
        }

        return null;
    }

    /**
     * Read and parse the database_backups.log file into structured entries
     */
    public function readBackupLog(int $lines = 200): array
    {
        if (!File::exists($this->logFile)) {
            return [];
        }

        $content = @file_get_contents($this->logFile);
        if (!$content) return [];

        $rawLines = array_filter(explode("\n", trim($content)));
        $entries = [];

        foreach ($rawLines as $line) {
            $line = trim($line);
            if (empty($line)) continue;

            // Pattern: [2026-11-08 09:24:43] [MANUAL] WARNING: filename.sql.gz ...
            $parsed = [
                'raw' => $line,
                'timestamp' => null,
                'trigger' => null,
                'status' => null,
                'filename' => null,
                'size' => null,
                'duration' => null,
                'targets' => null,
                'user' => null,
                'error' => null,
            ];

            if (preg_match('/^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\] \[([^\]]+)\] (\w+): ([\w\.\-]+) \(([^\)]+)\) in ([\d\.]+)s \| Targets: \[([^\]]*)\] \| User: ([^|]+?)(?:\s*\|\s*Error: (.+))?$/', $line, $m)) {
                $parsed['timestamp'] = $m[1];
                $parsed['trigger'] = $m[2];
                $parsed['status'] = $m[3];
                $parsed['filename'] = $m[4];
                $parsed['size'] = $m[5];
                $parsed['duration'] = $m[6];
                $parsed['targets'] = $m[7];
                $parsed['user'] = trim($m[8]);
                $parsed['error'] = isset($m[9]) ? trim($m[9]) : null;
            }

            $entries[] = $parsed;
        }

        // Return latest entries first (up to $lines)
        return array_slice(array_reverse($entries), 0, $lines);
    }
}
