<?php

namespace App\Console\Commands;

use App\Models\AuditLog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class FixImportedCustomerLinksCommand extends Command
{
    protected $signature = 'customers:fix-import-links
        {--apply : Actually write fixes to the database (default is read-only dry-run)}
        {--merge-duplicates : Also merge and archive exact duplicate active customer accounts}
        {--customer= : Optional single customer name to repair (case-insensitive exact match)}
        {--before= : Optional created_at cutoff date YYYY-MM-DD (e.g. 2026-11-24) to restrict repairs to imported rows}';

    protected $description = 'Safely detect and repair transactions, ledger entries, and payments whose customer_id was shifted during the legacy import while customer_name holds the true customer';

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');
        $mergeDuplicates = (bool) $this->option('merge-duplicates');
        $onlyCustomer = $this->option('customer') ? mb_strtolower(trim((string) $this->option('customer'))) : null;
        $beforeDate = $this->option('before') ? substr(trim((string) $this->option('before')), 0, 10) : null;

        $this->info($apply
            ? '=== APPLY MODE: Repairing shifted customer_id links inside a transaction ==='
            : '=== DRY-RUN MODE (Read-Only): Pass --apply to execute changes ===');

        // 1. Build canonical active customer lookup: normalized_name => best target Customer row
        //    When exact duplicate names exist (e.g. Tijjani Alhassan #76 & #77), prefer the ID
        //    that already has correctly-matched transactions, payments, or non-zero opening debt.
        $activeCustomers = DB::table('customers')
            ->where('status', '!=', 'ARCHIVED')
            ->orderBy('id', 'asc')
            ->get();

        $matchedTxCounts = DB::table('transactions as t')
            ->join('customers as c', 'c.id', '=', 't.customer_id')
            ->whereRaw('LOWER(TRIM(t.customer_name)) = LOWER(TRIM(c.name))')
            ->selectRaw('t.customer_id, COUNT(*) as cnt')
            ->groupBy('t.customer_id')
            ->pluck('cnt', 'customer_id');

        $matchedPayCounts = DB::table('customer_payments as p')
            ->join('customers as c', 'c.id', '=', 'p.customer_id')
            ->whereRaw('LOWER(TRIM(p.customer_name)) = LOWER(TRIM(c.name))')
            ->selectRaw('p.customer_id, COUNT(*) as cnt')
            ->groupBy('p.customer_id')
            ->pluck('cnt', 'customer_id');

        $groupedByName = [];
        foreach ($activeCustomers as $c) {
            $norm = mb_strtolower(trim((string) $c->name));
            if ($norm === '') {
                continue;
            }
            $score = ((int) ($matchedTxCounts[$c->id] ?? 0)) * 10
                + ((int) ($matchedPayCounts[$c->id] ?? 0)) * 10
                + ((abs((float) $c->official_opening_debt) > 0.004 || abs((float) $c->cash_opening_debt) > 0.004) ? 5 : 0)
                + (!empty(trim((string) $c->phone)) && strtoupper(trim((string) $c->phone)) !== 'N/A' ? 1 : 0);

            $groupedByName[$norm][] = [
                'id' => (int) $c->id,
                'name' => $c->name,
                'score' => $score,
            ];
        }

        $canonicalByName = [];
        $duplicateGroups = [];
        foreach ($groupedByName as $norm => $list) {
            usort($list, function ($a, $b) {
                if ($b['score'] !== $a['score']) {
                    return $b['score'] <=> $a['score'];
                }
                return $a['id'] <=> $b['id'];
            });
            $canonicalByName[$norm] = $list[0];
            if (count($list) > 1) {
                $duplicateGroups[$norm] = $list;
            }
        }

        // 2. Scan transactions, customer_ledger_entries, and customer_payments for mismatched customer_id
        $scanTable = function (string $table) use ($canonicalByName, $onlyCustomer, $beforeDate) {
            $query = DB::table("{$table} as r")
                ->leftJoin('customers as c', 'c.id', '=', 'r.customer_id')
                ->whereNotNull('r.customer_name')
                ->whereRaw("TRIM(r.customer_name) != ''")
                ->where(function ($q) {
                    $q->whereNull('r.customer_id')
                      ->orWhereNull('c.id')
                      ->orWhereRaw('LOWER(TRIM(r.customer_name)) != LOWER(TRIM(c.name))');
                })
                ->select('r.id', 'r.customer_id', 'r.customer_name', 'c.name as linked_name', 'r.created_at');

            if ($beforeDate !== null) {
                $query->whereDate('r.created_at', '<=', $beforeDate);
            }

            $fixable = [];
            $unmatched = [];
            foreach ($query->get() as $row) {
                $norm = mb_strtolower(trim((string) $row->customer_name));
                if ($norm === '' || str_contains($norm, 'walk-in') || $norm === 'null') {
                    continue;
                }
                if ($onlyCustomer !== null && $norm !== $onlyCustomer) {
                    continue;
                }
                if (isset($canonicalByName[$norm])) {
                    $target = $canonicalByName[$norm];
                    if ((int) ($row->customer_id ?? 0) !== $target['id']) {
                        $fixable[] = [
                            'row_id' => (int) $row->id,
                            'from_customer_id' => $row->customer_id ? (int) $row->customer_id : null,
                            'from_customer_name' => $row->linked_name ?? 'NULL',
                            'to_customer_id' => $target['id'],
                            'to_customer_name' => $target['name'],
                        ];
                    }
                } else {
                    $unmatched[$row->customer_name] = ($unmatched[$row->customer_name] ?? 0) + 1;
                }
            }

            return [$fixable, $unmatched];
        };

        [$txFixes, $txUnmatched] = $scanTable('transactions');
        [$ledgFixes, $ledgUnmatched] = $scanTable('customer_ledger_entries');
        [$payFixes, $payUnmatched] = $scanTable('customer_payments');

        // Summary by target customer
        $summaryByCustomer = [];
        foreach ($txFixes as $f) {
            $key = "{$f['to_customer_name']} (#{$f['to_customer_id']}) <- #{$f['from_customer_id']} ({$f['from_customer_name']})";
            $summaryByCustomer[$key] = ($summaryByCustomer[$key] ?? 0) + 1;
        }
        ksort($summaryByCustomer);

        $this->line('');
        $this->info(sprintf(
            'Found fixable mismatches -> transactions: %d | ledger_entries: %d | payments: %d',
            count($txFixes),
            count($ledgFixes),
            count($payFixes)
        ));

        if (!empty($summaryByCustomer)) {
            $tableRows = [];
            foreach ($summaryByCustomer as $desc => $cnt) {
                $tableRows[] = [$desc, $cnt];
            }
            $this->table(['Target Customer <- Wrongly Linked Customer', 'Invoices'], $tableRows);
        }

        if (!empty($txUnmatched)) {
            $this->warn('Skipped transactions whose customer_name has no exact match in customers table:');
            foreach ($txUnmatched as $name => $cnt) {
                $this->line("  - \"{$name}\": {$cnt} row(s)");
            }
        }

        if (!empty($duplicateGroups)) {
            $this->warn('Note: Exact duplicate customer names currently exist (canonical ID chosen automatically):');
            foreach ($duplicateGroups as $list) {
                $ids = array_map(fn ($x) => "#{$x['id']} (score={$x['score']})", $list);
                $this->line("  - {$list[0]['name']}: " . implode(', ', $ids) . " -> chosen #{$list[0]['id']}");
            }
        }

        if (!$apply) {
            $this->info('Dry-run complete. No database rows were modified. Re-run with --apply after taking a backup to apply.');
            return 0;
        }

        if (empty($txFixes) && empty($ledgFixes) && empty($payFixes) && (!$mergeDuplicates || empty($duplicateGroups))) {
            $this->info('Nothing to repair — all customer links are already consistent.');
            return 0;
        }

        $mergedDuplicatesCount = 0;

        DB::transaction(function () use ($txFixes, $ledgFixes, $payFixes, $mergeDuplicates, $duplicateGroups, &$mergedDuplicatesCount) {
            foreach ($txFixes as $f) {
                DB::table('transactions')
                    ->where('id', $f['row_id'])
                    ->update([
                        'customer_id' => $f['to_customer_id'],
                        'customer_name' => $f['to_customer_name'],
                    ]);
            }

            foreach ($ledgFixes as $f) {
                DB::table('customer_ledger_entries')
                    ->where('id', $f['row_id'])
                    ->update([
                        'customer_id' => $f['to_customer_id'],
                        'customer_name' => $f['to_customer_name'],
                    ]);
            }

            foreach ($payFixes as $f) {
                DB::table('customer_payments')
                    ->where('id', $f['row_id'])
                    ->update([
                        'customer_id' => $f['to_customer_id'],
                        'customer_name' => $f['to_customer_name'],
                    ]);
            }

            if ($mergeDuplicates && !empty($duplicateGroups)) {
                foreach ($duplicateGroups as $list) {
                    $keepId = (int) $list[0]['id'];
                    $keep = DB::table('customers')->where('id', $keepId)->lockForUpdate()->first();
                    if (!$keep || $keep->status === 'ARCHIVED') {
                        continue;
                    }

                    $dupIds = array_map(fn ($x) => (int) $x['id'], array_slice($list, 1));
                    $dups = DB::table('customers')->whereIn('id', $dupIds)->where('status', '!=', 'ARCHIVED')->lockForUpdate()->get();
                    if ($dups->isEmpty()) {
                        continue;
                    }

                    $addOfficialOpening = 0.0;
                    $addCashOpening = 0.0;
                    $bestPhone = trim((string) ($keep->phone ?? ''));
                    if (strtoupper($bestPhone) === 'N/A') $bestPhone = '';
                    $bestCompany = trim((string) ($keep->company ?? ''));
                    $bestTin = trim((string) ($keep->tin ?? ''));
                    $bestAddress = trim((string) ($keep->address ?? ''));

                    foreach ($dups as $dup) {
                        DB::table('transactions')->where('customer_id', $dup->id)->update([
                            'customer_id' => $keep->id,
                            'customer_name' => $keep->name,
                        ]);
                        DB::table('customer_payments')->where('customer_id', $dup->id)->update([
                            'customer_id' => $keep->id,
                            'customer_name' => $keep->name,
                        ]);
                        DB::table('customer_ledger_entries')->where('customer_id', $dup->id)->update([
                            'customer_id' => $keep->id,
                            'customer_name' => $keep->name,
                        ]);

                        $addOfficialOpening += (float) $dup->official_opening_debt;
                        $addCashOpening += (float) $dup->cash_opening_debt;

                        $dupPhone = trim((string) ($dup->phone ?? ''));
                        if ($bestPhone === '' && $dupPhone !== '' && strtoupper($dupPhone) !== 'N/A') {
                            $bestPhone = $dupPhone;
                        }
                        if ($bestCompany === '' && !empty(trim((string) ($dup->company ?? '')))) {
                            $bestCompany = trim((string) $dup->company);
                        }
                        if ($bestTin === '' && !empty(trim((string) ($dup->tin ?? '')))) {
                            $bestTin = trim((string) $dup->tin);
                        }
                        if ($bestAddress === '' && !empty(trim((string) ($dup->address ?? '')))) {
                            $bestAddress = trim((string) $dup->address);
                        }

                        DB::table('customers')->where('id', $dup->id)->update([
                            'official_opening_debt' => 0,
                            'cash_opening_debt' => 0,
                            'status' => 'ARCHIVED',
                        ]);
                        $mergedDuplicatesCount++;
                    }

                    DB::table('customers')->where('id', $keep->id)->update([
                        'official_opening_debt' => round((float) $keep->official_opening_debt + $addOfficialOpening, 2),
                        'cash_opening_debt' => round((float) $keep->cash_opening_debt + $addCashOpening, 2),
                        'phone' => $bestPhone !== '' ? $bestPhone : $keep->phone,
                        'company' => $bestCompany !== '' ? $bestCompany : $keep->company,
                        'tin' => $bestTin !== '' ? $bestTin : $keep->tin,
                        'address' => $bestAddress !== '' ? $bestAddress : $keep->address,
                    ]);
                }
            }

            AuditLog::create([
                'channel' => 'official',
                'user_id' => null,
                'username' => 'Artisan CLI',
                'action' => 'RECONCILE_CUSTOMER_LINKS',
                'module' => 'CUSTOMERS',
                'description' => sprintf(
                    'Re-linked legacy shifted customer_ids: %d transaction(s), %d ledger entry(ies), %d payment(s); archived %d duplicate customer account(s).',
                    count($txFixes),
                    count($ledgFixes),
                    count($payFixes),
                    $mergedDuplicatesCount
                ),
            ]);
        });

        $this->info(sprintf(
            'SUCCESS: Re-linked %d transaction(s), %d ledger entry(ies), %d payment(s), and merged/removed %d duplicate customer account(s).',
            count($txFixes),
            count($ledgFixes),
            count($payFixes),
            $mergedDuplicatesCount
        ));

        return 0;
    }
}
