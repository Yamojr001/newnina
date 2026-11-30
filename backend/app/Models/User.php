<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'username',
        'email',
        'password',
        'code',
        'role',
        'role_title',
        'channel_access',
        'permissions',
        'status',
        'avatar_url',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'email_verified_at' => 'datetime',
        'password' => 'hashed',
        'permissions' => 'array',
    ];

    public function transactions()
    {
        return $this->hasMany(Transaction::class, 'cashier_id');
    }

    public function canAccessChannel(string $channel): bool
    {
        if ($this->channel_access === 'ALL' || $this->role === 'admin') {
            return true;
        }

        return strtoupper($channel) === strtoupper($this->channel_access);
    }

    public function hasRole($roles): bool
    {
        if ($this->role === 'admin') {
            return true;
        }

        if (is_string($roles)) {
            $roles = explode('|', $roles);
        } elseif (is_array($roles)) {
            $expanded = [];
            foreach ($roles as $r) {
                if (is_string($r) && str_contains($r, '|')) {
                    $expanded = array_merge($expanded, explode('|', $r));
                } else {
                    $expanded[] = $r;
                }
            }
            $roles = $expanded;
        }

        return in_array($this->role, $roles);
    }

    public function hasPermission($permissions): bool
    {
        if ($this->role === 'admin') {
            return true;
        }

        $userPerms = is_array($this->permissions) 
            ? $this->permissions 
            : (json_decode($this->permissions ?? '[]', true) ?: []);

        if (is_string($permissions)) {
            $permissions = explode('|', $permissions);
        } elseif (is_array($permissions)) {
            $expanded = [];
            foreach ($permissions as $p) {
                if (is_string($p) && str_contains($p, '|')) {
                    $expanded = array_merge($expanded, explode('|', $p));
                } else {
                    $expanded[] = $p;
                }
            }
            $permissions = $expanded;
        }

        foreach ($permissions as $p) {
            if (in_array($p, $userPerms)) {
                return true;
            }
        }

        return false;
    }
}
