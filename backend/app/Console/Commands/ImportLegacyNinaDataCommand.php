<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use App\Models\User;
use App\Models\Product;
use App\Models\Customer;
use App\Models\Transaction;
use App\Models\SaleItem;
use App\Models\CustomerLedgerEntry;
use App\Models\CustomerPayment;
use App\Models\InventoryRecord;
use App\Models\ProductionBatch;
use App\Models\SystemSetting;
use App\Models\ChannelSequence;

class ImportLegacyNinaDataCommand extends Command
{
    protected $signature = 'nina:import-legacy {--fresh : Wipe current new_nina data before importing}';
    protected $description = 'Import and cleanly bifurcate legacy Nina ERP data into official (bank) and cash channels';

    public function handle(): int
    {
        $this->info("=== Starting Legacy Nina Data Import ===");

        $legacyDb = DB::connection('legacy_nina');

        try {
            $legacyDb->getPdo();
            $this->info("✓ Connected to legacy database 'nina'.");
        } catch (\Exception $e) {
            $this->error("Failed to connect to legacy database: " . $e->getMessage());
            return 1;
        }

        if ($this->option('fresh')) {
            $this->warn("Wiping target tables in new_nina...");
            DB::statement('SET FOREIGN_KEY_CHECKS=0;');
            SaleItem::truncate();
            Transaction::truncate();
            CustomerLedgerEntry::truncate();
            CustomerPayment::truncate();
            InventoryRecord::truncate();
            ProductionBatch::truncate();
            Product::truncate();
            Customer::truncate();
            User::truncate();
            ChannelSequence::truncate();
            SystemSetting::truncate();
            DB::statement('SET FOREIGN_KEY_CHECKS=1;');
            $this->info("✓ Target tables wiped.");
        }

        // 1. SYSTEM SETTINGS
        $this->info("-> Initializing System Settings...");
        SystemSetting::getSettings();
        $this->info("✓ System settings initialized.");

        // 2. USERS (use DB::table()->updateOrInsert so exact legacy IDs are ALWAYS preserved)
        $this->info("-> Importing Users...");
        $legacyUsers = $legacyDb->table('users')->get();
        foreach ($legacyUsers as $u) {
            $channelAccess = 'ALL';
            if (($u->vat_mode ?? '') === 'VAT' || str_contains(strtolower($u->username), 'danjuma')) {
                $channelAccess = 'OFFICIAL';
            } elseif (($u->vat_mode ?? '') === 'NON_VAT' || str_contains(strtolower($u->username), 'rahama')) {
                $channelAccess = 'CASH';
            }

            $perms = is_string($u->permissions) ? $u->permissions : json_encode($u->permissions ?? []);
            DB::table('users')->updateOrInsert(
                ['id' => $u->id],
                [
                    'name' => $u->name,
                    'username' => $u->username,
                    'email' => $u->email,
                    'password' => $u->password,
                    'role' => $u->role ?? 'sales_cashier',
                    'role_title' => $u->role_title ?? null,
                    'channel_access' => $channelAccess,
                    'permissions' => $perms,
                    'status' => $u->status ?? 'Active',
                    'avatar_url' => $u->avatar_url ?? null,
                    'created_at' => $u->created_at ?? now(),
                    'updated_at' => $u->updated_at ?? now(),
                ]
            );
        }
        $this->info("✓ Imported " . count($legacyUsers) . " users.");

        // 3. PRODUCTS (preserve exact legacy IDs)
        $this->info("-> Importing Products with Dual Stocks...");
        $legacyProducts = $legacyDb->table('products')->get();
        foreach ($legacyProducts as $p) {
            DB::table('products')->updateOrInsert(
                ['id' => $p->id],
                [
                    'sku' => $p->sku,
                    'name' => $p->name,
                    'category' => $p->category ?? 'GENERAL',
                    'unit' => $p->unit ?? 'Pcs',
                    'reorder_level' => $p->reorder_level ?? 10,
                    'official_stock' => $p->stock_qty ?? 0, // Initial stock placed in Official
                    'cash_stock' => 0,                      // Cash stock initial
                    'official_price' => $p->unit_price ?? 0,
                    'cash_price' => $p->unit_price ?? 0,
                    'cost_price' => $p->cost_price ?? 0,
                    'is_active' => true,
                    'created_at' => $p->created_at ?? now(),
                    'updated_at' => $p->updated_at ?? now(),
                ]
            );
        }
        $this->info("✓ Imported " . count($legacyProducts) . " products.");

        // 4. CUSTOMERS (preserve exact legacy IDs — NEVER allow auto-increment shifting!)
        $this->info("-> Importing Customers...");
        $legacyCustomers = $legacyDb->table('customers')->get();
        foreach ($legacyCustomers as $c) {
            DB::table('customers')->updateOrInsert(
                ['id' => $c->id],
                [
                    'name' => $c->name,
                    'phone' => $c->phone ?? null,
                    'company' => $c->company ?? null,
                    'address' => $c->address ?? null,
                    'official_opening_debt' => $c->opening_debt ?? 0,
                    'cash_opening_debt' => 0,
                    'status' => $c->status ?? 'ACTIVE',
                    'created_at' => $c->created_at ?? now(),
                    'updated_at' => $c->updated_at ?? now(),
                ]
            );
        }
        $this->info("✓ Imported " . count($legacyCustomers) . " customers.");

        // 5. TRANSACTIONS & SALE ITEMS
        $this->info("-> Bifurcating and Importing Transactions & Items...");
        $legacyTransactions = $legacyDb->table('transactions')->orderBy('id')->get();
        
        $maxOfficialNum = 0;
        $maxCashNum = 0;

        foreach ($legacyTransactions as $t) {
            // Determine channel
            $isBank = (
                strtoupper($t->payment_method ?? '') === 'BANK' ||
                strtoupper($t->payment_method ?? '') === 'CHEQUE' ||
                strtoupper($t->payment_channel ?? '') === 'BANK' ||
                strtoupper($t->vat_mode ?? '') === 'VAT' ||
                !empty($t->is_vat)
            );

            $channel = $isBank ? 'official' : 'cash';
            $rawReceipt = trim($t->receipt_no ?? '');

            // Format receipt numbers: INV-xxxx for official, CSH-xxxx for cash
            if ($channel === 'official') {
                if (preg_match('/(?:INV-)?(\d+)/i', $rawReceipt, $matches)) {
                    $receiptNo = 'INV-' . $matches[1];
                } else {
                    $receiptNo = str_starts_with($rawReceipt, 'INV-') ? $rawReceipt : ('INV-' . $rawReceipt);
                }
            } else {
                if (preg_match('/(?:CSH-)?(\d+)/i', $rawReceipt, $matches)) {
                    $receiptNo = 'CSH-' . $matches[1];
                } else {
                    $receiptNo = str_starts_with($rawReceipt, 'CSH-') ? $rawReceipt : ('CSH-' . $rawReceipt);
                }
            }
            $serialNumber = ChannelSequence::serialNumberFromReceipt($receiptNo, $channel);
            if ($channel === 'official') {
                $maxOfficialNum = max($maxOfficialNum, $serialNumber ?? 0);
            } else {
                $maxCashNum = max($maxCashNum, $serialNumber ?? 0);
            }

            // Ensure valid customer reference or create placeholder preserving exact ID
            $customerId = $t->customer_id;
            if ($customerId && !DB::table('customers')->where('id', $customerId)->exists()) {
                DB::table('customers')->insert([
                    'id' => $customerId,
                    'name' => $t->customer_name ?: ("Customer #" . $customerId),
                    'official_opening_debt' => 0,
                    'cash_opening_debt' => 0,
                    'status' => 'ACTIVE',
                    'created_at' => $t->created_at ?? now(),
                    'updated_at' => $t->updated_at ?? now(),
                ]);
            }

            // Ensure valid cashier reference
            $cashierId = $t->cashier_id;
            if ($cashierId && !User::where('id', $cashierId)->exists()) {
                $cashierId = null;
            }

            // Ensure unique receipt number in target
            $existing = Transaction::where('receipt_no', $receiptNo)->first();
            if ($existing) {
                $receiptNo .= '-' . $t->id;
            }

            DB::table('transactions')->updateOrInsert(
                ['id' => $t->id],
                [
                    'channel' => $channel,
                    'receipt_no' => $receiptNo,
                    'customer_id' => $customerId,
                    'customer_name' => $t->customer_name ?? 'Walk-in Customer',
                    'date' => $t->date,
                    'time' => $t->time,
                    'subtotal' => $t->subtotal ?? 0,
                    'discount_amount' => $t->discount_amount ?? 0,
                    'vat_amount' => $t->vat_amount ?? 0,
                    'payable_amount' => $t->payable_amount ?? 0,
                    'amount_paid' => $t->amount_paid ?? 0,
                    'change_due' => $t->change_due ?? 0,
                    'payment_method' => $isBank ? 'BANK' : 'CASH',
                    'bank_name' => $isBank ? ($t->bank_name ?? 'Bank Transfer') : null,
                    'bank_ref_no' => $t->bank_ref_no ?? null,
                    'settlement_status' => $t->settlement_status ?? 'SETTLED',
                    'status' => $t->status ?? 'COMPLETED',
                    'cashier_id' => $cashierId,
                    'cashier_name' => $t->cashier_name ?? 'Admin',
                    'notes' => $t->notes ?? null,
                    'created_at' => $t->created_at ?? now(),
                    'updated_at' => $t->updated_at ?? now(),
                ]
            );
            $newTxId = $t->id;

            // Import Items
            $legacyItems = $legacyDb->table('sale_items')->where('transaction_id', $t->id)->get();
            foreach ($legacyItems as $item) {
                $productId = $item->product_id;
                if ($productId && !Product::where('id', $productId)->exists()) {
                    $productId = null;
                }

                SaleItem::create([
                    'transaction_id' => $newTxId,
                    'product_id' => $productId,
                    'product_name' => $item->product_name,
                    'sku' => $item->sku ?? null,
                    'quantity' => $item->quantity,
                    'unit_price' => $item->unit_price,
                    'subtotal' => $item->total_price ?? ($item->quantity * $item->unit_price),
                    'cost_price' => $item->cost_price ?? 0,
                    'created_at' => $item->created_at,
                    'updated_at' => $item->updated_at,
                ]);
            }
        }
        $this->info("✓ Imported " . count($legacyTransactions) . " transactions and their items.");

        // 6. CUSTOMER LEDGER ENTRIES
        $this->info("-> Importing Customer Ledger Entries...");
        $legacyLedger = $legacyDb->table('customer_ledger_entries')->get();
        foreach ($legacyLedger as $entry) {
            $isBank = (
                strtoupper($entry->payment_method ?? '') === 'BANK' ||
                strtoupper($entry->vat_mode ?? '') === 'VAT' ||
                !empty($entry->is_vat)
            );

            if ($entry->customer_id && !DB::table('customers')->where('id', $entry->customer_id)->exists()) {
                DB::table('customers')->insert([
                    'id' => $entry->customer_id,
                    'name' => $entry->customer_name ?: ("Customer #" . $entry->customer_id),
                    'official_opening_debt' => 0,
                    'cash_opening_debt' => 0,
                    'status' => 'ACTIVE',
                    'created_at' => $entry->created_at ?? now(),
                    'updated_at' => $entry->updated_at ?? now(),
                ]);
            }

            DB::table('customer_ledger_entries')->updateOrInsert(
                ['id' => $entry->id],
                [
                    'channel' => $isBank ? 'official' : 'cash',
                    'customer_id' => $entry->customer_id,
                    'customer_name' => $entry->customer_name,
                    'date' => $entry->date,
                    'time' => $entry->time,
                    'type' => $entry->type,
                    'reference_no' => $entry->reference_no ?? ('REF-' . $entry->id),
                    'description' => $entry->description,
                    'debit' => $entry->debit ?? 0,
                    'credit' => $entry->credit ?? 0,
                    'running_balance' => $entry->running_balance ?? 0,
                    'payment_method' => $entry->payment_method ?? ($isBank ? 'BANK' : 'CASH'),
                    'bank_name' => $entry->bank_name ?? null,
                    'bank_ref_no' => $entry->bank_ref_no ?? null,
                    'recorded_by' => $entry->recorded_by ?? 'Admin',
                    'notes' => $entry->notes ?? null,
                    'created_at' => $entry->created_at ?? now(),
                    'updated_at' => $entry->updated_at ?? now(),
                ]
            );
        }
        $this->info("✓ Imported " . count($legacyLedger) . " customer ledger entries.");

        // 7. PRODUCTION BATCHES & INVENTORY RECORDS
        $this->info("-> Importing Production Batches & Inventory Records...");
        $legacyBatches = $legacyDb->table('production_batches')->get();
        foreach ($legacyBatches as $b) {
            ProductionBatch::create([
                'id' => $b->id,
                'channel' => 'official',
                'batch_no' => $b->batch_no,
                'product_id' => $b->product_id,
                'quantity_kg' => $b->quantity_kg,
                'cost_per_unit_naira' => $b->cost_per_unit_naira ?? 0,
                'supervisor_name' => $b->supervisor_name ?? 'Supervisor',
                'supervisor_id' => $b->supervisor_id,
                'remarks' => $b->remarks,
                'date' => $b->date,
                'created_at' => $b->created_at,
                'updated_at' => $b->updated_at,
            ]);
        }
        $this->info("✓ Imported " . count($legacyBatches) . " production batches.");

        // 8. CHANNEL SEQUENCES
        $this->info("-> Initializing Channel Invoice Sequences...");
        ChannelSequence::updateOrCreate(
            ['channel' => 'official'],
            [
                'prefix' => 'INV-',
                'last_number' => max($maxOfficialNum, 7915),
            ]
        );

        ChannelSequence::updateOrCreate(
            ['channel' => 'cash'],
            [
                'prefix' => 'CSH-',
                'last_number' => max($maxCashNum, 7878),
            ]
        );
        $this->info("✓ Official sequence initialized at INV-" . max($maxOfficialNum, 7915));
        $this->info("✓ Cash sequence initialized at CSH-" . max($maxCashNum, 7878));

        $this->info("=== LEGACY DATA IMPORT SUCCESSFULLY COMPLETED ===");
        return 0;
    }
}
