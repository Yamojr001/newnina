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
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class TransactionController extends Controller
{
    /**
     * Get transactions scoped by channel or merged.
     */
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Transaction::with(['items', 'customer'])->orderBy('date', 'desc')->orderBy('time', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('receipt_no', 'like', "%{$search}%")
                  ->orWhere('customer_name', 'like', "%{$search}%");
            });
        }

        if ($request->filled('from_date')) {
            $query->where('date', '>=', $request->from_date);
        }

        if ($request->filled('to_date')) {
            $query->where('date', '<=', $request->to_date);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $limit = $request->integer('limit', 100);
        return response()->json($query->take($limit)->get());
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
            $changeDue = round(max(0, $paid - $payable), 2);
            $appliedPaid = min($paid, $payable);
            $debt = round(max(0, $payable - $appliedPaid), 2);

            // 2. Generate unique atomic receipt number
            $receiptNo = ChannelSequence::nextReceiptNumber($channel);

            $settlementStatus = 'SETTLED';
            if ($debt > 0) {
                $settlementStatus = ($paid > 0) ? 'PARTIAL' : 'UNPAID';
            }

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
                'product_name' => $product->name,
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

        $validated = $request->validate([
            'customer_id' => 'sometimes|nullable|exists:customers,id',
            'customer_name' => 'sometimes|required|string|max:255',
            'amount_paid' => 'sometimes|numeric|gte:0',
            'items' => 'sometimes|array|min:1',
            'items.*.product_id' => 'required_with:items|exists:products,id',
            'items.*.quantity' => 'required_with:items|numeric|gt:0|decimal:0,2',
            'items.*.unit_price' => 'required_with:items|numeric|gte:0',
            'items.*.discount_percent' => 'nullable|numeric|gte:0|lte:100',
            'notes' => 'sometimes|nullable|string',
            'status' => 'sometimes|in:COMPLETED',
        ]);
        $user = $request->user();

        return DB::transaction(function () use ($validated, $channel, $id, $user, $request) {
            $tx = $this->findTransaction($channel, $id, true);
            if (strtoupper((string) $tx->status) === 'CANCELLED') {
                return response()->json(['message' => 'A cancelled sale cannot be edited.'], 409);
            }
            $saleChannel = $tx->channel;

            $itemsChanged = array_key_exists('items', $validated);
            $customerChanged = array_key_exists('customer_id', $validated)
                || array_key_exists('customer_name', $validated);
            $paymentChanged = array_key_exists('amount_paid', $validated);
            $financialChanged = $itemsChanged || $customerChanged || $paymentChanged;

            if ($financialChanged) {
                $this->reverseSaleCredit($tx, $user, 'SALE_EDIT_REVERSAL');
            }

            $customerId = array_key_exists('customer_id', $validated)
                ? $validated['customer_id']
                : $tx->customer_id;
            $customerName = $validated['customer_name'] ?? $tx->customer_name;
            $paid = round((float) ($validated['amount_paid'] ?? $tx->amount_paid), 2);

            $updates = [
                'customer_id' => $customerId,
                'customer_name' => $customerName,
                'amount_paid' => $paid,
            ];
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

            $payable = (float) ($updates['payable_amount'] ?? $tx->payable_amount);
            $appliedPaid = min($paid, $payable);
            $debt = round(max(0, $payable - $appliedPaid), 2);
            $updates['change_due'] = round(max(0, $paid - $payable), 2);
            $updates['settlement_status'] = $debt > 0
                ? ($appliedPaid > 0 ? 'PARTIAL' : 'UNPAID')
                : 'SETTLED';

            $tx->update($updates);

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
                'description' => "Updated sale {$tx->receipt_no}; payable {$tx->payable_amount}, paid {$tx->amount_paid}.",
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
