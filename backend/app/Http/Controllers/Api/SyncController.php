<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SyncQueue;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SyncController extends Controller
{
    public function process(Request $request)
    {
        $request->validate([
            'mutations' => 'required|array|max:100',
            'mutations.*.client_mutation_id' => 'required|uuid',
            'mutations.*.entity_type' => 'required|string|in:transaction,customer_payment,production_batch,inventory_adjustment,customer,add_debt,expense',
            'mutations.*.action' => 'required|string|in:create',
            'mutations.*.payload' => 'required|array',
        ]);

        $results = [];
        $idMap = [];
        $user = $request->user();

        foreach ($request->mutations as $mutation) {
            $mutationId = $mutation['client_mutation_id'];
            $entityType = $mutation['entity_type'];
            $action = $mutation['action'];
            $payload = $mutation['payload'];

            // Check if already processed (Idempotency Guard)
            $existing = SyncQueue::where('client_mutation_id', $mutationId)->first();
            if ($existing) {
                $results[] = [
                    'client_mutation_id' => $mutationId,
                    'status' => 'ALREADY_PROCESSED',
                    'processed_at' => $existing->processed_at,
                ];
                continue;
            }

            DB::beginTransaction();
            try {
                // Enforce RBAC permissions on direct controller invocations
                if ($entityType === 'transaction' && $action === 'create') {
                    if (!$user->hasPermission('process_sales')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to process sales.');
                    }
                    if (!empty($payload['customer_id']) && isset($idMap[$payload['customer_id']])) {
                        $payload['customer_id'] = $idMap[$payload['customer_id']];
                    }
                    $txReq = new Request($payload);
                    $txReq->setUserResolver(fn () => $user);
                    app(TransactionController::class)->processSale($txReq);
                } elseif ($entityType === 'customer_payment' && $action === 'create') {
                    if (!$user->hasPermission('record_customer_payment')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to record customer payments.');
                    }
                    if (!empty($payload['customer_id']) && isset($idMap[$payload['customer_id']])) {
                        $payload['customer_id'] = $idMap[$payload['customer_id']];
                    }
                    $payReq = new Request($payload);
                    $payReq->setUserResolver(fn () => $user);
                    app(CustomerController::class)->recordPayment($payReq);
                } elseif ($entityType === 'production_batch' && $action === 'create') {
                    if (!$user->hasPermission('record_production')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to record production batches.');
                    }
                    $pbReq = new Request($payload);
                    $pbReq->setUserResolver(fn () => $user);
                    app(ProductionController::class)->recordBatch($pbReq);
                } elseif ($entityType === 'inventory_adjustment' && $action === 'create') {
                    if (!$user->hasPermission('adjust_inventory')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to adjust inventory.');
                    }
                    $invReq = new Request($payload);
                    $invReq->setUserResolver(fn () => $user);
                    app(InventoryController::class)->adjustStock($invReq);
                } elseif ($entityType === 'customer' && $action === 'create') {
                    if (!$user->hasPermission('manage_customers')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to manage customers.');
                    }
                    $custReq = new Request($payload);
                    $custReq->setUserResolver(fn () => $user);
                    $custRes = app(CustomerController::class)->store($custReq);
                    $createdCust = $custRes->getData();
                    if ($createdCust && isset($createdCust->id)) {
                        $idMap[$mutationId] = $createdCust->id;
                        if (!empty($payload['temp_id'])) {
                            $idMap[$payload['temp_id']] = $createdCust->id;
                        }
                    }
                } elseif ($entityType === 'add_debt' && $action === 'create') {
                    if (!$user->hasPermission('manage_customer_debts')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to manage customer debts.');
                    }
                    if (!empty($payload['customer_id']) && isset($idMap[$payload['customer_id']])) {
                        $payload['customer_id'] = $idMap[$payload['customer_id']];
                    }
                    $debtReq = new Request($payload);
                    $debtReq->setUserResolver(fn () => $user);
                    app(CustomerController::class)->addDebt($debtReq);
                } elseif ($entityType === 'expense' && $action === 'create') {
                    if (!$user->hasPermission('record_expenses')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to record expenses.');
                    }
                    $expReq = new Request($payload);
                    $expReq->setUserResolver(fn () => $user);
                    app(ExpenseController::class)->store($expReq);
                } else {
                    throw new \InvalidArgumentException("Unsupported mutation entity type [{$entityType}] or action [{$action}].");
                }

                SyncQueue::create([
                    'client_mutation_id' => $mutationId,
                    'entity_type' => $entityType,
                    'action' => $action,
                    'payload' => $payload,
                    'status' => 'PROCESSED',
                    'processed_at' => now(),
                ]);

                DB::commit();

                $results[] = [
                    'client_mutation_id' => $mutationId,
                    'status' => 'PROCESSED',
                ];
            } catch (\Throwable $e) {
                DB::rollBack();

                $errorDetails = ($e instanceof ValidationException)
                    ? $e->errors()
                    : $e->getMessage();

                SyncQueue::create([
                    'client_mutation_id' => $mutationId,
                    'entity_type' => $entityType,
                    'action' => $action,
                    'payload' => $payload,
                    'status' => 'FAILED',
                    'processed_at' => now(),
                ]);

                $results[] = [
                    'client_mutation_id' => $mutationId,
                    'status' => 'FAILED',
                    'error' => $errorDetails,
                ];
            }
        }

        return response()->json([
            'message' => 'Sync batch processed',
            'results' => $results,
        ]);
    }
}
