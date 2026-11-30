<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SystemSetting extends Model
{
    use HasFactory;

    protected $fillable = [
        'lock_official_balance_alteration',
        'lock_cash_balance_alteration',
        'official_invoice_prefix',
        'cash_invoice_prefix',
        'company_name',
        'company_address',
        'company_phone',
    ];

    protected $casts = [
        'lock_official_balance_alteration' => 'boolean',
        'lock_cash_balance_alteration' => 'boolean',
    ];

    public static function getSettings(): self
    {
        return self::firstOrCreate(
            ['id' => 1],
            [
                'lock_official_balance_alteration' => false,
                'lock_cash_balance_alteration' => false,
                'official_invoice_prefix' => 'INV-',
                'cash_invoice_prefix' => 'CSH-',
                'company_name' => 'Nina Plast Ltd',
            ]
        );
    }
}
