<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function () {
            $now = now();
            $movedProducts = 0;
            $cashBalanceMoved = 0.0;

            $products = DB::table('products')
                ->whereNull('merged_into_product_id')
                ->orderBy('id')
                ->lockForUpdate()
                ->get(['id', 'official_stock', 'cash_stock']);

            foreach ($products as $product) {
                $cashStock = round((float) $product->cash_stock, 2);
                $officialStock = round((float) $product->official_stock, 2);
                $newOfficialStock = round($officialStock + $cashStock, 2);

                if ($cashStock !== 0.0) {
                    DB::table('inventory_records')->insert([
                        'channel' => 'official',
                        'product_id' => $product->id,
                        'type' => 'STOCK_CHANNEL_CONSOLIDATION',
                        'quantity_change' => $cashStock,
                        'quantity_after' => $newOfficialStock,
                        'reason' => 'One-time consolidation of Cash stock into Official stock.',
                        'recorded_by_user_id' => null,
                        'recorded_by_name' => 'System',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $movedProducts++;
                    $cashBalanceMoved += $cashStock;
                }

                DB::table('products')
                    ->where('id', $product->id)
                    ->update([
                        'official_stock' => $newOfficialStock,
                        'cash_stock' => 0,
                        'updated_at' => $now,
                    ]);
            }

            if ($movedProducts > 0) {
                DB::table('audit_logs')->insert([
                    'channel' => 'official',
                    'user_id' => null,
                    'username' => 'System',
                    'action' => 'STOCK_CHANNEL_CONSOLIDATION',
                    'module' => 'INVENTORY',
                    'description' => sprintf(
                        'Consolidated Cash balances into Official stock for %d products. Net Cash balance transferred: %s. Negative balances were preserved; merged aliases were excluded.',
                        $movedProducts,
                        number_format($cashBalanceMoved, 2, '.', ',')
                    ),
                    'ip_address' => null,
                    'user_agent' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        });
    }

    public function down(): void
    {
        DB::transaction(function () {
            $records = DB::table('inventory_records')
                ->where('type', 'STOCK_CHANNEL_CONSOLIDATION')
                ->where('reason', 'One-time consolidation of Cash stock into Official stock.')
                ->get(['product_id', 'quantity_change']);

            foreach ($records as $record) {
                $product = DB::table('products')
                    ->where('id', $record->product_id)
                    ->lockForUpdate()
                    ->first(['official_stock', 'cash_stock']);
                if (!$product) {
                    continue;
                }

                $moved = (float) $record->quantity_change;
                DB::table('products')
                    ->where('id', $record->product_id)
                    ->update([
                        'official_stock' => round((float) $product->official_stock - $moved, 2),
                        'cash_stock' => round((float) $product->cash_stock + $moved, 2),
                        'updated_at' => now(),
                    ]);
            }

            DB::table('inventory_records')
                ->where('type', 'STOCK_CHANNEL_CONSOLIDATION')
                ->where('reason', 'One-time consolidation of Cash stock into Official stock.')
                ->delete();
            DB::table('audit_logs')
                ->where('action', 'STOCK_CHANNEL_CONSOLIDATION')
                ->where('module', 'INVENTORY')
                ->delete();
        });
    }
};
