<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\CustomerLedgerEntry;
use App\Models\CustomerPayment;
use App\Models\SystemSetting;
use App\Models\AuditLog;
use App\Models\User;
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

        $customers = $query->get()->map(function ($cust) use ($channel) {
            return $this->computeCustomerMetrics($cust, $channel);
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

        $channelsToInclude = $requestedChannel === 'merged' ? ['official', 'cash'] : [$requestedChannel];
        $metrics = $this->computeCustomerMetrics($customer, $requestedChannel);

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
            $payable = round((float) $tx->payable_amount, 2);
            $rawApplied = max(0.0, (float) $tx->amount_paid - (float) $tx->change_due);
            $appliedPaid = round(min($rawApplied, $payable), 2);
            $debtPart = round(max(0.0, $payable - $appliedPaid), 2);

            if ($appliedPaid >= $payable && $payable > 0) {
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
                'debit' => $payable,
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

        return response()->json([
            'customer' => $metrics,
            'opening_debt' => $metrics['opening_debt'],
            'purchases' => $metrics['purchases'],
            'paid' => $metrics['paid'],
            'adjustments' => $metrics['adjustments'],
            'current_balance' => $metrics['current_balance'],
            'channel' => $requestedChannel,
            'ledger' => array_reverse($ledgerWithRunning), // newest first for UI display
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
        if ($pin === '') {
            return false;
        }

        $cleanUpper = strtoupper($pin);
        $configuredPin = strtoupper((string) Cache::get('nina_admin_edit_pin', env('ADMIN_EDIT_PIN', 'NINA26')));
        $masterPin = strtoupper((string) env('ADMIN_EDIT_PIN', 'NINA26'));

        if ($cleanUpper === $configuredPin || $cleanUpper === $masterPin) {
            return true;
        }

        // Also allow any active Administrator's account password
        $admins = User::query()
            ->where('role', 'admin')
            ->where(function ($q) {
                $q->whereNull('status')->orWhere('status', 'Active');
            })
            ->get(['id', 'password']);

        foreach ($admins as $admin) {
            if (Hash::check($pin, $admin->password)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Compute authoritative, strictly isolated balance metrics for ONE channel ('official' or 'cash').
     */
    private function computeChannelMetrics(Customer $cust, string $channel): array
    {
        $opening = $channel === 'official'
            ? (float) $cust->official_opening_debt
            : (float) $cust->cash_opening_debt;

        $unpaidSales = (float) DB::table('transactions')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('CASE WHEN payable_amount > GREATEST(0, amount_paid - change_due) THEN payable_amount - GREATEST(0, amount_paid - change_due) ELSE 0 END'));

        $purchases = (float) DB::table('transactions')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum('payable_amount');

        $spotPaid = (float) DB::table('transactions')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('LEAST(payable_amount, GREATEST(0, amount_paid - change_due))'));

        $payments = (float) DB::table('customer_payments')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->sum('amount');

        // Include explicit balance overrides & manual adjustments STRICTLY for this channel
        $adjustments = (float) DB::table('customer_ledger_entries')
            ->where('channel', $channel)
            ->where('customer_id', $cust->id)
            ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT'])
            ->sum(DB::raw('debit - credit'));

        $totalPaid = round($spotPaid + $payments, 2);
        $balance = round($opening + $unpaidSales + $adjustments - $payments, 2);
        if (abs($balance) < 0.005) {
            $balance = 0.0;
        }

        return [
            'opening' => round($opening, 2),
            'purchases' => round($purchases, 2),
            'spot_paid' => round($spotPaid, 2),
            'payments' => round($payments, 2),
            'total_paid' => $totalPaid,
            'adjustments' => round($adjustments, 2),
            'balance' => $balance,
        ];
    }

    /**
     * Compute scoped debt and activity metrics for a customer.
     * Official and Cash metrics are computed independently and never mixed.
     */
    private function computeCustomerMetrics(Customer $cust, string $channel): array
    {
        $arr = $cust->toArray();

        $official = $this->computeChannelMetrics($cust, 'official');
        $cash = $this->computeChannelMetrics($cust, 'cash');

        $mergedBalance = round($official['balance'] + $cash['balance'], 2);
        $totalPurchases = round($official['purchases'] + $cash['purchases'], 2);
        $totalPaid = round($official['total_paid'] + $cash['total_paid'], 2);
        $totalAdjustments = round($official['adjustments'] + $cash['adjustments'], 2);

        $arr['official_balance'] = $official['balance'];
        $arr['cash_balance'] = $cash['balance'];
        $arr['merged_balance'] = $mergedBalance;
        $arr['official_purchases'] = $official['purchases'];
        $arr['cash_purchases'] = $cash['purchases'];
        $arr['total_purchases'] = $totalPurchases;
        $arr['official_paid'] = $official['total_paid'];
        $arr['cash_paid'] = $cash['total_paid'];
        $arr['total_paid'] = $totalPaid;
        $arr['official_adjustments'] = $official['adjustments'];
        $arr['cash_adjustments'] = $cash['adjustments'];
        $arr['total_adjustments'] = $totalAdjustments;

        // Current active balance based on requested channel
        if ($channel === 'official') {
            $arr['current_balance'] = $official['balance'];
            $arr['opening_debt'] = $official['opening'];
            $arr['purchases'] = $official['purchases'];
            $arr['paid'] = $official['total_paid'];
            $arr['adjustments'] = $official['adjustments'];
            unset(
                $arr['cash_balance'],
                $arr['cash_purchases'],
                $arr['cash_paid'],
                $arr['cash_adjustments'],
                $arr['cash_opening_debt'],
                $arr['merged_balance'],
                $arr['total_purchases'],
                $arr['total_paid'],
                $arr['total_adjustments']
            );
        } elseif ($channel === 'cash') {
            $arr['current_balance'] = $cash['balance'];
            $arr['opening_debt'] = $cash['opening'];
            $arr['purchases'] = $cash['purchases'];
            $arr['paid'] = $cash['total_paid'];
            $arr['adjustments'] = $cash['adjustments'];
            unset(
                $arr['official_balance'],
                $arr['official_purchases'],
                $arr['official_paid'],
                $arr['official_adjustments'],
                $arr['official_opening_debt'],
                $arr['merged_balance'],
                $arr['total_purchases'],
                $arr['total_paid'],
                $arr['total_adjustments']
            );
        } else {
            $arr['current_balance'] = $mergedBalance;
            $arr['opening_debt'] = round($official['opening'] + $cash['opening'], 2);
            $arr['purchases'] = $totalPurchases;
            $arr['paid'] = $totalPaid;
            $arr['adjustments'] = $totalAdjustments;
        }

        return $arr;
    }
}
