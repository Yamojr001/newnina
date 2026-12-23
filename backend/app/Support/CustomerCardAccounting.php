<?php

namespace App\Support;

/**
 * Authoritative Customer Card & Customer Ledger accounting helper.
 *
 * Supports per-invoice billing basis (`transactions.card_billing_basis`):
 * - `'total'` (default for all historical invoices):
 *     Uses `payable_amount` (TOTAL), preserving all past customer balances to the exact kobo.
 * - `'unit_total'` (used by all upcoming Official & Cash invoices):
 *     Uses `subtotal` (Unit Total — gross Qty × Unit Price before discount & VAT).
 *     Paid-on-spot invoices settle the full Unit Total (₦0.00 unpaid); credit/partial invoices
 *     debit Unit Total, credit actual spot deposit paid, and carry `Unit Total - spotPaid` as debt.
 */
class CustomerCardAccounting
{
    public const BASIS_TOTAL = 'total';
    public const BASIS_UNIT_TOTAL = 'unit_total';

    public static function normalizeBasis(?string $basis): string
    {
        return strtolower(trim((string) $basis)) === self::BASIS_UNIT_TOTAL
            ? self::BASIS_UNIT_TOTAL
            : self::BASIS_TOTAL;
    }

    public static function chargeAmount(float $subtotal, float $payable, ?string $basis = self::BASIS_TOTAL): float
    {
        if (self::normalizeBasis($basis) === self::BASIS_UNIT_TOTAL) {
            return round($subtotal > 0.004 ? $subtotal : $payable, 2);
        }

        return round($payable, 2);
    }

    public static function isSettledOnSpot(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null,
        ?string $basis = self::BASIS_TOTAL
    ): bool {
        $normBasis = self::normalizeBasis($basis);
        $charge = self::chargeAmount($subtotal, $payable, $normBasis);
        if ($charge <= 0.004) {
            return true;
        }

        $rawApplied = max(0.0, $amountPaid - $changeDue);

        if ($normBasis === self::BASIS_TOTAL) {
            return $rawApplied >= $charge - 0.004;
        }

        $statusUpper = strtoupper(trim((string) $settlementStatus));
        if (in_array($statusUpper, ['PAID', 'SETTLED'], true)) {
            return true;
        }

        return $rawApplied >= $charge - 0.004;
    }

    public static function spotPaidAmount(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null,
        ?string $basis = self::BASIS_TOTAL
    ): float {
        $normBasis = self::normalizeBasis($basis);
        $charge = self::chargeAmount($subtotal, $payable, $normBasis);
        $rawApplied = max(0.0, $amountPaid - $changeDue);

        if ($normBasis === self::BASIS_TOTAL) {
            return round(min($charge, $rawApplied), 2);
        }

        if (self::isSettledOnSpot($subtotal, $payable, $amountPaid, $changeDue, $settlementStatus, $normBasis)) {
            return $charge;
        }

        return round(min($charge, $rawApplied), 2);
    }

    public static function unpaidAmount(
        float $subtotal,
        float $payable,
        float $amountPaid,
        float $changeDue = 0.0,
        ?string $settlementStatus = null,
        ?string $basis = self::BASIS_TOTAL
    ): float {
        $normBasis = self::normalizeBasis($basis);
        $charge = self::chargeAmount($subtotal, $payable, $normBasis);
        $spotPaid = self::spotPaidAmount($subtotal, $payable, $amountPaid, $changeDue, $settlementStatus, $normBasis);
        $unpaid = round(max(0.0, $charge - $spotPaid), 2);
        return $unpaid < 0.005 ? 0.0 : $unpaid;
    }

    public static function chargeSql(string $prefix = ''): string
    {
        $p = $prefix !== '' ? "{$prefix}." : '';
        return "CASE WHEN {$p}card_billing_basis = 'unit_total' AND {$p}subtotal > 0.004 THEN {$p}subtotal ELSE {$p}payable_amount END";
    }

    public static function spotPaidSql(string $prefix = ''): string
    {
        $p = $prefix !== '' ? "{$prefix}." : '';
        $unitCharge = "CASE WHEN {$p}subtotal > 0.004 THEN {$p}subtotal ELSE {$p}payable_amount END";
        $rawApplied = "GREATEST(0, {$p}amount_paid - {$p}change_due)";

        return "CASE WHEN {$p}card_billing_basis = 'unit_total' THEN "
            . "(CASE WHEN UPPER(COALESCE({$p}settlement_status, '')) IN ('PAID', 'SETTLED') OR {$rawApplied} >= ({$unitCharge}) - 0.004 "
            . "THEN ({$unitCharge}) ELSE LEAST(({$unitCharge}), {$rawApplied}) END) "
            . "ELSE LEAST({$p}payable_amount, {$rawApplied}) END";
    }

    public static function unpaidSql(string $prefix = ''): string
    {
        $charge = self::chargeSql($prefix);
        $spotPaid = self::spotPaidSql($prefix);
        return "GREATEST(0, ({$charge}) - ({$spotPaid}))";
    }
}
