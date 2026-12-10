<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProductionBatch;
use App\Models\Product;
use App\Models\InventoryRecord;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ProductionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = ProductionBatch::with('product')->orderBy('date', 'desc')->orderBy('id', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        $limit = min(max($request->integer('limit', 1000), 1), 5000);

        return response()->json($query->limit($limit)->get());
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
        $targetChannel = $channel;

        return DB::transaction(function () use ($validated, $targetChannel, $user) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id'])->canonicalProduct(true);
            $qty = (float) $validated['quantity'];
            $batchNo = 'BATCH-' . strtoupper($targetChannel[0]) . '-' . date('Ymd') . '-' . substr(uniqid(), -4);

            // Increment target stock
            if ($targetChannel === 'official') {
                $product->official_stock += $qty;
                $newStock = $product->official_stock;
            } else {
                $product->cash_stock += $qty;
                $newStock = $product->cash_stock;
            }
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
                'channel' => $targetChannel,
                'product_id' => $product->id,
                'type' => 'PRODUCTION_RECEIPT',
                'quantity_change' => $qty,
                'quantity_after' => $newStock,
                'reason' => "Production Receipt Batch: {$batchNo}",
                'recorded_by_user_id' => $user->id ?? null,
                'recorded_by_name' => $user->name ?? 'Supervisor',
            ]);

            return response()->json([
                'message' => "Production batch {$batchNo} recorded into " . ucfirst($targetChannel) . " stock.",
                'batch' => $batch,
            ], 201);
        });
    }

    public function transfer(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'from_channel' => 'required|in:official,cash',
            'to_channel' => 'required|in:official,cash|different:from_channel',
            'quantity' => 'required|numeric|gt:0|decimal:0,2',
        ]);

        return DB::transaction(function () use ($validated, $request) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id'])->canonicalProduct(true);
            $fromChannel = $validated['from_channel'];
            $toChannel = $validated['to_channel'];
            $quantity = round((float) $validated['quantity'], 2);
            $sourceBatch = ProductionBatch::where('product_id', $product->id)
                ->where('channel', $fromChannel)
                ->where('quantity_kg', '>', 0)
                ->orderByDesc('date')
                ->orderByDesc('id')
                ->lockForUpdate()
                ->first();

            if (!$sourceBatch) {
                return response()->json(['message' => 'No production batch is available to transfer from.'], 422);
            }

            $sourceStockField = $fromChannel . '_stock';
            $targetStockField = $toChannel . '_stock';
            $availableStock = (float) $product->{$sourceStockField};
            if ($quantity > (float) $sourceBatch->quantity_kg || $quantity > $availableStock) {
                return response()->json([
                    'message' => 'Transfer quantity exceeds the latest batch quantity or available stock.',
                ], 422);
            }

            $sourceBatch->quantity_kg = round((float) $sourceBatch->quantity_kg - $quantity, 2);
            $sourceBatch->save();

            $receiverBatch = ProductionBatch::where('product_id', $product->id)
                ->where('channel', $toChannel)
                ->whereDate('date', $sourceBatch->date)
                ->orderByDesc('date')
                ->orderByDesc('id')
                ->lockForUpdate()
                ->first();

            if ($receiverBatch) {
                $receiverQuantity = (float) $receiverBatch->quantity_kg;
                $newReceiverQuantity = round($receiverQuantity + $quantity, 2);
                $receiverBatch->cost_per_unit_naira = $newReceiverQuantity > 0
                    ? round((($receiverQuantity * (float) $receiverBatch->cost_per_unit_naira)
                        + ($quantity * (float) $sourceBatch->cost_per_unit_naira)) / $newReceiverQuantity, 2)
                    : 0;
                $receiverBatch->quantity_kg = $newReceiverQuantity;
                $receiverBatch->save();
            } else {
                $receiverBatch = ProductionBatch::create([
                    'channel' => $toChannel,
                    'batch_no' => 'BATCH-' . strtoupper($toChannel[0]) . '-' . now()->format('Ymd') . '-' . Str::upper(Str::random(6)),
                    'product_id' => $product->id,
                    'quantity_kg' => $quantity,
                    'cost_per_unit_naira' => $sourceBatch->cost_per_unit_naira,
                    'supervisor_name' => $sourceBatch->supervisor_name,
                    'supervisor_id' => $sourceBatch->supervisor_id,
                    'remarks' => "Reallocated from {$sourceBatch->batch_no}.",
                    'date' => $sourceBatch->date,
                ]);
            }

            $product->{$sourceStockField} = round($availableStock - $quantity, 2);
            $product->{$targetStockField} = round((float) $product->{$targetStockField} + $quantity, 2);
            $product->save();

            $user = $request->user();
            AuditLog::create([
                'channel' => 'merged',
                'user_id' => $user?->id,
                'username' => $user?->name ?? 'Admin',
                'action' => 'PRODUCTION_TRANSFER',
                'module' => 'PRODUCTION',
                'description' => "Reallocated {$quantity} {$product->unit} of {$product->name} from "
                    . strtoupper($fromChannel) . " batch {$sourceBatch->batch_no} to "
                    . strtoupper($toChannel) . " batch {$receiverBatch->batch_no}.",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return response()->json([
                'message' => 'Production allocation transferred successfully.',
                'product' => $product->fresh(),
                'source_batch' => $sourceBatch->fresh(),
                'receiver_batch' => $receiverBatch->fresh(),
            ]);
        });
    }
}
