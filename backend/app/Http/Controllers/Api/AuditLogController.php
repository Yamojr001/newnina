<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    public function index(Request $request)
    {
        $query = AuditLog::query();

        if ($request->filled('category') && $request->category !== 'ALL') {
            $cat = strtoupper($request->category);
            $query->where(function ($q) use ($cat) {
                $q->where('module', $cat)
                  ->orWhere('action', 'like', "%{$cat}%");
            });
        }

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('description', 'like', "%{$search}%")
                  ->orWhere('username', 'like', "%{$search}%")
                  ->orWhere('action', 'like', "%{$search}%")
                  ->orWhere('ip_address', 'like', "%{$search}%");
            });
        }

        $query->orderBy('created_at', 'desc')->orderBy('id', 'desc');

        $limit = $request->integer('limit', 200);
        $logs = $query->take($limit)->get();

        return response()->json($logs->map(function ($log) {
            return [
                'id' => 'LOG-' . $log->id,
                'log_id' => 'LOG-' . $log->id,
                'timestamp' => $log->created_at?->toISOString() ?: now()->toISOString(),
                'occurred_at' => $log->created_at?->toDateTimeString() ?: now()->toDateTimeString(),
                'userId' => (string) ($log->user_id ?? ''),
                'user_id' => $log->user_id,
                'userName' => $log->username ?: 'System',
                'user_name' => $log->username ?: 'System',
                'userRole' => 'System User',
                'user_role' => 'System User',
                'action' => $log->action,
                'category' => $log->module ?: 'SYSTEM',
                'priority' => 'MEDIUM',
                'ipAddress' => $log->ip_address ?: '127.0.0.1',
                'ip_address' => $log->ip_address ?: '127.0.0.1',
                'deviceType' => 'Desktop',
                'device_type' => 'Desktop',
                'userAgent' => $log->user_agent ?: 'Unknown',
                'user_agent' => $log->user_agent ?: 'Unknown',
                'details' => $log->description,
                'metadata' => null,
            ];
        }));
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'log_id' => 'nullable|string',
            'action' => 'required|string',
            'category' => 'nullable|string',
            'priority' => 'nullable|string',
            'details' => 'required|string',
            'user_name' => 'nullable|string',
            'username' => 'nullable|string',
            'user_role' => 'nullable|string',
            'user_id' => 'nullable|integer',
            'ip_address' => 'nullable|string',
            'device_type' => 'nullable|string',
            'user_agent' => 'nullable|string',
            'metadata' => 'nullable|array',
            'timestamp' => 'nullable|string',
        ]);

        $realIp = $request->ip() ?: ($validated['ip_address'] ?? '127.0.0.1');
        $realUserAgent = $request->header('User-Agent') ?: ($validated['user_agent'] ?? 'Unknown');
        $user = $request->user();

        $log = AuditLog::create([
            'channel' => $request->header('X-System-Scope') ?: ($user?->channel_access ?? 'system'),
            'user_id' => $user?->id ?? ($validated['user_id'] ?? null),
            'username' => $user?->name ?? ($validated['user_name'] ?? ($validated['username'] ?? 'System')),
            'action' => strtoupper($validated['action']),
            'module' => strtoupper($validated['category'] ?? 'SYSTEM'),
            'description' => $validated['details'],
            'ip_address' => $realIp,
            'user_agent' => $realUserAgent,
        ]);

        return response()->json($log, 201);
    }
}
