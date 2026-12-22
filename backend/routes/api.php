<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\InventoryController;
use App\Http\Controllers\Api\ProductionController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\DatabaseBackupController;
use App\Http\Controllers\Api\SyncController;
use App\Http\Controllers\Api\SystemSettingsController;

// Health check
Route::get('/health', fn() => response()->json([
    'status' => 'ok',
    'app' => 'New Nina ERP (Dual-System Engine)',
    'time' => now()->toIso8601String(),
]));

// Public Auth routes
Route::post('/login', [AuthController::class, 'login'])
    ->middleware('throttle:10,1')
    ->name('login');

// Protected Routes (Sanctum)
Route::middleware(['auth:sanctum'])->group(function () {
    // Auth & Profile
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/user/change-password', [AuthController::class, 'changePassword']);

    // Settings & Balance Locks
    Route::get('/settings', [SystemSettingsController::class, 'getSettings']);
    Route::post('/settings/toggle-lock', [SystemSettingsController::class, 'toggleLock']);
    Route::put('/settings', [SystemSettingsController::class, 'updateSettings']);

    // Customer Balance Alteration & Absolute Balance Override (strictly channel-scoped)
    Route::post('/customers/{id}/alter-balance', [CustomerController::class, 'alterBalance'])
        ->middleware('channel');
    Route::post('/customers/{id}/absolute-balance', [CustomerController::class, 'setAbsoluteBalance'])
        ->middleware('channel');

    // Channel-Scoped Route Group
    // Applies channel scope based on URL prefix (/api/official/*, /api/cash/*, /api/merged/*)
    // or through the 'X-System-Scope' header on root endpoints.
    $channelRoutes = function () {
        // Dashboard Stats
        Route::get('/dashboard/stats', [DashboardController::class, 'stats']);

        // Products & Master Catalog
        Route::get('/products', [ProductController::class, 'index']);
        Route::get('/products/{id}', [ProductController::class, 'show']);
        Route::post('/products', [ProductController::class, 'store'])
            ->middleware('permission:manage_products');
        Route::put('/products/{id}/cover', [ProductController::class, 'updateCoverSettings']);
        Route::put('/products/{id}', [ProductController::class, 'update']);
        Route::patch('/products/{id}', [ProductController::class, 'update']);
        Route::post('/products/bulk-prices', [ProductController::class, 'bulkUpdatePrices']);
        Route::post('/products/merge', [ProductController::class, 'mergeDuplicates']);
        Route::delete('/products/{id}', [ProductController::class, 'destroy'])
            ->middleware('role:admin|general_manager');

        // Inventory & Stocks
        Route::get('/inventory', [InventoryController::class, 'index']);
        Route::get('/inventory/records', [InventoryController::class, 'records']);
        Route::post('/inventory/adjust', [InventoryController::class, 'adjustStock']);

        // Production Batches
        Route::get('/production', [ProductionController::class, 'index']);
        Route::post('/production', [ProductionController::class, 'recordBatch']);
        Route::delete('/production/{id}', [ProductionController::class, 'destroy'])
            ->middleware('role:admin|general_manager');

        // Customers & Ledgers
        Route::get('/customers', [CustomerController::class, 'index']);
        Route::post('/customers/merge', [CustomerController::class, 'mergeDuplicates']);
        Route::get('/customers/{id}', [CustomerController::class, 'show']);
        Route::post('/customers', [CustomerController::class, 'store']);
        Route::put('/customers/{id}', [CustomerController::class, 'update']);
        Route::delete('/customers/{id}', [CustomerController::class, 'destroy'])
            ->middleware('role:admin');

        Route::get('/customers/{id}/ledger', [CustomerController::class, 'ledger']);
        Route::get('/ledger-entries', [CustomerController::class, 'allLedgerEntries']);
        Route::put('/ledger-entries/{id}', [CustomerController::class, 'updateLedgerEntry']);
        Route::delete('/ledger-entries/{id}', [CustomerController::class, 'deleteLedgerEntry']);
        Route::get('/customer-payments', [CustomerController::class, 'allCustomerPayments']);
        Route::put('/customer-payments/{id}', [CustomerController::class, 'updatePayment']);
        Route::delete('/customer-payments/{id}', [CustomerController::class, 'deletePayment']);
        Route::post('/customers/payment', [CustomerController::class, 'recordPayment']);
        Route::post('/customers/add-debt', [CustomerController::class, 'addDebt']);

        // Transactions & POS
        Route::get('/all-transactions', [TransactionController::class, 'allTransactions']);
        Route::get('/transactions', [TransactionController::class, 'index']);
        Route::get('/transactions/{id}', [TransactionController::class, 'show']);
        Route::post('/transactions', [TransactionController::class, 'processSale']);
        Route::put('/transactions/{id}', [TransactionController::class, 'update']);
        Route::delete('/transactions/{id}', [TransactionController::class, 'destroy']);

        // Expenses
        Route::get('/expenses', [ExpenseController::class, 'index']);
        Route::post('/expenses', [ExpenseController::class, 'store']);
        Route::delete('/expenses/{id}', [ExpenseController::class, 'destroy']);
    };

    // 1. Explicit Prefix Groups:
    Route::prefix('official')->middleware('channel:official')->group($channelRoutes);
    Route::prefix('cash')->middleware('channel:cash')->group($channelRoutes);
    Route::prefix('merged')->middleware('channel:merged')->group($channelRoutes);

    // 2. Default Dynamic Scoped Group (reads X-System-Scope header):
    Route::middleware('channel')->group($channelRoutes);

    Route::post('/sync/process', [SyncController::class, 'process'])
        ->middleware('channel');

    Route::prefix('merged')->middleware('channel:merged')->group(function () {
        Route::post('/production/transfer', [ProductionController::class, 'transfer'])
            ->middleware('role:admin|general_manager');
    });

    // Administration & System Management
    Route::get('/audit-logs', [AuditLogController::class, 'index'])
        ->middleware('role:admin');
    Route::post('/audit-logs', [AuditLogController::class, 'store']);

    Route::get('/users', [UserController::class, 'index'])
        ->middleware('role:admin');
    Route::post('/users', [UserController::class, 'store'])
        ->middleware('role:admin');
    Route::put('/users/{id}', [UserController::class, 'update'])
        ->middleware('role:admin');
    Route::post('/users/{id}/reset-password', [UserController::class, 'resetPassword'])
        ->middleware('role:admin');
    Route::delete('/users/{id}', [UserController::class, 'destroy'])
        ->middleware('role:admin');

    // Database Backup Management
    Route::get('/database-backups', [DatabaseBackupController::class, 'index'])
        ->middleware('role:admin');
    Route::post('/database-backups', [DatabaseBackupController::class, 'store'])
        ->middleware('role:admin');
    Route::get('/database-backups/{id}/download', [DatabaseBackupController::class, 'download'])
        ->middleware('role:admin');
    Route::delete('/database-backups/{id}', [DatabaseBackupController::class, 'destroy'])
        ->middleware('role:admin');

    // Backup dashboard endpoints used by the current frontend
    Route::get('/backups', [DatabaseBackupController::class, 'index'])
        ->middleware('role:admin');
    Route::post('/backups/run', [DatabaseBackupController::class, 'store'])
        ->middleware('role:admin');
    Route::post('/backups/test-external', [DatabaseBackupController::class, 'testExternalDrive'])
        ->middleware('role:admin');
    Route::get('/backups/connected-drives', [DatabaseBackupController::class, 'connectedDrives'])
        ->middleware('role:admin');
    Route::get('/backups/browse-directories', [DatabaseBackupController::class, 'browseDirectories'])
        ->middleware('role:admin');
    Route::post('/backups/config', [DatabaseBackupController::class, 'updateConfig'])
        ->middleware('role:admin');
    Route::post('/backups/upload-restore', [DatabaseBackupController::class, 'uploadRestore'])
        ->middleware('role:admin');
    Route::post('/backups/{id}/restore', [DatabaseBackupController::class, 'restore'])
        ->middleware('role:admin');
    Route::get('/backups/{id}/download', [DatabaseBackupController::class, 'download'])
        ->middleware('role:admin');
    Route::delete('/backups/{id}', [DatabaseBackupController::class, 'destroy'])
        ->middleware('role:admin');
});
