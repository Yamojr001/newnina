<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class ChannelSequence extends Model
{
    use HasFactory;

    protected $fillable = [
        'channel',
        'prefix',
        'last_number',
    ];

    /**
     * Atomically increment and return the next formatted invoice/receipt number.
     * e.g. INV-0001 for official, CSH-0001 for cash.
     */
    public static function nextReceiptNumber(string $channel): string
    {
        return DB::transaction(function () use ($channel) {
            $defaultPrefix = ($channel === 'official') ? 'INV-' : 'CSH-';

            $seq = self::lockForUpdate()->firstOrCreate(
                ['channel' => $channel],
                ['prefix' => $defaultPrefix, 'last_number' => 0]
            );

            $lastNumber = (int) $seq->last_number;
            $latestIssuedNumber = self::latestIssuedNumber($channel);
            if (self::isCalendarDateNumber((string) $lastNumber) || $lastNumber < $latestIssuedNumber) {
                $lastNumber = $latestIssuedNumber;
            }

            $seq->last_number = $lastNumber + 1;
            $seq->save();

            return sprintf('%s%04d', $seq->prefix, $seq->last_number);
        });
    }

    public static function nextNumber(string $channel): int
    {
        $prefix = ($channel === 'official') ? 'INV-' : 'CSH-';
        $sequence = self::firstOrCreate(
            ['channel' => $channel],
            ['prefix' => $prefix, 'last_number' => 0]
        );
        $lastNumber = (int) $sequence->last_number;
        $latestIssuedNumber = self::latestIssuedNumber($channel);

        if (self::isCalendarDateNumber((string) $lastNumber) || $lastNumber < $latestIssuedNumber) {
            $lastNumber = $latestIssuedNumber;
        }

        return $lastNumber + 1;
    }

    public static function setNextNumber(string $channel, int $nextNumber): void
    {
        DB::transaction(function () use ($channel, $nextNumber) {
            $prefix = ($channel === 'official') ? 'INV-' : 'CSH-';
            $sequence = self::lockForUpdate()->firstOrCreate(
                ['channel' => $channel],
                ['prefix' => $prefix, 'last_number' => 0]
            );
            $latestIssuedNumber = self::latestIssuedNumber($channel);

            if ($nextNumber <= $latestIssuedNumber) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    "{$channel}_invoice_next_number" => "The next invoice number must be greater than the latest existing {$prefix} invoice ({$latestIssuedNumber}).",
                ]);
            }

            $sequence->last_number = $nextNumber - 1;
            $sequence->save();
        });
    }

    public static function serialNumberFromReceipt(string $receiptNo, string $channel): ?int
    {
        $prefix = ($channel === 'official') ? 'INV-' : 'CSH-';
        if (!preg_match('/^' . preg_quote($prefix, '/') . '(\d+)$/i', trim($receiptNo), $matches)) {
            return null;
        }

        if (self::isCalendarDateNumber($matches[1])) {
            return null;
        }

        return (int) $matches[1];
    }

    private static function latestIssuedNumber(string $channel): int
    {
        return Transaction::where('channel', $channel)
            ->pluck('receipt_no')
            ->map(fn ($receiptNo) => self::serialNumberFromReceipt((string) $receiptNo, $channel))
            ->filter(fn ($number) => $number !== null)
            ->max() ?? 0;
    }

    private static function isCalendarDateNumber(string $number): bool
    {
        if (!preg_match('/^\d{8}$/', $number)) {
            return false;
        }

        $year = (int) substr($number, 0, 4);
        $month = (int) substr($number, 4, 2);
        $day = (int) substr($number, 6, 2);

        return $year >= 1900 && $year <= 2099 && checkdate($month, $day, $year);
    }
}
