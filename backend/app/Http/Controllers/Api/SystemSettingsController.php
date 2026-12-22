<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use App\Models\AuditLog;
use App\Models\ChannelSequence;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class SystemSettingsController extends Controller
{
    public function getSettings(Request $request): JsonResponse
    {
        $settings = SystemSetting::getSettings();
        $settings->setAttribute('official_invoice_next_number', ChannelSequence::nextNumber('official'));
        $settings->setAttribute('cash_invoice_next_number', ChannelSequence::nextNumber('cash'));
        if ($request->user() && $request->user()->role === 'admin') {
            $settings->setAttribute('admin_edit_pin', (string) Cache::get('nina_admin_edit_pin', env('ADMIN_EDIT_PIN', 'NINA26')));
        }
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
            'official_invoice_next_number' => 'nullable|integer|min:1',
            'cash_invoice_next_number' => 'nullable|integer|min:1',
            'admin_edit_pin' => 'nullable|string|min:4|max:32',
        ]);

        $settings = SystemSetting::getSettings();
        DB::transaction(function () use ($settings, $validated) {
            $settings->update(array_filter([
                'company_name' => $validated['company_name'] ?? null,
                'company_address' => $validated['company_address'] ?? null,
                'company_phone' => $validated['company_phone'] ?? null,
                'official_invoice_prefix' => $validated['official_invoice_prefix'] ?? null,
                'cash_invoice_prefix' => $validated['cash_invoice_prefix'] ?? null,
            ], fn ($value) => !is_null($value)));

            if (isset($validated['official_invoice_next_number'])) {
                ChannelSequence::setNextNumber('official', (int) $validated['official_invoice_next_number']);
            }

            if (isset($validated['cash_invoice_next_number'])) {
                ChannelSequence::setNextNumber('cash', (int) $validated['cash_invoice_next_number']);
            }

            if (!empty($validated['admin_edit_pin'])) {
                Cache::forever('nina_admin_edit_pin', strtoupper(trim($validated['admin_edit_pin'])));
            }
        });

        $settings->setAttribute('official_invoice_next_number', ChannelSequence::nextNumber('official'));
        $settings->setAttribute('cash_invoice_next_number', ChannelSequence::nextNumber('cash'));

        return response()->json([
            'message' => 'System settings updated successfully.',
            'settings' => $settings,
        ]);
    }
}
