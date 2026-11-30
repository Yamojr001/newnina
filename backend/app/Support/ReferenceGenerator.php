<?php

namespace App\Support;

class ReferenceGenerator
{
    /**
     * Generate a collision-resistant unique reference string.
     * Combines timestamp and cryptographic random hex.
     */
    public static function generate(string $prefix, int $randomBytes = 3): string
    {
        $suffix = strtoupper(bin2hex(random_bytes($randomBytes)));
        return sprintf('%s-%s-%s', $prefix, date('Ymd'), $suffix);
    }

    public static function invoice(): string
    {
        return self::generate('INV');
    }

    public static function payment(): string
    {
        return self::generate('PAY');
    }

    public static function receipt(): string
    {
        return self::generate('RCP');
    }

    public static function batch(): string
    {
        return self::generate('PB');
    }

    public static function expense(): string
    {
        return self::generate('EXP');
    }

    public static function customerCode(): string
    {
        return sprintf('CUST-%s-%s', date('ym'), strtoupper(bin2hex(random_bytes(2))));
    }

    public static function openingBalance(): string
    {
        return self::generate('OB');
    }
}
