<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SyncQueue;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\Http\JsonResponse;

class SyncController extends Controller
{
    public function process(Request $request)
    {
        $request->validate([
            'mutations' => 'required|array|max:100',
            'mutations.*.client_mutation_id' => 'required|uuid',
            'mutations.*.entity_type' => 'required|string|in:transaction,customer_payment,production_batch,inventory_adjustment,customer,product,product_prices,add_debt,expense',
            'mutations.*.action' => 'required|string|in:create,update,delete',
            'mutations.*.payload' => 'required|array',
        ]);

        $results = [];
        $idMap = [];
        $user = $request->user();
        $channel = $request->attributes->get('channel', 'official');
        $makeRequest = function (array $payload) use ($user, $channel): Request {
            $internalRequest = new Request($payload);
            $internalRequest->setUserResolver(fn () => $user);
            $internalRequest->attributes->set('channel', $channel);
            return $internalRequest;
        };
        $resolveId = function ($id) use (&$idMap) {
            if (empty($id) || isset($idMap[$id])) {
                return $idMap[$id] ?? $id;
            }

            if (is_string($id) && preg_match('/^(cust|p)-/', $id)) {
                $parent = SyncQueue::where('status', 'PROCESSED')
                    ->whereJsonContains('payload->temp_id', $id)
                    ->first();
                $parentResult = $parent?->result;
                $resolvedId = is_array($parentResult) ? ($parentResult['id'] ?? null) : null;
                if ($resolvedId) {
                    $idMap[$id] = $resolvedId;
                    return $resolvedId;
                }
            }

            return $id;
        };

        foreach ($request->mutations as $mutation) {
            $mutationId = $mutation['client_mutation_id'];
            $entityType = $mutation['entity_type'];
            $action = $mutation['action'];
            $payload = $mutation['payload'];

            // Check if already processed (Idempotency Guard)
            $existing = SyncQueue::where('client_mutation_id', $mutationId)
                ->where('status', 'PROCESSED')
                ->first();
            if ($existing) {
                $existingPayload = $existing->payload ?? [];
                $existingResult = $existing->result ?? [];
                if (!empty($existingPayload['temp_id']) && !empty($existingResult['id'])) {
                    $idMap[$existingPayload['temp_id']] = $existingResult['id'];
                }
                $results[] = [
                    'client_mutation_id' => $mutationId,
                    'status' => 'ALREADY_PROCESSED',
                    'processed_at' => $existing->processed_at,
                    'result' => $existingResult,
                ];
                continue;
            }

            DB::beginTransaction();
            try {
                $response = null;
                $mutationResult = null;
                // Enforce RBAC permissions on direct controller invocations
                if ($entityType === 'transaction' && $action === 'create') {
                    if (!$user->hasPermission('process_sales')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to process sales.');
                    }
                    $payload['customer_id'] = $resolveId($payload['customer_id'] ?? null);
                    foreach ($payload['items'] ?? [] as &$item) {
                        $item['product_id'] = $resolveId($item['product_id'] ?? null);
                    }
                    unset($item);
                    $response = app(TransactionController::class)->processSale($makeRequest($payload));
                } elseif ($entityType === 'customer_payment' && $action === 'create') {
                    if (!$user->hasPermission('record_customer_payment')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to record customer payments.');
                    }
                    $payload['customer_id'] = $resolveId($payload['customer_id'] ?? null);
                    $response = app(CustomerController::class)->recordPayment($makeRequest($payload));
                } elseif ($entityType === 'production_batch' && $action === 'create') {
                    $payload['product_id'] = $resolveId($payload['product_id'] ?? null);
                    $response = app(ProductionController::class)->recordBatch($makeRequest($payload));
                    $batchData = $response instanceof JsonResponse ? $response->getData()->batch ?? null : null;
                    if ($batchData && isset($batchData->id)) {
                        $mutationResult = [
                            'id' => $batchData->id,
                            'batch_no' => $batchData->batch_no ?? null,
                            'temp_batch_id' => $payload['temp_batch_id'] ?? null,
                        ];
                    }
                } elseif ($entityType === 'inventory_adjustment' && $action === 'create') {
                    $payload['product_id'] = $resolveId($payload['product_id'] ?? null);
                    $response = app(InventoryController::class)->adjustStock($makeRequest($payload));
                } elseif ($entityType === 'product' && $action === 'create') {
                    if (!$user->hasPermission('manage_products')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to manage products.');
                    }
                    $payload['parent_product_id'] = $resolveId($payload['parent_product_id'] ?? null);
                    $response = app(ProductController::class)->store($makeRequest($payload));
                    $createdProduct = $response->getData();
                    if ($createdProduct && isset($createdProduct->id)) {
                        $mutationResult = ['id' => $createdProduct->id];
                        $idMap[$mutationId] = $createdProduct->id;
                        if (!empty($payload['temp_id'])) {
                            $idMap[$payload['temp_id']] = $createdProduct->id;
                        }
                    }
                } elseif ($entityType === 'product' && $action === 'update') {
                    if (isset($payload['data']['parent_product_id'])) {
                        $payload['data']['parent_product_id'] = $resolveId($payload['data']['parent_product_id']);
                    }
                    $productRequest = $makeRequest($payload['data'] ?? []);
                    $productRequest->attributes->set('channel', $payload['channel'] ?? $channel);
                    $response = app(ProductController::class)->update(
                        $productRequest,
                        $payload['id'] ?? ''
                    );
                } elseif ($entityType === 'product_prices' && $action === 'update') {
                    $response = app(ProductController::class)->bulkUpdatePrices(
                        $makeRequest($payload)
                    );
                } elseif ($entityType === 'product' && $action === 'delete') {
                    $response = app(ProductController::class)->destroy(
                        $makeRequest([]),
                        $payload['id'] ?? ''
                    );
                } elseif ($entityType === 'customer' && $action === 'create') {
                    if (!$user->hasPermission('manage_customers') && !$user->hasPermission('view_customers')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to manage customers.');
                    }
                    $response = app(CustomerController::class)->store($makeRequest($payload));
                    $createdCust = $response->getData();
                    if ($createdCust && isset($createdCust->id)) {
                        $mutationResult = ['id' => $createdCust->id];
                        $idMap[$mutationId] = $createdCust->id;
                        if (!empty($payload['temp_id'])) {
                            $idMap[$payload['temp_id']] = $createdCust->id;
                        }
                    }
                } elseif ($entityType === 'customer' && $action === 'update') {
                    $response = app(CustomerController::class)->update(
                        $makeRequest($payload['data'] ?? []),
                        $payload['id'] ?? ''
                    );
                } elseif ($entityType === 'customer' && $action === 'delete') {
                    $response = app(CustomerController::class)->destroy(
                        $makeRequest([]),
                        $payload['id'] ?? ''
                    );
                } elseif ($entityType === 'add_debt' && $action === 'create') {
                    if (!$user->hasPermission('manage_customer_debts') && !$user->hasPermission('manage_customers')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to manage customer debts.');
                    }
                    $payload['customer_id'] = $resolveId($payload['customer_id'] ?? null);
                    $response = app(CustomerController::class)->addDebt($makeRequest($payload));
                } elseif ($entityType === 'expense' && $action === 'create') {
                    if (!$user->hasPermission('record_expenses')) {
                        throw new \Illuminate\Auth\Access\AuthorizationException('Forbidden: Insufficient permissions to record expenses.');
                    }
                    $response = app(ExpenseController::class)->store($makeRequest($payload));
                } else {
                    throw new \InvalidArgumentException("Unsupported mutation entity type [{$entityType}] or action [{$action}].");
                }

                if ($response instanceof JsonResponse && $response->getStatusCode() >= 400) {
                    $responseData = $response->getData(true);
                    throw new \RuntimeException($responseData['message'] ?? 'The backend rejected this queued change.');
                }

                SyncQueue::create([
                    'client_mutation_id' => $mutationId,
                    'entity_type' => $entityType,
                    'action' => $action,
                    'payload' => $payload,
                    'result' => $mutationResult,
                    'status' => 'PROCESSED',
                    'processed_at' => now(),
                ]);

                DB::commit();

                $results[] = [
                    'client_mutation_id' => $mutationId,
                    'status' => 'PROCESSED',
                    'result' => $mutationResult,
                ];
            } catch (\Throwable $e) {
                DB::rollBack();

                $errorDetails = ($e instanceof ValidationException)
                    ? $e->errors()
                    : $e->getMessage();

                SyncQueue::updateOrCreate(['client_mutation_id' => $mutationId], [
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
