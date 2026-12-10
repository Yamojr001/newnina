<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Customer extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'phone',
        'company',
        'tin',
        'address',
        'official_opening_debt',
        'cash_opening_debt',
        'status',
    ];

    protected $casts = [
        'official_opening_debt' => 'decimal:2',
        'cash_opening_debt' => 'decimal:2',
    ];

    public function ledgerEntries()
    {
        return $this->hasMany(CustomerLedgerEntry::class);
    }

    public function officialLedger()
    {
        return $this->hasMany(CustomerLedgerEntry::class)->where('channel', 'official');
    }

    public function cashLedger()
    {
        return $this->hasMany(CustomerLedgerEntry::class)->where('channel', 'cash');
    }

    public function payments()
    {
        return $this->hasMany(CustomerPayment::class);
    }

    public function transactions()
    {
        return $this->hasMany(Transaction::class);
    }
}
