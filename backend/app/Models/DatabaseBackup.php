<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class DatabaseBackup extends Model
{
    use HasFactory;

    protected $fillable = [
        'filename',
        'file_size_bytes',
        'file_size_formatted',
        'disk_local',
        'disk_external',
        'disk_external_2',
        'disk_archive',
        'external_path',
        'external_path_2',
        'status',
        'trigger_type',
        'destinations_summary',
        'error_message',
        'duration_seconds',
    ];

    protected $casts = [
        'file_size_bytes' => 'integer',
        'disk_local' => 'boolean',
        'disk_external' => 'boolean',
        'disk_external_2' => 'boolean',
        'disk_archive' => 'boolean',
        'duration_seconds' => 'float',
    ];
}
