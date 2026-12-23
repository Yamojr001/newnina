<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('transactions', 'card_billing_basis')) {
            Schema::table('transactions', function (Blueprint $table) {
                // Existing historical rows default to 'total' (payable_amount) so past balances never change.
                // Upcoming rows created after this migration store 'unit_total' (gross subtotal before discount & VAT).
                $table->string('card_billing_basis', 16)
                    ->default('total')
                    ->after('payable_amount')
                    ->index();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('transactions', 'card_billing_basis')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->dropIndex(['card_billing_basis']);
                $table->dropColumn('card_billing_basis');
            });
        }
    }
};
