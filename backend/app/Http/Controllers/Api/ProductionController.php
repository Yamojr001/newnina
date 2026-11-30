<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProductionBatch;
use App\Models\Product;
use App\Models\InventoryRecord;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class ProductionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = ProductionBatch::with('product')->orderBy('date', 'desc')->orderBy('id', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        return response()->json($query->take(100)->get());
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

        $targetChannel = $validated['channel'] ?? $channel;
        if ($targetChannel === 'merged') {
            $targetChannel = 'official';
        }

        return DB::transaction(function () use ($validated, $targetChannel, $user) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id']);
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
}
