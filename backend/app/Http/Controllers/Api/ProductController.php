<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class ProductController extends Controller
{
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
                $arr['unit_price'] = (float) $p->official_price;
                $arr['stock_qty'] = (float) $p->official_stock;
            } elseif ($channel === 'cash') {
                $arr['unit_price'] = (float) $p->cash_price;
                $arr['stock_qty'] = (float) $p->cash_stock;
            } else {
                $arr['unit_price'] = (float) $p->official_price;
                $arr['stock_qty'] = (float) ($p->official_stock + $p->cash_stock);
            }
            return $arr;
        });

        return response()->json($products);
    }

    public function show($id): JsonResponse
    {
        $product = Product::findOrFail($id);
        return response()->json($product);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'sku' => 'required|string|unique:products,sku',
            'name' => 'required|string|max:255',
            'category' => 'nullable|string|max:100',
            'unit' => 'nullable|string|max:50',
            'reorder_level' => 'nullable|numeric|gte:0',
            'official_price' => 'required|numeric|gte:0',
            'cash_price' => 'nullable|numeric|gte:0',
            'cost_price' => 'nullable|numeric|gte:0',
            'official_stock' => 'nullable|numeric|gte:0',
            'cash_stock' => 'nullable|numeric|gte:0',
        ]);

        $channel = $request->attributes->get('channel', 'official');
        $price = $channel === 'cash'
            ? ($validated['cash_price'] ?? $validated['official_price'])
            : ($validated['official_price'] ?? $validated['cash_price']);

        $product = Product::create([
            'sku' => $validated['sku'],
            'name' => $validated['name'],
            'category' => $validated['category'] ?? 'GENERAL',
            'unit' => $validated['unit'] ?? 'Pcs',
            'reorder_level' => $validated['reorder_level'] ?? 10,
            'official_price' => $price,
            'cash_price' => $price,
            'cost_price' => $validated['cost_price'] ?? 0,
            'official_stock' => $validated['official_stock'] ?? 0,
            'cash_stock' => $validated['cash_stock'] ?? 0,
            'is_active' => true,
        ]);

        return response()->json($product, 201);
    }

    public function update(Request $request, $id): JsonResponse
    {
        $product = Product::findOrFail($id);
        $channel = $request->attributes->get('channel', 'official');

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'category' => 'nullable|string|max:100',
            'unit' => 'nullable|string|max:50',
            'reorder_level' => 'nullable|numeric|gte:0',
            'official_price' => 'nullable|numeric|gte:0',
            'cash_price' => 'nullable|numeric|gte:0',
            'cost_price' => 'nullable|numeric|gte:0',
            'is_active' => 'nullable|boolean',
        ]);

        if (array_key_exists('official_price', $validated) || array_key_exists('cash_price', $validated)) {
            $price = $channel === 'cash'
                ? ($validated['cash_price'] ?? $validated['official_price'])
                : ($validated['official_price'] ?? $validated['cash_price']);
            $validated['official_price'] = $price;
            $validated['cash_price'] = $price;
        }

        $product->update($validated);
        return response()->json($product);
    }

    public function destroy(Request $request, $id): JsonResponse
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Unauthorized. Admin access required.'], 403);
        }

        $product = Product::findOrFail($id);
        $product->update(['is_active' => false]);

        return response()->json(['message' => 'Product archived successfully.']);
    }
}
