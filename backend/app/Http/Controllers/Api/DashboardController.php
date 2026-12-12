<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Transaction;
use App\Models\Product;
use App\Models\Customer;
use App\Models\CustomerPayment;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function stats(Request $request): JsonResponse
    {
        $channel = $request->attributes->get('channel', 'official');

        if ($channel === 'merged') {
            return response()->json($this->getMergedStats());
        }

        return response()->json($this->getChannelStats($channel));
    }

    private function getChannelStats(string $channel): array
    {
        $today = now()->toDateString();
        $thisMonth = now()->format('Y-m');

        // Sales Metrics
        $todaySales = DB::table('transactions')
            ->where('channel', $channel)
            ->where('status', 'COMPLETED')
            ->where('date', $today)
            ->sum('payable_amount');

        $monthSales = DB::table('transactions')
            ->where('channel', $channel)
            ->where('status', 'COMPLETED')
            ->where('date', 'like', "{$thisMonth}%")
            ->sum('payable_amount');

        $totalSales = DB::table('transactions')
            ->where('channel', $channel)
            ->where('status', 'COMPLETED')
            ->sum('payable_amount');

        $totalPaid = DB::table('transactions')
            ->where('channel', $channel)
            ->where('status', 'COMPLETED')
            ->sum(DB::raw('CASE WHEN amount_paid > change_due THEN amount_paid - change_due ELSE 0 END'));

        $directPayments = DB::table('customer_payments')
            ->where('channel', $channel)
            ->sum('amount');

        $totalUnitsInStock = DB::table('products')->where('is_active', true)->sum('official_stock');
        $lowStockCount = DB::table('products')
            ->where('is_active', true)
            ->whereRaw('official_stock <= reorder_level')
            ->count();

        $openingDebtField = ($channel === 'official') ? 'official_opening_debt' : 'cash_opening_debt';
        $salesDebtByCustomer = DB::table('transactions')
            ->where('channel', $channel)
            ->whereNotIn('status', ['CANCELLED', 'Cancelled', 'VOIDED'])
            ->whereNotNull('customer_id')
            ->select('customer_id')
            ->selectRaw('SUM(CASE WHEN payable_amount > amount_paid - change_due THEN payable_amount - amount_paid + change_due ELSE 0 END) as unpaid_amount')
            ->groupBy('customer_id')
            ->get()
            ->keyBy('customer_id');
        $paymentsByCustomer = DB::table('customer_payments')
            ->where('channel', $channel)
            ->select('customer_id')
            ->selectRaw('SUM(amount) as paid_amount')
            ->groupBy('customer_id')
            ->get()
            ->keyBy('customer_id');
        $netCustomerDebt = 0.0;
        foreach (DB::table('customers')->select('id', $openingDebtField)->get() as $customer) {
            $balance = (float) $customer->{$openingDebtField}
                + (float) ($salesDebtByCustomer[$customer->id]->unpaid_amount ?? 0)
                - (float) ($paymentsByCustomer[$customer->id]->paid_amount ?? 0);
            $netCustomerDebt += max(0, $balance);
        }

        // Top Selling Products
        $topProducts = DB::table('sale_items')
            ->join('transactions', 'sale_items.transaction_id', '=', 'transactions.id')
            ->where('transactions.channel', $channel)
            ->where('transactions.status', 'COMPLETED')
            ->select('sale_items.product_name', DB::raw('SUM(sale_items.quantity) as total_sold'), DB::raw('SUM(sale_items.subtotal) as total_revenue'))
            ->groupBy('sale_items.product_name')
            ->orderByDesc('total_sold')
            ->take(5)
            ->get();

        return [
            'channel' => $channel,
            'today_sales' => (float) $todaySales,
            'month_sales' => (float) $monthSales,
            'total_sales' => (float) $totalSales,
            'total_paid' => (float) ($totalPaid + $directPayments),
            'total_stock_units' => (float) $totalUnitsInStock,
            'low_stock_count' => $lowStockCount,
            'total_customer_debt' => (float) $netCustomerDebt,
            'top_products' => $topProducts,
        ];
    }

    private function getMergedStats(): array
    {
        $official = $this->getChannelStats('official');
        $cash = $this->getChannelStats('cash');

        $mergedTotalStock = DB::table('products')->where('is_active', true)->sum(DB::raw('official_stock + cash_stock'));
        $lowStockCount = DB::table('products')
            ->where('is_active', true)
            ->whereRaw("(official_stock + cash_stock) <= reorder_level")
            ->count();

        return [
            'channel' => 'merged',
            'official' => $official,
            'cash' => $cash,
            'merged' => [
                'today_sales' => $official['today_sales'] + $cash['today_sales'],
                'month_sales' => $official['month_sales'] + $cash['month_sales'],
                'total_sales' => $official['total_sales'] + $cash['total_sales'],
                'total_paid' => $official['total_paid'] + $cash['total_paid'],
                'total_stock_units' => (float) $mergedTotalStock,
                'low_stock_count' => $lowStockCount,
                'total_customer_debt' => $official['total_customer_debt'] + $cash['total_customer_debt'],
            ],
        ];
    }
}
