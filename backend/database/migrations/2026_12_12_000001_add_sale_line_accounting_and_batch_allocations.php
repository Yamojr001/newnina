<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sale_items', function (Blueprint $table) {
            $table->decimal('discount_percent', 5, 2)->nullable();
            $table->decimal('discount_amount', 15, 2)->nullable();
            $table->decimal('vat_rate', 5, 4)->nullable();
            $table->decimal('vat_amount', 15, 2)->nullable();
            $table->decimal('total_price', 15, 2)->nullable();
            $table->decimal('payable_price', 15, 2)->nullable();
        });

        Schema::create('production_batch_sale_allocations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('transaction_id')->constrained()->cascadeOnDelete();
            $table->foreignId('production_batch_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('quantity_kg', 15, 2);
            $table->timestamp('reversed_at')->nullable();
            $table->timestamps();
            $table->index(['transaction_id', 'reversed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_batch_sale_allocations');

        Schema::table('sale_items', function (Blueprint $table) {
            $table->dropColumn([
                'discount_percent',
                'discount_amount',
                'vat_rate',
                'vat_amount',
                'total_price',
                'payable_price',
            ]);
        });
    }
};
