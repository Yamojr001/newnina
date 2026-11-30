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

            $seq->last_number += 1;
            $seq->save();

            return sprintf('%s%04d', $seq->prefix, $seq->last_number);
        });
    }
}
