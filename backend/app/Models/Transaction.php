<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Transaction extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'receipt_no',
        'customer_id',
        'customer_name',
        'date',
        'time',
        'subtotal',
        'discount_amount',
        'vat_amount',
        'payable_amount',
        'card_billing_basis',
        'amount_paid',
        'change_due',
        'payment_method',
        'bank_name',
        'bank_ref_no',
        'settlement_status',
        'status',
        'cashier_id',
        'cashier_name',
        'notes',
    ];

    protected $casts = [
        'subtotal' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'vat_amount' => 'decimal:2',
        'payable_amount' => 'decimal:2',
        'amount_paid' => 'decimal:2',
        'change_due' => 'decimal:2',
        'date' => 'date:Y-m-d',
    ];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function items()
    {
        return $this->hasMany(SaleItem::class);
    }

    public function cashier()
    {
        return $this->belongsTo(User::class, 'cashier_id');
    }
}
