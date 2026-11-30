<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class CustomerLedgerEntry extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'customer_id',
        'customer_name',
        'date',
        'time',
        'type',
        'reference_no',
        'description',
        'debit',
        'credit',
        'running_balance',
        'payment_method',
        'bank_name',
        'bank_ref_no',
        'recorded_by',
        'notes',
    ];

    protected $casts = [
        'debit' => 'decimal:2',
        'credit' => 'decimal:2',
        'running_balance' => 'decimal:2',
        'date' => 'date:Y-m-d',
    ];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
