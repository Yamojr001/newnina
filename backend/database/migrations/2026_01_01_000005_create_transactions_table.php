<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('transactions', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->index(); // STRICT CHANNEL ISOLATION
            $table->string('receipt_no')->unique(); // e.g. INV-0001 (Official) or CSH-0001 (Cash)
            $table->foreignId('customer_id')->nullable()->constrained('customers')->onDelete('set null');
            $table->string('customer_name')->default('Walk-in Customer');
            $table->date('date');
            $table->time('time');
            $table->decimal('subtotal', 15, 2)->default(0);
            $table->decimal('discount_amount', 15, 2)->default(0);
            $table->decimal('vat_amount', 15, 2)->default(0);
            $table->decimal('payable_amount', 15, 2)->default(0);
            $table->decimal('amount_paid', 15, 2)->default(0);
            $table->decimal('change_due', 15, 2)->default(0);
            
            // Payment fields: in Official -> BANK, CHEQUE, CREDIT; in Cash -> CASH, CREDIT
            $table->string('payment_method');
            $table->string('bank_name')->nullable();
            $table->string('bank_ref_no')->nullable();
            $table->string('settlement_status')->default('SETTLED'); // SETTLED, PARTIAL, UNPAID
            $table->string('status')->default('COMPLETED'); // COMPLETED, CANCELLED

            $table->foreignId('cashier_id')->nullable()->constrained('users')->onDelete('set null');
            $table->string('cashier_name')->default('Admin');
            $table->text('notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('transactions');
    }
};
