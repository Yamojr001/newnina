<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function index()
    {
        $users = User::all()->map(function ($u) {
            $vatMode = $u->vat_mode ?: 'ALL';
            $roleTitle = match ($u->role) {
                'admin' => 'System Administrator',
                'general_manager' => 'General Operations Manager',
                'sales_cashier', 'sales_manager' => 'Cashier',
                'production_officer' => 'Production Supervisor',
                'inventory_manager' => 'Inventory Overseer',
                'finance_manager' => 'Finance & Accounts Manager',
                default => ucfirst(str_replace('_', ' ', $u->role))
            };

            return [
                'id' => (string) $u->id,
                'name' => $u->name,
                'username' => $u->username,
                'email' => $u->email,
                'role' => $u->role,
                'roleTitle' => $roleTitle,
                'code' => 'EMP-' . str_pad($u->id, 3, '0', STR_PAD_LEFT),
                'avatarUrl' => "https://ui-avatars.com/api/?name=" . urlencode($u->name) . "&background=091426&color=fff",
                'permissions' => is_array($u->permissions) ? $u->permissions : (json_decode($u->permissions ?? '[]', true) ?: []),
                'status' => $u->status ?: 'Active',
                'vatMode' => $u->vat_mode ?: 'ALL',
                'createdAt' => $u->created_at ? $u->created_at->toIso8601String() : null,
            ];
        });

        return response()->json($users);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'username' => 'required|string|max:100|unique:users,username',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|string',
            'vat_mode' => 'nullable|string|in:VAT,NON_VAT,ALL',
            'channel_access' => 'nullable|string|in:OFFICIAL,CASH,ALL',
            'permissions' => 'nullable|array',
            'status' => 'nullable|string|in:Active,Inactive',
        ]);

        $channelAccess = $validated['channel_access'] ?? match ($validated['vat_mode'] ?? null) {
            'VAT' => 'OFFICIAL',
            'NON_VAT' => 'CASH',
            default => 'ALL',
        };

        $user = User::create([
            'name' => $validated['name'],
            'username' => strtolower($validated['username']),
            'email' => strtolower($validated['email']),
            'password' => Hash::make($validated['password']),
            'role' => $validated['role'],
            'vat_mode' => $validated['vat_mode'] ?? 'ALL',
            'channel_access' => $channelAccess,
            'status' => $validated['status'] ?? 'Active',
            'permissions' => $validated['permissions'] ?? [],
        ]);

        $vatMode = $user->vat_mode ?: 'ALL';
        $roleTitle = match ($user->role) {
            'admin' => 'System Administrator',
            'general_manager' => 'General Operations Manager',
            'sales_cashier', 'sales_manager' => 'Cashier',
            'production_officer' => 'Production Supervisor',
            'inventory_manager' => 'Inventory Overseer',
            'finance_manager' => 'Finance & Accounts Manager',
            default => ucfirst(str_replace('_', ' ', $user->role))
        };

        return response()->json([
            'message' => 'User created successfully',
            'user' => [
                'id' => (string) $user->id,
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'role' => $user->role,
                'roleTitle' => $roleTitle,
                'code' => 'EMP-' . str_pad($user->id, 3, '0', STR_PAD_LEFT),
                'avatarUrl' => "https://ui-avatars.com/api/?name=" . urlencode($user->name) . "&background=091426&color=fff",
                'permissions' => is_array($user->permissions) ? $user->permissions : (json_decode($user->permissions ?? '[]', true) ?: []),
                'status' => $user->status ?: 'Active',
                'vatMode' => $vatMode,
                'channel_access' => $user->channel_access ?: 'ALL',
                'channelAccess' => $user->channel_access ?: 'ALL',
            ]
        ], 201);
    }

    public function update(Request $request, $id)
    {
        $user = User::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'username' => ['sometimes', 'string', 'max:100', Rule::unique('users')->ignore($user->id)],
            'email' => ['sometimes', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => 'nullable|string|min:6',
            'role' => 'sometimes|string',
            'vat_mode' => 'nullable|string|in:VAT,NON_VAT,ALL',
            'channel_access' => 'nullable|string|in:OFFICIAL,CASH,ALL',
            'permissions' => 'nullable|array',
            'status' => 'nullable|string|in:Active,Inactive',
        ]);

        if (!empty($validated['password'])) {
            $validated['password'] = Hash::make($validated['password']);
        } else {
            unset($validated['password']);
        }

        $user->update($validated);

        return response()->json([
            'message' => 'User updated successfully',
            'user' => array_merge($user->toArray(), [
                'channel_access' => $user->channel_access ?: 'ALL',
                'channelAccess' => $user->channel_access ?: 'ALL',
            ])
        ]);
    }

    public function destroy(Request $request, $id)
    {
        $user = User::findOrFail($id);
        if ($request->user() && $request->user()->id === $user->id) {
            return response()->json(['message' => 'Cannot delete your own active administrator account.'], 403);
        }

        $user->delete();

        return response()->json(['message' => 'User deleted successfully']);
    }

    public function resetPassword(Request $request, $id)
    {
        $request->validate([
            'password' => 'required|string|min:6',
        ]);

        $user = User::findOrFail($id);
        $user->password = Hash::make($request->password);
        $user->save();

        return response()->json([
            'message' => "Password for {$user->name} has been reset successfully."
        ]);
    }
}
