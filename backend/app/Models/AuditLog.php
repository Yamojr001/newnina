<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'user_id',
        'username',
        'action',
        'module',
        'description',
        'ip_address',
        'user_agent',
    ];

    protected static function booted()
    {
        static::creating(function ($log) {
            if (empty($log->username)) {
                $log->username = 'System';
            }
            if (empty($log->module)) {
                $log->module = 'SYSTEM';
            }
            if (empty($log->description)) {
                $log->description = 'System event';
            }
        });
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
