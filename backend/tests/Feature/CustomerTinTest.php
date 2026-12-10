<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomerTinTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_tin_is_optional_and_can_be_updated_or_cleared(): void
    {
        $admin = User::create([
            'name' => 'TIN Test Admin',
            'username' => 'tin-test-admin',
            'password' => 'secret',
            'role' => 'admin',
            'channel_access' => 'ALL',
        ]);

        $customer = $this->actingAs($admin)->postJson('/api/official/customers', [
            'name' => 'TIN Test Customer',
            'tin' => '12345678-0001',
        ])->assertCreated()
            ->assertJsonPath('tin', '12345678-0001');

        $customerId = $customer->json('id');

        $this->actingAs($admin)->putJson("/api/official/customers/{$customerId}", [
            'name' => 'TIN Test Customer',
            'tin' => null,
        ])->assertOk()
            ->assertJsonPath('tin', null);

        $this->assertDatabaseHas('customers', [
            'id' => $customerId,
            'tin' => null,
        ]);

        $this->actingAs($admin)->postJson('/api/official/customers', [
            'name' => 'Customer Without TIN',
        ])->assertCreated()
            ->assertJsonPath('tin', null);

        $this->assertSame(2, Customer::count());
    }
}
