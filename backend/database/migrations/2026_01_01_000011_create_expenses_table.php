<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->index(); // STRICT CHANNEL ISOLATION
            $table->string('category');
            $table->decimal('amount', 15, 2);
            $table->string('payment_method'); // BANK in official; CASH in cash
            $table->text('description')->nullable();
            $table->date('date');
            $table->string('recorded_by');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
