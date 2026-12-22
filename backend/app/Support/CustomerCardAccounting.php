<?php

namespace App\Support;

/**
 * Authoritative Customer Card & Customer Ledger accounting helper.
 *
 * Customer Cards, Customer Ledgers, and Customer Debt Balances bill sales using
 * `transactions.subtotal` (Unit Total — gross before discount & VAT).
 *
 * - Paid-on-spot invoices (`PAID` / `SETTLED`) settle the full `subtotal` (₦0.00 unpaid),
 *   preventing historical paid invoices from creating artificial discount/VAT balances.
 * - Unpaid and partially paid credit invoices (`DEBT` / `PARTIAL` / `UNPAID`) debit
 *   `subtotal`, credit the actual spot deposit paid, and carry `subtotal - spotPaid` as debt.
 * - Tax invoice receipts still print the full Unit Total, Discount, Subtotal, VAT (7.5%), and Total.
 */
class CustomerCardAccounting
{
    public static function chargeAmount(float $subtotal, float $payable): float
    {
        return round($subtotal > 0.004 ? $subtotal : $payable, 2);
    }

    public static function isSettledOnSpot(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null
    ): bool {
        $charge = self::chargeAmount($subtotal, $payable);
        if ($charge <= 0.004) {
            return true;
        }

        $statusUpper = strtoupper(trim((string) $settlementStatus));
        if (in_array($statusUpper, ['PAID', 'SETTLED'], true)) {
            return true;
        }

        $rawApplied = max(0.0, $amountPaid - $changeDue);
        if ($rawApplied >= $charge - 0.004) {
            return true;
        }

        // Legacy rows without an explicit DEBT/PARTIAL/UNPAID status that were paid in full against payable_amount
        if (!in_array($statusUpper, ['DEBT', 'PARTIAL', 'UNPAID'], true)
            && $payable > 0.004
            && $amountPaid > 0.004
            && $rawApplied >= $payable - 0.02) {
            return true;
        }

        return false;
    }

    public static function spotPaidAmount(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null
    ): float {
        $charge = self::chargeAmount($subtotal, $payable);
        if (self::isSettledOnSpot($subtotal, $payable, $amountPaid, $changeDue, $settlementStatus)) {
            return $charge;
        }

        $rawApplied = max(0.0, $amountPaid - $changeDue);
        return round(min($charge, $rawApplied), 2);
    }

    public static function unpaidAmount(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null
    ): float {
        $charge = self::chargeAmount($subtotal, $payable);
        $spotPaid = self::spotPaidAmount($subtotal, $payable, $amountPaid, $changeDue, $settlementStatus);
        $unpaid = round(max(0.0, $charge - $spotPaid), 2);
        return $unpaid < 0.005 ? 0.0 : $unpaid;
    }

    public static function chargeSql(string $prefix = ''): string
    {
        $p = $prefix !== '' ? "{$prefix}." : '';
        return "CASE WHEN {$p}subtotal > 0.004 THEN {$p}subtotal ELSE {$p}payable_amount END";
    }

    public static function isSettledSql(string $prefix = ''): string
    {
        $p = $prefix !== '' ? "{$prefix}." : '';
        $charge = self::chargeSql($prefix);
        return "(UPPER(COALESCE({$p}settlement_status, '')) IN ('PAID', 'SETTLED') OR GREATEST(0, {$p}amount_paid - {$p}change_due) >= ({$charge}) - 0.004 OR (UPPER(COALESCE({$p}settlement_status, '')) NOT IN ('DEBT', 'PARTIAL', 'UNPAID') AND {$p}payable_amount > 0.004 AND {$p}amount_paid > 0.004 AND GREATEST(0, {$p}amount_paid - {$p}change_due) >= {$p}payable_amount - 0.02))";
    }

    public static function spotPaidSql(string $prefix = ''): string
    {
        $p = $prefix !== '' ? "{$prefix}." : '';
        $charge = self::chargeSql($prefix);
        $settled = self::isSettledSql($prefix);
        return "CASE WHEN {$settled} THEN ({$charge}) ELSE LEAST(({$charge}), GREATEST(0, {$p}amount_paid - {$p}change_due)) END";
    }

    public static function unpaidSql(string $prefix = ''): string
    {
        $charge = self::chargeSql($prefix);
        $spotPaid = self::spotPaidSql($prefix);
        return "GREATEST(0, ({$charge}) - ({$spotPaid}))";
    }
}
