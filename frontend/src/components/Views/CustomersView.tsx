import React, { useState, useMemo, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { apiClient } from '../../services/apiClient';
import { Customer } from '../../types';
import { AddCustomerModal } from '../Customers/AddCustomerModal';
import { EditCustomerModal } from '../Customers/EditCustomerModal';
import { RecordPaymentModal } from '../Customers/RecordPaymentModal';
import { CustomerLedgerModal } from '../Customers/CustomerLedgerModal';
import { AlterBalanceModal } from '../Customers/AlterBalanceModal';
import { MergeCustomersModal } from '../Customers/MergeCustomersModal';
import { PaymentVoucherModal } from '../Customers/PaymentVoucherModal';
import { Plus, Search, Trash, EditPencil, Lock, Key, Bank, Coins, Network } from 'iconoir-react';
import { customerCardSaleCharge, customerCardSpotPaid } from '../../utils/saleAccounting';

export const CustomersView: React.FC = () => {
  const { 
    customers, 
    deleteCustomer, 
    updateCustomer,
    requestAdminAuth,
    sales, 
    customerPayments,
    getCustomerDebtBalance,
    systemScope,
    systemSettings
  } = useERP();

  // Search & Date Filters (Default: All Time so nothing is hidden; date filter applies ONLY to Purchases & Paid while Balance stays Entire)
  const [searchTerm, setSearchTerm] = useState('');
  const currentYear = new Date().getFullYear();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [periodMetricsMap, setPeriodMetricsMap] = useState<Record<string, any> | null>(null);

  const isDateFiltered = fromDate !== '' || toDate !== '';

  useEffect(() => {
    if (!isDateFiltered) {
      setPeriodMetricsMap(null);
      return;
    }
    let cancelled = false;
    apiClient
      .getCustomers({
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      })
      .then((rows: any[]) => {
        if (cancelled || !Array.isArray(rows)) return;
        const map: Record<string, any> = {};
        for (const r of rows) {
          map[String(r.id)] = r;
        }
        setPeriodMetricsMap(map);
      })
      .catch(() => {
        if (!cancelled) setPeriodMetricsMap(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fromDate, toDate, isDateFiltered, systemScope]);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [selectedCustomerForLedgerModal, setSelectedCustomerForLedgerModal] = useState<Customer | null>(null);
  const [alteringCustomer, setAlteringCustomer] = useState<Customer | null>(null);

  // Record Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [payCustomerId, setPayCustomerId] = useState('');

  const handleOpenPayDebtModal = (cust: Customer) => {
    setPayCustomerId(cust.id);
    setShowPaymentModal(true);
  };

  const normalizeDateStr = (d?: string) => d ? d.substring(0, 10) : '';

  // Compute Interval Metrics per customer
  const enrichedCustomers = useMemo(() => {
    return customers
      .filter(c => !c.isDeleted && c.status !== 'ARCHIVED')
      .map(cust => {
      const isCust = (recCustId?: string, recCustName?: string) => {
        if (recCustId && recCustId === cust.id) return true;
        if (recCustName) {
          const lower = recCustName.toLowerCase();
          if (lower === cust.name.toLowerCase()) return true;
          if (cust.company && lower.includes(cust.company.toLowerCase())) return true;
        }
        return false;
      };

      // All valid sales for this customer strictly filtered by channel scope
      const custSales = sales.filter(s => {
        if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
        if (!isCust(s.customerId, s.customerName)) return false;
        if (systemScope === 'official') {
          const chan = String(s.channel || '').toLowerCase();
          const ref = String(s.receiptNo || s.id || '');
          if (chan === 'cash' || ref.startsWith('CSH') || s.paymentChannel === 'CASH' || s.paymentMethod === 'CASH' || s.vatMode === 'NON_VAT') return false;
          return s.vatMode === 'VAT' || s.isVat === true || (s.paymentChannel as string) === 'BANK';
        } else if (systemScope === 'cash') {
          const chan = String(s.channel || '').toLowerCase();
          const ref = String(s.receiptNo || s.id || '');
          if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
          return (s.vatMode === 'NON_VAT' || (s.isVat === false && s.vatMode !== 'VAT' && (s.paymentChannel as string) !== 'BANK'));
        }
        return true;
      });

      // Sales within selected date range (empty fromDate/toDate = All Time)
      const salesInInterval = custSales.filter(s => {
        const d = normalizeDateStr(s.date);
        return !d || ((!fromDate || d >= fromDate) && (!toDate || d <= toDate));
      });
      const totalPurchase = salesInInterval.reduce(
        (acc, s) => acc + customerCardSaleCharge(s.subtotal, s.grandTotal, s.cardBillingBasis ?? 'total'),
        0
      );
      const spotPaymentsInInterval = salesInInterval.reduce(
        (acc, s) => acc + customerCardSpotPaid(s.subtotal, s.grandTotal, s.amountPaid, s.changeDue, s.settlementStatus, s.cardBillingBasis ?? 'total'),
        0
      );

      // Customer direct debt payments in interval
      const custPayments = customerPayments.filter(p => {
        if (!isCust(p.customerId, p.customerName)) return false;
        if (systemScope === 'official') {
          const chan = String(p.channel || '').toLowerCase();
          const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
          if (chan === 'cash' || ref.startsWith('CSH') || p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT') return false;
          return p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT';
        } else if (systemScope === 'cash') {
          const chan = String(p.channel || '').toLowerCase();
          const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
          if (chan === 'official' || ref.startsWith('INV') || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT' || p.isVat) return false;
          return p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT';
        }
        return true;
      });
      const paymentsInInterval = custPayments.filter(p => {
        const d = normalizeDateStr(p.date);
        return !d || ((!fromDate || d >= fromDate) && (!toDate || d <= toDate));
      });
      const directPaymentsInInterval = paymentsInInterval.reduce((acc, p) => acc + (p.amount || 0), 0);
      const totalPaidInInterval = directPaymentsInInterval + spotPaymentsInInterval;

      // Historical activity before fromDate
      const salesBefore = custSales.filter(s => {
        const d = normalizeDateStr(s.date);
        return Boolean(fromDate && d && d < fromDate);
      });
      const purchasesBefore = salesBefore.reduce(
        (acc, s) => acc + customerCardSaleCharge(s.subtotal, s.grandTotal, s.cardBillingBasis ?? 'total'),
        0
      );
      const spotPaidBefore = salesBefore.reduce(
        (acc, s) => acc + customerCardSpotPaid(s.subtotal, s.grandTotal, s.amountPaid, s.changeDue, s.settlementStatus, s.cardBillingBasis ?? 'total'),
        0
      );

      const paymentsBefore = custPayments.filter(p => {
        const d = normalizeDateStr(p.date);
        return Boolean(fromDate && d && d < fromDate);
      }).reduce((acc, p) => acc + (p.amount || 0), 0);

      const effectiveOpeningDebt = systemScope === 'official'
        ? (cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0))
        : systemScope === 'cash'
        ? (cust.cash_opening_debt !== undefined ? cust.cash_opening_debt : 0)
        : ((cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0)) + (cust.cash_opening_debt || 0));

      const remotePeriod = isDateFiltered && periodMetricsMap ? periodMetricsMap[String(cust.id)] : null;

      // Official & Cash balances (ALWAYS ENTIRE all-time per channel, authoritative from MySQL — never clipped by date filter)
      const officialBal = remotePeriod?.official_balance !== undefined
        ? Number(remotePeriod.official_balance)
        : getCustomerDebtBalance(cust.id, 'VAT');
      const cashBal = remotePeriod?.cash_balance !== undefined
        ? Number(remotePeriod.cash_balance)
        : getCustomerDebtBalance(cust.id, 'NON_VAT');
      const mergedBal = Math.round((officialBal + cashBal) * 100) / 100;

      const authoritativeBalance = systemScope === 'official'
        ? officialBal
        : systemScope === 'cash'
        ? cashBal
        : mergedBal;

      // Purchases & Paid apply strictly to the date filter (server-computed when filtered, or all-time when unfiltered)
      const authoritativePurchases = remotePeriod
        ? Number(
            systemScope === 'official'
              ? (remotePeriod.official_purchases ?? remotePeriod.purchases ?? 0)
              : systemScope === 'cash'
              ? (remotePeriod.cash_purchases ?? remotePeriod.purchases ?? 0)
              : (remotePeriod.total_purchases ?? remotePeriod.purchases ?? 0)
          )
        : !isDateFiltered && cust.hasBackendMetrics
        ? (systemScope === 'official'
            ? (cust.official_purchases ?? cust.purchases ?? totalPurchase)
            : systemScope === 'cash'
            ? (cust.cash_purchases ?? cust.purchases ?? totalPurchase)
            : (cust.total_purchases ?? cust.purchases ?? totalPurchase))
        : totalPurchase;

      const authoritativePaid = remotePeriod
        ? Number(
            systemScope === 'official'
              ? (remotePeriod.official_paid ?? remotePeriod.paid ?? 0)
              : systemScope === 'cash'
              ? (remotePeriod.cash_paid ?? remotePeriod.paid ?? 0)
              : (remotePeriod.total_paid ?? remotePeriod.paid ?? 0)
          )
        : !isDateFiltered && cust.hasBackendMetrics
        ? (systemScope === 'official'
            ? (cust.official_paid ?? cust.paid ?? totalPaidInInterval)
            : systemScope === 'cash'
            ? (cust.cash_paid ?? cust.paid ?? totalPaidInInterval)
            : (cust.total_paid ?? cust.paid ?? totalPaidInInterval))
        : totalPaidInInterval;

      const adjustmentsAmt = systemScope === 'official'
        ? (cust.official_adjustments ?? cust.adjustments ?? 0)
        : systemScope === 'cash'
        ? (cust.cash_adjustments ?? cust.adjustments ?? 0)
        : (cust.total_adjustments ?? cust.adjustments ?? 0);

      const balanceBroughtForward = remotePeriod && remotePeriod.balance_bf !== undefined
        ? Number(remotePeriod.balance_bf)
        : !isDateFiltered && cust.hasBackendMetrics
        ? Math.round((effectiveOpeningDebt + adjustmentsAmt) * 100) / 100
        : (effectiveOpeningDebt + purchasesBefore - (spotPaidBefore + paymentsBefore));

      const accountBalance = cust.hasBackendMetrics || remotePeriod
        ? authoritativeBalance
        : (balanceBroughtForward + totalPurchase - totalPaidInInterval);

      return {
        ...cust,
        totalPurchase: authoritativePurchases,
        amountPaidInInterval: authoritativePaid,
        balanceBroughtForward,
        accountBalance,
        official_balance: officialBal,
        cash_balance: cashBal,
        merged_balance: mergedBal
      };
    });
  }, [customers, sales, customerPayments, fromDate, toDate, isDateFiltered, periodMetricsMap, systemScope, getCustomerDebtBalance]);

  const filteredCustomers = useMemo(() => {
    return enrichedCustomers
      .filter(c => {
        const matchesSearch = 
          c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (c.company && c.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
          (c.phone && c.phone.includes(searchTerm)) ||
          (c.email && c.email.toLowerCase().includes(searchTerm.toLowerCase()));
        return matchesSearch;
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [enrichedCustomers, searchTerm]);

  const kpis = useMemo(() => {
    const totalPurchases = enrichedCustomers.reduce((acc, c) => acc + c.totalPurchase, 0);
    const totalPaid = enrichedCustomers.reduce((acc, c) => acc + c.amountPaidInInterval, 0);
    const totalCustomerDebt = enrichedCustomers.filter(c => c.accountBalance > 0).reduce((acc, c) => acc + c.accountBalance, 0);
    const totalCompanyOwesCredit = enrichedCustomers.filter(c => c.accountBalance < 0).reduce((acc, c) => acc + Math.abs(c.accountBalance), 0);
    const owingClientsCount = enrichedCustomers.filter(c => c.accountBalance > 0).length;
    const advanceClientsCount = enrichedCustomers.filter(c => c.accountBalance < 0).length;

    return {
      totalPurchases,
      totalPaid,
      totalCustomerDebt,
      totalCompanyOwesCredit,
      owingClientsCount,
      advanceClientsCount
    };
  }, [enrichedCustomers]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Customer Directory & Accounts
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Customer debt ledger, credit deposits, and multi-channel balance tracking
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMergeModal(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded transition-colors cursor-pointer"
            title="Merge two duplicate customer accounts into one"
          >
            Merge Duplicates
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Customer</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">
            Purchases in Period
          </span>
          <div className="text-base sm:text-lg font-mono font-semibold text-slate-900">
            ₦{kpis.totalPurchases.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">{filteredCustomers.length} active accounts</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">
            Total Payments Received
          </span>
          <div className="text-base sm:text-lg font-mono font-semibold text-slate-900">
            ₦{kpis.totalPaid.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">Cash + Bank receipts</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-rose-700 block">
            Receivables (Customer Debt)
          </span>
          <div className="text-base sm:text-lg font-mono font-semibold text-rose-700">
            ₦{kpis.totalCustomerDebt.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">{kpis.owingClientsCount} customers in debt</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-emerald-700 block">
            Customer Advance Deposits
          </span>
          <div className="text-base sm:text-lg font-mono font-semibold text-emerald-800">
            ₦{kpis.totalCompanyOwesCredit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">{kpis.advanceClientsCount} advance credit balances</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 p-3 rounded-lg shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-medium text-slate-600">Period:</span>
          
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 text-xs">From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 text-xs font-mono bg-white text-slate-800 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 text-xs">To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 text-xs font-mono bg-white text-slate-800 focus:outline-none focus:border-slate-400"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className={`text-xs font-medium px-2 py-1 rounded border transition-colors cursor-pointer ${
              !isDateFiltered
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            All Time
          </button>

          <button
            type="button"
            onClick={() => {
              const now = new Date();
              const y = now.getFullYear();
              const m = String(now.getMonth() + 1).padStart(2, '0');
              const d = String(now.getDate()).padStart(2, '0');
              setFromDate(`${y}-${m}-01`);
              setToDate(`${y}-${m}-${d}`);
            }}
            className="text-xs text-slate-600 hover:text-slate-900 font-medium px-2 py-1 bg-slate-100 rounded border border-slate-200 transition-colors cursor-pointer"
          >
            This Month
          </button>

          <button
            type="button"
            onClick={() => {
              setFromDate(`${currentYear}-01-01`);
              setToDate(`${currentYear}-12-31`);
            }}
            className="text-xs text-slate-600 hover:text-slate-900 font-medium px-2 py-1 bg-slate-100 rounded border border-slate-200 transition-colors cursor-pointer"
          >
            Year {currentYear}
          </button>
        </div>

        {/* Search Input */}
        <div className="flex items-center gap-2 border border-slate-200 px-2.5 py-1 rounded bg-slate-50 w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name, phone, or company..."
            className="w-full text-xs bg-transparent focus:outline-none text-slate-900"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="text-slate-400 hover:text-slate-600 text-xs">
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Main Customers Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
              <tr>
                <th className="p-3">Customer / Company</th>
                <th className="p-3">Phone</th>
                <th className="p-3">TIN</th>
                {systemScope === 'merged' ? (
                  <>
                    <th className="p-3 text-right">Balance B/F</th>
                    <th className="p-3 text-right">Purchases (₦)</th>
                    <th className="p-3 text-right">Paid (₦)</th>
                    <th className="p-3 text-right">Balance A</th>
                    <th className="p-3 text-right">Balance B</th>
                    <th className="p-3 text-right">Net Position (+ Advance / - Debt)</th>
                  </>
                ) : (
                  <>
                    <th className="p-3 text-right">Balance B/F</th>
                    <th className="p-3 text-right">Purchases (₦)</th>
                    <th className="p-3 text-right">Paid (₦)</th>
                    <th className="p-3 text-right">Current Net Balance (+ Advance / - Debt)</th>
                  </>
                )}
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={systemScope === 'merged' ? 10 : 8} className="p-8 text-center text-slate-400 italic">
                    No customer accounts match your search.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((cust) => {
                  const bal = cust.accountBalance;
                  const bFwd = cust.balanceBroughtForward;
                  const offBal = cust.official_balance || 0;
                  const cshBal = cust.cash_balance || 0;
                  const mrgBal = cust.merged_balance || 0;

                  return (
                    <tr key={cust.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{cust.name}</div>
                        {cust.company && (
                          <div className="text-[11px] text-slate-500">{cust.company}</div>
                        )}
                      </td>

                      <td className="p-3 text-[11px] font-mono text-slate-600">
                        {cust.phone || '—'}
                      </td>

                      <td className="p-3 text-[11px] font-mono text-slate-600">
                        {cust.tin || '—'}
                      </td>

                      {systemScope === 'merged' ? (
                        <>
                          <td className="p-3 text-right font-mono text-xs">
                            {bFwd > 0 ? (
                              <span className="text-rose-700 font-medium">-₦{bFwd.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : bFwd < 0 ? (
                              <span className="text-emerald-700 font-medium">+₦{Math.abs(bFwd).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : (
                              <span className="text-slate-400">₦0.00</span>
                            )}
                          </td>

                          <td className="p-3 text-right font-mono text-xs">
                            <span className="font-semibold text-slate-900">
                              ₦{cust.totalPurchase.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </span>
                          </td>

                          <td className="p-3 text-right font-mono text-xs">
                            <span className="font-medium text-emerald-700">
                              ₦{cust.amountPaidInInterval.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </span>
                          </td>

                          <td className="p-3 text-right font-mono text-xs">
                            {offBal > 0 ? (
                              <span className="text-rose-700 font-semibold">-₦{offBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : offBal < 0 ? (
                              <span className="text-emerald-700 font-semibold">+₦{Math.abs(offBal).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : (
                              <span className="text-slate-400">₦0.00</span>
                            )}
                          </td>

                          <td className="p-3 text-right font-mono text-xs">
                            {cshBal > 0 ? (
                              <span className="text-rose-700 font-semibold">-₦{cshBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : cshBal < 0 ? (
                              <span className="text-emerald-700 font-semibold">+₦{Math.abs(cshBal).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : (
                              <span className="text-slate-400">₦0.00</span>
                            )}
                          </td>

                          <td className="p-3 text-right font-mono text-xs">
                            {mrgBal > 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                -₦{mrgBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Debt)
                              </span>
                            ) : mrgBal < 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                +₦{Math.abs(mrgBal).toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Advance)
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] text-slate-500 border border-slate-200 bg-slate-50">
                                ₦0.00 (Cleared)
                              </span>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-3 text-right font-mono text-xs">
                            {bFwd > 0 ? (
                              <span className="text-rose-700 font-medium">-₦{bFwd.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : bFwd < 0 ? (
                              <span className="text-emerald-700 font-medium">+₦{Math.abs(bFwd).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                            ) : (
                              <span className="text-slate-400">₦0.00</span>
                            )}
                          </td>

                          <td className="p-3 text-right font-mono font-medium text-slate-900">
                            ₦{cust.totalPurchase.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>

                          <td className="p-3 text-right font-mono font-medium text-slate-900">
                            ₦{cust.amountPaidInInterval.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>

                          <td className="p-3 text-right">
                            {bal > 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                -₦{bal.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Debt)
                              </span>
                            ) : bal < 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                +₦{Math.abs(bal).toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Advance)
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-500 border border-slate-200 bg-slate-50">
                                ₦0.00 (Cleared)
                              </span>
                            )}
                          </td>
                        </>
                      )}

                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenPayDebtModal(cust)}
                            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            Pay
                          </button>

                          <button
                            onClick={() => setAlteringCustomer(cust)}
                            className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded text-[11px] font-medium transition-colors border border-amber-200 cursor-pointer flex items-center gap-1"
                            title="Set absolute current balance (Admin PIN) or alter opening balance"
                          >
                            <span>Alter Bal</span>
                            {((systemScope === 'official' && systemSettings?.official_balance_locked) ||
                              (systemScope === 'cash' && systemSettings?.cash_balance_locked)) && (
                              <Lock className="w-2.5 h-2.5 text-amber-700 shrink-0" />
                            )}
                          </button>

                          <button
                            onClick={() => setSelectedCustomerForLedgerModal(cust)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium transition-colors border border-slate-200 cursor-pointer"
                          >
                            Ledger
                          </button>

                          <button
                            onClick={() => setEditingCustomer(cust)}
                            className="p-1 text-slate-400 hover:text-sky-600 transition-colors cursor-pointer"
                            title="Edit customer profile (Admin PIN Required)"
                          >
                            <EditPencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              requestAdminAuth({
                                title: 'Authorize Customer Deletion',
                                description: `Customer Account: "${cust.name}"`,
                                warning: `Deleting customer "${cust.name}" will permanently archive this account from active customer directories. Admin PIN is required.`,
                                onConfirm: () => {
                                  deleteCustomer(cust.id);
                                }
                              });
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Delete customer (Admin PIN Required)"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Extracted Modular Modals */}
      <AddCustomerModal 
        isOpen={showAddModal} 
        onClose={() => setShowAddModal(false)} 
      />

      <EditCustomerModal 
        isOpen={Boolean(editingCustomer)} 
        customer={editingCustomer} 
        onClose={() => setEditingCustomer(null)} 
      />

      <RecordPaymentModal 
        isOpen={showPaymentModal} 
        customerId={payCustomerId} 
        onClose={() => setShowPaymentModal(false)} 
      />

      <CustomerLedgerModal 
        customer={selectedCustomerForLedgerModal} 
        onClose={() => setSelectedCustomerForLedgerModal(null)} 
      />

      <AlterBalanceModal
        isOpen={Boolean(alteringCustomer)}
        customer={alteringCustomer}
        onClose={() => setAlteringCustomer(null)}
      />

      <MergeCustomersModal
        isOpen={showMergeModal}
        onClose={() => setShowMergeModal(false)}
        onSuccess={() => {
          if (isDateFiltered) {
            apiClient
              .getCustomers({
                from_date: fromDate || undefined,
                to_date: toDate || undefined,
              })
              .then((rows: any[]) => {
                if (!Array.isArray(rows)) return;
                const map: Record<string, any> = {};
                for (const r of rows) map[String(r.id)] = r;
                setPeriodMetricsMap(map);
              })
              .catch(() => {});
          }
        }}
      />
    </div>
  );
};
