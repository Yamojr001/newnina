<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;

class AdminPinVerifier
{
    /**
     * Verify an Admin Authorization PIN (configured in Settings cache or env)
     * or any active Administrator account's password.
     */
    public static function verify(?string $pin): bool
    {
        $trimmed = trim((string) $pin);
        if ($trimmed === '') {
            return false;
        }

        $cleanUpper = strtoupper($trimmed);
        $configuredPin = strtoupper((string) Cache::get('nina_admin_edit_pin', env('ADMIN_EDIT_PIN', 'NINA26')));
        $masterPin = strtoupper((string) env('ADMIN_EDIT_PIN', 'NINA26'));

        if ($cleanUpper === $configuredPin || $cleanUpper === $masterPin) {
            return true;
        }

        $admins = User::query()
            ->where('role', 'admin')
            ->where(function ($q) {
                $q->whereNull('status')->orWhere('status', 'Active');
            })
            ->get(['id', 'password']);

        foreach ($admins as $admin) {
            if (Hash::check($trimmed, $admin->password)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Authorize an edit action: Admins pass directly; any non-admin must supply a valid Admin PIN.
     */
    public static function authorizeEdit($user, ?string $pin): bool
    {
        if ($user && $user->role === 'admin') {
            return true;
        }

        return self::verify($pin);
    }
}
