<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\InventoryRecord;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class InventoryController extends Controller
{
    /**
     * Get inventory list scoped to channel or merged.
     */
    public function index(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = Product::query()->where('is_active', true)->orderBy('name', 'asc');

        if ($request->filled('search')) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('sku', 'like', "%{$search}%")
                  ->orWhere('category', 'like', "%{$search}%");
            });
        }

        $products = $query->get()->map(function ($p) use ($channel) {
            $arr = $p->toArray();
            if ($channel === 'official') {
                $arr['stock_qty'] = (float) $p->official_stock;
                $arr['unit_price'] = (float) $p->official_price;
                unset($arr['cash_price'], $arr['cash_stock']);
            } elseif ($channel === 'cash') {
                $arr['stock_qty'] = (float) $p->cash_stock;
                $arr['unit_price'] = (float) $p->cash_price;
                unset($arr['official_price'], $arr['official_stock']);
            } else {
                $arr['stock_qty'] = (float) ($p->official_stock + $p->cash_stock);
                $arr['unit_price'] = (float) $p->official_price;
            }
            return $arr;
        });

        return response()->json($products);
    }

    /**
     * Get inventory movement records scoped to channel.
     */
    public function records(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $query = InventoryRecord::with('product')->orderBy('id', 'desc');

        if ($channel !== 'merged') {
            $query->where('channel', $channel);
        }

        return response()->json($query->take(100)->get());
    }

    /**
     * Adjust stock strictly within active channel.
     */
    public function adjustStock(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

        if ($channel === 'merged') {
            return response()->json([
                'message' => 'Stock adjustments must be performed within a specific channel (Official or Cash).',
            ], 422);
        }

        if (!$request->has('type') && $request->has('quantity_change')) {
            $change = (float) $request->input('quantity_change');
            $request->merge([
                'type' => $change >= 0 ? 'STOCK_IN' : 'STOCK_OUT',
                'quantity' => abs($change)
            ]);
        }

        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
            'type' => 'required|in:STOCK_IN,STOCK_OUT,ADJUSTMENT',
            'quantity' => 'required|numeric',
            'reason' => 'required|string|max:255',
        ]);

        return DB::transaction(function () use ($validated, $channel, $user) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id']);
            $qty = (float) $validated['quantity'];
            $type = $validated['type'];

            $change = 0;
            if ($type === 'STOCK_IN') {
                $change = abs($qty);
            } elseif ($type === 'STOCK_OUT') {
                $change = -abs($qty);
            } else { // ADJUSTMENT
                $current = ($channel === 'official') ? (float) $product->official_stock : (float) $product->cash_stock;
                $change = $qty - $current;
            }

            if ($channel === 'official') {
                $product->official_stock += $change;
                $product->save();
                $newStock = $product->official_stock;
            } else {
                $product->cash_stock += $change;
                $product->save();
                $newStock = $product->cash_stock;
            }

            $record = InventoryRecord::create([
                'channel' => $channel,
                'product_id' => $product->id,
                'type' => $type,
                'quantity_change' => $change,
                'quantity_after' => $newStock,
                'reason' => $validated['reason'],
                'recorded_by_user_id' => $user->id ?? null,
                'recorded_by_name' => $user->name ?? 'Admin',
            ]);

            return response()->json([
                'message' => "Stock adjusted successfully in " . ucfirst($channel) . " inventory.",
                'product' => $product,
                'record' => $record,
            ]);
        });
    }
}
