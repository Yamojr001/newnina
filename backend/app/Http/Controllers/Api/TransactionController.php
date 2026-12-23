<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Transaction;
use App\Models\SaleItem;
use App\Models\Product;
use App\Models\CustomerLedgerEntry;
use App\Models\InventoryRecord;
use App\Models\ChannelSequence;
use App\Models\ProductionBatch;
use App\Models\ProductionBatchSaleAllocation;
use App\Models\AuditLog;
use App\Support\AdminPinVerifier;
use App\Support\CustomerCardAccounting;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class TransactionController extends Controller
{
    /**
     * Get transactions scoped by channel or merged.
     * Supports full server-side pagination when `paginate=1` (or `page` / `per_page`) is supplied,
     * ensuring ALL historical invoices are accessible regardless of total row count.
     */
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Transaction::with(['items', 'customer'])
            ->orderBy('date', 'desc')
            ->orderBy('time', 'desc')
            ->orderBy('id', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        } elseif ($request->filled('channel_filter')) {
            $cf = strtolower((string) $request->input('channel_filter'));
            if (in_array($cf, ['official', 'cash'], true)) {
                $query->where('channel', $cf);
            }
        }

        if ($request->filled('search')) {
            $search = trim((string) $request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('receipt_no', 'like', "%{$search}%")
                  ->orWhere('customer_name', 'like', "%{$search}%")
                  ->orWhere('cashier_name', 'like', "%{$search}%")
                  ->orWhere('bank_name', 'like', "%{$search}%")
                  ->orWhere('bank_ref_no', 'like', "%{$search}%")
                  ->orWhere('payment_method', 'like', "%{$search}%")
                  ->orWhere('notes', 'like', "%{$search}%")
                  ->orWhereHas('items', function ($iq) use ($search) {
                      $iq->where('product_name', 'like', "%{$search}%")
                         ->orWhere('sku', 'like', "%{$search}%");
                  });
                if (preg_match('/^\d+$/', $search)) {
                    $q->orWhere('id', (int) $search);
                }
            });

            // Rank exact invoice number / exact numeric ID match first so searching "1" or "9131" surfaces it immediately
            $query->reorder();
            if (preg_match('/^\d+$/', $search)) {
                $query->orderByRaw('CASE WHEN id = ? OR receipt_no = ? OR receipt_no LIKE ? THEN 0 ELSE 1 END ASC', [
                    (int) $search,
                    $search,
                    "%-{$search}",
                ]);
            } else {
                $query->orderByRaw('CASE WHEN receipt_no = ? THEN 0 ELSE 1 END ASC', [$search]);
            }
            $query->orderBy('date', 'desc')->orderBy('time', 'desc')->orderBy('id', 'desc');
        }

        if ($request->filled('customer_id') && $request->input('customer_id') !== 'ALL') {
            $query->where('customer_id', $request->input('customer_id'));
        }

        if ($request->filled('payment_method') && strtoupper((string) $request->input('payment_method')) !== 'ALL') {
            $query->where('payment_method', strtoupper((string) $request->input('payment_method')));
        }

        if ($request->filled('settlement_status') && strtoupper((string) $request->input('settlement_status')) !== 'ALL') {
            $ss = strtoupper((string) $request->input('settlement_status'));
            $unpaidSql = CustomerCardAccounting::unpaidSql();
            $spotPaidSql = CustomerCardAccounting::spotPaidSql();
            if ($ss === 'CANCELLED') {
                $query->whereIn('status', ['CANCELLED', 'Cancelled', 'VOIDED']);
            } else {
                $query->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED']);
                if ($ss === 'SETTLED') {
                    $query->whereRaw("({$unpaidSql}) <= 0.004");
                } elseif ($ss === 'PARTIAL') {
                    $query->whereRaw("({$spotPaidSql}) > 0.004 AND ({$unpaidSql}) > 0.004");
                } elseif ($ss === 'UNPAID') {
                    $query->whereRaw("({$spotPaidSql}) <= 0.004 AND ({$unpaidSql}) > 0.004");
                }
            }
        }

        if ($request->filled('from_date')) {
            $query->where('date', '>=', substr((string) $request->input('from_date'), 0, 10));
        }

        if ($request->filled('to_date')) {
            $query->where('date', '<=', substr((string) $request->input('to_date'), 0, 10));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->boolean('paginate') || $request->filled('page') || $request->filled('per_page')) {
            $perPage = min(max($request->integer('per_page', 50), 10), 250);
            $page = max(1, $request->integer('page', 1));
            $paginator = $query->paginate($perPage, ['*'], 'page', $page);

            return response()->json([
                'data' => $paginator->items(),
                'meta' => [
                    'total' => $paginator->total(),
                    'page' => $paginator->currentPage(),
                    'per_page' => $paginator->perPage(),
                    'last_page' => $paginator->lastPage(),
                ],
            ]);
        }

        $limit = min(max($request->integer('limit', 1000), 1), 10000);
        return response()->json($query->take($limit)->get());
    }

    /**
     * Unified All-Customers Transactions feed (Sales Invoices + Customer Payments + Balance Overrides/Adjustments).
     * Strictly scoped to active channel (official or cash) or merged (with optional channel_filter).
     * Never mixes or cross-matches official and cash ledgers.
     */
    public function allTransactions(Request $request): JsonResponse
    {
        $activeChannel = $request->attributes->get('channel', 'official');
        $channels = [$activeChannel];

        if ($activeChannel === 'merged') {
            $chanFilter = strtolower((string) $request->input('channel_filter', 'all'));
            if ($chanFilter === 'official') {
                $channels = ['official'];
            } elseif ($chanFilter === 'cash') {
                $channels = ['cash'];
            } else {
                $channels = ['official', 'cash'];
            }
        }

        $typeFilter = strtoupper((string) $request->input('type', 'ALL'));
        $customerId = $request->filled('customer_id') ? (int) $request->input('customer_id') : null;
        $paymentMethod = strtoupper((string) $request->input('payment_method', 'ALL'));
        $statusFilter = strtoupper((string) $request->input('status', 'ALL'));
        $fromDate = $request->filled('from_date') ? substr((string) $request->input('from_date'), 0, 10) : null;
        $toDate = $request->filled('to_date') ? substr((string) $request->input('to_date'), 0, 10) : null;
        $search = trim((string) $request->input('search', ''));
        $searchLower = mb_strtolower($search);

        $rows = [];

        // 1. Sales Invoices (`transactions`)
        if (in_array($typeFilter, ['ALL', 'SALE'], true)) {
            $txQuery = DB::table('transactions')
                ->whereIn('channel', $channels);

            if ($customerId) {
                $txQuery->where('customer_id', $customerId);
            }
            if ($fromDate) {
                $txQuery->where('date', '>=', $fromDate);
            }
            if ($toDate) {
                $txQuery->where('date', '<=', $toDate);
            }
            if ($paymentMethod !== 'ALL') {
                $txQuery->where('payment_method', $paymentMethod);
            }

            $txList = $txQuery->orderBy('date', 'desc')->orderBy('time', 'desc')->orderBy('id', 'desc')->get();

            // Preload item counts for clean descriptions
            $txIds = $txList->pluck('id')->all();
            $itemCounts = empty($txIds)
                ? collect()
                : DB::table('sale_items')
                    ->whereIn('transaction_id', $txIds)
                    ->select('transaction_id', DB::raw('COUNT(*) as cnt'))
                    ->groupBy('transaction_id')
                    ->pluck('cnt', 'transaction_id');

            foreach ($txList as $tx) {
                $isCancelled = in_array(strtoupper((string) $tx->status), ['CANCELLED', 'VOIDED'], true);
                $basis = $tx->card_billing_basis ?? CustomerCardAccounting::BASIS_TOTAL;
                $charge = CustomerCardAccounting::chargeAmount((float) $tx->subtotal, (float) $tx->payable_amount, $basis);
                $appliedPaid = $isCancelled ? 0.0 : CustomerCardAccounting::spotPaidAmount(
                    (float) $tx->subtotal,
                    (float) $tx->payable_amount,
                    (float) $tx->amount_paid,
                    (float) $tx->change_due,
                    $tx->settlement_status,
                    $basis
                );
                $debtPart = $isCancelled ? 0.0 : CustomerCardAccounting::unpaidAmount(
                    (float) $tx->subtotal,
                    (float) $tx->payable_amount,
                    (float) $tx->amount_paid,
                    (float) $tx->change_due,
                    $tx->settlement_status,
                    $basis
                );
                $settlement = $isCancelled
                    ? 'CANCELLED'
                    : ($debtPart <= 0.004 ? 'SETTLED' : ($appliedPaid > 0 ? 'PARTIAL' : 'UNPAID'));

                if ($statusFilter !== 'ALL' && $settlement !== $statusFilter) {
                    continue;
                }

                $cnt = (int) ($itemCounts[$tx->id] ?? 0);
                $desc = "Sales Invoice ({$cnt} " . ($cnt === 1 ? 'item' : 'items') . ")";
                if ($tx->bank_name) {
                    $desc .= " — {$tx->bank_name}";
                }

                $row = [
                    'id' => "sale-{$tx->id}",
                    'source_id' => (int) $tx->id,
                    'type' => 'SALE',
                    'channel' => $tx->channel,
                    'date' => substr((string) $tx->date, 0, 10),
                    'time' => $tx->time ?: '00:00:00',
                    'reference_no' => $tx->receipt_no,
                    'customer_id' => $tx->customer_id ? (string) $tx->customer_id : null,
                    'customer_name' => $tx->customer_name ?: 'Walk-in Customer',
                    'payment_method' => strtoupper((string) $tx->payment_method),
                    'bank_name' => $tx->bank_name,
                    'status' => $isCancelled ? 'CANCELLED' : 'COMPLETED',
                    'settlement_status' => $settlement,
                    'amount' => $charge,
                    'paid' => $isCancelled ? 0.0 : $appliedPaid,
                    'unpaid' => $debtPart,
                    'debit' => $isCancelled ? 0.0 : $charge,
                    'credit' => $isCancelled ? 0.0 : $appliedPaid,
                    'description' => $desc,
                    'notes' => $tx->notes,
                    'recorded_by' => $tx->cashier_name ?: 'Cashier',
                ];

                if ($searchLower !== '' && !$this->matchesTransactionSearch($row, $searchLower)) {
                    continue;
                }
                $rows[] = $row;
            }
        }

        // 2. Customer Debt Payments (`customer_payments`)
        if (in_array($typeFilter, ['ALL', 'PAYMENT'], true) && in_array($statusFilter, ['ALL', 'SETTLED', 'COMPLETED'], true)) {
            $payQuery = DB::table('customer_payments')
                ->whereIn('channel', $channels);

            if ($customerId) {
                $payQuery->where('customer_id', $customerId);
            }
            if ($fromDate) {
                $payQuery->where('date', '>=', $fromDate);
            }
            if ($toDate) {
                $payQuery->where('date', '<=', $toDate);
            }
            if ($paymentMethod !== 'ALL') {
                $payQuery->where('payment_method', $paymentMethod);
            }

            $payList = $payQuery->orderBy('date', 'desc')->orderBy('time', 'desc')->orderBy('id', 'desc')->get();
            foreach ($payList as $p) {
                $amt = round((float) $p->amount, 2);
                $desc = "Debt Payment Received ({$p->payment_method})" . ($p->bank_name ? " — {$p->bank_name}" : '');
                $row = [
                    'id' => "pay-{$p->id}",
                    'source_id' => (int) $p->id,
                    'type' => 'PAYMENT',
                    'channel' => $p->channel,
                    'date' => substr((string) $p->date, 0, 10),
                    'time' => $p->time ?: '00:00:00',
                    'reference_no' => $p->payment_no,
                    'customer_id' => $p->customer_id ? (string) $p->customer_id : null,
                    'customer_name' => $p->customer_name ?: 'Customer',
                    'payment_method' => strtoupper((string) $p->payment_method),
                    'bank_name' => $p->bank_name,
                    'status' => 'COMPLETED',
                    'settlement_status' => 'SETTLED',
                    'amount' => $amt,
                    'paid' => $amt,
                    'unpaid' => 0.0,
                    'debit' => 0.0,
                    'credit' => $amt,
                    'description' => $desc,
                    'notes' => $p->notes,
                    'recorded_by' => $p->received_by ?: 'Finance',
                ];

                if ($searchLower !== '' && !$this->matchesTransactionSearch($row, $searchLower)) {
                    continue;
                }
                $rows[] = $row;
            }
        }

        // 3. Balance Overrides & Manual Ledger Adjustments (`customer_ledger_entries`)
        if (in_array($typeFilter, ['ALL', 'BALANCE_OVERRIDE', 'ADJUSTMENT'], true) && in_array($statusFilter, ['ALL', 'OVERRIDE', 'COMPLETED'], true)) {
            $ledgTypes = $typeFilter === 'BALANCE_OVERRIDE'
                ? ['BALANCE_OVERRIDE', 'BALANCE_OVERRIDE_CLEAR']
                : ($typeFilter === 'ADJUSTMENT'
                    ? ['ADJUSTMENT', 'PREVIOUS_DEBT', 'BALANCE_ALTERATION']
                    : ['BALANCE_OVERRIDE', 'BALANCE_OVERRIDE_CLEAR', 'ADJUSTMENT', 'PREVIOUS_DEBT', 'BALANCE_ALTERATION']);

            $ledgQuery = DB::table('customer_ledger_entries')
                ->whereIn('channel', $channels)
                ->whereIn('type', $ledgTypes);

            if ($customerId) {
                $ledgQuery->where('customer_id', $customerId);
            }
            if ($fromDate) {
                $ledgQuery->where('date', '>=', $fromDate);
            }
            if ($toDate) {
                $ledgQuery->where('date', '<=', $toDate);
            }
            if ($paymentMethod !== 'ALL' && $paymentMethod !== 'OVERRIDE') {
                $ledgQuery->where('payment_method', $paymentMethod);
            }

            $ledgList = $ledgQuery->orderBy('date', 'desc')->orderBy('time', 'desc')->orderBy('id', 'desc')->get();
            foreach ($ledgList as $l) {
                $isOverride = in_array($l->type, ['BALANCE_OVERRIDE', 'BALANCE_OVERRIDE_CLEAR'], true);
                $debit = $l->type === 'BALANCE_ALTERATION' ? 0.0 : round((float) $l->debit, 2);
                $credit = $l->type === 'BALANCE_ALTERATION' ? 0.0 : round((float) $l->credit, 2);
                $row = [
                    'id' => "ledg-{$l->id}",
                    'source_id' => (int) $l->id,
                    'type' => $isOverride ? 'BALANCE_OVERRIDE' : 'ADJUSTMENT',
                    'sub_type' => $l->type,
                    'channel' => $l->channel,
                    'date' => substr((string) $l->date, 0, 10),
                    'time' => $l->time ?: '00:00:00',
                    'reference_no' => $l->reference_no,
                    'customer_id' => $l->customer_id ? (string) $l->customer_id : null,
                    'customer_name' => $l->customer_name ?: 'Customer',
                    'payment_method' => strtoupper((string) ($l->payment_method ?: 'OVERRIDE')),
                    'bank_name' => $l->bank_name,
                    'status' => 'COMPLETED',
                    'settlement_status' => 'OVERRIDE',
                    'amount' => max($debit, $credit),
                    'paid' => $credit,
                    'unpaid' => $debit,
                    'debit' => $debit,
                    'credit' => $credit,
                    'description' => $l->description ?: 'Balance adjustment',
                    'notes' => $l->notes,
                    'recorded_by' => $l->recorded_by ?: 'Admin',
                ];

                if ($searchLower !== '' && !$this->matchesTransactionSearch($row, $searchLower)) {
                    continue;
                }
                $rows[] = $row;
            }
        }

        // Sort all rows newest-first
        usort($rows, function ($a, $b) {
            $cmp = strcmp($b['date'] . ' ' . $b['time'], $a['date'] . ' ' . $a['time']);
            if ($cmp !== 0) return $cmp;
            return $b['source_id'] <=> $a['source_id'];
        });

        // Compute summary over full filtered result set
        $summary = [
            'total_count' => count($rows),
            'sales_count' => 0,
            'payments_count' => 0,
            'overrides_count' => 0,
            'total_sales_amount' => 0.0,
            'total_collected' => 0.0,
            'total_unpaid_sales' => 0.0,
            'total_overrides_net' => 0.0,
        ];

        foreach ($rows as $r) {
            if ($r['type'] === 'SALE') {
                $summary['sales_count']++;
                if ($r['status'] !== 'CANCELLED') {
                    $summary['total_sales_amount'] += $r['amount'];
                    $summary['total_collected'] += $r['paid'];
                    $summary['total_unpaid_sales'] += $r['unpaid'];
                }
            } elseif ($r['type'] === 'PAYMENT') {
                $summary['payments_count']++;
                $summary['total_collected'] += $r['amount'];
            } else {
                $summary['overrides_count']++;
                $summary['total_overrides_net'] += ($r['debit'] - $r['credit']);
            }
        }
        $summary['total_sales_amount'] = round($summary['total_sales_amount'], 2);
        $summary['total_collected'] = round($summary['total_collected'], 2);
        $summary['total_unpaid_sales'] = round($summary['total_unpaid_sales'], 2);
        $summary['total_overrides_net'] = round($summary['total_overrides_net'], 2);

        // Compute ENTIRE all-time net customer balance (UNAFFECTED by from_date / to_date!)
        // Purchases & Payments above apply strictly to the date filter; Balance is ALWAYS entire.
        $openingSum = 0.0;
        $custOpenQuery = DB::table('customers')->where('status', '!=', 'ARCHIVED');
        if ($customerId) {
            $custOpenQuery->where('id', $customerId);
        }
        if (in_array('official', $channels, true)) {
            $openingSum += (float) (clone $custOpenQuery)->sum('official_opening_debt');
        }
        if (in_array('cash', $channels, true)) {
            $openingSum += (float) (clone $custOpenQuery)->sum('cash_opening_debt');
        }

        $allTimeUnpaidQuery = DB::table('transactions')
            ->whereIn('channel', $channels)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED']);
        if ($customerId) {
            $allTimeUnpaidQuery->where('customer_id', $customerId);
        } else {
            $allTimeUnpaidQuery->whereNotNull('customer_id');
        }
        $allTimeUnpaid = (float) $allTimeUnpaidQuery->sum(
            DB::raw(CustomerCardAccounting::unpaidSql())
        );

        $allTimePayQuery = DB::table('customer_payments')->whereIn('channel', $channels);
        if ($customerId) {
            $allTimePayQuery->where('customer_id', $customerId);
        } else {
            $allTimePayQuery->whereNotNull('customer_id');
        }
        $allTimePayments = (float) $allTimePayQuery->sum('amount');

        $allTimeAdjQuery = DB::table('customer_ledger_entries')
            ->whereIn('channel', $channels)
            ->whereIn('type', ['BALANCE_OVERRIDE_CLEAR', 'BALANCE_OVERRIDE', 'ADJUSTMENT', 'PREVIOUS_DEBT']);
        if ($customerId) {
            $allTimeAdjQuery->where('customer_id', $customerId);
        } else {
            $allTimeAdjQuery->whereNotNull('customer_id');
        }
        $allTimeAdjustments = (float) $allTimeAdjQuery->sum(DB::raw('debit - credit'));

        $entireNetBalance = round($openingSum + $allTimeUnpaid + $allTimeAdjustments - $allTimePayments, 2);
        if (abs($entireNetBalance) < 0.005) {
            $entireNetBalance = 0.0;
        }
        $summary['entire_net_balance'] = $entireNetBalance;

        // Paginate
        $page = max(1, $request->integer('page', 1));
        $perPage = min(max($request->integer('per_page', 50), 10), 200);
        $total = count($rows);
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min($page, $lastPage);
        $offset = ($page - 1) * $perPage;
        $paged = array_slice($rows, $offset, $perPage);

        // Strip channel label in standalone single-channel portals for strict zero-channel disclosure
        if ($activeChannel !== 'merged') {
            $paged = array_map(function ($r) {
                unset($r['channel']);
                return $r;
            }, $paged);
        }

        return response()->json([
            'data' => array_values($paged),
            'meta' => [
                'total' => $total,
                'page' => $page,
                'per_page' => $perPage,
                'last_page' => $lastPage,
            ],
            'summary' => $summary,
        ]);
    }

    private function matchesTransactionSearch(array $row, string $needle): bool
    {
        $haystack = mb_strtolower(implode(' ', [
            $row['reference_no'] ?? '',
            $row['customer_name'] ?? '',
            $row['description'] ?? '',
            $row['notes'] ?? '',
            $row['recorded_by'] ?? '',
            $row['bank_name'] ?? '',
            $row['payment_method'] ?? '',
        ]));
        return str_contains($haystack, $needle);
    }

    public function show(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Transaction::with(['items', 'customer']);

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        $tx = $query->findOrFail($id);
        return response()->json($tx);
    }

    /**
     * Process POS Sale strictly enforcing channel boundaries.
     */
    public function processSale(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        // 1. Channel Payment Rules
        $rules = [
            'customer_id' => 'nullable|exists:customers,id',
            'customer_name' => 'required|string',
            'date' => 'required|date',
            'time' => 'nullable|string',
            'amount_paid' => 'required|numeric|gte:0',
            'settlement_status' => 'nullable|in:PAID,SETTLED,DEBT,PARTIAL,UNPAID',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|gt:0|decimal:0,2',
            'items.*.unit_price' => 'required|numeric|gte:0',
            'items.*.discount_percent' => 'nullable|numeric|gte:0|lte:100',
            'notes' => 'nullable|string',
        ];

        if ($channel === 'official') {
            $rules['payment_method'] = 'required|in:BANK,CHEQUE,CREDIT';
            $rules['bank_name'] = 'nullable|string';
            $rules['bank_ref_no'] = 'nullable|string';
        } else {
            $rules['payment_method'] = 'required|in:CASH,CREDIT';
        }

        $validated = $request->validate($rules);

        // Disallow Cash tender in Official system
        if ($channel === 'official' && strtoupper($validated['payment_method']) === 'CASH') {
            return response()->json([
                'message' => 'Cash tender is forbidden in the Official System. Please use Bank Transfer, Cheque, or Credit.',
            ], 422);
        }

        // Disallow Bank tender in Cash system
        if ($channel === 'cash' && in_array(strtoupper($validated['payment_method']), ['BANK', 'CHEQUE'])) {
            return response()->json([
                'message' => 'Bank tender is forbidden in the Cash System. Please use Cash or Credit.',
            ], 422);
        }

        return DB::transaction(function () use ($validated, $channel, $user, $request) {
            $calculation = $this->calculateSaleAmounts($validated['items'], $channel);
            $subtotal = $calculation['subtotal'];
            $discount = $calculation['discount_amount'];
            $vat = $calculation['vat_amount'];
            $payable = $calculation['payable_amount'];
            $paid = round((float) $validated['amount_paid'], 2);
            $requestedSettlement = strtoupper((string) ($validated['settlement_status'] ?? ''));

            // All upcoming Official & Cash invoices use Unit Total (`subtotal`) on Customer Cards & Ledgers.
            $billingBasis = CustomerCardAccounting::BASIS_UNIT_TOTAL;
            $cardCharge = CustomerCardAccounting::chargeAmount($subtotal, $payable, $billingBasis);
            $isPaidOnSpot = $requestedSettlement === 'PAID' || $requestedSettlement === 'SETTLED'
                || ($requestedSettlement !== 'DEBT' && $requestedSettlement !== 'UNPAID' && $requestedSettlement !== 'PARTIAL'
                    && CustomerCardAccounting::isSettledOnSpot($subtotal, $payable, $paid, 0.0, null, $billingBasis));

            if ($isPaidOnSpot) {
                $paid = max($paid, $cardCharge);
                $changeDue = round(max(0, $paid - $cardCharge), 2);
                $debt = 0.0;
                $settlementStatus = 'SETTLED';
            } else {
                $changeDue = round(max(0, $paid - $cardCharge), 2);
                $appliedPaid = round(min($paid, $cardCharge), 2);
                $debt = round(max(0, $cardCharge - $appliedPaid), 2);
                $settlementStatus = $debt <= 0.004 ? 'SETTLED' : ($appliedPaid > 0 ? 'PARTIAL' : 'UNPAID');
            }

            // 2. Generate unique atomic receipt number
            $receiptNo = ChannelSequence::nextReceiptNumber($channel);

            // 3. Create Transaction
            $tx = Transaction::create([
                'channel' => $channel,
                'receipt_no' => $receiptNo,
                'customer_id' => $validated['customer_id'] ?? null,
                'customer_name' => $validated['customer_name'],
                'date' => $validated['date'],
                'time' => $validated['time'] ?? now()->toTimeString(),
                'subtotal' => $subtotal,
                'discount_amount' => $discount,
                'vat_amount' => $vat,
                'payable_amount' => $payable,
                'card_billing_basis' => $billingBasis,
                'amount_paid' => $paid,
                'change_due' => $changeDue,
                'payment_method' => $validated['payment_method'],
                'bank_name' => $validated['bank_name'] ?? null,
                'bank_ref_no' => $validated['bank_ref_no'] ?? null,
                'settlement_status' => $settlementStatus,
                'status' => 'COMPLETED',
                'cashier_id' => $user->id ?? null,
                'cashier_name' => $user->name ?? 'Admin',
                'notes' => $validated['notes'] ?? null,
            ]);

            $this->recordSaleItems($tx, $calculation['items'], $channel, $user);

            // 5. Post Debt to Customer Ledger if partial or unpaid
            $this->postSaleCredit($tx, $debt, $user);

            AuditLog::create([
                'channel' => $channel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'CREATE_SALE',
                'module' => 'SALES',
                'description' => "Created sale {$receiptNo}; subtotal {$subtotal}, discount {$discount}, VAT {$vat}, payable {$payable}.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => "Sale completed successfully. Receipt: {$receiptNo}",
                'transaction' => $tx->load('items'),
            ], 201);
        });
    }

    private function calculateSaleAmounts(array $items, string $channel): array
    {
        $vatRate = $channel === 'official' ? 0.075 : 0.0;
        $subtotal = 0.0;
        $discount = 0.0;
        $vat = 0.0;
        $calculatedItems = [];

        foreach ($items as $item) {
            $quantity = round((float) $item['quantity'], 2);
            $unitPrice = round((float) $item['unit_price'], 2);
            $lineSubtotal = round($quantity * $unitPrice, 2);
            $discountPercent = round((float) ($item['discount_percent'] ?? 0), 2);
            $lineDiscount = round($lineSubtotal * $discountPercent / 100, 2);
            $lineNet = round($lineSubtotal - $lineDiscount, 2);
            $lineVatRate = $vatRate;
            $lineVat = round($lineNet * $lineVatRate, 2);
            $linePayable = round($lineNet + $lineVat, 2);

            $subtotal = round($subtotal + $lineSubtotal, 2);
            $discount = round($discount + $lineDiscount, 2);
            $vat = round($vat + $lineVat, 2);
            $calculatedItems[] = [
                'product_id' => (int) $item['product_id'],
                'product_name' => isset($item['product_name']) && trim((string) $item['product_name']) !== ''
                    ? trim((string) $item['product_name'])
                    : null,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'subtotal' => $lineSubtotal,
                'discount_percent' => $discountPercent,
                'discount_amount' => $lineDiscount,
                'vat_rate' => $lineVatRate,
                'vat_amount' => $lineVat,
                'payable_price' => $linePayable,
            ];
        }

        $payable = round($subtotal - $discount + $vat, 2);

        return [
            'items' => $calculatedItems,
            'subtotal' => $subtotal,
            'discount_amount' => $discount,
            'vat_amount' => $vat,
            'payable_amount' => $payable,
        ];
    }

    private function recordSaleItems(Transaction $transaction, array $items, string $channel, $user): void
    {
        foreach ($items as $itemData) {
            $product = Product::query()->lockForUpdate()
                ->findOrFail($itemData['product_id'])
                ->canonicalProduct(true);
            $quantity = $itemData['quantity'];

            $this->deductProductStock(
                $product,
                $quantity,
                $channel,
                $transaction,
                $user,
                "POS Sale: {$transaction->receipt_no}"
            );

            $coverProduct = Product::query()
                ->where('parent_product_id', $product->id)
                ->lockForUpdate()
                ->first();
            if ($coverProduct) {
                $this->deductProductStock(
                    $coverProduct,
                    $quantity,
                    $channel,
                    $transaction,
                    $user,
                    "POS Sale: {$transaction->receipt_no} (cover for {$product->sku})"
                );
            }

            SaleItem::create([
                'transaction_id' => $transaction->id,
                'product_id' => $product->id,
                'product_name' => !empty($itemData['product_name']) ? $itemData['product_name'] : $product->name,
                'sku' => $product->sku,
                'quantity' => $quantity,
                'unit_price' => $itemData['unit_price'],
                'subtotal' => $itemData['subtotal'],
                'discount_percent' => $itemData['discount_percent'],
                'discount_amount' => $itemData['discount_amount'],
                'vat_rate' => $itemData['vat_rate'],
                'vat_amount' => $itemData['vat_amount'],
                'total_price' => $itemData['subtotal'],
                'payable_price' => $itemData['payable_price'],
                'cost_price' => $product->cost_price ?? 0,
            ]);
        }
    }

    private function deductProductStock(
        Product $product,
        float $quantity,
        string $channel,
        Transaction $transaction,
        $user,
        string $reason
    ): void {
        $product->official_stock = round((float) $product->official_stock - $quantity, 2);
        $product->cash_stock = 0;
        $product->save();

        if ($channel === 'cash') {
            $this->deductProductionBatches($product->id, $quantity, $transaction->id);
        }

        InventoryRecord::create([
            'channel' => 'official',
            'product_id' => $product->id,
            'type' => 'STOCK_OUT',
            'quantity_change' => -$quantity,
            'quantity_after' => $product->official_stock,
            'reason' => strtoupper($channel) . " {$reason}",
            'recorded_by_user_id' => $user->id ?? null,
            'recorded_by_name' => $user->name ?? 'Admin',
        ]);
    }

    private function deductProductionBatches(int $productId, float $quantity, int $transactionId): void
    {
        $remaining = round($quantity, 2);
        $batches = ProductionBatch::query()
            ->where('product_id', $productId)
            ->where('quantity_kg', '>', 0)
            ->orderByDesc('date')
            ->orderByDesc('id')
            ->lockForUpdate()
            ->get();

        foreach ($batches as $batch) {
            if ($remaining <= 0) {
                break;
            }

            $batchQuantity = (float) $batch->quantity_kg;
            $deduction = min($remaining, $batchQuantity);
            $batch->quantity_kg = round($batchQuantity - $deduction, 2);
            $batch->save();
            ProductionBatchSaleAllocation::create([
                'transaction_id' => $transactionId,
                'production_batch_id' => $batch->id,
                'quantity_kg' => $deduction,
            ]);
            $remaining = round($remaining - $deduction, 2);
        }
    }

    public function update(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        if (strtoupper((string) $request->input('status')) === 'CANCELLED') {
            return $this->destroy($request, $id);
        }

        $user = $request->user();

        // Any user may edit a transaction ONLY if they are Admin OR provide a valid Admin PIN / Admin password
        $adminPin = $request->input('admin_pin');
        if (!AdminPinVerifier::authorizeEdit($user, is_string($adminPin) ? $adminPin : null)) {
            return response()->json([
                'message' => 'Valid Admin Authorization PIN is required to edit transactions.',
            ], 403);
        }

        $validated = $request->validate([
            'customer_id' => 'sometimes|nullable|exists:customers,id',
            'customer_name' => 'sometimes|required|string|max:255',
            'date' => 'sometimes|required|date',
            'time' => 'sometimes|nullable|string|max:32',
            'payment_method' => 'sometimes|required|in:CASH,BANK,CHEQUE,CREDIT',
            'bank_name' => 'sometimes|nullable|string|max:120',
            'bank_ref_no' => 'sometimes|nullable|string|max:120',
            'cashier_name' => 'sometimes|nullable|string|max:120',
            'amount_paid' => 'sometimes|numeric|gte:0',
            'settlement_status' => 'sometimes|nullable|in:PAID,SETTLED,DEBT,PARTIAL,UNPAID',
            'items' => 'sometimes|array|min:1',
            'items.*.product_id' => 'required_with:items|exists:products,id',
            'items.*.product_name' => 'nullable|string|max:255',
            'items.*.quantity' => 'required_with:items|numeric|gt:0|decimal:0,2',
            'items.*.unit_price' => 'required_with:items|numeric|gte:0',
            'items.*.discount_percent' => 'nullable|numeric|gte:0|lte:100',
            'notes' => 'sometimes|nullable|string|max:1000',
            'status' => 'sometimes|in:COMPLETED',
            'admin_pin' => 'sometimes|nullable|string|max:128',
        ]);

        return DB::transaction(function () use ($validated, $channel, $id, $user, $request) {
            $tx = $this->findTransaction($channel, $id, true);
            if (strtoupper((string) $tx->status) === 'CANCELLED') {
                return response()->json(['message' => 'A cancelled sale cannot be edited.'], 409);
            }
            $saleChannel = $tx->channel;

            // Enforce channel-safe payment method when payment_method is updated
            if (array_key_exists('payment_method', $validated)) {
                $pm = strtoupper($validated['payment_method']);
                if ($saleChannel === 'official' && $pm === 'CASH') {
                    return response()->json([
                        'message' => 'Cash payment method is not permitted on an Official ledger invoice.',
                    ], 422);
                }
                if ($saleChannel === 'cash' && in_array($pm, ['BANK', 'CHEQUE'], true)) {
                    return response()->json([
                        'message' => 'Bank/Cheque payment method is not permitted on a Cash ledger invoice.',
                    ], 422);
                }
            }

            $oldCustomerName = $tx->customer_name;
            $oldPayable = (float) $tx->payable_amount;
            $oldPaid = (float) $tx->amount_paid;

            $itemsChanged = array_key_exists('items', $validated);
            $customerChanged = array_key_exists('customer_id', $validated)
                || array_key_exists('customer_name', $validated);
            $paymentChanged = array_key_exists('amount_paid', $validated)
                || array_key_exists('settlement_status', $validated)
                || array_key_exists('payment_method', $validated)
                || array_key_exists('date', $validated)
                || array_key_exists('time', $validated);
            $financialChanged = $itemsChanged || $customerChanged || $paymentChanged;

            if ($financialChanged) {
                $this->reverseSaleCredit($tx, $user, 'SALE_EDIT_REVERSAL');
            }

            $customerId = array_key_exists('customer_id', $validated)
                ? $validated['customer_id']
                : $tx->customer_id;
            $customerName = isset($validated['customer_name'])
                ? trim($validated['customer_name'])
                : $tx->customer_name;
            $paid = round((float) ($validated['amount_paid'] ?? $tx->amount_paid), 2);

            $updates = [
                'customer_id' => $customerId,
                'customer_name' => $customerName,
                'amount_paid' => $paid,
            ];

            if (array_key_exists('date', $validated)) {
                $updates['date'] = $validated['date'];
            }
            if (array_key_exists('time', $validated) && $validated['time'] !== null && trim($validated['time']) !== '') {
                $updates['time'] = trim($validated['time']);
            }
            if (array_key_exists('payment_method', $validated)) {
                $updates['payment_method'] = strtoupper($validated['payment_method']);
            }
            if (array_key_exists('bank_name', $validated)) {
                $updates['bank_name'] = $validated['bank_name'];
            }
            if (array_key_exists('bank_ref_no', $validated)) {
                $updates['bank_ref_no'] = $validated['bank_ref_no'];
            }
            if (array_key_exists('cashier_name', $validated) && $validated['cashier_name'] !== null && trim($validated['cashier_name']) !== '') {
                $updates['cashier_name'] = trim($validated['cashier_name']);
            }
            if (array_key_exists('notes', $validated)) {
                $updates['notes'] = $validated['notes'];
            }

            if ($itemsChanged) {
                $calculation = $this->calculateSaleAmounts($validated['items'], $saleChannel);
                $this->reverseSaleStockMovements($tx, $user, 'SALE_EDIT');
                $this->restoreProductionBatches($tx->id);
                SaleItem::where('transaction_id', $tx->id)->delete();

                $updates['subtotal'] = $calculation['subtotal'];
                $updates['discount_amount'] = $calculation['discount_amount'];
                $updates['vat_amount'] = $calculation['vat_amount'];
                $updates['payable_amount'] = $calculation['payable_amount'];
            }

            $subtotalVal = (float) ($updates['subtotal'] ?? $tx->subtotal);
            $payable = (float) ($updates['payable_amount'] ?? $tx->payable_amount);
            $billingBasis = CustomerCardAccounting::normalizeBasis($tx->card_billing_basis ?? CustomerCardAccounting::BASIS_TOTAL);
            $requestedSettlement = array_key_exists('settlement_status', $validated)
                ? strtoupper((string) ($validated['settlement_status'] ?? ''))
                : '';

            $cardCharge = CustomerCardAccounting::chargeAmount($subtotalVal, $payable, $billingBasis);
            $isPaidOnSpot = in_array($requestedSettlement, ['PAID', 'SETTLED'], true)
                || ($requestedSettlement === '' && !array_key_exists('amount_paid', $validated)
                    && CustomerCardAccounting::isSettledOnSpot($subtotalVal, $payable, $paid, (float) $tx->change_due, $tx->settlement_status, $billingBasis))
                || ($requestedSettlement === '' && array_key_exists('amount_paid', $validated)
                    && $paid >= $cardCharge - 0.004);

            if ($isPaidOnSpot) {
                $updates['amount_paid'] = max($paid, $cardCharge);
                $updates['change_due'] = round(max(0, $paid - $cardCharge), 2);
                $debt = 0.0;
                $updates['settlement_status'] = 'SETTLED';
            } else {
                $appliedPaid = round(min($paid, $cardCharge), 2);
                $debt = round(max(0, $cardCharge - $appliedPaid), 2);
                $updates['change_due'] = round(max(0, $paid - $cardCharge), 2);
                $updates['settlement_status'] = $debt <= 0.004
                    ? 'SETTLED'
                    : ($appliedPaid > 0 ? 'PARTIAL' : 'UNPAID');
            }

            $tx->update($updates);
            $tx->refresh();

            if ($itemsChanged) {
                $this->recordSaleItems($tx, $calculation['items'], $saleChannel, $user);
            }
            if ($financialChanged) {
                $this->postSaleCredit($tx, $debt, $user);
            }

            AuditLog::create([
                'channel' => $saleChannel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'UPDATE_SALE',
                'module' => 'SALES',
                'description' => "Updated sale {$tx->receipt_no} (client: '{$oldCustomerName}' → '{$tx->customer_name}', payable: ₦" . number_format($oldPayable, 2) . " → ₦" . number_format((float) $tx->payable_amount, 2) . ", paid: ₦" . number_format($oldPaid, 2) . " → ₦" . number_format((float) $tx->amount_paid, 2) . ").",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => 'Sale updated successfully.',
                'transaction' => $tx->fresh()->load('items'),
            ]);
        });
    }

    public function destroy(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        // STRICT ADMIN-ONLY DELETE: Only users with role === 'admin' may delete or void transactions.
        if (!$user || $user->role !== 'admin') {
            return response()->json([
                'message' => 'Only Administrators are permitted to delete or void transactions.',
            ], 403);
        }

        return DB::transaction(function () use ($channel, $id, $user, $request) {
            $tx = $this->findTransaction($channel, $id, true);
            if (strtoupper((string) $tx->status) === 'CANCELLED') {
                return response()->json(['message' => 'This sale has already been cancelled.'], 409);
            }
            $saleChannel = $tx->channel;

            $this->reverseSaleStockMovements($tx, $user, 'SALE_VOID');
            $this->restoreProductionBatches($tx->id);
            $this->reverseSaleCredit($tx, $user, 'SALE_VOID_REVERSAL');
            $tx->update(['status' => 'CANCELLED']);

            AuditLog::create([
                'channel' => $saleChannel,
                'user_id' => $user->id ?? null,
                'username' => $user->name ?? 'Admin',
                'action' => 'VOID_SALE',
                'module' => 'SALES',
                'description' => "Voided sale {$tx->receipt_no} and reversed its stock and outstanding customer debt.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => 'Sale voided; shared stock and customer debt were reversed.',
                'transaction' => $tx->fresh()->load('items'),
            ]);
        });
    }

    private function findTransaction(string $channel, $identifier, bool $lock): Transaction
    {
        $query = Transaction::query()
            ->where(function ($query) use ($identifier, $channel) {
                if ($channel !== 'merged') {
                    $query->where('channel', $channel);
                }
                $query->where(function ($query) use ($identifier) {
                    $query->where('receipt_no', (string) $identifier);
                    if (preg_match('/^\d+$/', (string) $identifier)) {
                        $query->orWhere('id', (int) $identifier);
                    }
                });
            });

        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->firstOrFail();
    }

    private function reverseSaleStockMovements(Transaction $transaction, $user, string $reversalType): void
    {
        $prefix = strtoupper($transaction->channel) . " POS Sale: {$transaction->receipt_no}";
        $movements = InventoryRecord::query()
            ->where('type', 'STOCK_OUT')
            ->where('reason', 'like', $prefix . '%')
            ->lockForUpdate()
            ->get();

        foreach ($movements as $movement) {
            $product = Product::query()->lockForUpdate()->find($movement->product_id);
            if (!$product) {
                continue;
            }
            $product = $product->canonicalProduct(true);
            $quantity = max(0, -(float) $movement->quantity_change);
            if ($quantity <= 0) {
                continue;
            }

            $product->official_stock = round((float) $product->official_stock + $quantity, 2);
            $product->cash_stock = 0;
            $product->save();
            InventoryRecord::create([
                'channel' => 'official',
                'product_id' => $product->id,
                'type' => 'STOCK_IN',
                'quantity_change' => $quantity,
                'quantity_after' => $product->official_stock,
                'reason' => "{$reversalType}: {$transaction->receipt_no}",
                'recorded_by_user_id' => $user->id ?? null,
                'recorded_by_name' => $user->name ?? 'Admin',
            ]);
            $movement->update(['type' => 'SALE_OUT_REVERSED']);
        }

        if ($movements->isNotEmpty()) {
            return;
        }

        foreach ($transaction->items as $item) {
            $product = $item->product;
            if (!$product) {
                continue;
            }
            $product = $product->canonicalProduct(true);
            $this->restoreProductStock($product, (float) $item->quantity, $transaction, $user, $reversalType);
            $cover = Product::query()
                ->where('parent_product_id', $product->id)
                ->lockForUpdate()
                ->first();
            if ($cover) {
                $this->restoreProductStock($cover, (float) $item->quantity, $transaction, $user, $reversalType);
            }
        }
    }

    private function restoreProductStock(Product $product, float $quantity, Transaction $transaction, $user, string $reason): void
    {
        $product->official_stock = round((float) $product->official_stock + $quantity, 2);
        $product->cash_stock = 0;
        $product->save();
        InventoryRecord::create([
            'channel' => 'official',
            'product_id' => $product->id,
            'type' => 'STOCK_IN',
            'quantity_change' => $quantity,
            'quantity_after' => $product->official_stock,
            'reason' => "{$reason}: {$transaction->receipt_no} (legacy stock fallback)",
            'recorded_by_user_id' => $user->id ?? null,
            'recorded_by_name' => $user->name ?? 'Admin',
        ]);
    }

    private function restoreProductionBatches(int $transactionId): void
    {
        $allocations = ProductionBatchSaleAllocation::query()
            ->where('transaction_id', $transactionId)
            ->whereNull('reversed_at')
            ->lockForUpdate()
            ->get();

        foreach ($allocations as $allocation) {
            if ($allocation->production_batch_id === null) {
                throw new \LogicException('An active production allocation has no batch reference.');
            }
            $batch = ProductionBatch::query()->lockForUpdate()->findOrFail($allocation->production_batch_id);
            $batch->quantity_kg = round((float) $batch->quantity_kg + (float) $allocation->quantity_kg, 2);
            $batch->save();
            $allocation->update(['reversed_at' => now()]);
        }
    }

    private function reverseSaleCredit(Transaction $transaction, $user, string $reversalType): void
    {
        $entries = CustomerLedgerEntry::query()
            ->where('channel', $transaction->channel)
            ->where('reference_no', $transaction->receipt_no)
            ->where('type', 'SALE_CREDIT')
            ->lockForUpdate()
            ->get();

        foreach ($entries as $entry) {
            $amount = (float) $entry->debit;
            $entry->update(['type' => 'SALE_CREDIT_REVERSED']);
            if ($amount <= 0) {
                continue;
            }

            CustomerLedgerEntry::create([
                'channel' => $transaction->channel,
                'customer_id' => $entry->customer_id,
                'customer_name' => $entry->customer_name,
                'date' => now()->toDateString(),
                'time' => now()->toTimeString(),
                'type' => $reversalType,
                'reference_no' => "{$reversalType}-{$transaction->receipt_no}",
                'description' => "Reversal of sale credit for invoice {$transaction->receipt_no}",
                'debit' => 0,
                'credit' => $amount,
                'running_balance' => 0,
                'recorded_by' => $user->name ?? 'Admin',
                'notes' => 'Customer debt reversed with sale update or void.',
            ]);
        }
    }

    private function postSaleCredit(Transaction $transaction, float $debt, $user): void
    {
        if ($debt <= 0 || !$transaction->customer_id) {
            return;
        }

        CustomerLedgerEntry::create([
            'channel' => $transaction->channel,
            'customer_id' => $transaction->customer_id,
            'customer_name' => $transaction->customer_name,
            'date' => $transaction->date,
            'time' => $transaction->time,
            'type' => 'SALE_CREDIT',
            'reference_no' => $transaction->receipt_no,
            'description' => "Credit POS Sale ({$transaction->payment_method} - Invoice: {$transaction->receipt_no})",
            'debit' => $debt,
            'credit' => 0,
            'running_balance' => 0,
            'payment_method' => $transaction->payment_method,
            'bank_name' => $transaction->bank_name,
            'bank_ref_no' => $transaction->bank_ref_no,
            'recorded_by' => $user->name ?? 'Admin',
            'notes' => "Invoice balance due: ₦" . number_format($debt, 2),
        ]);
    }
}
