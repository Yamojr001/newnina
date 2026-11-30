<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_ledger_entries', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->index(); // STRICT CHANNEL ISOLATION
            $table->foreignId('customer_id')->constrained('customers')->onDelete('cascade');
            $table->string('customer_name');
            $table->date('date');
            $table->time('time');
            $table->string('type'); // SALE_CREDIT, PAYMENT, OPENING_DEBT, BALANCE_ALTERATION
            $table->string('reference_no');
            $table->text('description')->nullable();
            $table->decimal('debit', 15, 2)->default(0);   // Debt increase
            $table->decimal('credit', 15, 2)->default(0);  // Payment / reduction
            $table->decimal('running_balance', 15, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->string('bank_name')->nullable();
            $table->string('bank_ref_no')->nullable();
            $table->string('recorded_by');
            $table->text('notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_ledger_entries');
    }
};
