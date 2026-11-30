<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('system_settings', function (Blueprint $table) {
            $table->id();
            $table->boolean('lock_official_balance_alteration')->default(false);
            $table->boolean('lock_cash_balance_alteration')->default(false);
            $table->string('official_invoice_prefix')->default('INV-');
            $table->string('cash_invoice_prefix')->default('CSH-');
            $table->string('company_name')->default('Nina Plast Ltd');
            $table->text('company_address')->nullable();
            $table->string('company_phone')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('system_settings');
    }
};
