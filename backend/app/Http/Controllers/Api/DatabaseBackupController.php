<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DatabaseBackup;
use App\Models\AuditLog;
use App\Services\DatabaseBackupService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;

class DatabaseBackupController extends Controller
{
    protected DatabaseBackupService $backupService;

    public function __construct(DatabaseBackupService $backupService)
    {
        $this->backupService = $backupService;
    }

    /**
     * Get backup dashboard status, history snapshots, and external drive telemetry
     */
    public function index(Request $request)
    {
        $backups = DatabaseBackup::latest()->take(50)->get();
        $lastBackup = DatabaseBackup::latest()->first();
        $nextSchedule = $this->backupService->getNextBackupSchedule();
        $externalDrive1 = $this->backupService->getExternalDriveStatus();
        $externalDrive2 = $this->backupService->getExternalDrive2Status();
        $config = $this->backupService->getConfig();

        // Read the raw backup log file and parse it into structured entries
        $logLines = $this->backupService->readBackupLog();

        return response()->json([
            'status' => 'success',
            'data' => [
                'backups' => $backups,
                'last_backup' => $lastBackup,
                'next_schedule' => $nextSchedule,
                'external_drive' => $externalDrive1,
                'external_drive_1' => $externalDrive1,
                'external_drive_2' => $externalDrive2,
                'config' => $config,
                'log_lines' => $logLines,
            ]
        ]);
    }

    /**
     * Trigger an on-demand database backup
     */
    public function store(Request $request)
    {
        $userName = $request->user() ? $request->user()->name : 'Admin Operator';

        try {
            $backup = $this->backupService->runBackup('MANUAL', $userName, $request->ip());

            return response()->json([
                'status' => 'success',
                'message' => 'Database backup snapshot created successfully.',
                'data' => $backup
            ], 201);
        } catch (\Throwable $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Backup failed: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Download .sql.gz backup file
     */
    public function download(Request $request, $id)
    {
        $backup = DatabaseBackup::findOrFail($id);
        $path = $this->backupService->getBackupFilePath((int) $id);

        if (!$path || !File::exists($path)) {
            return response()->json([
                'status' => 'error',
                'message' => 'Backup archive file not found on server storage.'
            ], 404);
        }

        return response()->download($path, $backup->filename, [
            'Content-Type' => 'application/gzip',
            'Content-Disposition' => 'attachment; filename="' . $backup->filename . '"'
        ]);
    }

    /**
     * Test external drive path accessibility and free space
     */
    public function testExternalDrive(Request $request)
    {
        $validated = $request->validate([
            'path' => 'required|string|max:500'
        ]);

        $status = $this->backupService->getExternalDriveStatus($validated['path']);

        return response()->json([
            'status' => 'success',
            'data' => $status
        ]);
    }

    /**
     * Update backup configuration (external drive path, retention, etc.)
     */
    public function updateConfig(Request $request)
    {
        $validated = $request->validate([
            'external_path' => 'nullable|string|max:500',
            'external_path_2' => 'nullable|string|max:500',
            'retention_count_local' => 'nullable|integer|min:3|max:100',
            'retention_count_external' => 'nullable|integer|min:3|max:100',
        ]);

        $updated = $this->backupService->saveConfig($validated);
        $driveStatus1 = $this->backupService->getExternalDriveStatus($updated['external_path'] ?? null);
        $driveStatus2 = $this->backupService->getExternalDrive2Status($updated['external_path_2'] ?? null);

        // Audit log
        try {
            AuditLog::create([
                'log_id' => 'LOG-CFG-' . time() . '-' . rand(100, 999),
                'user_id' => $request->user() ? $request->user()->id : 1,
                'user_name' => $request->user() ? $request->user()->name : 'System Admin',
                'user_role' => 'admin',
                'action' => 'CONFIG_UPDATE',
                'category' => 'BACKUP',
                'priority' => 'MEDIUM',
                'details' => "Updated database backup external paths: Disk 1: '{$driveStatus1['path']}' (OK: " . ($driveStatus1['is_connected'] ? 'YES' : 'NO') . "), Disk 2: '{$driveStatus2['path']}' (OK: " . ($driveStatus2['is_connected'] ? 'YES' : 'NO') . ").",
                'ip_address' => $request->ip() ?: '127.0.0.1',
                'device_type' => 'Desktop Admin UI',
                'user_agent' => $request->header('User-Agent', 'Nina ERP Client'),
                'occurred_at' => now(),
            ]);
        } catch (\Throwable $e) {
            // ignore
        }

        return response()->json([
            'status' => 'success',
            'message' => 'Backup settings updated successfully.',
            'data' => [
                'config' => $updated,
                'external_drive' => $driveStatus1,
                'external_drive_1' => $driveStatus1,
                'external_drive_2' => $driveStatus2,
            ]
        ]);
    }

    /**
     * List auto-detected connected drives and external mount points
     */
    public function connectedDrives(Request $request)
    {
        $drives = $this->backupService->getConnectedDrives();

        return response()->json([
            'status' => 'success',
            'data' => $drives
        ]);
    }

    /**
     * Browse filesystem directories for drive/folder selection
     */
    public function browseDirectories(Request $request)
    {
        $targetPath = $request->query('path');
        $result = $this->backupService->browseDirectory($targetPath);

        return response()->json([
            'status' => 'success',
            'data' => $result
        ]);
    }

    /**
     * Restore database from an existing snapshot ID
     */
    public function restore(Request $request, $id)
    {
        $backup = DatabaseBackup::findOrFail($id);
        $path = $this->backupService->getBackupFilePath((int) $id);

        if (!$path || !File::exists($path)) {
            return response()->json([
                'status' => 'error',
                'message' => 'Backup snapshot archive not found on server storage.'
            ], 404);
        }

        $userName = $request->user() ? $request->user()->name : 'Admin Operator';

        try {
            $result = $this->backupService->restoreBackup($path, $userName, $request->ip());

            return response()->json([
                'status' => 'success',
                'message' => $result['message'],
                'data' => $result
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Restore failed: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Upload a .sql.gz or .sql file and restore the database
     */
    public function uploadRestore(Request $request)
    {
        $request->validate([
            'backup_file' => 'required|file|max:512000'
        ]);

        $file = $request->file('backup_file');
        $ext = strtolower($file->getClientOriginalExtension());
        $origName = $file->getClientOriginalName();

        if (!in_array($ext, ['gz', 'sql'])) {
            return response()->json([
                'status' => 'error',
                'message' => 'Invalid backup file format. Must be a .sql.gz or .sql file.'
            ], 422);
        }

        $tempPath = storage_path('app/temp_restore_' . time() . '_' . $origName);
        $file->move(dirname($tempPath), basename($tempPath));

        $userName = $request->user() ? $request->user()->name : 'Admin Operator';

        try {
            $result = $this->backupService->restoreBackup($tempPath, $userName, $request->ip());
            @unlink($tempPath);

            return response()->json([
                'status' => 'success',
                'message' => $result['message'],
                'data' => $result
            ]);
        } catch (\Throwable $e) {
            if (File::exists($tempPath)) @unlink($tempPath);
            return response()->json([
                'status' => 'error',
                'message' => 'Database restore failed: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Delete a backup snapshot
     */
    public function destroy(Request $request, $id)
    {
        $backup = DatabaseBackup::findOrFail($id);
        $path = $this->backupService->getBackupFilePath((int) $id);

        if ($path && File::exists($path)) {
            @unlink($path);
        }

        $backup->delete();

        return response()->json([
            'status' => 'success',
            'message' => 'Backup snapshot deleted successfully.'
        ]);
    }
}
