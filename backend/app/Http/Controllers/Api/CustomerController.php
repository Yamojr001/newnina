<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\CustomerLedgerEntry;
use App\Models\CustomerPayment;
use App\Models\Transaction;
use App\Models\SystemSetting;
use App\Models\AuditLog;
use App\Models\User;
use App\Support\AdminPinVerifier;
use App\Support\CustomerCardAccounting;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class CustomerController extends Controller
{
    /**
     * Get customers with channel-scoped account balances.
     */
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Customer::query()->where('status', '!=', 'ARCHIVED')->orderBy('name', 'asc');

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('phone', 'like', "%{$search}%")
                  ->orWhere('company', 'like', "%{$search}%");
            });
        }

        $fromDate = $request->filled('from_date') ? substr((string) $request->input('from_date'), 0, 10) : null;
        $toDate = $request->filled('to_date') ? substr((string) $request->input('to_date'), 0, 10) : null;

        $customers = $query->get()->map(function ($cust) use ($channel, $fromDate, $toDate) {
            return $this->computeCustomerMetrics($cust, $channel, $fromDate, $toDate);
        });

        return response()->json($customers);
    }

    public function show(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $customer = Customer::findOrFail($id);

        return response()->json($this->computeCustomerMetrics($customer, $channel));
    }

    public function store(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'nullable|string|max:50',
            'company' => 'nullable|string|max:255',
            'tin' => 'nullable|string|max:50',
            'address' => 'nullable|string',
            'official_opening_debt' => 'nullable|numeric',
            'cash_opening_debt' => 'nullable|numeric',
            'opening_debt' => 'nullable|numeric',
        ]);

        $officialOpening = $validated['official_opening_debt'] ?? ($channel === 'official' ? ($validated['opening_debt'] ?? 0) : 0);
        $cashOpening = $validated['cash_opening_debt'] ?? ($channel === 'cash' ? ($validated['opening_debt'] ?? 0) : 0);

        $customer = Customer::create([
            'name' => $validated['name'],
            'phone' => $validated['phone'] ?? null,
            'company' => $validated['company'] ?? null,
            'tin' => $validated['tin'] ?? null,
            'address' => $validated['address'] ?? null,
            'official_opening_debt' => $officialOpening,
            'cash_opening_debt' => $cashOpening,
            'status' => 'ACTIVE',
        ]);

        return response()->json($customer, 201);
    }

    public function update(Request $request, $id): JsonResponse
    {
        $customer = Customer::findOrFail($id);

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'nullable|string|max:50',
            'company' => 'nullable|string|max:255',
            'tin' => 'nullable|string|max:50',
            'address' => 'nullable|string',
            'official_opening_debt' => 'nullable|numeric',
            'cash_opening_debt' => 'nullable|numeric',
            'status' => 'nullable|string|in:ACTIVE,SUSPENDED,ARCHIVED',
        ]);

        $customer->update($validated);

        return response()->json($customer);
    }

    public function destroy(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized. Admin access required.'], 403);
        }

        $customer = Customer::findOrFail($id);
        $customer->update(['status' => 'ARCHIVED']);

        return response()->json(['message' => 'Customer archived successfully.']);
    }

    /**
     * Atomically merge a duplicate customer account into a primary (standout) customer account.
     * - Reassigns all transactions, customer_payments, and customer_ledger_entries from duplicate -> target
     *   while strictly preserving each row's channel ('official' stays 'official', 'cash' stays 'cash').
     * - Combines official_opening_debt and cash_opening_debt independently onto target.
     * - Fills blank profile fields (phone, company, tin, address) on target from duplicate.
     * - Zeroes duplicate's opening debts and archives duplicate so it disappears from all active directories.
     * - Admin passes directly; non-admin managers require a valid server-verified Admin PIN.
     */
    public function mergeDuplicates(Request $request): JsonResponse
    {
        $user = $request->user();
        $activeChannel = $request->attributes->get('channel', 'official');

        $adminPin = $request->input('admin_pin');
        if (!AdminPinVerifier::authorizeEdit($user, is_string($adminPin) ? $adminPin : null)) {
            return response()->json([
                'message' => 'Valid Admin Authorization PIN is required to merge customer accounts.',
            ], 403);
        }

        $validated = $request->validate([
            'target_customer_id' => 'required|integer|different:duplicate_customer_id|exists:customers,id',
            'duplicate_customer_id' => 'required|integer|exists:customers,id',
            'admin_pin' => 'sometimes|nullable|string|max:128',
        ]);

        return DB::transaction(function () use ($validated, $user, $request, $activeChannel) {
            $locked = Customer::query()
                ->whereIn('id', [$validated['target_customer_id'], $validated['duplicate_customer_id']])
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            /** @var Customer|null $target */
            $target = $locked->get((int) $validated['target_customer_id']);
            /** @var Customer|null $duplicate */
            $duplicate = $locked->get((int) $validated['duplicate_customer_id']);

            if (!$target || !$duplicate) {
                return response()->json(['message' => 'One or both customers could not be found.'], 404);
            }

            if ($target->status === 'ARCHIVED' || $duplicate->status === 'ARCHIVED') {
                return response()->json(['message' => 'Both customers must be active accounts before merging.'], 422);
            }

            $targetOfficialBefore = $this->computeChannelMetrics($target, 'official')['balance'];
            $targetCashBefore = $this->computeChannelMetrics($target, 'cash')['balance'];
            $dupOfficialBefore = $this->computeChannelMetrics($duplicate, 'official')['balance'];
            $dupCashBefore = $this->computeChannelMetrics($duplicate, 'cash')['balance'];

            // 1. Reassign ALL channel-isolated records from duplicate -> target (channel column NEVER modified!)
            $movedTransactions = Transaction::query()
                ->where('customer_id', $duplicate->id)
                ->update([
                    'customer_id' => $target->id,
                    'customer_name' => $target->name,
                ]);

            $movedPayments = CustomerPayment::query()
                ->where('customer_id', $duplicate->id)
                ->update([
                    'customer_id' => $target->id,
                    'customer_name' => $target->name,
                ]);

            $movedLedgerEntries = CustomerLedgerEntry::query()
                ->where('customer_id', $duplicate->id)
                ->update([
                    'customer_id' => $target->id,
                    'customer_name' => $target->name,
                ]);

            // 2. Combine opening debts strictly per channel (official + official, cash + cash)
            $target->official_opening_debt = round(
                (float) $target->official_opening_debt + (float) $duplicate->official_opening_debt,
                2
            );
            $target->cash_opening_debt = round(
                (float) $target->cash_opening_debt + (float) $duplicate->cash_opening_debt,
                2
            );

            // 3. Preserve missing contact/profile metadata from duplicate
            if (empty(trim((string) $target->phone)) && !empty(trim((string) $duplicate->phone))) {
                $target->phone = $duplicate->phone;
            }
            if (empty(trim((string) $target->company)) && !empty(trim((string) $duplicate->company))) {
                $target->company = $duplicate->company;
            }
            if (empty(trim((string) $target->tin)) && !empty(trim((string) $duplicate->tin))) {
                $target->tin = $duplicate->tin;
            }
            if (empty(trim((string) $target->address)) && !empty(trim((string) $duplicate->address))) {
                $target->address = $duplicate->address;
            }
            $target->save();

            // 4. Zero out duplicate's opening debts and archive it so it vanishes from all active lists
            $duplicateName = $duplicate->name;
            $duplicateId = $duplicate->id;
            $duplicate->official_opening_debt = 0;
            $duplicate->cash_opening_debt = 0;
            $duplicate->status = 'ARCHIVED';
            $duplicate->save();

            // 5. Write audit log entry
            AuditLog::create([
                'channel' => $activeChannel === 'cash' ? 'cash' : 'official',
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'MERGE_CUSTOMER',
                'module' => 'CUSTOMERS',
                'description' => "Merged duplicate customer '#{$duplicateId} {$duplicateName}' into primary customer '#{$target->id} {$target->name}'. Moved {$movedTransactions} invoice(s), {$movedPayments} payment(s), {$movedLedgerEntries} ledger entry(ies). Official balance: ₦" . number_format($targetOfficialBefore, 2) . " + ₦" . number_format($dupOfficialBefore, 2) . "; Cash balance: ₦" . number_format($targetCashBefore, 2) . " + ₦" . number_format($dupCashBefore, 2) . ".",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => "Merged \"{$duplicateName}\" into \"{$target->name}\" successfully.",
                'customer' => $this->computeCustomerMetrics($target->fresh(), $activeChannel),
                'duplicate_id' => $duplicateId,
                'moved' => [
                    'transactions' => $movedTransactions,
                    'payments' => $movedPayments,
                    'ledger_entries' => $movedLedgerEntries,
                ],
            ]);
        });
    }

    /**
     * Get Customer Ledger Statement strictly scoped to channel (official or cash) or merged.
     * Built authoritatively from opening_debt + transactions + customer_payments + override/adjustment entries
     * so every single invoice, spot payment, debt receipt, and balance override reconciles to the exact kobo.
     */
    public function ledger(Request $request, $id): JsonResponse
    {
        $activeChannel = $request->attributes->get('channel', 'official');
        $customer = Customer::findOrFail($id);

        // In merged scope, allow requesting a specific isolated ledger ('official' or 'cash') or 'merged'
        $requestedChannel = $activeChannel;
        if ($activeChannel === 'merged' && $request->filled('channel')) {
            $param = strtolower((string) $request->input('channel'));
            if (in_array($param, ['official', 'cash', 'merged'], true)) {
                $requestedChannel = $param;
            }
        }

        $fromDate = $request->filled('from_date') ? substr((string) $request->input('from_date'), 0, 10) : null;
        $toDate = $request->filled('to_date') ? substr((string) $request->input('to_date'), 0, 10) : null;
        $isDateFiltered = $fromDate !== null || $toDate !== null;

        $channelsToInclude = $requestedChannel === 'merged' ? ['official', 'cash'] : [$requestedChannel];
        $metrics = $this->computeCustomerMetrics($customer, $requestedChannel, $fromDate, $toDate);

        $rows = [];

        // 1. Opening Balance row(s) — kept strictly separated by channel
        foreach ($channelsToInclude as $chan) {
            $opening = $chan === 'official'
                ? (float) $customer->official_opening_debt
                : (float) $customer->cash_opening_debt;
            if (abs($opening) > 0.004) {
                $isAdvance = $opening < 0;
                $rows[] = [
                    'id' => "opening-{$chan}-{$customer->id}",
                    'channel' => $chan,
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    'date' => '2026-01-01',
                    'time' => '00:00:00',
                    'sort_order' => 0,
                    'source_id' => 0,
                    'type' => 'OPENING_BALANCE',
                    'reference_no' => $chan === 'official' ? 'OPENING-BAL' : 'OPENING-BAL-2',
                    'description' => $isAdvance
                        ? 'Opening advance deposit / credit balance brought forward'
                        : 'Opening / Previous debt balance registered',
                    'debit' => $isAdvance ? 0.0 : round($opening, 2),
                    'credit' => $isAdvance ? round(abs($opening), 2) : 0.0,
                    'payment_method' => $chan === 'official' ? 'BANK' : 'CASH',
                    'bank_name' => null,
                    'recorded_by' => 'System',
                    'notes' => null,
                ];
            }
        }

        // 2. Authoritative Sales Invoices from `transactions`
        $txRows = DB::table('transactions')
            ->where('customer_id', $customer->id)
            ->whereIn('channel', $channelsToInclude)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->orderBy('date', 'asc')
            ->orderBy('time', 'asc')
            ->orderBy('id', 'asc')
            ->get();

        foreach ($txRows as $tx) {
            $basis = $tx->card_billing_basis ?? CustomerCardAccounting::BASIS_TOTAL;
            $charge = CustomerCardAccounting::chargeAmount((float) $tx->subtotal, (float) $tx->payable_amount, $basis);
            $appliedPaid = CustomerCardAccounting::spotPaidAmount(
                (float) $tx->subtotal,
                (float) $tx->payable_amount,
                (float) $tx->amount_paid,
                (float) $tx->change_due,
                $tx->settlement_status,
                $basis
            );
            $debtPart = CustomerCardAccounting::unpaidAmount(
                (float) $tx->subtotal,
                (float) $tx->payable_amount,
                (float) $tx->amount_paid,
                (float) $tx->change_due,
                $tx->settlement_status,
                $basis
            );

            if ($debtPart <= 0.004 && $charge > 0) {
                $desc = "Sales Invoice #{$tx->receipt_no} ({$tx->payment_method}) — Paid in Full";
            } elseif ($appliedPaid > 0) {
                $desc = "Sales Invoice #{$tx->receipt_no} ({$tx->payment_method}) — Spot Paid: ₦" . number_format($appliedPaid, 2) . ", Unpaid: ₦" . number_format($debtPart, 2);
            } else {
                $desc = "Credit Sales Invoice #{$tx->receipt_no} ({$tx->payment_method}) — Unpaid";
            }

            $rows[] = [
                'id' => "tx-{$tx->id}",
                'channel' => $tx->channel,
                'customer_id' => $customer->id,
                'customer_name' => $tx->customer_name,
                'date' => substr((string) $tx->date, 0, 10),
                'time' => $tx->time ?: '10:00:00',
                'sort_order' => 1,
                'source_id' => (int) $tx->id,
                'type' => 'CREDIT_SALE',
                'reference_no' => $tx->receipt_no,
                'description' => $desc,
                'debit' => $charge,
                'credit' => $appliedPaid,
                'payment_method' => $tx->payment_method,
                'bank_name' => $tx->bank_name,
                'recorded_by' => $tx->cashier_name ?: 'Cashier',
                'notes' => $tx->notes,
            ];
        }

        // 3. Authoritative Customer Debt Payments from `customer_payments`
        $payRows = DB::table('customer_payments')
            ->where('customer_id', $customer->id)
            ->whereIn('channel', $channelsToInclude)
            ->orderBy('date', 'asc')
            ->orderBy('time', 'asc')
            ->orderBy('id', 'asc')
            ->get();

        foreach ($payRows as $p) {
            $amt = round((float) $p->amount, 2);
            $rows[] = [
                'id' => "pay-{$p->id}",
                'channel' => $p->channel,
                'customer_id' => $customer->id,
                'customer_name' => $p->customer_name,
                'date' => substr((string) $p->date, 0, 10),
                'time' => $p->time ?: '10:00:00',
                'sort_order' => 2,
                'source_id' => (int) $p->id,
                'type' => 'PAYMENT',
                'reference_no' => $p->payment_no,
                'description' => "Debt payment received ({$p->payment_method})" . ($p->bank_name ? " — {$p->bank_name}" : ''),
                'debit' => 0.0,
                'credit' => $amt,
                'payment_method' => $p->payment_method,
                'bank_name' => $p->bank_name,
                'recorded_by' => $p->received_by ?: 'Finance',
                'notes' => $p->notes,
            ];
        }

        // 4. Authoritative Overrides & Manual Ledger Adjustments (excluding auto-generated SALE_CREDIT / PAYMENT rows)
        $manualRows = CustomerLedgerEntry::query()
            ->where('customer_id', $customer->id)
            ->whereIn('channel', $channelsToInclude)
            ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT', 'BALANCE_ALTERATION'])
            ->orderBy('date', 'asc')
            ->orderBy('time', 'asc')
            ->orderBy('id', 'asc')
            ->get();

        foreach ($manualRows as $m) {
            $sortOrder = match ($m->type) {
                'BALANCE_OVERRIDE_CLEAR' => 3,
                'BALANCE_OVERRIDE' => 4,
                default => 2,
            };
            $rows[] = [
                'id' => "ledg-{$m->id}",
                'channel' => $m->channel,
                'customer_id' => $customer->id,
                'customer_name' => $m->customer_name,
                'date' => substr((string) $m->date, 0, 10),
                'time' => $m->time ?: '10:00:00',
                'sort_order' => $sortOrder,
                'source_id' => (int) $m->id,
                'type' => $m->type,
                'reference_no' => $m->reference_no,
                'description' => $m->description,
                'debit' => $m->type === 'BALANCE_ALTERATION' ? 0.0 : round((float) $m->debit, 2),
                'credit' => $m->type === 'BALANCE_ALTERATION' ? 0.0 : round((float) $m->credit, 2),
                'payment_method' => $m->payment_method ?: 'OVERRIDE',
                'bank_name' => $m->bank_name,
                'recorded_by' => $m->recorded_by ?: 'Admin',
                'notes' => $m->notes,
            ];
        }

        // 5. Sort chronologically and compute exact running balance
        usort($rows, function ($a, $b) {
            $cmp = strcmp($a['date'] . ' ' . $a['time'], $b['date'] . ' ' . $b['time']);
            if ($cmp !== 0) return $cmp;
            if ($a['sort_order'] !== $b['sort_order']) return $a['sort_order'] <=> $b['sort_order'];
            return $a['source_id'] <=> $b['source_id'];
        });

        $running = 0.0;
        $ledgerWithRunning = array_map(function ($row) use (&$running) {
            $running = round($running + $row['debit'] - $row['credit'], 2);
            $row['running_balance'] = $running;
            return $row;
        }, $rows);

        // Apply optional date filter to visible rows ONLY while keeping true cumulative running balances
        // and keeping `current_balance` strictly the ENTIRE all-time customer balance!
        if ($isDateFiltered) {
            $priorRows = [];
            $filteredRows = [];
            foreach ($ledgerWithRunning as $row) {
                $rowDate = $row['date'];
                if ($fromDate !== null && ($row['type'] === 'OPENING_BALANCE' || $rowDate < $fromDate)) {
                    $priorRows[] = $row;
                    continue;
                }
                if ($toDate !== null && $rowDate > $toDate) {
                    continue;
                }
                $filteredRows[] = $row;
            }

            if ($fromDate !== null && !empty($priorRows)) {
                $lastPrior = end($priorRows);
                $bfBal = round((float) $lastPrior['running_balance'], 2);
                array_unshift($filteredRows, [
                    'id' => "bf-{$requestedChannel}-{$customer->id}-{$fromDate}",
                    'channel' => $requestedChannel === 'merged' ? 'official' : $requestedChannel,
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    'date' => $fromDate,
                    'time' => '00:00:00',
                    'sort_order' => -1,
                    'source_id' => 0,
                    'type' => 'OPENING_BALANCE',
                    'reference_no' => 'BAL-B/F',
                    'description' => "Cumulative balance brought forward before {$fromDate}",
                    'debit' => $bfBal > 0 ? $bfBal : 0.0,
                    'credit' => $bfBal < 0 ? abs($bfBal) : 0.0,
                    'running_balance' => $bfBal,
                    'payment_method' => 'SYSTEM',
                    'bank_name' => null,
                    'recorded_by' => 'System',
                    'notes' => null,
                ]);
            }

            $ledgerDisplay = array_reverse($filteredRows);
        } else {
            $ledgerDisplay = array_reverse($ledgerWithRunning);
        }

        return response()->json([
            'customer' => $metrics,
            'opening_debt' => $isDateFiltered && $fromDate !== null ? $metrics['balance_bf'] : $metrics['opening_debt'],
            'registered_opening_debt' => $metrics['opening_debt'],
            'purchases' => $metrics['purchases'],
            'paid' => $metrics['paid'],
            'adjustments' => $metrics['adjustments'],
            'current_balance' => $metrics['current_balance'],
            'is_date_filtered' => $isDateFiltered,
            'from_date' => $fromDate,
            'to_date' => $toDate,
            'channel' => $requestedChannel,
            'ledger' => $ledgerDisplay, // newest first for UI display
        ]);
    }

    /**
     * Get all customer ledger entries scoped to channel or merged.
     */
    public function allLedgerEntries(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = CustomerLedgerEntry::query();

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        $entries = $query->orderBy('date', 'desc')->orderBy('time', 'desc')->get();
        return response()->json($entries);
    }

    /**
     * Get all customer debt payments scoped to channel or merged.
     */
    public function allCustomerPayments(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = CustomerPayment::query();

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        $payments = $query->orderBy('date', 'desc')->orderBy('time', 'desc')->get();
        return response()->json($payments);
    }

    public function addDebt(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        if (!in_array($channel, ['official', 'cash'], true)) {
            return response()->json(['message' => 'Debt entries must be recorded in an official or cash system.'], 422);
        }

        $user = $request->user();
        $validated = $request->validate([
            'customer_id' => 'required|exists:customers,id',
            'amount' => 'required|numeric|gt:0',
            'date' => 'required|date',
            'notes' => 'nullable|string',
        ]);
        $customer = Customer::findOrFail($validated['customer_id']);

        $entry = CustomerLedgerEntry::create([
            'channel' => $channel,
            'customer_id' => $customer->id,
            'customer_name' => $customer->name,
            'date' => $validated['date'],
            'time' => now()->toTimeString(),
            'type' => 'PREVIOUS_DEBT',
            'reference_no' => 'OB-' . strtoupper($channel[0]) . '-' . now()->format('YmdHis') . '-' . random_int(100, 999),
            'description' => 'Manual debt balance recorded',
            'debit' => $validated['amount'],
            'credit' => 0,
            'running_balance' => $validated['amount'],
            'payment_method' => $channel === 'official' ? 'BANK' : 'CASH',
            'recorded_by' => $user->name ?? 'Admin',
            'notes' => $validated['notes'] ?? null,
        ]);

        return response()->json(['message' => 'Customer debt recorded successfully.', 'entry' => $entry], 201);
    }

    /**
     * Record a customer debt payment strictly in the active channel.
     */
    public function recordPayment(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        $rules = [
            'customer_id' => 'required|exists:customers,id',
            'amount' => 'required|numeric|gt:0',
            'date' => 'required|date',
            'notes' => 'nullable|string',
        ];

        if ($channel === 'official') {
            $rules['payment_method'] = 'required|in:BANK,CHEQUE';
            $rules['bank_name'] = 'required|string';
            $rules['bank_ref_no'] = 'nullable|string';
        } else {
            $rules['payment_method'] = 'required|in:CASH';
        }

        $validated = $request->validate($rules);
        $customer = Customer::findOrFail($validated['customer_id']);

        return DB::transaction(function () use ($validated, $customer, $channel, $user) {
            $paymentNo = 'PAY-' . strtoupper($channel[0]) . '-' . date('Ymd') . '-' . substr(uniqid(), -4);

            $payment = CustomerPayment::create([
                'channel' => $channel,
                'payment_no' => $paymentNo,
                'customer_id' => $customer->id,
                'customer_name' => $customer->name,
                'date' => $validated['date'],
                'time' => now()->toTimeString(),
                'amount' => $validated['amount'],
                'payment_method' => $validated['payment_method'],
                'bank_name' => $validated['bank_name'] ?? null,
                'bank_ref_no' => $validated['bank_ref_no'] ?? null,
                'reference_no' => $paymentNo,
                'notes' => $validated['notes'] ?? 'Debt Settlement',
                'received_by' => $user->name ?? 'Admin',
            ]);

            // Add ledger credit entry
            CustomerLedgerEntry::create([
                'channel' => $channel,
                'customer_id' => $customer->id,
                'customer_name' => $customer->name,
                'date' => $validated['date'],
                'time' => now()->toTimeString(),
                'type' => 'PAYMENT',
                'reference_no' => $paymentNo,
                'description' => "Debt payment received ({$validated['payment_method']})",
                'debit' => 0,
                'credit' => $validated['amount'],
                'running_balance' => 0, // Recalculated dynamically
                'payment_method' => $validated['payment_method'],
                'bank_name' => $validated['bank_name'] ?? null,
                'bank_ref_no' => $validated['bank_ref_no'] ?? null,
                'recorded_by' => $user->name ?? 'Admin',
                'notes' => $validated['notes'] ?? null,
            ]);

            return response()->json([
                'message' => "Payment of ₦" . number_format($validated['amount'], 2) . " recorded successfully in " . ucfirst($channel) . " system.",
                'payment' => $payment,
            ], 201);
        });
    }

    /**
     * Full edit of a Customer Payment transaction.
     * Anyone can edit with a valid Admin Authorization PIN (Admins pass directly).
     * Strictly channel-scoped.
     */
    public function updatePayment(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        $adminPin = $request->input('admin_pin');
        if (!AdminPinVerifier::authorizeEdit($user, is_string($adminPin) ? $adminPin : null)) {
            return response()->json([
                'message' => 'Valid Admin Authorization PIN is required to edit customer payments.',
            ], 403);
        }

        $validated = $request->validate([
            'customer_id' => 'sometimes|nullable|exists:customers,id',
            'customer_name' => 'sometimes|required|string|max:255',
            'amount' => 'sometimes|required|numeric|gt:0',
            'date' => 'sometimes|required|date',
            'time' => 'sometimes|nullable|string|max:32',
            'payment_method' => 'sometimes|required|in:CASH,BANK,CHEQUE',
            'bank_name' => 'sometimes|nullable|string|max:120',
            'bank_ref_no' => 'sometimes|nullable|string|max:120',
            'reference_no' => 'sometimes|nullable|string|max:120',
            'received_by' => 'sometimes|nullable|string|max:120',
            'notes' => 'sometimes|nullable|string|max:1000',
            'admin_pin' => 'sometimes|nullable|string|max:128',
        ]);

        return DB::transaction(function () use ($validated, $channel, $id, $user, $request) {
            $query = CustomerPayment::query()->lockForUpdate();
            if ($channel !== 'merged') {
                $query->where('channel', $channel);
            }
            $payment = $query->findOrFail($id);
            $payChannel = $payment->channel;

            if (array_key_exists('payment_method', $validated)) {
                $pm = strtoupper($validated['payment_method']);
                if ($payChannel === 'official' && $pm === 'CASH') {
                    return response()->json([
                        'message' => 'Cash payment method is not permitted in the Official ledger.',
                    ], 422);
                }
                if ($payChannel === 'cash' && in_array($pm, ['BANK', 'CHEQUE'], true)) {
                    return response()->json([
                        'message' => 'Bank/Cheque payment method is not permitted in the Cash ledger.',
                    ], 422);
                }
            }

            $oldCustomerName = $payment->customer_name;
            $oldAmount = (float) $payment->amount;
            $oldPaymentNo = $payment->payment_no;

            $updates = [];
            foreach (['customer_id', 'bank_name', 'bank_ref_no', 'reference_no', 'notes', 'date'] as $field) {
                if (array_key_exists($field, $validated)) {
                    $updates[$field] = $validated[$field];
                }
            }
            if (array_key_exists('customer_name', $validated)) {
                $updates['customer_name'] = trim($validated['customer_name']);
            }
            if (array_key_exists('amount', $validated)) {
                $updates['amount'] = round((float) $validated['amount'], 2);
            }
            if (array_key_exists('time', $validated) && $validated['time'] !== null && trim($validated['time']) !== '') {
                $updates['time'] = trim($validated['time']);
            }
            if (array_key_exists('payment_method', $validated)) {
                $updates['payment_method'] = strtoupper($validated['payment_method']);
            }
            if (array_key_exists('received_by', $validated) && $validated['received_by'] !== null && trim($validated['received_by']) !== '') {
                $updates['received_by'] = trim($validated['received_by']);
            }

            $payment->update($updates);
            $payment->refresh();

            // Keep linked PAYMENT ledger entry in sync
            CustomerLedgerEntry::query()
                ->where('channel', $payChannel)
                ->where('type', 'PAYMENT')
                ->where('reference_no', $oldPaymentNo)
                ->update([
                    'customer_id' => $payment->customer_id,
                    'customer_name' => $payment->customer_name,
                    'date' => $payment->date,
                    'time' => $payment->time,
                    'description' => "Debt payment received ({$payment->payment_method})",
                    'credit' => $payment->amount,
                    'payment_method' => $payment->payment_method,
                    'bank_name' => $payment->bank_name,
                    'bank_ref_no' => $payment->bank_ref_no,
                    'recorded_by' => $payment->received_by,
                    'notes' => $payment->notes,
                ]);

            AuditLog::create([
                'channel' => $payChannel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'UPDATE_PAYMENT',
                'module' => 'CUSTOMERS',
                'description' => "Updated payment {$payment->payment_no} (client: '{$oldCustomerName}' → '{$payment->customer_name}', amount: ₦" . number_format($oldAmount, 2) . " → ₦" . number_format((float) $payment->amount, 2) . ").",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => 'Customer payment updated successfully.',
                'payment' => $payment->fresh(),
            ]);
        });
    }

    /**
     * Delete a Customer Payment transaction — STRICTLY ADMIN ONLY.
     */
    public function deletePayment(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        if (!$user || $user->role !== 'admin') {
            return response()->json([
                'message' => 'Only Administrators are permitted to delete customer payments.',
            ], 403);
        }

        return DB::transaction(function () use ($channel, $id, $user, $request) {
            $query = CustomerPayment::query()->lockForUpdate();
            if ($channel !== 'merged') {
                $query->where('channel', $channel);
            }
            $payment = $query->findOrFail($id);
            $payChannel = $payment->channel;
            $paymentNo = $payment->payment_no;
            $customerName = $payment->customer_name;
            $amount = (float) $payment->amount;

            CustomerLedgerEntry::query()
                ->where('channel', $payChannel)
                ->where('type', 'PAYMENT')
                ->where('reference_no', $paymentNo)
                ->delete();

            $payment->delete();

            AuditLog::create([
                'channel' => $payChannel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'DELETE_PAYMENT',
                'module' => 'CUSTOMERS',
                'description' => "Deleted payment {$paymentNo} for '{$customerName}' (₦" . number_format($amount, 2) . "). Customer balance reconciled.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => "Payment {$paymentNo} deleted and customer balance reconciled.",
            ]);
        });
    }

    /**
     * Full edit of a standalone Balance Override / Adjustment ledger entry.
     * Anyone can edit with a valid Admin Authorization PIN (Admins pass directly).
     */
    public function updateLedgerEntry(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        $adminPin = $request->input('admin_pin');
        if (!AdminPinVerifier::authorizeEdit($user, is_string($adminPin) ? $adminPin : null)) {
            return response()->json([
                'message' => 'Valid Admin Authorization PIN is required to edit ledger entries.',
            ], 403);
        }

        $validated = $request->validate([
            'customer_id' => 'sometimes|nullable|exists:customers,id',
            'customer_name' => 'sometimes|required|string|max:255',
            'date' => 'sometimes|required|date',
            'time' => 'sometimes|nullable|string|max:32',
            'debit' => 'sometimes|numeric|gte:0',
            'credit' => 'sometimes|numeric|gte:0',
            'description' => 'sometimes|required|string|max:500',
            'notes' => 'sometimes|nullable|string|max:1000',
            'recorded_by' => 'sometimes|nullable|string|max:120',
            'admin_pin' => 'sometimes|nullable|string|max:128',
        ]);

        return DB::transaction(function () use ($validated, $channel, $id, $user, $request) {
            $query = CustomerLedgerEntry::query()->lockForUpdate();
            if ($channel !== 'merged') {
                $query->where('channel', $channel);
            }
            $entry = $query->findOrFail($id);

            $editableTypes = ['BALANCE_OVERRIDE', 'BALANCE_OVERRIDE_CLEAR', 'ADJUSTMENT', 'PREVIOUS_DEBT'];
            if (!in_array($entry->type, $editableTypes, true)) {
                return response()->json([
                    'message' => 'This ledger entry is linked to a sale or payment and must be edited via its parent transaction.',
                ], 422);
            }

            $oldCustomerName = $entry->customer_name;
            $updates = [];
            foreach (['customer_id', 'date', 'notes'] as $field) {
                if (array_key_exists($field, $validated)) {
                    $updates[$field] = $validated[$field];
                }
            }
            if (array_key_exists('customer_name', $validated)) {
                $updates['customer_name'] = trim($validated['customer_name']);
            }
            if (array_key_exists('time', $validated) && $validated['time'] !== null && trim($validated['time']) !== '') {
                $updates['time'] = trim($validated['time']);
            }
            if (array_key_exists('debit', $validated)) {
                $updates['debit'] = round((float) $validated['debit'], 2);
            }
            if (array_key_exists('credit', $validated)) {
                $updates['credit'] = round((float) $validated['credit'], 2);
            }
            if (array_key_exists('description', $validated)) {
                $updates['description'] = trim($validated['description']);
            }
            if (array_key_exists('recorded_by', $validated) && $validated['recorded_by'] !== null && trim($validated['recorded_by']) !== '') {
                $updates['recorded_by'] = trim($validated['recorded_by']);
            }

            $entry->update($updates);
            $entry->refresh();

            AuditLog::create([
                'channel' => $entry->channel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'UPDATE_LEDGER_ENTRY',
                'module' => 'CUSTOMERS',
                'description' => "Updated ledger entry {$entry->reference_no} ({$entry->type}) for '{$oldCustomerName}' → '{$entry->customer_name}' (debit: ₦" . number_format((float) $entry->debit, 2) . ", credit: ₦" . number_format((float) $entry->credit, 2) . ").",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => 'Ledger entry updated successfully.',
                'entry' => $entry->fresh(),
            ]);
        });
    }

    /**
     * Delete a standalone Balance Override / Adjustment ledger entry — STRICTLY ADMIN ONLY.
     */
    public function deleteLedgerEntry(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        if (!$user || $user->role !== 'admin') {
            return response()->json([
                'message' => 'Only Administrators are permitted to delete ledger entries.',
            ], 403);
        }

        return DB::transaction(function () use ($channel, $id, $user, $request) {
            $query = CustomerLedgerEntry::query()->lockForUpdate();
            if ($channel !== 'merged') {
                $query->where('channel', $channel);
            }
            $entry = $query->findOrFail($id);

            $deletableTypes = ['BALANCE_OVERRIDE', 'BALANCE_OVERRIDE_CLEAR', 'ADJUSTMENT', 'PREVIOUS_DEBT'];
            if (!in_array($entry->type, $deletableTypes, true)) {
                return response()->json([
                    'message' => 'Linked sale or payment ledger rows must be deleted via their parent transaction.',
                ], 422);
            }

            $ref = $entry->reference_no;
            $custName = $entry->customer_name;
            $entryChannel = $entry->channel;
            $entryType = $entry->type;
            $entry->delete();

            AuditLog::create([
                'channel' => $entryChannel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'DELETE_LEDGER_ENTRY',
                'module' => 'CUSTOMERS',
                'description' => "Deleted {$entryType} entry {$ref} for '{$custName}'.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => "Ledger entry {$ref} deleted successfully.",
            ]);
        });
    }

    /**
     * Alter / Adjust Customer Balance with Administrator Lock Controls.
     */
    public function alterBalance(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        $customer = Customer::findOrFail($id);

        $validated = $request->validate([
            'channel' => 'required|in:official,cash',
            'new_opening_debt' => 'required|numeric',
            'reason' => 'required|string|min:5|max:500',
        ]);

        $channel = $validated['channel'];
        $activeChannel = $request->attributes->get('channel', 'official');
        if ($activeChannel === 'merged') {
            if (!$user || $user->role !== 'admin') {
                return response()->json(['message' => 'Only administrators can alter a ledger from merged system mode.'], 403);
            }
        } elseif ($activeChannel !== $channel) {
            return response()->json([
                'message' => 'You can only alter the customer ledger for your active system.',
                'channel' => $activeChannel,
            ], 403);
        }

        $newDebt = (float) $validated['new_opening_debt'];
        $reason = trim($validated['reason']);

        // Check Admin Lock State
        $settings = SystemSetting::getSettings();
        $isLocked = ($channel === 'official')
            ? $settings->lock_official_balance_alteration
            : $settings->lock_cash_balance_alteration;

        if ($isLocked) {
            // Only Administrator role can bypass/alter when locked
            if (!$user || $user->role !== 'admin') {
                return response()->json([
                    'message' => "Customer balance alterations for the " . ucfirst($channel) . " system are locked by Administrator. Contact the Administrator to unlock or authorize.",
                    'locked' => true,
                    'channel' => $channel,
                ], 403);
            }
        }

        return DB::transaction(function () use ($customer, $channel, $newDebt, $reason, $user) {
            $oldDebt = ($channel === 'official')
                ? (float) $customer->official_opening_debt
                : (float) $customer->cash_opening_debt;

            $diff = $newDebt - $oldDebt;

            if ($channel === 'official') {
                $customer->official_opening_debt = $newDebt;
            } else {
                $customer->cash_opening_debt = $newDebt;
            }
            $customer->save();

            // Record an explicit audit ledger entry for transparency (debit/credit are 0 because opening debt is already updated)
            $refNo = 'BAL-ALT-' . strtoupper($channel[0]) . '-' . time();
            CustomerLedgerEntry::create([
                'channel' => $channel,
                'customer_id' => $customer->id,
                'customer_name' => $customer->name,
                'date' => now()->toDateString(),
                'time' => now()->toTimeString(),
                'type' => 'BALANCE_ALTERATION',
                'reference_no' => $refNo,
                'description' => "Opening balance altered from ₦" . number_format($oldDebt, 2) . " to ₦" . number_format($newDebt, 2) . ": {$reason}",
                'debit' => 0,
                'credit' => 0,
                'running_balance' => $newDebt,
                'recorded_by' => $user->name ?? 'Admin',
                'notes' => $reason,
            ]);

            AuditLog::create([
                'channel' => $channel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'ALTER_BALANCE',
                'module' => 'CUSTOMERS',
                'description' => "Altered {$channel} opening debt for customer '{$customer->name}' from ₦" . number_format($oldDebt, 2) . " to ₦" . number_format($newDebt, 2) . ". Reason: {$reason}",
            ]);

            return response()->json([
                'message' => "Customer balance altered successfully in " . ucfirst($channel) . " system.",
                'customer' => $this->computeCustomerMetrics($customer, $channel),
            ]);
        });
    }

    /**
     * Absolute Balance Override:
     * Clears the customer's ENTIRE current balance in the specified channel ONLY (never touching the other channel)
     * and sets the requested target net balance as the exact current balance from this point onward.
     * Any manager can initiate this for their active channel (or Admin for either channel) when authorized with Admin PIN.
     */
    public function setAbsoluteBalance(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        $activeChannel = $request->attributes->get('channel', 'official');

        $validated = $request->validate([
            'channel' => 'required|in:official,cash',
            'target_net_balance' => 'required|numeric',
            'admin_pin' => 'required|string|min:4|max:128',
            'notes' => 'nullable|string|max:500',
        ]);

        $channel = $validated['channel'];

        // Strict Channel Isolation Enforcement:
        // Managers in official/cash can ONLY override their own active channel.
        // Only Admin (or GM) in merged mode can explicitly pick official or cash.
        if ($activeChannel === 'merged') {
            if (!$user || !in_array($user->role, ['admin', 'general_manager'], true)) {
                return response()->json(['message' => 'Only administrators can select a ledger from consolidated mode.'], 403);
            }
        } elseif ($activeChannel !== $channel) {
            return response()->json([
                'message' => 'You can only override the customer balance for your active system.',
                'channel' => $activeChannel,
            ], 403);
        }

        // Verify Admin Authorization PIN or Administrator Password server-side
        $pin = trim((string) $validated['admin_pin']);
        if (!$this->verifyAdminPinOrPassword($pin)) {
            return response()->json([
                'message' => 'Invalid Admin Authorization PIN or Admin Password. Absolute balance override denied.',
            ], 403);
        }

        // Convert signed UI net balance (+ Advance / - Debt) to internal debt sign (+ Debt / - Advance)
        $targetDebt = round(-(float) $validated['target_net_balance'], 2);
        if (abs($targetDebt) < 0.005) {
            $targetDebt = 0.0;
        }

        $baseComment = 'Admin override for customer financial track initiation';
        $extraNotes = trim((string) ($validated['notes'] ?? ''));
        $finalNotes = ($extraNotes !== '' && strcasecmp($extraNotes, $baseComment) !== 0)
            ? "{$baseComment} — {$extraNotes}"
            : $baseComment;

        return DB::transaction(function () use ($id, $channel, $targetDebt, $baseComment, $finalNotes, $user, $request, $activeChannel) {
            $customer = Customer::query()->lockForUpdate()->findOrFail($id);

            // Compute exact current debt strictly for THIS channel ONLY
            $beforeMetrics = $this->computeChannelMetrics($customer, $channel);
            $currentDebt = (float) $beforeMetrics['balance'];

            $date = now()->toDateString();
            $time = now()->toTimeString();
            $suffix = strtoupper($channel[0]) . '-' . now()->format('YmdHis') . '-' . random_int(10, 99);
            $createdEntries = [];

            $formatSigned = function (float $debtVal): string {
                $abs = number_format(abs($debtVal), 2);
                if ($debtVal > 0.004) return "-₦{$abs} (Debt)";
                if ($debtVal < -0.004) return "+₦{$abs} (Advance)";
                return '₦0.00 (Cleared)';
            };

            // Step 1: Clear existing current balance in THIS channel to ₦0.00
            if (abs($currentDebt) > 0.004) {
                $createdEntries[] = CustomerLedgerEntry::create([
                    'channel' => $channel,
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    'date' => $date,
                    'time' => $time,
                    'type' => 'BALANCE_OVERRIDE_CLEAR',
                    'reference_no' => "OVR-CLR-{$suffix}",
                    'description' => "Cleared prior balance ({$formatSigned($currentDebt)} → ₦0.00) — {$baseComment}",
                    'debit' => $currentDebt < 0 ? round(abs($currentDebt), 2) : 0.0,
                    'credit' => $currentDebt > 0 ? round($currentDebt, 2) : 0.0,
                    'running_balance' => 0.0,
                    'payment_method' => 'OVERRIDE',
                    'recorded_by' => $user->name ?? 'Admin',
                    'notes' => $finalNotes,
                ]);
            }

            // Step 2: Establish new exact target balance in THIS channel
            if (abs($targetDebt) > 0.004 || empty($createdEntries)) {
                $createdEntries[] = CustomerLedgerEntry::create([
                    'channel' => $channel,
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    'date' => $date,
                    'time' => $time,
                    'type' => 'BALANCE_OVERRIDE',
                    'reference_no' => "OVR-SET-{$suffix}",
                    'description' => "New absolute balance set ({$formatSigned($targetDebt)}) — {$baseComment}",
                    'debit' => $targetDebt > 0 ? round($targetDebt, 2) : 0.0,
                    'credit' => $targetDebt < 0 ? round(abs($targetDebt), 2) : 0.0,
                    'running_balance' => $targetDebt,
                    'payment_method' => 'OVERRIDE',
                    'recorded_by' => $user->name ?? 'Admin',
                    'notes' => $finalNotes,
                ]);
            }

            AuditLog::create([
                'channel' => $channel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'ABSOLUTE_BALANCE_OVERRIDE',
                'module' => 'CUSTOMERS',
                'description' => "{$baseComment} | Customer '{$customer->name}' [{$channel}]: {$formatSigned($currentDebt)} → {$formatSigned($targetDebt)}. Notes: {$finalNotes}",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            $responseScope = $activeChannel === 'merged' ? 'merged' : $channel;

            return response()->json([
                'message' => "Absolute balance updated to {$formatSigned($targetDebt)}. Previous balance cleared.",
                'previous_balance' => $currentDebt,
                'new_balance' => $targetDebt,
                'channel' => $channel,
                'entries' => $createdEntries,
                'customer' => $this->computeCustomerMetrics($customer->fresh(), $responseScope),
            ]);
        });
    }

    private function verifyAdminPinOrPassword(string $pin): bool
    {
        return AdminPinVerifier::verify($pin);
    }

    /**
     * Compute authoritative, strictly isolated balance metrics for ONE channel ('official' or 'cash').
     *
     * IMPORTANT ACCOUNTING RULE:
     * - `balance` is ALWAYS the ENTIRE all-time cumulative balance (never truncated by date filters).
     * - `purchases`, `spot_paid`, `payments`, `total_paid`, and `adjustments` apply strictly to
     *   [$fromDate, $toDate] when a date filter is provided (or all-time when omitted).
     * - `balance_bf` is the exact cumulative balance strictly BEFORE $fromDate (or registered opening when omitted).
     */
    private function computeChannelMetrics(
        Customer $cust,
        string $channel,
        ?string $fromDate = null,
        ?string $toDate = null
    ): array {
        $opening = $channel === 'official'
            ? (float) $cust->official_opening_debt
            : (float) $cust->cash_opening_debt;

        $chargeSql = CustomerCardAccounting::chargeSql();
        $spotPaidSql = CustomerCardAccounting::spotPaidSql();
        $unpaidSql = CustomerCardAccounting::unpaidSql();

        // 1. ENTIRE ALL-TIME BALANCE (never affected by date filter)
        $allTimeUnpaidSales = (float) DB::table('transactions')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw($unpaidSql));

        $allTimePayments = (float) DB::table('customer_payments')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->sum('amount');

        $allTimeAdjustments = (float) DB::table('customer_ledger_entries')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT'])
            ->sum(DB::raw('debit - credit'));

        $balance = round($opening + $allTimeUnpaidSales + $allTimeAdjustments - $allTimePayments, 2);
        if (abs($balance) < 0.005) {
            $balance = 0.0;
        }

        // 2. DATE-FILTERED PURCHASES & PAYMENTS (applies to [$fromDate, $toDate], or all-time if null)
        $txPeriodQuery = DB::table('transactions')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED']);
        if ($fromDate !== null) {
            $txPeriodQuery->where('date', '>=', $fromDate);
        }
        if ($toDate !== null) {
            $txPeriodQuery->where('date', '<=', $toDate);
        }
        $purchases = (float) (clone $txPeriodQuery)->sum(DB::raw($chargeSql));
        $spotPaid = (float) (clone $txPeriodQuery)->sum(DB::raw($spotPaidSql));

        $payPeriodQuery = DB::table('customer_payments')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id);
        if ($fromDate !== null) {
            $payPeriodQuery->where('date', '>=', $fromDate);
        }
        if ($toDate !== null) {
            $payPeriodQuery->where('date', '<=', $toDate);
        }
        $payments = (float) $payPeriodQuery->sum('amount');

        $adjPeriodQuery = DB::table('customer_ledger_entries')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT']);
        if ($fromDate !== null) {
            $adjPeriodQuery->where('date', '>=', $fromDate);
        }
        if ($toDate !== null) {
            $adjPeriodQuery->where('date', '<=', $toDate);
        }
        $adjustments = (float) $adjPeriodQuery->sum(DB::raw('debit - credit'));

        // 3. Cumulative Balance Brought Forward strictly before $fromDate (when $fromDate is set)
        $balanceBf = $opening;
        if ($fromDate !== null) {
            $unpaidBefore = (float) DB::table('transactions')
                ->where('channel', $channel)
                ->where('customer_id', $cust->id)
                ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
                ->where('date', '<', $fromDate)
                ->sum(DB::raw($unpaidSql));

            $payBefore = (float) DB::table('customer_payments')
                ->where('channel', $channel)
                ->where('customer_id', $cust->id)
                ->where('date', '<', $fromDate)
                ->sum('amount');

            $adjBefore = (float) DB::table('customer_ledger_entries')
                ->where('channel', $channel)
                ->where('customer_id', $cust->id)
                ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT'])
                ->where('date', '<', $fromDate)
                ->sum(DB::raw('debit - credit'));

            $balanceBf = round($opening + $unpaidBefore + $adjBefore - $payBefore, 2);
            if (abs($balanceBf) < 0.005) {
                $balanceBf = 0.0;
            }
        }

        $totalPaid = round($spotPaid + $payments, 2);

        return [
            'opening' => round($opening, 2),
            'balance_bf' => round($balanceBf, 2),
            'purchases' => round($purchases, 2),
            'spot_paid' => round($spotPaid, 2),
            'payments' => round($payments, 2),
            'total_paid' => $totalPaid,
            'adjustments' => round($adjustments, 2),
            'all_time_adjustments' => round($allTimeAdjustments, 2),
            'balance' => $balance,
        ];
    }

    /**
     * Compute scoped debt and activity metrics for a customer.
     * Official and Cash metrics are computed independently and never mixed.
     */
    private function computeCustomerMetrics(
        Customer $cust,
        string $channel,
        ?string $fromDate = null,
        ?string $toDate = null
    ): array {
        $arr = $cust->toArray();

        $official = $this->computeChannelMetrics($cust, 'official', $fromDate, $toDate);
        $cash = $this->computeChannelMetrics($cust, 'cash', $fromDate, $toDate);

        $mergedBalance = round($official['balance'] + $cash['balance'], 2);
        $mergedBalanceBf = round($official['balance_bf'] + $cash['balance_bf'], 2);
        $totalPurchases = round($official['purchases'] + $cash['purchases'], 2);
        $totalPaid = round($official['total_paid'] + $cash['total_paid'], 2);
        $totalAdjustments = round($official['adjustments'] + $cash['adjustments'], 2);

        $arr['official_balance'] = $official['balance'];
        $arr['cash_balance'] = $cash['balance'];
        $arr['merged_balance'] = $mergedBalance;
        $arr['official_balance_bf'] = $official['balance_bf'];
        $arr['cash_balance_bf'] = $cash['balance_bf'];
        $arr['merged_balance_bf'] = $mergedBalanceBf;
        $arr['official_purchases'] = $official['purchases'];
        $arr['cash_purchases'] = $cash['purchases'];
        $arr['total_purchases'] = $totalPurchases;
        $arr['official_paid'] = $official['total_paid'];
        $arr['cash_paid'] = $cash['total_paid'];
        $arr['total_paid'] = $totalPaid;
        $arr['official_adjustments'] = $official['adjustments'];
        $arr['cash_adjustments'] = $cash['adjustments'];
        $arr['total_adjustments'] = $totalAdjustments;

        // Current active balance based on requested channel (ALWAYS entire all-time!)
        if ($channel === 'official') {
            $arr['current_balance'] = $official['balance'];
            $arr['balance_bf'] = $official['balance_bf'];
            $arr['opening_debt'] = $official['opening'];
            $arr['purchases'] = $official['purchases'];
            $arr['paid'] = $official['total_paid'];
            $arr['adjustments'] = $official['adjustments'];
            unset(
                $arr['cash_balance'],
                $arr['cash_balance_bf'],
                $arr['cash_purchases'],
                $arr['cash_paid'],
                $arr['cash_adjustments'],
                $arr['cash_opening_debt'],
                $arr['merged_balance'],
                $arr['merged_balance_bf'],
                $arr['total_purchases'],
                $arr['total_paid'],
                $arr['total_adjustments']
            );
        } elseif ($channel === 'cash') {
            $arr['current_balance'] = $cash['balance'];
            $arr['balance_bf'] = $cash['balance_bf'];
            $arr['opening_debt'] = $cash['opening'];
            $arr['purchases'] = $cash['purchases'];
            $arr['paid'] = $cash['total_paid'];
            $arr['adjustments'] = $cash['adjustments'];
            unset(
                $arr['official_balance'],
                $arr['official_balance_bf'],
                $arr['official_purchases'],
                $arr['official_paid'],
                $arr['official_adjustments'],
                $arr['official_opening_debt'],
                $arr['merged_balance'],
                $arr['merged_balance_bf'],
                $arr['total_purchases'],
                $arr['total_paid'],
                $arr['total_adjustments']
            );
        } else {
            $arr['current_balance'] = $mergedBalance;
            $arr['balance_bf'] = $mergedBalanceBf;
            $arr['opening_debt'] = round($official['opening'] + $cash['opening'], 2);
            $arr['purchases'] = $totalPurchases;
            $arr['paid'] = $totalPaid;
            $arr['adjustments'] = $totalAdjustments;
        }

        return $arr;
    }
}
