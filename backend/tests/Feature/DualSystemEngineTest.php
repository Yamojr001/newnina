<?php

namespace Tests\Feature;

use Tests\TestCase;
use App\Models\User;
use App\Models\Product;
use App\Models\Customer;
use App\Models\SystemSetting;
use App\Models\Transaction;

class DualSystemEngineTest extends TestCase
{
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
                'cash_stock' => 50,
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
        $this->assertEquals($initCash, (float) $fresh->cash_stock); // Cash stock unchanged!
    }

    /**
     * Test 4: Cash sale deducts ONLY cash stock and generates CSH- receipt.
     */
    public function test_cash_sale_deducts_only_cash_stock(): void
    {
        $initOfficial = (float) $this->testProduct->fresh()->official_stock;
        $initCash = (float) $this->testProduct->fresh()->cash_stock;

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
        $this->assertEquals($initCash - 3, (float) $fresh->cash_stock);
        $this->assertEquals($initOfficial, (float) $fresh->official_stock); // Official stock unchanged!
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
}
