<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_records', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->index(); // INDEPENDENT INVENTORY AUDIT
            $table->foreignId('product_id')->constrained('products')->onDelete('cascade');
            $table->string('type'); // STOCK_IN, STOCK_OUT, ADJUSTMENT, PRODUCTION_RECEIPT
            $table->decimal('quantity_change', 15, 2);
            $table->decimal('quantity_after', 15, 2)->default(0);
            $table->string('reason')->nullable();
            $table->foreignId('recorded_by_user_id')->nullable()->constrained('users')->onDelete('set null');
            $table->string('recorded_by_name')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_records');
    }
};
