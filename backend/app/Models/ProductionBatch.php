<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ProductionBatch extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'batch_no',
        'product_id',
        'quantity_kg',
        'cost_per_unit_naira',
        'supervisor_name',
        'supervisor_id',
        'remarks',
        'date',
    ];

    protected $casts = [
        'quantity_kg' => 'decimal:2',
        'cost_per_unit_naira' => 'decimal:2',
        'date' => 'date:Y-m-d',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }
}
