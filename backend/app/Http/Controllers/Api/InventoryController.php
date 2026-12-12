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
            $arr['stock_qty'] = (float) $p->official_stock;
            if ($channel === 'cash') {
                $arr['unit_price'] = (float) $p->cash_price;
            } else {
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
        $query = InventoryRecord::with('product')->orderBy('id', 'desc');

        return response()->json($query->take(100)->get());
    }

    /**
     * Adjust the shared Official stock balance from any channel view.
     */
    public function adjustStock(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');
        $user = $request->user();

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

        return DB::transaction(function () use ($validated, $user) {
            $product = Product::lockForUpdate()->findOrFail($validated['product_id'])->canonicalProduct(true);
            $qty = (float) $validated['quantity'];
            $type = $validated['type'];

            $current = (float) $product->official_stock;
            $change = 0;
            if ($type === 'STOCK_IN') {
                $change = abs($qty);
            } elseif ($type === 'STOCK_OUT') {
                $change = -abs($qty);
            } else { // ADJUSTMENT
                $change = $qty - $current;
            }

            $product->official_stock = round($current + $change, 2);
            $product->cash_stock = 0;
            $product->save();
            $newStock = (float) $product->official_stock;

            $record = InventoryRecord::create([
                'channel' => 'official',
                'product_id' => $product->id,
                'type' => $type,
                'quantity_change' => $change,
                'quantity_after' => $newStock,
                'reason' => $validated['reason'],
                'recorded_by_user_id' => $user->id ?? null,
                'recorded_by_name' => $user->name ?? 'Admin',
            ]);

            return response()->json([
                'message' => 'Shared Official stock adjusted successfully.',
                'product' => $product,
                'record' => $record,
            ]);
        });
    }
}
