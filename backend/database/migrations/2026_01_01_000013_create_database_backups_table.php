<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('database_backups', function (Blueprint $table) {
            $table->id();
            $table->string('filename');
            $table->boolean('disk_local')->default(true);
            $table->boolean('disk_external')->default(false);
            $table->boolean('disk_external2')->default(false);
            $table->unsignedBigInteger('size_bytes')->default(0);
            $table->string('backup_type')->default('manual'); // 'manual', 'automated'
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('database_backups');
    }
};
