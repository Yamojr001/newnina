<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class SystemSettingsController extends Controller
{
    public function getSettings(): JsonResponse
    {
        $settings = SystemSetting::getSettings();
        return response()->json(['settings' => $settings]);
    }

    public function toggleLock(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized. Only Administrators can toggle balance alteration locks.'], 403);
        }

        $validated = $request->validate([
            'target' => 'required|in:official,cash,both',
            'lock' => 'required|boolean',
        ]);

        $settings = SystemSetting::getSettings();
        $target = $validated['target'];
        $lockState = (bool) $validated['lock'];

        if ($target === 'official' || $target === 'both') {
            $settings->lock_official_balance_alteration = $lockState;
        }

        if ($target === 'cash' || $target === 'both') {
            $settings->lock_cash_balance_alteration = $lockState;
        }

        $settings->save();

        AuditLog::create([
            'channel' => 'system',
            'user_id' => $user->id,
            'username' => $user->name,
            'action' => 'TOGGLE_LOCK',
            'module' => 'SETTINGS',
            'description' => "Changed balance alteration lock for [{$target}] to " . ($lockState ? 'LOCKED' : 'UNLOCKED'),
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return response()->json([
            'message' => "Customer balance alteration lock updated successfully.",
            'settings' => $settings,
        ]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $validated = $request->validate([
            'company_name' => 'nullable|string|max:255',
            'company_address' => 'nullable|string',
            'company_phone' => 'nullable|string|max:50',
            'official_invoice_prefix' => 'nullable|string|max:20',
            'cash_invoice_prefix' => 'nullable|string|max:20',
        ]);

        $settings = SystemSetting::getSettings();
        $settings->update(array_filter($validated, fn($val) => !is_null($val)));

        return response()->json([
            'message' => 'System settings updated successfully.',
            'settings' => $settings,
        ]);
    }
}
