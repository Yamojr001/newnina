import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { appliedSalePayment } from '../../utils/saleAccounting';
import { 
  Cart, 
  Industry, 
  Box, 
  CreditCard, 
  WarningTriangle, 
  Eye, 
  Page, 
  Download,
  Plus,
  Calendar,
  Filter,
  Bank,
  Coins,
  Network
} from 'iconoir-react';

export type DashboardDatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR' | 'CUSTOM';

export const DashboardView: React.FC = () => {
  const { 
    sales, 
    productionBatches, 
    inventory, 
    expenses,
    alerts, 
    setActiveTab, 
    openReceipt, 
    dismissAlert, 
    currentUser,
    customers,
    getCustomerDebtBalance,
    customerPayments,
    systemScope
  } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';

  // Date Range Presets State (Default: TODAY)
  const [datePreset, setDatePreset] = useState<DashboardDatePreset>('TODAY');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Period Date Calculation
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const yesterdayStr = new Date(now.getTime() - 86400000).toISOString().split('T')[0];
  const dayOfWeek = now.getDay();
  const diffToMonday = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
  const weekStartStr = new Date(now.getTime() + diffToMonday * 86400000).toISOString().split('T')[0];
  const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const yearStartStr = `${now.getFullYear()}-01-01`;

  const { startDate, endDate } = useMemo(() => {
    switch (datePreset) {
      case 'TODAY':
        return { startDate: todayStr, endDate: todayStr };
      case 'YESTERDAY':
        return { startDate: yesterdayStr, endDate: yesterdayStr };
      case 'THIS_WEEK':
        return { startDate: weekStartStr, endDate: todayStr };
      case 'THIS_MONTH':
        return { startDate: monthStartStr, endDate: todayStr };
      case 'THIS_YEAR':
        return { startDate: yearStartStr, endDate: todayStr };
      case 'CUSTOM':
      default:
        return {
          startDate: customStartDate || todayStr,
          endDate: customEndDate || todayStr
        };
    }
  }, [datePreset, todayStr, yesterdayStr, weekStartStr, monthStartStr, yearStartStr, customStartDate, customEndDate]);

  const normalizeDate = (d?: string) => {
    if (!d) return '';
    if (d.includes('/')) {
      const parts = d.split('/');
      if (parts.length === 3) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    return d.slice(0, 10);
  };

  // Channel Scoped Sales
  const userFilteredSales = useMemo(() => {
    return sales.filter(s => {
      if (s.isDeleted || (s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      if (isOfficial) {
        return s.channel === 'OFFICIAL' || s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat;
      }
      if (isCash) {
        return (s.channel === 'CASH' || s.paymentChannel === 'CASH' || s.paymentMethod === 'CASH' || s.vatMode === 'NON_VAT') &&
               s.paymentChannel !== 'BANK' && s.paymentMethod !== 'BANK' && !s.isVat;
      }
      return true;
    });
  }, [sales, isOfficial, isCash]);

  // Sales strictly within the selected Date Range
  const rangeSales = useMemo(() => {
    return userFilteredSales.filter(s => {
      if (s.isDeleted || (s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      const d = normalizeDate(s.date);
      if (d && (d < startDate || d > endDate)) return false;
      return true;
    });
  }, [userFilteredSales, startDate, endDate]);

  // 1. Total Sales Made in Period
  const totalSalesInRange = useMemo(() => {
    return rangeSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0);
  }, [rangeSales]);

  // 2. Total Money Paid in Period (Spot sales paid in period + Debt collections collected in period)
  const totalMoneyPaidInRange = useMemo(() => {
    const spotPaid = rangeSales.reduce((acc, s) => acc + appliedSalePayment(s.amountPaid, s.changeDue), 0);

    const debtCollections = (customerPayments || []).filter(p => {
      if (p.isDeleted) return false;
      const d = normalizeDate(p.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isOfficial) return p.channel === 'OFFICIAL' || p.isVat || p.vatMode === 'VAT' || p.paymentMethod === 'BANK';
      if (isCash) return p.channel === 'CASH' || ((!p.isVat && p.vatMode !== 'VAT' && p.paymentMethod !== 'BANK') || p.paymentMethod === 'CASH');
      return true;
    }).reduce((acc, p) => acc + (p.amount || 0), 0);

    return spotPaid + debtCollections;
  }, [rangeSales, customerPayments, isOfficial, isCash, startDate, endDate]);

  // 3. Debt Owed (Strictly scoped customer ledger balance)
  const totalDebtOwed = useMemo(() => {
    const targetMode = isOfficial ? 'VAT' : (isCash ? 'NON_VAT' : 'ALL');
    return customers.reduce((sum, c) => {
      const b = getCustomerDebtBalance(c.id, targetMode);
      return sum + Math.max(0, b);
    }, 0);
  }, [customers, getCustomerDebtBalance, isOfficial, isCash]);

  // Factory Production Batches in Period
  const prodKgInRange = useMemo(() => {
    return productionBatches.filter(b => {
      if (b.isDeleted || (b.status as string) === 'CANCELLED') return false;
      if (isOfficial && (b.channel as string) === 'CASH') return false;
      if (isCash && ((b.channel as string) === 'OFFICIAL' || !b.channel)) return false;
      const d = normalizeDate(b.date);
      return !d || (d >= startDate && d <= endDate);
    }).reduce((acc, b) => acc + (b.quantityKg || 0), 0);
  }, [productionBatches, isOfficial, isCash, startDate, endDate]);

  const expensesInRange = useMemo(() => {
    return (expenses || []).filter(e => {
      if (e.isDeleted) return false;
      if (isOfficial && (e.channel as string) === 'CASH') return false;
      if (isCash && ((e.channel as string) === 'OFFICIAL' || !e.channel)) return false;
      const d = normalizeDate(e.date);
      return !d || (d >= startDate && d <= endDate);
    }).reduce((acc, e) => acc + (e.amount || 0), 0);
  }, [expenses, isOfficial, isCash, startDate, endDate]);

  const netBalanceInRange = totalMoneyPaidInRange - expensesInRange;

  const lowStockItems = inventory.filter(i => i.available <= i.minStock);
  const totalInventoryUnits = inventory.reduce((acc, i) => acc + i.available, 0);

  // Period label for display
  const getPeriodLabel = () => {
    switch (datePreset) {
      case 'TODAY': return `Today (${startDate})`;
      case 'YESTERDAY': return `Yesterday (${startDate})`;
      case 'THIS_WEEK': return `This Week (${startDate} to ${endDate})`;
      case 'THIS_MONTH': return `This Month (${startDate} to ${endDate})`;
      case 'THIS_YEAR': return `This Year (${startDate} to ${endDate})`;
      case 'CUSTOM': return `Custom Range (${startDate} to ${endDate})`;
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-3 border-b border-slate-200 gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Operations Dashboard</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">Real-time overview of manufacturing output, sales channels, and stock positions</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('sales')}
            className="px-3 py-1.5 bg-[#091426] hover:bg-slate-800 text-white text-xs font-semibold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Sale POS</span>
          </button>
          <button
            onClick={() => setActiveTab('production')}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded border border-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Batch</span>
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded border border-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Reports</span>
          </button>
        </div>
      </div>

      {/* Summary Period Range Filter Strip (Available to Sales Manager, GM, Admin) */}
      <div className="bg-white border border-[#c5c6cd] p-3 rounded-md shadow-2xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Summary Period:
            </span>
            <span className="text-xs font-mono font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              {getPeriodLabel()}
            </span>
          </div>

          {/* Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1">
            {(['TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'THIS_YEAR', 'CUSTOM'] as DashboardDatePreset[]).map((preset) => (
              <button
                key={preset}
                onClick={() => setDatePreset(preset)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  datePreset === preset
                    ? 'bg-[#091426] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                {preset === 'TODAY' && 'Today'}
                {preset === 'YESTERDAY' && 'Yesterday'}
                {preset === 'THIS_WEEK' && 'This Week'}
                {preset === 'THIS_MONTH' && 'This Month'}
                {preset === 'THIS_YEAR' && 'This Year'}
                {preset === 'CUSTOM' && 'Custom Range'}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {datePreset === 'CUSTOM' && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">From Date:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="border border-slate-300 rounded px-2 py-1 text-xs font-mono text-slate-800 bg-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">To Date:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="border border-slate-300 rounded px-2 py-1 text-xs font-mono text-slate-800 bg-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* Core Scoped Operations Metrics (Full Suite for Official, Cash, and Merged) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Total Sales Made */}
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded-md shadow-2xs">
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
            {isOfficial ? 'Total Invoiced Sales' : isCash ? 'Total Sales' : 'Total Sales Made'}
          </span>
          <span className="text-lg font-bold text-slate-900 font-mono block mt-1">
            ₦{totalSalesInRange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            {rangeSales.length} {isOfficial ? 'invoices' : isCash ? 'receipts' : 'invoices in period'}
          </span>
        </div>

        {/* Total Money Paid */}
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded-md shadow-2xs">
          <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
            Total Collections
          </span>
          <span className="text-lg font-bold text-emerald-800 font-mono block mt-1">
            ₦{totalMoneyPaidInRange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-emerald-600 mt-0.5 block">
            Spot collections + recoveries
          </span>
        </div>

        {/* Debt Owed */}
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded-md shadow-2xs">
          <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block">
            Outstanding Balance
          </span>
          <span className="text-lg font-bold text-rose-800 font-mono block mt-1">
            ₦{totalDebtOwed.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-rose-600 mt-0.5 block">
            {isMerged ? 'Consolidated ledgers' : 'Customer ledgers'}
          </span>
        </div>

        {/* Factory Production */}
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded-md shadow-2xs">
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
            <span>Production Output</span>
          </span>
          <span className="text-lg font-bold text-slate-900 font-mono block mt-1">
            {prodKgInRange.toLocaleString()} <span className="text-xs font-normal text-slate-500">pcs</span>
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            Batches logged in period
          </span>
        </div>

        {/* Operating Expenses */}
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded-md shadow-2xs">
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
            Operating Expenses
          </span>
          <span className="text-lg font-bold text-slate-800 font-mono block mt-1">
            ₦{expensesInRange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            Operational expense vouchers
          </span>
        </div>

        {/* Net Balance */}
        <div className="bg-[#091426] border border-slate-900 p-3.5 rounded-md text-white shadow-2xs">
          <span className="text-[11px] font-bold text-sky-300 uppercase tracking-wider block">Net Balance</span>
          <span className="text-lg font-bold text-white font-mono block mt-1">
            ₦{netBalanceInRange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
          <span className="text-[10px] text-slate-300 mt-0.5 block">
            Paid collections - Expenses
          </span>
        </div>
      </div>

      {/* Main Grid: Recent Sales & Production / Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Recent Transactions Feed (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#c5c6cd] rounded-md shadow-2xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Recent Sales Transactions
              </h2>
              <p className="text-[11px] text-slate-500">Live feed of transactions recorded via POS terminal</p>
            </div>
            <button
              onClick={() => setActiveTab('sales')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors"
            >
              Open POS →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Receipt #</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3 text-right">Amount (₦)</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {userFilteredSales.slice(0, 8).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-3 font-mono font-bold text-slate-900">{s.receiptNo || s.id}</td>
                    <td className="py-2 px-3 truncate max-w-[140px] font-medium">{s.customerName}</td>
                    <td className="py-2 px-3 font-mono text-right font-bold text-slate-900">
                      {s.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        onClick={() => openReceipt(s)}
                        className="p-1 text-slate-400 hover:text-slate-800 rounded transition-colors inline-flex items-center cursor-pointer"
                        title="View & Print Receipt"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {userFilteredSales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-400 italic">
                      No sales recorded for this period
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Scoped Operations Feed (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Operational Alerts & Low Stock */}
          <div className="bg-white border border-[#c5c6cd] rounded-md shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                <WarningTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Operational Alerts</span>
              </h2>
              {alerts.length > 0 && (
                <span className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.2 rounded font-mono font-bold">
                  {alerts.length} active
                </span>
              )}
            </div>

            <div className="p-3 space-y-2">
              {alerts.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-2">
                  No active operational alerts. Production and stock running within limits.
                </p>
              ) : (
                alerts.slice(0, 3).map((alt) => (
                  <div key={alt.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded flex justify-between items-start gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{alt.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{alt.description}</p>
                      {alt.actionText && (
                        <button
                          onClick={() => setActiveTab('inventory')}
                          className="mt-1 text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline block"
                        >
                          {alt.actionText} →
                        </button>
                      )}
                    </div>
                    <button
                      onClick={() => dismissAlert(alt.id)}
                      className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                      title="Dismiss alert"
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Scoped Recent Debt Collections */}
          <div className="bg-white border border-[#c5c6cd] rounded-md shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
              <div>
                <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Recent Debt Collections
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isMerged ? 'All transaction streams' : 'Payment vouchers & receipts'}
                </p>
              </div>
              <button
                onClick={() => setActiveTab('customers')}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
              >
                Customers →
              </button>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {(customerPayments || [])
                .filter(p => !p.isDeleted && (isOfficial ? (p.channel === 'OFFICIAL' || p.isVat || p.vatMode === 'VAT' || p.paymentMethod === 'BANK') : isCash ? (p.channel === 'CASH' || ((!p.isVat && p.vatMode !== 'VAT' && p.paymentMethod !== 'BANK') || p.paymentMethod === 'CASH')) : true))
                .slice(0, 5)
                .map((pay) => (
                  <div key={pay.id} className="p-3 flex justify-between items-center hover:bg-slate-50/80 transition-colors">
                    <div>
                      <span className="font-mono font-bold text-slate-900 block">{pay.paymentNo || pay.receiptNo}</span>
                      <span className="text-[11px] text-slate-600 font-medium">{pay.customerName}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-emerald-800 block">
                        ₦{pay.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{pay.date}</span>
                    </div>
                  </div>
                ))}
              {(customerPayments || []).length === 0 && (
                <p className="p-4 text-center text-slate-400 italic">No customer payment vouchers recorded yet</p>
              )}
            </div>
          </div>

          {/* Scoped Factory Production Batches */}
          <div className="bg-white border border-[#c5c6cd] rounded-md shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Recent Production Batches
              </h2>
              <button
                onClick={() => setActiveTab('production')}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors"
              >
                View all →
              </button>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {productionBatches
                .filter(b => isOfficial ? (b.channel === 'OFFICIAL' || !b.channel) : isCash ? (b.channel === 'CASH') : true)
                .slice(0, 4)
                .map((b) => (
                  <div key={b.id} className="p-3 flex justify-between items-center hover:bg-slate-50/80 transition-colors">
                    <div>
                      <span className="font-mono font-bold text-slate-900 block">{b.batchNo}</span>
                      <span className="text-[11px] text-slate-500">{b.productName} • Supv: {b.supervisorName}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-slate-900 block">{b.quantityKg.toLocaleString()} pcs</span>
                      <span className="text-[10px] text-slate-400 font-mono">{b.date}</span>
                    </div>
                  </div>
                ))}
              {productionBatches.length === 0 && (
                <p className="p-4 text-center text-slate-400 italic">No factory production logged yet</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
