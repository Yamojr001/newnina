<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\InventoryRecord;
use App\Models\Product;
use App\Models\ProductionBatch;
use App\Models\SaleItem;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductDuplicateMergeTest extends TestCase
{
    use RefreshDatabase;

    public function test_sales_role_can_merge_normalized_duplicate_names_and_preserve_related_data(): void
    {
        $cashier = User::create([
            'name' => 'Catalog Cashier',
            'username' => 'catalog-cashier',
            'password' => 'secret',
            'role' => 'sales_cashier',
            'channel_access' => 'OFFICIAL',
            'permissions' => [],
        ]);
        $target = $this->createProduct('MERGE-TARGET', '  Blue    Bottle ', 10, 20);
        $duplicate = $this->createProduct('MERGE-DUPLICATE', 'blue bottle', 3.5, 4.25, 12, 14);
        $cover = $this->createProduct('MERGE-COVER', 'Bottle cover', 6, 8);
        $cover->update(['is_cover' => true, 'parent_product_id' => $duplicate->id]);

        $transaction = Transaction::create([
            'channel' => 'official',
            'receipt_no' => 'INV-MERGE-001',
            'customer_name' => 'Merge Test Customer',
            'date' => now()->toDateString(),
            'time' => now()->format('H:i:s'),
            'payment_method' => 'CASH',
        ]);
        $saleItem = SaleItem::create([
            'transaction_id' => $transaction->id,
            'product_id' => $duplicate->id,
            'product_name' => $duplicate->name,
            'sku' => $duplicate->sku,
            'quantity' => 1,
            'unit_price' => 14,
            'subtotal' => 14,
        ]);
        $batch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'BATCH-MERGE-001',
            'product_id' => $duplicate->id,
            'quantity_kg' => 2,
            'supervisor_name' => 'Test Supervisor',
            'date' => now()->toDateString(),
        ]);
        $record = InventoryRecord::create([
            'channel' => 'official',
            'product_id' => $duplicate->id,
            'type' => 'STOCK_IN',
            'quantity_change' => 2,
            'quantity_after' => 14,
            'reason' => 'Merge test history',
        ]);

        $this->actingAs($cashier)->postJson('/api/official/products/merge', [
            'target_product_id' => $target->id,
            'duplicate_product_id' => $duplicate->id,
        ])->assertOk()
            ->assertJsonPath('product.id', $target->id)
            ->assertJsonPath('moved.sales_items', 1)
            ->assertJsonPath('moved.production_batches', 1)
            ->assertJsonPath('moved.inventory_records', 1);

        $this->assertSame(13.5, (float) $target->fresh()->official_stock);
        $this->assertSame(24.25, (float) $target->fresh()->cash_stock);
        $this->assertSame($target->id, $saleItem->fresh()->product_id);
        $this->assertSame($target->id, $batch->fresh()->product_id);
        $this->assertSame($target->id, $record->fresh()->product_id);
        $this->assertSame($target->id, $cover->fresh()->parent_product_id);
        $this->assertFalse($duplicate->fresh()->is_active);
        $this->assertSame($target->id, $duplicate->fresh()->merged_into_product_id);
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'MERGE_PRODUCT',
            'user_id' => $cashier->id,
        ]);

        $this->actingAs($cashier)->postJson('/api/official/inventory/adjust', [
            'product_id' => $duplicate->id,
            'type' => 'STOCK_IN',
            'quantity' => 2,
            'reason' => 'Stale product ID',
        ])->assertOk();
        $this->assertSame(15.5, (float) $target->fresh()->official_stock);
        $this->assertDatabaseHas('inventory_records', [
            'product_id' => $target->id,
            'reason' => 'Stale product ID',
        ]);
    }

    public function test_merge_rejects_nonmatching_names_without_changing_stock(): void
    {
        $user = $this->createCatalogUser();
        $target = $this->createProduct('MERGE-ONE', 'Blue Bottle', 10, 20);
        $duplicate = $this->createProduct('MERGE-TWO', 'Green Bottle', 3, 4);

        $this->actingAs($user)->postJson('/api/official/products/merge', [
            'target_product_id' => $target->id,
            'duplicate_product_id' => $duplicate->id,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('duplicate_product_id');

        $this->assertSame(10.0, (float) $target->fresh()->official_stock);
        $this->assertSame(3.0, (float) $duplicate->fresh()->official_stock);
        $this->assertTrue($duplicate->fresh()->is_active);
        $this->assertNull($duplicate->fresh()->merged_into_product_id);
        $this->assertSame(0, AuditLog::count());
    }

    public function test_merge_rejects_products_with_separate_linked_covers_atomically(): void
    {
        $user = $this->createCatalogUser();
        $target = $this->createProduct('MERGE-COVER-TARGET', 'Bottle', 10, 20);
        $duplicate = $this->createProduct('MERGE-COVER-DUPLICATE', 'bottle', 3, 4);
        $targetCover = $this->createProduct('MERGE-COVER-A', 'Blue cover', 1, 1);
        $duplicateCover = $this->createProduct('MERGE-COVER-B', 'Red cover', 2, 2);
        $targetCover->update(['is_cover' => true, 'parent_product_id' => $target->id]);
        $duplicateCover->update(['is_cover' => true, 'parent_product_id' => $duplicate->id]);

        $this->actingAs($user)->postJson('/api/official/products/merge', [
            'target_product_id' => $target->id,
            'duplicate_product_id' => $duplicate->id,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('duplicate_product_id');

        $this->assertSame(10.0, (float) $target->fresh()->official_stock);
        $this->assertSame(3.0, (float) $duplicate->fresh()->official_stock);
        $this->assertSame($target->id, $targetCover->fresh()->parent_product_id);
        $this->assertSame($duplicate->id, $duplicateCover->fresh()->parent_product_id);
        $this->assertTrue($duplicate->fresh()->is_active);
        $this->assertSame(0, AuditLog::count());
    }

    public function test_sales_role_can_edit_product_name_without_product_management_permission(): void
    {
        $user = $this->createCatalogUser();
        $product = $this->createProduct('RENAME-TEST', 'Original Name', 2, 3);

        $this->actingAs($user)->putJson("/api/official/products/{$product->id}", [
            'name' => 'Updated Name',
        ])->assertOk()->assertJsonPath('name', 'Updated Name');

        $this->assertSame('Updated Name', $product->fresh()->name);
    }

    private function createCatalogUser(): User
    {
        return User::create([
            'name' => 'Catalog Cashier',
            'username' => 'catalog-cashier-' . uniqid(),
            'password' => 'secret',
            'role' => 'sales_cashier',
            'channel_access' => 'OFFICIAL',
            'permissions' => [],
        ]);
    }

    private function createProduct(
        string $sku,
        string $name,
        float $officialStock,
        float $cashStock,
        float $officialPrice = 10,
        float $cashPrice = 10
    ): Product {
        return Product::create([
            'sku' => $sku,
            'name' => $name,
            'category' => 'Test',
            'official_stock' => $officialStock,
            'cash_stock' => $cashStock,
            'official_price' => $officialPrice,
            'cash_price' => $cashPrice,
            'is_active' => true,
        ]);
    }
}
