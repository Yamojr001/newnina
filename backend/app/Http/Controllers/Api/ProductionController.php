<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProductionBatch;
use App\Models\ProductionBatchSaleAllocation;
use App\Models\Product;
use App\Models\InventoryRecord;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class ProductionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = ProductionBatch::with('product')->orderBy('date', 'desc')->orderBy('id', 'desc');

        $limit = min(max($request->integer('limit', 1000), 1), 5000);
        $batches = $query->limit($limit)->get();

        if ($channel === 'merged') {
            $batchIds = $batches->pluck('id')->all();
            $allocTotals = empty($batchIds)
                ? collect()
                : ProductionBatchSaleAllocation::query()
                    ->whereIn('production_batch_id', $batchIds)
                    ->whereNull('reversed_at')
                    ->select('production_batch_id', DB::raw('SUM(quantity_kg) as allocated_kg'))
                    ->groupBy('production_batch_id')
                    ->pluck('allocated_kg', 'production_batch_id');

            $batches = $batches->map(function ($batch) use ($allocTotals) {
                $arr = $batch->toArray();
                $allocated = (float) ($allocTotals[$batch->id] ?? 0);
                $arr['gross_quantity_kg'] = round((float) $batch->quantity_kg + $allocated, 2);
                return $arr;
            });
        }

        return response()->json($batches);
    }

    public function recordBatch(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'quantity' => 'required|numeric|gt:0',
            'channel' => 'nullable|in:official,cash',
            'date' => 'required|date',
            'cost_per_unit_naira' => 'nullable|numeric|gte:0',
            'supervisor_name' => 'nullable|string|max:255',
            'remarks' => 'nullable|string',
        ]);

        if (!in_array($channel, ['official', 'cash'], true)) {
            return response()->json(['message' => 'Production can only be recorded in an official or cash system.'], 403);
        }
        if (isset($validated['channel']) && $validated['channel'] !== $channel) {
            return response()->json(['message' => 'Production can only be recorded in the active system.'], 403);
        }
        $targetChannel = 'official';

        return DB::transaction(function () use ($validated, $targetChannel, $user) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id'])->canonicalProduct(true);
            $qty = (float) $validated['quantity'];
            $batchNo = 'BATCH-O-' . date('Ymd') . '-' . substr(uniqid(), -4);

            $product->official_stock = round((float) $product->official_stock + $qty, 2);
            $newStock = $product->official_stock;
            $product->save();

            $batch = ProductionBatch::create([
                'channel' => $targetChannel,
                'batch_no' => $batchNo,
                'product_id' => $product->id,
                'quantity_kg' => $qty,
                'cost_per_unit_naira' => $validated['cost_per_unit_naira'] ?? $product->cost_price ?? 0,
                'supervisor_name' => $validated['supervisor_name'] ?? ($user->name ?? 'Supervisor'),
                'supervisor_id' => $user->id ?? null,
                'remarks' => $validated['remarks'] ?? null,
                'date' => $validated['date'],
            ]);

            InventoryRecord::create([
                'channel' => 'official',
                'product_id' => $product->id,
                'type' => 'PRODUCTION_RECEIPT',
                'quantity_change' => $qty,
                'quantity_after' => $newStock,
                'reason' => "Production Receipt Batch: {$batchNo}",
                'recorded_by_user_id' => $user->id ?? null,
                'recorded_by_name' => $user->name ?? 'Supervisor',
            ]);

            return response()->json([
                'message' => "Production batch {$batchNo} recorded into Official stock.",
                'batch' => $batch,
            ], 201);
        });
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        return DB::transaction(function () use ($request, $id) {
            $batch = ProductionBatch::query()->lockForUpdate()->findOrFail($id);
            $product = Product::query()
                ->lockForUpdate()
                ->findOrFail($batch->product_id)
                ->canonicalProduct(true);
            $quantity = (float) $batch->quantity_kg;

            if (ProductionBatchSaleAllocation::query()
                ->where('production_batch_id', $batch->id)
                ->whereNull('reversed_at')
                ->exists()) {
                return response()->json([
                    'message' => 'This batch has active cash-sale allocations. Void those sales before deleting the batch.',
                ], 422);
            }

            if ($quantity > max(0, (float) $product->official_stock)) {
                return response()->json([
                    'message' => 'The batch quantity exceeds current shared stock and cannot be safely reversed.',
                ], 422);
            }

            $product->official_stock = round((float) $product->official_stock - $quantity, 2);
            $product->cash_stock = 0;
            $product->save();

            InventoryRecord::create([
                'channel' => 'official',
                'product_id' => $product->id,
                'type' => 'PRODUCTION_REVERSAL',
                'quantity_change' => -$quantity,
                'quantity_after' => $product->official_stock,
                'reason' => "Deleted production batch: {$batch->batch_no}",
                'recorded_by_user_id' => $request->user()?->id,
                'recorded_by_name' => $request->user()?->name ?? 'Admin',
            ]);

            AuditLog::create([
                'channel' => 'official',
                'user_id' => $request->user()?->id,
                'username' => $request->user()?->name ?? 'Admin',
                'action' => 'DELETE_PRODUCTION',
                'module' => 'PRODUCTION',
                'description' => "Deleted batch {$batch->batch_no} for {$product->name}; {$quantity} units were removed from Official stock.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            $batch->delete();

            return response()->json([
                'message' => 'Production batch deleted and Official stock adjusted.',
                'product' => $product->fresh(),
            ]);
        });
    }

    public function transfer(Request $request): JsonResponse
    {
        return response()->json([
            'message' => 'Production is held in shared Official stock; channel transfers are no longer available.',
        ], 422);
    }
}
