<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Product extends Model
{
    use HasFactory;

    protected $fillable = [
        'sku',
        'name',
        'category',
        'unit',
        'reorder_level',
        'official_stock',
        'cash_stock',
        'official_price',
        'cash_price',
        'cost_price',
        'is_active',
    ];

    protected $casts = [
        'reorder_level' => 'decimal:2',
        'official_stock' => 'decimal:2',
        'cash_stock' => 'decimal:2',
        'official_price' => 'decimal:2',
        'cash_price' => 'decimal:2',
        'cost_price' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    protected $appends = ['total_stock'];

    public function getTotalStockAttribute(): float
    {
        return (float) ($this->official_stock + $this->cash_stock);
    }

    public function inventoryRecords()
    {
        return $this->hasMany(InventoryRecord::class);
    }

    public function productionBatches()
    {
        return $this->hasMany(ProductionBatch::class);
    }
}
