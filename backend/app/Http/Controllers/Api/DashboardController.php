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
            ->sum('amount_paid');

        $directPayments = DB::table('customer_payments')
            ->where('channel', $channel)
            ->sum('amount');

        $stockField = ($channel === 'official') ? 'official_stock' : 'cash_stock';
        $totalUnitsInStock = DB::table('products')->where('is_active', true)->sum($stockField);
        $lowStockCount = DB::table('products')
            ->where('is_active', true)
            ->whereRaw("{$stockField} <= reorder_level")
            ->count();

        // Customer Debt
        $openingDebtField = ($channel === 'official') ? 'official_opening_debt' : 'cash_opening_debt';
        $totalOpeningDebt = DB::table('customers')->sum($openingDebtField);
        $unpaidSales = max(0, $totalSales - $totalPaid);
        $netCustomerDebt = max(0, $totalOpeningDebt + $unpaidSales - $directPayments);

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
