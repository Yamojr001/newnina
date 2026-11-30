<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $loginInput = $request->input('email') ?? $request->input('username') ?? $request->input('login');

        if (!$loginInput || !$request->input('password')) {
            throw ValidationException::withMessages([
                'email' => ['Username or email and password are required.'],
            ]);
        }

        $cleanLogin = strtolower(trim($loginInput));
        $user = User::whereRaw('LOWER(email) = ?', [$cleanLogin])
            ->orWhereRaw('LOWER(username) = ?', [$cleanLogin])
            ->first();

        if (!$user || !Hash::check($request->password, $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['Invalid login credentials provided.'],
            ]);
        }

        if ($user->status !== 'Active') {
            return response()->json([
                'message' => 'User account is deactivated. Contact system admin.'
            ], 403);
        }

        $requestedChannel = strtolower($request->header('X-System-Scope', $request->header('X-Channel', $request->input('scope', ''))));
        $channelAccess = $user->channel_access ?: 'ALL';

        // Enforce channel restrictions
        if ($user->channel_access === 'OFFICIAL' && in_array($requestedChannel, ['cash', 'merged'])) {
            return response()->json([
                'message' => 'Access denied.'
            ], 403);
        }

        if ($user->channel_access === 'CASH' && in_array($requestedChannel, ['official', 'merged'])) {
            return response()->json([
                'message' => 'Access denied.'
            ], 403);
        }

        if ($requestedChannel === 'merged' && !in_array($user->role, ['admin', 'general_manager'])) {
            return response()->json([
                'message' => 'Access denied.'
            ], 403);
        }

        // Contextual role title and vat_mode based on portal
        $vatMode = 'ALL';
        if ($requestedChannel === 'official' || $channelAccess === 'OFFICIAL') {
            $vatMode = 'VAT';
        } elseif ($requestedChannel === 'cash' || $channelAccess === 'CASH') {
            $vatMode = 'NON_VAT';
        }

        $roleTitle = match ($user->role) {
            'admin' => ($requestedChannel === 'official' 
                ? 'Administrator (Official Portal)' 
                : ($requestedChannel === 'cash' 
                    ? 'Administrator (Cash Operations Portal)' 
                    : 'System Administrator')),
            'general_manager' => 'General Operations Manager',
            'sales_cashier', 'sales_manager' => ($vatMode === 'VAT' ? 'Sales Manager (Official Bank)' : 'Sales Manager (Cash Operations)'),
            'production_officer' => 'Production Supervisor',
            'inventory_manager' => 'Inventory Overseer',
            'finance_manager' => 'Finance & Accounts Manager',
            default => ucfirst(str_replace('_', ' ', $user->role))
        };

        $token = $user->createToken('new-nina-token')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => (string) $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'username' => $user->username,
                'role' => $user->role,
                'roleTitle' => $roleTitle,
                'vat_mode' => $vatMode,
                'vatMode' => $vatMode,
                'channel_access' => $channelAccess,
                'channelAccess' => $channelAccess,
                'code' => $user->code ?: ('EMP-' . str_pad($user->id, 3, '0', STR_PAD_LEFT)),
                'avatarUrl' => "https://ui-avatars.com/api/?name=" . urlencode($user->name) . "&background=091426&color=fff",
                'permissions' => is_array($user->permissions) ? $user->permissions : (json_decode($user->permissions ?? '[]', true) ?: []),
                'status' => $user->status ?: 'Active',
            ],
        ]);
    }

    public function me(Request $request)
    {
        return response()->json($request->user());
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Successfully logged out.']);
    }

    public function changePassword(Request $request)
    {
        $request->validate([
            'current_password' => 'required|string',
            'new_password' => 'required|string|min:6|confirmed',
        ]);

        $user = $request->user();

        if (!Hash::check($request->current_password, $user->password)) {
            return response()->json([
                'message' => 'The provided current password does not match our records.'
            ], 422);
        }

        $user->password = Hash::make($request->new_password);
        $user->save();

        return response()->json([
            'message' => 'Your password has been changed successfully.'
        ]);
    }
}
