<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone')->nullable();
            $table->string('company')->nullable();
            $table->text('address')->nullable();
            
            // INDEPENDENT OPENING DEBTS
            $table->decimal('official_opening_debt', 15, 2)->default(0);
            $table->decimal('cash_opening_debt', 15, 2)->default(0);

            $table->string('status')->default('ACTIVE'); // ACTIVE, SUSPENDED, ARCHIVED
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customers');
    }
};
