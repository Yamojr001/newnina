<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProductionBatchSaleAllocation extends Model
{
    protected $fillable = [
        'transaction_id',
        'production_batch_id',
        'quantity_kg',
        'reversed_at',
    ];

    protected $casts = [
        'quantity_kg' => 'decimal:2',
        'reversed_at' => 'datetime',
    ];
}
