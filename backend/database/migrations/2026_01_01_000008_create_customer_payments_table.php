<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_payments', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->index(); // STRICT CHANNEL ISOLATION
            $table->string('payment_no')->unique();
            $table->foreignId('customer_id')->constrained('customers')->onDelete('cascade');
            $table->string('customer_name');
            $table->date('date');
            $table->time('time');
            $table->decimal('amount', 15, 2);
            $table->string('payment_method'); // BANK, CHEQUE in official; CASH in cash
            $table->string('bank_name')->nullable();
            $table->string('bank_ref_no')->nullable();
            $table->string('reference_no')->nullable();
            $table->text('notes')->nullable();
            $table->string('received_by');
            $table->decimal('balance_before', 15, 2)->default(0);
            $table->decimal('balance_after', 15, 2)->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_payments');
    }
};
