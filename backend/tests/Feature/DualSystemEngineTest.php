<?php

namespace Tests\Feature;

use Tests\TestCase;
use App\Models\User;
use App\Models\Product;
use App\Models\Customer;
use App\Models\SystemSetting;
use App\Models\Transaction;
use App\Models\ProductionBatch;
use App\Models\CustomerLedgerEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;

class DualSystemEngineTest extends TestCase
{
    use RefreshDatabase;

    protected User $adminUser;
    protected Product $testProduct;
    protected Customer $testCustomer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::firstOrCreate(
            ['username' => 'testadmin'],
            [
                'name' => 'Test Admin',
                'password' => bcrypt('secret123'),
                'role' => 'admin',
                'channel_access' => 'ALL',
                'status' => 'Active',
            ]
        );

        $this->testProduct = Product::firstOrCreate(
            ['sku' => 'TEST-PROD-001'],
            [
                'name' => 'Dual Test Basin',
                'category' => 'Test',
                'official_stock' => 100,
                'cash_stock' => 0,
                'official_price' => 1200,
                'cash_price' => 1100,
                'cost_price' => 800,
                'is_active' => true,
            ]
        );

        $this->testCustomer = Customer::firstOrCreate(
            ['name' => 'Dual Test Customer'],
            [
                'phone' => '08012345678',
                'official_opening_debt' => 10000,
                'cash_opening_debt' => 5000,
                'status' => 'ACTIVE',
            ]
        );

        SystemSetting::getSettings()->update([
            'lock_official_balance_alteration' => false,
            'lock_cash_balance_alteration' => false,
        ]);
    }

    /**
     * Test 1: Official POS rejects Cash payment.
     */
    public function test_official_pos_rejects_cash_payment(): void
    {
        $response = $this->actingAs($this->adminUser)->postJson('/api/official/transactions', [
            'customer_id' => $this->testCustomer->id,
            'customer_name' => $this->testCustomer->name,
            'date' => now()->toDateString(),
            'subtotal' => 1200,
            'payable_amount' => 1200,
            'amount_paid' => 1200,
            'payment_method' => 'CASH', // Forbidden in official!
            'items' => [
                [
                    'product_id' => $this->testProduct->id,
                    'quantity' => 1,
                    'unit_price' => 1200,
                ]
            ],
        ]);

        $response->assertStatus(422);
    }

    /**
     * Test 2: Cash POS rejects Bank payment.
     */
    public function test_cash_pos_rejects_bank_payment(): void
    {
        $response = $this->actingAs($this->adminUser)->postJson('/api/cash/transactions', [
            'customer_id' => $this->testCustomer->id,
            'customer_name' => $this->testCustomer->name,
            'date' => now()->toDateString(),
            'subtotal' => 1100,
            'payable_amount' => 1100,
            'amount_paid' => 1100,
            'payment_method' => 'BANK', // Forbidden in cash!
            'items' => [
                [
                    'product_id' => $this->testProduct->id,
                    'quantity' => 1,
                    'unit_price' => 1100,
                ]
            ],
        ]);

        $response->assertStatus(422);
    }

    /**
     * Test 3: Official sale deducts ONLY official stock and generates INV- receipt.
     */
    public function test_official_sale_deducts_only_official_stock(): void
    {
        $initOfficial = (float) $this->testProduct->fresh()->official_stock;
        $initCash = (float) $this->testProduct->fresh()->cash_stock;
        $batch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'OFFICIAL-SALE-BATCH',
            'product_id' => $this->testProduct->id,
            'quantity_kg' => 20,
            'cost_per_unit_naira' => 0,
            'supervisor_name' => 'Test Supervisor',
            'date' => now()->toDateString(),
        ]);

        $response = $this->actingAs($this->adminUser)->postJson('/api/official/transactions', [
            'customer_id' => $this->testCustomer->id,
            'customer_name' => $this->testCustomer->name,
            'date' => now()->toDateString(),
            'subtotal' => 2400,
            'payable_amount' => 2400,
            'amount_paid' => 2400,
            'payment_method' => 'BANK',
            'bank_name' => 'Access Bank',
            'items' => [
                [
                    'product_id' => $this->testProduct->id,
                    'quantity' => 2,
                    'unit_price' => 1200,
                ]
            ],
        ]);

        $response->assertStatus(201);
        $receiptNo = $response->json('transaction.receipt_no');
        $this->assertStringStartsWith('INV-', $receiptNo);

        $fresh = $this->testProduct->fresh();
        $this->assertEquals($initOfficial - 2, (float) $fresh->official_stock);
        $this->assertEquals($initCash, (float) $fresh->cash_stock);
        $this->assertSame(20.0, (float) $batch->fresh()->quantity_kg);
    }

    /**
     * Test 4: Cash sales use shared Official stock and consume production batches newest first.
     */
    public function test_cash_sale_deducts_official_stock_and_production_batches_newest_first(): void
    {
        $initOfficial = (float) $this->testProduct->fresh()->official_stock;
        $initCash = (float) $this->testProduct->fresh()->cash_stock;
        $olderBatch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'CASH-SALE-OLDER',
            'product_id' => $this->testProduct->id,
            'quantity_kg' => 5,
            'cost_per_unit_naira' => 0,
            'supervisor_name' => 'Test Supervisor',
            'date' => now()->subDay()->toDateString(),
        ]);
        $newestBatch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'CASH-SALE-NEWEST',
            'product_id' => $this->testProduct->id,
            'quantity_kg' => 2,
            'cost_per_unit_naira' => 0,
            'supervisor_name' => 'Test Supervisor',
            'date' => now()->toDateString(),
        ]);

        $response = $this->actingAs($this->adminUser)->postJson('/api/cash/transactions', [
            'customer_id' => $this->testCustomer->id,
            'customer_name' => $this->testCustomer->name,
            'date' => now()->toDateString(),
            'subtotal' => 3300,
            'payable_amount' => 3300,
            'amount_paid' => 3300,
            'payment_method' => 'CASH',
            'items' => [
                [
                    'product_id' => $this->testProduct->id,
                    'quantity' => 3,
                    'unit_price' => 1100,
                ]
            ],
        ]);

        $response->assertStatus(201);
        $receiptNo = $response->json('transaction.receipt_no');
        $this->assertStringStartsWith('CSH-', $receiptNo);

        $fresh = $this->testProduct->fresh();
        $this->assertEquals($initOfficial - 3, (float) $fresh->official_stock);
        $this->assertEquals($initCash, (float) $fresh->cash_stock);
        $this->assertSame(0.0, (float) $newestBatch->fresh()->quantity_kg);
        $this->assertSame(4.0, (float) $olderBatch->fresh()->quantity_kg);
        $this->assertDatabaseHas('inventory_records', [
            'product_id' => $this->testProduct->id,
            'channel' => 'official',
            'quantity_change' => -3,
            'quantity_after' => $initOfficial - 3,
            'reason' => "CASH POS Sale: {$receiptNo}",
        ]);
    }

    /**
     * Test 5: Balance Alteration lock forbids alteration when enabled.
     */
    public function test_balance_alteration_lock_enforcement(): void
    {
        // 1. Lock official balance alteration
        SystemSetting::getSettings()->update([
            'lock_official_balance_alteration' => true,
        ]);

        // 2. Non-admin staff tries to alter balance
        $staffUser = User::firstOrCreate(
            ['username' => 'teststaff'],
            [
                'name' => 'Test Staff',
                'password' => bcrypt('secret123'),
                'role' => 'sales_cashier',
                'channel_access' => 'OFFICIAL',
                'status' => 'Active',
            ]
        );

        $response = $this->actingAs($staffUser)->postJson("/api/customers/{$this->testCustomer->id}/alter-balance", [
            'channel' => 'official',
            'new_opening_debt' => 99999,
            'reason' => 'Unauthorized alteration test',
        ]);

        $response->assertStatus(403);
        $response->assertJsonFragment(['locked' => true]);

        // 3. Unlock official balance alteration
        SystemSetting::getSettings()->update([
            'lock_official_balance_alteration' => false,
        ]);

        // 4. Alteration succeeds when unlocked
        $successResponse = $this->actingAs($staffUser)->postJson("/api/customers/{$this->testCustomer->id}/alter-balance", [
            'channel' => 'official',
            'new_opening_debt' => 25000,
            'reason' => 'Audit approved reconciliation',
        ]);

        $successResponse->assertStatus(200);
        $this->assertEquals(25000, (float) $this->testCustomer->fresh()->official_opening_debt);
    }

    public function test_sale_deducts_one_cover_per_parent_item_and_allows_cover_stock_below_zero(): void
    {
        $parent = Product::create([
            'sku' => 'COVER-PARENT-' . uniqid(),
            'name' => 'Cover Test Parent',
            'official_price' => 100,
            'cash_price' => 100,
            'official_stock' => 10,
            'cash_stock' => 20,
            'is_active' => true,
        ]);
        $cover = Product::create([
            'sku' => 'COVER-ITEM-' . uniqid(),
            'name' => 'Cover Test Item',
            'official_price' => 0,
            'cash_price' => 0,
            'official_stock' => 2,
            'cash_stock' => 5,
            'is_cover' => true,
            'parent_product_id' => $parent->id,
            'is_active' => true,
        ]);

        $response = $this->actingAs($this->adminUser)->postJson('/api/official/transactions', [
            'customer_name' => 'Cover Test Customer',
            'date' => now()->toDateString(),
            'subtotal' => 400,
            'payable_amount' => 400,
            'amount_paid' => 400,
            'payment_method' => 'BANK',
            'items' => [[
                'product_id' => $parent->id,
                'quantity' => 4,
                'unit_price' => 100,
            ]],
        ]);

        $response->assertStatus(201);
        $this->assertEquals(6, (float) $parent->fresh()->official_stock);
        $this->assertEquals(-2, (float) $cover->fresh()->official_stock);
        $this->assertEquals(0, (float) $cover->fresh()->cash_stock);
        $this->assertDatabaseHas('inventory_records', [
            'product_id' => $cover->id,
            'channel' => 'official',
            'quantity_change' => -4,
            'quantity_after' => -2,
        ]);
    }

    public function test_product_edit_can_mark_a_cover_and_set_its_stock(): void
    {
        $parent = Product::create([
            'sku' => 'EDIT-COVER-PARENT-' . uniqid(),
            'name' => 'Edit Cover Parent',
            'official_price' => 100,
            'cash_price' => 100,
            'official_stock' => 10,
            'cash_stock' => 10,
            'is_active' => true,
        ]);
        $cover = Product::create([
            'sku' => 'EDIT-COVER-ITEM-' . uniqid(),
            'name' => 'Edit Cover Item',
            'official_price' => 0,
            'cash_price' => 0,
            'official_stock' => 1,
            'cash_stock' => 2,
            'is_active' => true,
        ]);

        $this->actingAs($this->adminUser)
            ->putJson("/api/official/products/{$cover->id}", [
                'name' => $cover->name,
                'is_cover' => true,
                'parent_product_id' => $parent->id,
                'official_stock' => 8,
            ])
            ->assertOk()
            ->assertJsonPath('is_cover', true)
            ->assertJsonPath('parent_product_id', $parent->id);

        $this->assertEquals(8, (float) $cover->fresh()->official_stock);
        $this->assertEquals(0, (float) $cover->fresh()->cash_stock);
        $this->assertDatabaseHas('inventory_records', [
            'product_id' => $cover->id,
            'channel' => 'official',
            'quantity_change' => 7,
            'quantity_after' => 8,
        ]);
    }

    public function test_sale_edit_recalculates_amounts_and_void_restores_stock_batches_and_credit_once(): void
    {
        $customer = Customer::create([
            'name' => 'Accounting Test Customer',
            'status' => 'ACTIVE',
        ]);
        $product = Product::create([
            'sku' => 'SALE-ACCOUNTING-' . uniqid(),
            'name' => 'Sale Accounting Product',
            'official_stock' => 20,
            'cash_stock' => 0,
            'is_active' => true,
        ]);
        $batch = ProductionBatch::create([
            'channel' => 'official',
            'batch_no' => 'SALE-ACCOUNTING-' . uniqid(),
            'product_id' => $product->id,
            'quantity_kg' => 8,
            'cost_per_unit_naira' => 1,
            'supervisor_name' => 'Test Supervisor',
            'date' => now()->toDateString(),
        ]);

        $created = $this->actingAs($this->adminUser)->postJson('/api/cash/transactions', [
            'customer_id' => $customer->id,
            'customer_name' => $customer->name,
            'date' => now()->toDateString(),
            'subtotal' => 999,
            'payable_amount' => 999,
            'amount_paid' => 100,
            'payment_method' => 'CASH',
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 2,
                'unit_price' => 100,
                'discount_percent' => 10,
            ]],
        ])->assertCreated();

        $receiptNo = $created->json('transaction.receipt_no');
        $this->assertSame(200.0, (float) $created->json('transaction.subtotal'));
        $this->assertSame(180.0, (float) $created->json('transaction.payable_amount'));
        $this->assertSame(18.0, (float) $product->fresh()->official_stock);
        $this->assertSame(6.0, (float) $batch->fresh()->quantity_kg);

        $updated = $this->actingAs($this->adminUser)->putJson("/api/cash/transactions/{$receiptNo}", [
            'customer_id' => $customer->id,
            'customer_name' => $customer->name,
            'amount_paid' => 100,
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 3,
                'unit_price' => 150,
                'discount_percent' => 10,
            ]],
        ])->assertOk();

        $this->assertSame(405.0, (float) $updated->json('transaction.payable_amount'));
        $this->assertSame(17.0, (float) $product->fresh()->official_stock);
        $this->assertSame(5.0, (float) $batch->fresh()->quantity_kg);
        $this->assertSame(305.0, (float) CustomerLedgerEntry::query()
            ->where('channel', 'cash')
            ->where('customer_id', $customer->id)
            ->where('type', 'SALE_CREDIT')
            ->sum('debit'));

        $this->actingAs($this->adminUser)
            ->deleteJson("/api/cash/transactions/{$receiptNo}")
            ->assertOk()
            ->assertJsonPath('transaction.status', 'CANCELLED');

        $this->assertSame(20.0, (float) $product->fresh()->official_stock);
        $this->assertSame(8.0, (float) $batch->fresh()->quantity_kg);
        $ledger = CustomerLedgerEntry::query()
            ->where('channel', 'cash')
            ->where('customer_id', $customer->id);
        $this->assertSame(0.0, (float) $ledger->sum('debit') - (float) $ledger->sum('credit'));

        $this->actingAs($this->adminUser)
            ->deleteJson("/api/cash/transactions/{$receiptNo}")
            ->assertStatus(409);
        $this->assertSame(20.0, (float) $product->fresh()->official_stock);
        $this->assertSame(8.0, (float) $batch->fresh()->quantity_kg);
    }

    public function test_sale_totals_and_customer_paid_metrics_exclude_returned_change(): void
    {
        $customer = Customer::create([
            'name' => 'Change Calculation Customer',
            'status' => 'ACTIVE',
        ]);
        $product = Product::create([
            'sku' => 'CHANGE-CALC-' . uniqid(),
            'name' => 'Change Calculation Product',
            'official_stock' => 10,
            'cash_stock' => 0,
            'is_active' => true,
        ]);

        $response = $this->actingAs($this->adminUser)->postJson('/api/official/transactions', [
            'customer_id' => $customer->id,
            'customer_name' => $customer->name,
            'date' => now()->toDateString(),
            'subtotal' => 1,
            'payable_amount' => 1,
            'amount_paid' => 200,
            'payment_method' => 'BANK',
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 1,
                'unit_price' => 100,
            ]],
        ])->assertCreated();

        $this->assertSame(100.0, (float) $response->json('transaction.subtotal'));
        $this->assertSame(7.5, (float) $response->json('transaction.vat_amount'));
        $this->assertSame(107.5, (float) $response->json('transaction.payable_amount'));
        $this->assertSame(92.5, (float) $response->json('transaction.change_due'));

        $this->actingAs($this->adminUser)
            ->getJson("/api/official/customers/{$customer->id}")
            ->assertOk()
            ->assertJsonPath('official_balance', 0)
            ->assertJsonPath('official_paid', 107.5);

        $this->actingAs($this->adminUser)
            ->getJson('/api/official/dashboard/stats')
            ->assertOk()
            ->assertJsonPath('total_paid', 107.5);
    }

    public function test_dashboard_customer_debt_does_not_net_one_customer_advance_against_another_customer_debt(): void
    {
        Customer::create([
            'name' => 'Debt Dashboard Customer',
            'official_opening_debt' => 100,
            'status' => 'ACTIVE',
        ]);
        Customer::create([
            'name' => 'Advance Dashboard Customer',
            'official_opening_debt' => -100,
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($this->adminUser)
            ->getJson('/api/official/dashboard/stats')
            ->assertOk()
            ->assertJsonPath('total_customer_debt', 10100);
    }

    public function test_bulk_price_updates_are_atomic_and_only_apply_to_priced_products(): void
    {
        $priced = Product::create([
            'sku' => 'BULK-PRICED-' . uniqid(),
            'name' => 'Bulk Price Test Item',
            'official_price' => 100,
            'cash_price' => 100,
            'is_active' => true,
        ]);
        $unpriced = Product::create([
            'sku' => 'BULK-UNPRICED-' . uniqid(),
            'name' => 'Bulk Unpriced Test Item',
            'official_price' => 0,
            'cash_price' => 0,
            'is_active' => true,
        ]);

        $this->actingAs($this->adminUser)->postJson('/api/official/products/bulk-prices', [
            'updates' => [
                ['product_id' => $priced->id, 'price' => 110],
                ['product_id' => $unpriced->id, 'price' => 50],
            ],
        ])->assertStatus(422);
        $this->assertEquals(100, (float) $priced->fresh()->official_price);

        $this->actingAs($this->adminUser)->postJson('/api/official/products/bulk-prices', [
            'updates' => [
                ['product_id' => $priced->id, 'price' => 110],
            ],
        ])->assertOk()->assertJson(['updated_count' => 1]);
        $this->assertEquals(110, (float) $priced->fresh()->official_price);
        $this->assertEquals(110, (float) $priced->fresh()->cash_price);

        $this->actingAs($this->adminUser)->postJson('/api/sync/process', [
            'mutations' => [[
                'client_mutation_id' => '123e4567-e89b-12d3-a456-426614174000',
                'entity_type' => 'product_prices',
                'action' => 'update',
                'payload' => [
                    'updates' => [
                        ['product_id' => $priced->id, 'price' => 121],
                    ],
                ],
            ]],
        ])->assertOk()->assertJsonPath('results.0.status', 'PROCESSED');
        $this->assertEquals(121, (float) $priced->fresh()->cash_price);
    }
}
