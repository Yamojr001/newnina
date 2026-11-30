<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('sku')->unique();
            $table->string('name');
            $table->string('category')->default('GENERAL');
            $table->string('unit')->default('Pcs'); // Pcs, Kg, Pack, Roll, Bag
            $table->decimal('reorder_level', 15, 2)->default(10);
            
            // INDEPENDENT DUAL STOCKS
            $table->decimal('official_stock', 15, 2)->default(0);
            $table->decimal('cash_stock', 15, 2)->default(0);

            // INDEPENDENT PRICING
            $table->decimal('official_price', 15, 2)->default(0);
            $table->decimal('cash_price', 15, 2)->default(0);
            $table->decimal('cost_price', 15, 2)->default(0);

            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
