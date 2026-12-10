<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('database_backups', function (Blueprint $table) {
            $table->renameColumn('size_bytes', 'file_size_bytes');
            $table->renameColumn('disk_external2', 'disk_external_2');
            $table->renameColumn('backup_type', 'trigger_type');
        });

        Schema::table('database_backups', function (Blueprint $table) {
            $table->string('file_size_formatted')->default('0 B');
            $table->boolean('disk_archive')->default(false);
            $table->string('external_path', 500)->nullable();
            $table->string('external_path_2', 500)->nullable();
            $table->string('status')->default('SUCCESS');
            $table->text('destinations_summary')->nullable();
            $table->text('error_message')->nullable();
            $table->decimal('duration_seconds', 8, 2)->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('database_backups', function (Blueprint $table) {
            $table->dropColumn([
                'file_size_formatted',
                'disk_archive',
                'external_path',
                'external_path_2',
                'status',
                'destinations_summary',
                'error_message',
                'duration_seconds',
            ]);
        });

        Schema::table('database_backups', function (Blueprint $table) {
            $table->renameColumn('file_size_bytes', 'size_bytes');
            $table->renameColumn('disk_external_2', 'disk_external2');
            $table->renameColumn('trigger_type', 'backup_type');
        });
    }
};
