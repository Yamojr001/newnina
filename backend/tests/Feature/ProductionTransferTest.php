<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\InventoryRecord;
use App\Models\ProductionBatch;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductionTransferTest extends TestCase
{
    use RefreshDatabase;

    public function test_manager_can_only_alter_active_ledger_and_only_when_unlocked(): void
    {
        $manager = User::create([
            'name' => 'Official Manager',
            'username' => 'official-ledger-manager',
            'password' => 'secret',
            'role' => 'sales_cashier',
            'channel_access' => 'OFFICIAL',
        ]);
        $customer = Customer::create([
            'name' => 'Ledger Test Customer',
            'official_opening_debt' => 10,
            'cash_opening_debt' => 20,
            'status' => 'ACTIVE',
        ]);
        $settings = SystemSetting::getSettings();
        $settings->update([
            'lock_official_balance_alteration' => false,
            'lock_cash_balance_alteration' => false,
        ]);
        $url = "/api/customers/{$customer->id}/alter-balance";

        $this->actingAs($manager)->postJson($url, [
            'channel' => 'cash',
            'new_opening_debt' => 99,
            'reason' => 'Cross-system change',
        ])->assertForbidden();
        $this->assertSame(20.0, (float) $customer->fresh()->cash_opening_debt);

        $this->actingAs($manager)->postJson($url, [
            'channel' => 'official',
            'new_opening_debt' => 30,
            'reason' => 'Official audit correction',
        ])->assertOk();
        $this->assertSame(30.0, (float) $customer->fresh()->official_opening_debt);

        $settings->update(['lock_official_balance_alteration' => true]);
        $this->actingAs($manager)->postJson($url, [
            'channel' => 'official',
            'new_opening_debt' => 40,
            'reason' => 'Attempt while locked',
        ])->assertForbidden();
        $this->assertSame(30.0, (float) $customer->fresh()->official_opening_debt);
    }

    public function test_sales_role_can_record_production_only_in_its_assigned_channel(): void
    {
        $cashier = User::create([
            'name' => 'Cashier',
            'username' => 'production-cashier',
            'password' => 'secret',
            'role' => 'sales_cashier',
            'channel_access' => 'CASH',
            'permissions' => [],
        ]);
        $product = Product::create([
            'sku' => 'PRODUCTION-CASH-001',
            'name' => 'Cash Production Product',
            'category' => 'Test',
            'official_stock' => 12,
            'cash_stock' => 1,
        ]);
        $payload = [
            'product_id' => $product->id,
            'quantity' => 10,
            'date' => now()->toDateString(),
        ];

        $this->actingAs($cashier)->postJson('/api/cash/production', $payload)->assertCreated();

        $this->assertSame(12.0, (float) $product->fresh()->official_stock);
        $this->assertSame(11.0, (float) $product->fresh()->cash_stock);
        $this->assertDatabaseHas('production_batches', [
            'product_id' => $product->id,
            'channel' => 'cash',
            'quantity_kg' => 10,
        ]);

        $this->actingAs($cashier)->postJson('/api/official/production', $payload)->assertForbidden();
        $this->actingAs($cashier)->postJson('/api/cash/production', $payload + ['channel' => 'official'])->assertForbidden();
        $this->assertSame(1, ProductionBatch::count());
    }

    public function test_production_history_returns_records_beyond_the_old_hundred_batch_cap(): void
    {
        $admin = User::create([
            'name' => 'Production History Admin',
            'username' => 'production-history-admin',
            'password' => 'secret',
            'role' => 'admin',
            'channel_access' => 'ALL',
        ]);
        $product = Product::create([
            'sku' => 'PRODUCTION-HISTORY-001',
            'name' => 'Production History Product',
            'category' => 'Test',
        ]);

        for ($index = 1; $index <= 105; $index++) {
            ProductionBatch::create([
                'channel' => 'official',
                'batch_no' => "HISTORY-{$index}",
                'product_id' => $product->id,
                'quantity_kg' => 1,
                'supervisor_name' => 'Production History Test',
                'date' => now()->subDays($index)->toDateString(),
            ]);
        }

        $response = $this->actingAs($admin)
            ->getJson('/api/official/production?limit=5000')
            ->assertOk();

        $this->assertCount(105, $response->json());
        $this->assertSame('HISTORY-105', $response->json()[104]['batch_no']);
        $this->assertCount(
            10,
            $this->actingAs($admin)->getJson('/api/official/production?limit=10')->assertOk()->json()
        );
    }

    public function test_admin_transfer_reallocates_batch_and_stock_without_inventory_issue_or_receipt(): void
    {
        $admin = User::create([
            'name' => 'Test Admin',
            'username' => 'production-transfer-admin',
            'password' => 'secret',
            'role' => 'admin',
            'channel_access' => 'ALL',
        ]);
        $product = Product::create([
            'sku' => 'TRANSFER-001',
            'name' => 'Transfer Product',
            'category' => 'Test',
            'official_stock' => 70,
            'cash_stock' => 30,
        ]);
        $date = now()->toDateString();
        $sourceBatch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'BATCH-O-TRANSFER-01',
            'product_id' => $product->id,
            'quantity_kg' => 70,
            'cost_per_unit_naira' => 12,
            'supervisor_name' => 'Supervisor',
            'date' => $date,
        ]);
        $receiverBatch = ProductionBatch::create([
            'channel' => 'cash',
            'batch_no' => 'BATCH-C-TRANSFER-01',
            'product_id' => $product->id,
            'quantity_kg' => 30,
            'cost_per_unit_naira' => 12,
            'supervisor_name' => 'Supervisor',
            'date' => $date,
        ]);
        InventoryRecord::create([
            'channel' => 'official',
            'product_id' => $product->id,
            'type' => 'PRODUCTION_RECEIPT',
            'quantity_change' => 70,
            'quantity_after' => 70,
            'reason' => 'Initial production',
        ]);
        InventoryRecord::create([
            'channel' => 'cash',
            'product_id' => $product->id,
            'type' => 'PRODUCTION_RECEIPT',
            'quantity_change' => 30,
            'quantity_after' => 30,
            'reason' => 'Initial production',
        ]);

        $inventoryRecordCount = InventoryRecord::count();

        $response = $this->actingAs($admin)->postJson('/api/merged/production/transfer', [
            'product_id' => $product->id,
            'from_channel' => 'official',
            'to_channel' => 'cash',
            'quantity' => 10,
        ]);

        $response->assertOk();
        $this->assertSame(60.0, (float) $sourceBatch->fresh()->quantity_kg);
        $this->assertSame(40.0, (float) $receiverBatch->fresh()->quantity_kg);
        $this->assertSame(60.0, (float) $product->fresh()->official_stock);
        $this->assertSame(40.0, (float) $product->fresh()->cash_stock);
        $this->assertSame(100.0, (float) $product->fresh()->total_stock);
        $this->assertSame($inventoryRecordCount, InventoryRecord::count());
        $this->assertDatabaseHas('audit_logs', [
            'channel' => 'merged',
            'action' => 'PRODUCTION_TRANSFER',
            'module' => 'PRODUCTION',
        ]);

        $mergedBatches = $this->actingAs($admin)->getJson('/api/merged/production')->assertOk()->json();
        $this->assertSame(100.0, collect($mergedBatches)->sum(fn ($batch) => (float) $batch['quantity_kg']));
    }

    public function test_transfer_cannot_exceed_latest_batch_quantity(): void
    {
        $admin = User::create([
            'name' => 'Test Admin',
            'username' => 'production-transfer-admin',
            'password' => 'secret',
            'role' => 'admin',
            'channel_access' => 'ALL',
        ]);
        $product = Product::create([
            'sku' => 'TRANSFER-002',
            'name' => 'Transfer Product',
            'category' => 'Test',
            'official_stock' => 70,
            'cash_stock' => 30,
        ]);
        ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'BATCH-O-TRANSFER-02',
            'product_id' => $product->id,
            'quantity_kg' => 5,
            'cost_per_unit_naira' => 12,
            'supervisor_name' => 'Supervisor',
            'date' => now()->toDateString(),
        ]);

        $this->actingAs($admin)->postJson('/api/merged/production/transfer', [
            'product_id' => $product->id,
            'from_channel' => 'official',
            'to_channel' => 'cash',
            'quantity' => 6,
        ])->assertUnprocessable();

        $this->assertSame(70.0, (float) $product->fresh()->official_stock);
        $this->assertSame(30.0, (float) $product->fresh()->cash_stock);
        $this->assertSame(5.0, (float) ProductionBatch::where('channel', 'official')->first()->quantity_kg);
        $this->assertSame(0, AuditLog::count());
    }
}