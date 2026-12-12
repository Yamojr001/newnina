<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Transaction;
use App\Models\SaleItem;
use App\Models\Product;
use App\Models\Customer;
use App\Models\CustomerLedgerEntry;
use App\Models\InventoryRecord;
use App\Models\ChannelSequence;
use App\Models\ProductionBatch;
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
            'subtotal' => 'required|numeric|gte:0',
            'discount_amount' => 'nullable|numeric|gte:0',
            'vat_amount' => 'nullable|numeric|gte:0',
            'payable_amount' => 'required|numeric|gte:0',
            'amount_paid' => 'required|numeric|gte:0',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|gt:0|decimal:0,2',
            'items.*.unit_price' => 'required|numeric|gte:0',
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

        return DB::transaction(function () use ($validated, $channel, $user) {
            // 2. Generate unique atomic receipt number
            $receiptNo = ChannelSequence::nextReceiptNumber($channel);

            $payable = (float) $validated['payable_amount'];
            $paid = (float) $validated['amount_paid'];
            $changeDue = max(0, $paid - $payable);
            $debt = max(0, $payable - $paid);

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
                'subtotal' => $validated['subtotal'],
                'discount_amount' => $validated['discount_amount'] ?? 0,
                'vat_amount' => $validated['vat_amount'] ?? 0,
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

            // 4. Deduct Stock & Record Items
            foreach ($validated['items'] as $itemData) {
                $product = Product::lockForUpdate()->findOrFail($itemData['product_id'])->canonicalProduct(true);
                $qty = round((float) $itemData['quantity'], 2);
                $unitPrice = (float) $itemData['unit_price'];
                $subtotal = round($qty * $unitPrice, 2);

                $product->official_stock = round((float) $product->official_stock - $qty, 2);
                $product->save();

                if ($channel === 'cash') {
                    $this->deductProductionBatches($product->id, $qty);
                }

                // Inventory Record Audit
                InventoryRecord::create([
                    'channel' => 'official',
                    'product_id' => $product->id,
                    'type' => 'STOCK_OUT',
                    'quantity_change' => -$qty,
                    'quantity_after' => $product->official_stock,
                    'reason' => strtoupper($channel) . " POS Sale: {$receiptNo}",
                    'recorded_by_user_id' => $user->id ?? null,
                    'recorded_by_name' => $user->name ?? 'Admin',
                ]);

                $coverProduct = Product::query()
                    ->where('parent_product_id', $product->id)
                    ->lockForUpdate()
                    ->first();
                if ($coverProduct) {
                    $coverProduct->official_stock = round((float) $coverProduct->official_stock - $qty, 2);
                    $coverStockAfter = (float) $coverProduct->official_stock;
                    if ($channel === 'cash') {
                        $this->deductProductionBatches($coverProduct->id, $qty);
                    }
                    $coverProduct->save();

                    InventoryRecord::create([
                        'channel' => 'official',
                        'product_id' => $coverProduct->id,
                        'type' => 'STOCK_OUT',
                        'quantity_change' => -$qty,
                        'quantity_after' => $coverStockAfter,
                        'reason' => strtoupper($channel) . " POS Sale: {$receiptNo} (cover for {$product->sku})",
                        'recorded_by_user_id' => $user->id ?? null,
                        'recorded_by_name' => $user->name ?? 'Admin',
                    ]);
                }

                // Sale Item
                SaleItem::create([
                    'transaction_id' => $tx->id,
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $subtotal,
                    'cost_price' => $product->cost_price ?? 0,
                ]);
            }

            // 5. Post Debt to Customer Ledger if partial or unpaid
            if ($debt > 0 && !empty($validated['customer_id'])) {
                CustomerLedgerEntry::create([
                    'channel' => $channel,
                    'customer_id' => $validated['customer_id'],
                    'customer_name' => $validated['customer_name'],
                    'date' => $validated['date'],
                    'time' => $tx->time,
                    'type' => 'SALE_CREDIT',
                    'reference_no' => $receiptNo,
                    'description' => "Credit POS Sale ({$validated['payment_method']} - Invoice: {$receiptNo})",
                    'debit' => $debt,
                    'credit' => 0,
                    'running_balance' => 0,
                    'payment_method' => $validated['payment_method'],
                    'bank_name' => $validated['bank_name'] ?? null,
                    'bank_ref_no' => $validated['bank_ref_no'] ?? null,
                    'recorded_by' => $user->name ?? 'Admin',
                    'notes' => "Invoice balance due: ₦" . number_format($debt, 2),
                ]);
            }

            return response()->json([
                'message' => "Sale completed successfully. Receipt: {$receiptNo}",
                'transaction' => $tx->load('items'),
            ], 201);
        });
    }

    private function deductProductionBatches(int $productId, float $quantity): void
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
            $remaining = round($remaining - $deduction, 2);
        }
    }

    public function update(Request $request, $id): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $tx = Transaction::where('channel', $channel)->findOrFail($id);

        $validated = $request->validate([
            'notes' => 'nullable|string',
            'status' => 'nullable|string|in:COMPLETED,CANCELLED',
        ]);

        $tx->update($validated);
        return response()->json($tx);
    }
}
