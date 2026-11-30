<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class InventoryRecord extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'product_id',
        'type',
        'quantity_change',
        'quantity_after',
        'reason',
        'recorded_by_user_id',
        'recorded_by_name',
    ];

    protected $casts = [
        'quantity_change' => 'decimal:2',
        'quantity_after' => 'decimal:2',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }

    public function recordedBy()
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }
}
