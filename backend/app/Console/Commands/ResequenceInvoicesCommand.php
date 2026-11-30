<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Transaction;
use App\Models\CustomerLedgerEntry;
use Illuminate\Support\Facades\DB;

class ResequenceInvoicesCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'nina:resequence-invoices 
                            {--from=123 : Starting invoice number/ID to resequence from (default: 123)} 
                            {--offset=7549 : Offset added to old invoice number (e.g. 7549 + 123 = 7672)} 
                            {--prefix=auto : Prefix to apply (auto, none, or custom like INV-)} 
                            {--dry-run : Preview changes without writing to database}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Resequence transaction receipt_no starting from invoice 123 (+7549 offset => 7672) without changing primary key IDs';

    /**
     * Execute the console command.
     */
    public function handle()
    {
        $from = (int) $this->option('from');
        $offset = (int) $this->option('offset');
        $prefixOption = (string) $this->option('prefix');
        $isDryRun = (bool) $this->option('dry-run');

        $this->info("Resequencing transaction receipt numbers starting from invoice #{$from} with offset +{$offset}...");
        if ($isDryRun) {
            $this->warn("[DRY RUN MODE] No changes will be written to the database.");
        }

        $transactions = Transaction::where('id', '>=', $from)
            ->where(function ($q) {
                $q->whereNull('receipt_no')
                  ->orWhere('receipt_no', 'not like', 'CSH-%');
            })
            ->orderBy('id', 'asc')
            ->get();

        if ($transactions->isEmpty()) {
            $this->info("No transactions found with ID >= {$from}.");
            return Command::SUCCESS;
        }

        // Preview phase
        $updates = [];
        foreach ($transactions as $t) {
            $newNumber = $offset + (int) $t->id;
            $hadInvPrefix = ($t->payment_channel === 'BANK' || $t->is_vat);

            if ($prefixOption === 'none' || $prefixOption === '') {
                $prefix = '';
            } else if ($prefixOption === 'auto') {
                $prefix = $hadInvPrefix ? 'INV-' : '';
            } else {
                $prefix = $prefixOption;
            }

            $newReceiptNo = $prefix . $newNumber;
            $oldReceiptNo = $t->receipt_no ?: (string) $t->id;
            $updates[] = [
                'id' => $t->id,
                'oldReceiptNo' => $oldReceiptNo,
                'newReceiptNo' => $newReceiptNo,
                'newNumber' => $newNumber
            ];
            $this->line("Transaction ID {$t->id}: '{$oldReceiptNo}' => '{$newReceiptNo}'");
        }

        if ($isDryRun) {
            $this->info("Dry run complete. " . count($updates) . " transaction(s) would be updated.");
            return Command::SUCCESS;
        }

        // Execute two-phase update in a single transaction
        DB::transaction(function () use ($updates, $from) {
            $time = time();

            // PHASE 1: Temporary strings to eliminate UNIQUE constraint collisions
            foreach ($updates as $u) {
                DB::table('transactions')
                    ->where('id', $u['id'])
                    ->update(['receipt_no' => "TMP-{$u['id']}-{$time}"]);
            }

            // PHASE 2: Apply final numbers and sync ledgers
            foreach ($updates as $u) {
                // If legacy row < $from holds this number, rename it safely
                $legacyConflict = DB::table('transactions')
                    ->where('receipt_no', $u['newReceiptNo'])
                    ->where('id', '<', $from)
                    ->first();
                if ($legacyConflict) {
                    DB::table('transactions')
                        ->where('id', $legacyConflict->id)
                        ->update(['receipt_no' => "OLD-{$u['newReceiptNo']}-{$legacyConflict->id}"]);
                }

                DB::table('transactions')
                    ->where('id', $u['id'])
                    ->update(['receipt_no' => $u['newReceiptNo']]);

                $oldRef = (string) $u['id'];
                CustomerLedgerEntry::where('reference_no', $oldRef)
                    ->orWhere('reference_no', (string) $u['newNumber'])
                    ->orWhere('reference_no', 'INV-' . $u['newNumber'])
                    ->update(['reference_no' => $u['newReceiptNo']]);

                DB::statement("UPDATE customer_ledger_entries SET description = REPLACE(description, ?, ?) WHERE description LIKE ?", [
                    '#' . $oldRef,
                    '#' . $u['newReceiptNo'],
                    '%#' . $oldRef . '%'
                ]);
            }
        });

        $this->info("Successfully resequenced " . count($updates) . " transactions!");
        return Command::SUCCESS;
    }
}
