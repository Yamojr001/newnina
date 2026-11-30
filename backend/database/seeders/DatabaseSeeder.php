<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\CustomerLedgerEntry;
use App\Models\Expense;
use App\Models\Product;
use App\Models\ProductionBatch;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Seed Users (System Admin, Danjuma VAT Manager, Usman Cash Manager)
        $defaultPassword = env('SEED_DEFAULT_PASSWORD', 'password123');

        $admin = User::create([
            'name' => 'System Admin',
            'username' => 'admin',
            'email' => 'admin@ninaplastics.com',
            'password' => Hash::make(env('SEED_ADMIN_PASSWORD', $defaultPassword)),
            'role' => 'admin',
            'vat_mode' => 'ALL',
            'status' => 'Active',
            'permissions' => [
                'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'view_production',
                'record_production', 'view_inventory', 'adjust_inventory', 'view_products',
                'manage_products', 'view_expenses', 'record_expenses', 'view_reports',
                'export_reports', 'view_debts', 'record_customer_payment', 'manage_customer_debts',
                'manage_users', 'manage_settings'
            ],
        ]);

        $danjuma = User::create([
            'name' => 'Danjuma',
            'username' => 'danjuma',
            'email' => 'danjuma@ninaplastics.com',
            'password' => Hash::make(env('SEED_SALES_PASSWORD', $defaultPassword)),
            'role' => 'sales_cashier',
            'vat_mode' => 'VAT',
            'status' => 'Active',
            'permissions' => [
                'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'view_products',
                'view_inventory', 'view_debts', 'record_customer_payment', 'manage_customer_debts',
                'view_reports', 'export_reports'
            ],
        ]);

        $rahama = User::create([
            'name' => 'Rahama',
            'username' => 'rahama',
            'email' => 'rahama@ninaplastics.com',
            'password' => Hash::make(env('SEED_CASH_PASSWORD', $defaultPassword)),
            'role' => 'sales_cashier',
            'vat_mode' => 'NON_VAT',
            'status' => 'Active',
            'permissions' => [
                'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'view_products',
                'view_inventory', 'view_debts', 'record_customer_payment', 'manage_customer_debts',
                'view_reports', 'export_reports'
            ],
        ]);

        $manager = User::firstOrCreate(
            ['username' => 'manager'],
            [
                'name' => 'Operations Manager',
                'email' => 'manager@ninaplastics.com',
                'password' => Hash::make(env('SEED_DEFAULT_PASSWORD', 'password123')),
                'role' => 'general_manager',
                'vat_mode' => 'ALL',
                'status' => 'Active',
                'permissions' => [
                    'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'manage_customers',
                    'view_production', 'record_production', 'view_inventory', 'adjust_inventory',
                    'view_products', 'manage_products', 'view_expenses', 'record_expenses',
                    'view_reports', 'export_reports', 'view_debts', 'record_customer_payment', 'manage_customer_debts'
                ],
            ]
        );

        // 2. Seed All Production Products (prices set to null for sales manager initial calibration)
        $this->call(ProductSeeder::class);
    }
}
