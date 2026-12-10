<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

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
            'is_cover' => 'nullable|boolean',
            'parent_product_id' => 'nullable|integer|exists:products,id|unique:products,parent_product_id',
        ]);

        $isCover = (bool) ($validated['is_cover'] ?? false);
        $parent = $isCover ? Product::find($validated['parent_product_id'] ?? null) : null;
        if ($isCover && (!$parent || !$parent->is_active || $parent->is_cover)) {
            throw ValidationException::withMessages([
                'parent_product_id' => 'A cover must be linked to an active, non-cover parent product.',
            ]);
        }
        if ($isCover && empty($validated['parent_product_id'])) {
            throw ValidationException::withMessages([
                'parent_product_id' => 'Choose the product this cover belongs to.',
            ]);
        }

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
            'is_cover' => $isCover,
            'parent_product_id' => $isCover ? $parent->id : null,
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
            'official_stock' => 'sometimes|numeric',
            'cash_stock' => 'sometimes|numeric',
            'is_cover' => 'nullable|boolean',
            'parent_product_id' => [
                'nullable',
                'integer',
                'exists:products,id',
                Rule::unique('products', 'parent_product_id')->ignore($product->id),
            ],
            'is_active' => 'nullable|boolean',
        ]);

        $isCover = (bool) ($validated['is_cover'] ?? $product->is_cover);
        $parentId = $validated['parent_product_id'] ?? ($product->parent_product_id ?: null);
        if ($isCover) {
            $parent = Product::find($parentId);
            if (!$parentId || !$parent || $parent->id === $product->id || !$parent->is_active || $parent->is_cover) {
                throw ValidationException::withMessages([
                    'parent_product_id' => 'A cover must be linked to a different active, non-cover parent product.',
                ]);
            }
            if ($product->coverProduct()->exists()) {
                throw ValidationException::withMessages([
                    'is_cover' => 'This product already has a linked cover and cannot itself be marked as a cover.',
                ]);
            }
        } else {
            $parentId = null;
        }
        $validated['is_cover'] = $isCover;
        $validated['parent_product_id'] = $isCover ? $parentId : null;

        if (array_key_exists('official_price', $validated) || array_key_exists('cash_price', $validated)) {
            $price = $channel === 'cash'
                ? ($validated['cash_price'] ?? $validated['official_price'])
                : ($validated['official_price'] ?? $validated['cash_price']);
            $validated['official_price'] = $price;
            $validated['cash_price'] = $price;
        }

        $channel = $request->attributes->get('channel', 'official');
        if ($channel === 'official') {
            unset($validated['cash_stock']);
        } elseif ($channel === 'cash') {
            unset($validated['official_stock']);
        }

        $user = $request->user();
        DB::transaction(function () use ($product, $validated, $user) {
            $product = Product::query()->lockForUpdate()->findOrFail($product->id);
            $stockBefore = [
                'official_stock' => (float) $product->official_stock,
                'cash_stock' => (float) $product->cash_stock,
            ];
            $product->update($validated);

            foreach (['official_stock' => 'official', 'cash_stock' => 'cash'] as $field => $stockChannel) {
                if (!array_key_exists($field, $validated)) {
                    continue;
                }

                $stockAfter = (float) $product->{$field};
                $quantityChange = $stockAfter - $stockBefore[$field];
                if ($quantityChange === 0.0) {
                    continue;
                }

                \App\Models\InventoryRecord::create([
                    'channel' => $stockChannel,
                    'product_id' => $product->id,
                    'type' => 'ADJUSTMENT',
                    'quantity_change' => $quantityChange,
                    'quantity_after' => $stockAfter,
                    'reason' => 'Stock quantity updated from product editor',
                    'recorded_by_user_id' => $user?->id,
                    'recorded_by_name' => $user?->name ?? 'System',
                ]);
            }

        });

        return response()->json($product->fresh());
    }

    public function bulkUpdatePrices(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'updates' => 'required|array|min:1|max:2000',
            'updates.*.product_id' => 'required|integer|distinct|exists:products,id',
            'updates.*.price' => 'required|numeric|gt:0',
        ]);

        $updatedCount = DB::transaction(function () use ($validated) {
            foreach ($validated['updates'] as $update) {
                $product = Product::query()->lockForUpdate()->findOrFail($update['product_id']);
                if ((float) $product->official_price <= 0 && (float) $product->cash_price <= 0) {
                    throw ValidationException::withMessages([
                        'updates' => "Product {$product->sku} has no selling price and cannot be increased.",
                    ]);
                }

                $price = round((float) $update['price'], 2);
                $product->update([
                    'official_price' => $price,
                    'cash_price' => $price,
                ]);
            }

            return count($validated['updates']);
        });

        return response()->json([
            'message' => 'Selling prices updated successfully.',
            'updated_count' => $updatedCount,
        ]);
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
