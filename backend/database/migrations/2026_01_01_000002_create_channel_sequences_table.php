<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('channel_sequences', function (Blueprint $table) {
            $table->id();
            $table->enum('channel', ['official', 'cash'])->unique();
            $table->string('prefix'); // 'INV-' for official, 'CSH-' for cash
            $table->unsignedBigInteger('last_number')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('channel_sequences');
    }
};
