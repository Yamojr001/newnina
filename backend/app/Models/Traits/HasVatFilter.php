<?php

namespace App\Models\Traits;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

trait HasVatFilter
{
    /**
     * Scope a query to only include records matching the user's VAT separation mode.
     */
    public function scopeForUserVatMode(Builder $query, ?User $user): Builder
    {
        if (!$user || $user->vat_mode === 'ALL') {
            return $query;
        }

        $tableName = $this->getTable();
        $isTransaction = ($tableName === 'transactions');

        if ($user->vat_mode === 'VAT') {
            // Manager managing VAT (Bank Transfer / Any Bank)
            // MUST ONLY see transactions that are Bank/Transfer (both paid and debt)
            return $query->where(function (Builder $q) use ($isTransaction) {
                $q->where('vat_mode', 'VAT')
                  ->orWhere('payment_method', 'BANK')
                  ->orWhere('payment_method', 'CHEQUE');

                if ($isTransaction) {
                    $q->orWhere('payment_channel', 'BANK')
                      ->orWhere('vat_amount', '>', 0);
                } else {
                    $q->orWhere('is_vat', true);
                }
            })->where(function (Builder $exclude) use ($isTransaction) {
                // Strictly exclude pure Cash records
                if ($isTransaction) {
                    $exclude->where(function ($sub) {
                        $sub->where('payment_channel', '!=', 'CASH')
                            ->orWhereNull('payment_channel');
                    });
                }
                $exclude->where(function ($sub) {
                    $sub->where('payment_method', '!=', 'CASH')
                        ->orWhereNull('payment_method');
                });
            });
        }

        if ($user->vat_mode === 'NON_VAT') {
            // Manager managing Cash / Non-VAT
            // MUST ONLY see transactions that are Cash (both paid and debt)
            return $query->where(function (Builder $q) use ($isTransaction) {
                $q->where('vat_mode', 'NON_VAT')
                  ->orWhere('payment_method', 'CASH');

                if ($isTransaction) {
                    $q->orWhere('payment_channel', 'CASH');
                }
            })->where(function (Builder $exclude) use ($isTransaction) {
                // Strictly exclude pure Bank / VAT records
                if ($isTransaction) {
                    $exclude->where(function ($sub) {
                        $sub->where('payment_channel', '!=', 'BANK')
                            ->orWhereNull('payment_channel');
                    })->where('vat_amount', '=', 0);
                }
                $exclude->where(function ($sub) {
                    $sub->whereNotIn('payment_method', ['BANK', 'CHEQUE'])
                        ->orWhereNull('payment_method');
                })->where(function ($sub) {
                    $sub->where('vat_mode', '!=', 'VAT')
                        ->orWhereNull('vat_mode');
                })->where('is_vat', false);
            });
        }

        return $query;
    }
}
