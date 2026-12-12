<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\CustomerLedgerEntry;
use App\Models\CustomerPayment;
use App\Models\SystemSetting;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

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
     * Get Customer Ledger Statement scoped to channel or merged.
     */
    public function ledger(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $customer = Customer::findOrFail($id);

        $query = CustomerLedgerEntry::where('customer_id', $customer->id);

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        $entries = $query->orderBy('date', 'asc')->orderBy('time', 'asc')->orderBy('id', 'asc')->get();

        // Calculate running balance
        $openingDebt = 0;
        if ($channel === 'official') {
            $openingDebt = (float) $customer->official_opening_debt;
        } elseif ($channel === 'cash') {
            $openingDebt = (float) $customer->cash_opening_debt;
        } else {
            $openingDebt = (float) ($customer->official_opening_debt + $customer->cash_opening_debt);
        }

        $running = $openingDebt;
        $ledgerWithRunning = $entries->map(function ($entry) use (&$running) {
            $running += (float) $entry->debit - (float) $entry->credit;
            $arr = $entry->toArray();
            $arr['running_balance'] = round($running, 2);
            return $arr;
        });

        return response()->json([
            'customer' => $customer,
            'opening_debt' => $openingDebt,
            'current_balance' => round($running, 2),
            'channel' => $channel,
            'ledger' => $ledgerWithRunning,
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
     * Compute scoped debt and activity metrics for a customer.
     */
    private function computeCustomerMetrics(Customer $cust, string $channel): array
    {
        $arr = $cust->toArray();

        // 1. Official Metrics
        $officialOpening = (float) $cust->official_opening_debt;
        $officialSales = DB::table('transactions')
            ->where('channel', 'official')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('CASE WHEN payable_amount > amount_paid - change_due THEN payable_amount - amount_paid + change_due ELSE 0 END'));
        $officialPurchases = (float) DB::table('transactions')
            ->where('channel', 'official')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum('payable_amount');
        $officialSpotPaid = (float) DB::table('transactions')
            ->where('channel', 'official')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('CASE WHEN amount_paid > change_due THEN amount_paid - change_due ELSE 0 END'));
        $officialPayments = (float) DB::table('customer_payments')
            ->where('channel', 'official')
            ->where('customer_id', $cust->id)
            ->sum('amount');
        $officialTotalPaid = $officialSpotPaid + $officialPayments;
        $officialBalance = round($officialOpening + $officialSales - $officialPayments, 2);

        // 2. Cash Metrics
        $cashOpening = (float) $cust->cash_opening_debt;
        $cashSales = DB::table('transactions')
            ->where('channel', 'cash')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('CASE WHEN payable_amount > amount_paid - change_due THEN payable_amount - amount_paid + change_due ELSE 0 END'));
        $cashPurchases = (float) DB::table('transactions')
            ->where('channel', 'cash')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum('payable_amount');
        $cashSpotPaid = (float) DB::table('transactions')
            ->where('channel', 'cash')
            ->where('customer_id', $cust->id)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->sum(DB::raw('CASE WHEN amount_paid > change_due THEN amount_paid - change_due ELSE 0 END'));
        $cashPayments = (float) DB::table('customer_payments')
            ->where('channel', 'cash')
            ->where('customer_id', $cust->id)
            ->sum('amount');
        $cashTotalPaid = $cashSpotPaid + $cashPayments;
        $cashBalance = round($cashOpening + $cashSales - $cashPayments, 2);

        $mergedBalance = round($officialBalance + $cashBalance, 2);
        $totalPurchases = round($officialPurchases + $cashPurchases, 2);
        $totalPaid = round($officialTotalPaid + $cashTotalPaid, 2);

        $arr['official_balance'] = $officialBalance;
        $arr['cash_balance'] = $cashBalance;
        $arr['merged_balance'] = $mergedBalance;
        $arr['official_purchases'] = round($officialPurchases, 2);
        $arr['cash_purchases'] = round($cashPurchases, 2);
        $arr['total_purchases'] = $totalPurchases;
        $arr['official_paid'] = round($officialTotalPaid, 2);
        $arr['cash_paid'] = round($cashTotalPaid, 2);
        $arr['total_paid'] = $totalPaid;

        // Current active balance based on requested channel
        if ($channel === 'official') {
            $arr['current_balance'] = $officialBalance;
            $arr['opening_debt'] = $officialOpening;
            $arr['purchases'] = round($officialPurchases, 2);
            $arr['paid'] = round($officialTotalPaid, 2);
            unset(
                $arr['cash_balance'],
                $arr['cash_purchases'],
                $arr['cash_paid'],
                $arr['cash_opening_debt'],
                $arr['merged_balance'],
                $arr['total_purchases'],
                $arr['total_paid']
            );
        } elseif ($channel === 'cash') {
            $arr['current_balance'] = $cashBalance;
            $arr['opening_debt'] = $cashOpening;
            $arr['purchases'] = round($cashPurchases, 2);
            $arr['paid'] = round($cashTotalPaid, 2);
            unset(
                $arr['official_balance'],
                $arr['official_purchases'],
                $arr['official_paid'],
                $arr['official_opening_debt'],
                $arr['merged_balance'],
                $arr['total_purchases'],
                $arr['total_paid']
            );
        } else {
            $arr['current_balance'] = $mergedBalance;
            $arr['opening_debt'] = round($officialOpening + $cashOpening, 2);
            $arr['purchases'] = $totalPurchases;
            $arr['paid'] = $totalPaid;
        }

        return $arr;
    }
}
