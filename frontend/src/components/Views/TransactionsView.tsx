import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { apiClient } from '../../services/apiClient';
import {
  AllTransactionItem,
  AllTransactionsResponse,
  Customer,
  CustomerPayment,
  Transaction,
} from '../../types';
import { CustomerLedgerModal } from '../Customers/CustomerLedgerModal';
import { AlterBalanceModal } from '../Customers/AlterBalanceModal';
import { PaymentVoucherModal } from '../Customers/PaymentVoucherModal';
import { EditSaleModal } from './EditSaleModal';
import { EditPaymentOrEntryModal } from '../Transactions/EditPaymentOrEntryModal';
import {
  Search,
  Refresh,
  Download,
  Printer,
  NavArrowLeft,
  NavArrowRight,
  WarningTriangle,
  Eye,
  Key,
  EditPencil,
  Trash,
} from 'iconoir-react';
import { formatCustomerBalance } from '../../utils/customerBalance';
import { customerCardSpotPaid, customerCardUnpaid } from '../../utils/saleAccounting';

type DatePreset = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

const toIsoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getPresetDates = (preset: DatePreset): { from: string; to: string } => {
  const now = new Date();
  const today = toIsoDate(now);
  if (preset === 'today') {
    return { from: today, to: today };
  }
  if (preset === 'week') {
    const start = new Date(now);
    const dayOfWeek = start.getDay();
    const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    start.setDate(start.getDate() - diffToMon);
    return { from: toIsoDate(start), to: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toIsoDate(start), to: today };
  }
  if (preset === 'year') {
    return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  }
  return { from: '', to: '' };
};

const formatNaira = (amount: number): string =>
  `₦${Math.abs(amount).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const TransactionsView: React.FC = () => {
  const {
    systemScope,
    currentUser,
    customers,
    products,
    sales,
    customerPayments,
    openReceipt,
    updateSale,
    deleteSale,
    deleteCustomerPayment,
    deleteLedgerEntry,
    requestAdminAuth,
  } = useERP();

  const isAdmin = currentUser.role === 'admin';

  // Strictly separated channel switcher (ONLY rendered in merged / Admin scope)
  const [mergedChannel, setMergedChannel] = useState<'official' | 'cash'>('official');
  const activeChannel: 'official' | 'cash' =
    systemScope === 'official'
      ? 'official'
      : systemScope === 'cash'
      ? 'cash'
      : mergedChannel;

  // Filters & search
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Pagination
  const [page, setPage] = useState<number>(1);
  const [perPage, setPerPage] = useState<number>(50);

  // Data state
  const [response, setResponse] = useState<AllTransactionsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Drill-down & edit modals
  const [selectedCustomerForLedger, setSelectedCustomerForLedger] = useState<Customer | null>(null);
  const [alteringCustomer, setAlteringCustomer] = useState<Customer | null>(null);
  const [selectedVoucher, setSelectedVoucher] = useState<CustomerPayment | null>(null);
  const [editingSale, setEditingSale] = useState<Transaction | null>(null);
  const [editingEntryItem, setEditingEntryItem] = useState<AllTransactionItem | null>(null);
  const [loadingRowId, setLoadingRowId] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Reset payment method filter if switching channels in Admin mode
  useEffect(() => {
    setPaymentMethodFilter('ALL');
    setPage(1);
  }, [activeChannel]);

  const activeCustomers = useMemo(
    () =>
      customers
        .filter((c) => !c.isDeleted && c.status !== 'ARCHIVED')
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [customers]
  );

  const selectedCustomerObj = useMemo(
    () => (customerFilter !== 'ALL' ? activeCustomers.find((c) => c.id === customerFilter) || null : null),
    [customerFilter, activeCustomers]
  );

  // Channel-safe payment method options (never expose cash methods in official or bank/cheque in cash)
  const paymentMethodOptions = useMemo(() => {
    if (activeChannel === 'official') {
      return [
        { value: 'ALL', label: 'All Methods' },
        { value: 'BANK', label: 'Bank Transfer' },
        { value: 'CHEQUE', label: 'Cheque' },
        { value: 'CREDIT', label: 'Credit Sale' },
        { value: 'OVERRIDE', label: 'Admin Override' },
      ];
    }
    return [
      { value: 'ALL', label: 'All Methods' },
      { value: 'CASH', label: 'Cash' },
      { value: 'CREDIT', label: 'Credit Sale' },
      { value: 'OVERRIDE', label: 'Admin Override' },
    ];
  }, [activeChannel]);

  const fetchTransactions = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res: AllTransactionsResponse = await apiClient.getAllTransactions({
        search: debouncedSearch || undefined,
        type: typeFilter !== 'ALL' ? typeFilter : undefined,
        customer_id: customerFilter !== 'ALL' ? customerFilter : undefined,
        payment_method: paymentMethodFilter !== 'ALL' ? paymentMethodFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        channel_filter: systemScope === 'merged' ? activeChannel : undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        page,
        per_page: perPage,
      });
      setResponse(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load transactions from server. Please retry.');
    } finally {
      setIsLoading(false);
    }
  }, [
    debouncedSearch,
    typeFilter,
    customerFilter,
    paymentMethodFilter,
    statusFilter,
    systemScope,
    activeChannel,
    fromDate,
    toDate,
    page,
    perPage,
  ]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const { from, to } = getPresetDates(preset);
    setFromDate(from);
    setToDate(to);
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('ALL');
    setCustomerFilter('ALL');
    setPaymentMethodFilter('ALL');
    setStatusFilter('ALL');
    applyDatePreset('all');
  };

  const hasActiveFilters =
    debouncedSearch !== '' ||
    typeFilter !== 'ALL' ||
    customerFilter !== 'ALL' ||
    paymentMethodFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    fromDate !== '' ||
    toDate !== '';

  const rows: AllTransactionItem[] = response?.data || [];
  const meta = response?.meta || { total: 0, page: 1, per_page: perPage, last_page: 1 };
  const summary = response?.summary || {
    total_count: 0,
    sales_count: 0,
    payments_count: 0,
    overrides_count: 0,
    total_sales_amount: 0,
    total_collected: 0,
    total_unpaid_sales: 0,
    total_overrides_net: 0,
    entire_net_balance: 0,
  };
  const isDateFiltered = fromDate !== '' || toDate !== '';
  const entireBalance = summary.entire_net_balance ?? 0;

  const handleOpenCustomerLedger = (customerId: string | null, customerName: string) => {
    if (!customerId) return;
    const found = customers.find((c) => c.id === customerId);
    if (found) {
      setSelectedCustomerForLedger(found);
      return;
    }
    const byName = customers.find(
      (c) => c.name.toLowerCase() === customerName.toLowerCase()
    );
    if (byName) {
      setSelectedCustomerForLedger(byName);
    }
  };

  const mapApiSaleToTransaction = (t: any): Transaction => {
    const txChannel = String(t.channel || activeChannel).toLowerCase();
    const isOfficialTx = txChannel === 'official';
    const subtotalVal = parseFloat(t.subtotal) || 0;
    const payable = parseFloat(t.payable_amount) || 0;
    const paid = parseFloat(t.amount_paid) || 0;
    const change = parseFloat(t.change_due) || 0;
    const basis: 'total' | 'unit_total' = t.card_billing_basis === 'unit_total' ? 'unit_total' : 'total';
    const applied = customerCardSpotPaid(subtotalVal, payable, paid, change, t.settlement_status, basis);
    const debt = customerCardUnpaid(subtotalVal, payable, paid, change, t.settlement_status, basis);
    return {
      id: t.receipt_no ? String(t.receipt_no) : String(t.id),
      sourceId: Number(t.id),
      receiptNo: t.receipt_no ? String(t.receipt_no) : String(t.id),
      channel: isOfficialTx ? 'official' : 'cash',
      date: (t.date || '').substring(0, 10),
      time: t.time || '12:00:00',
      customerName: t.customer_name || 'Walk-in Customer',
      customerId: t.customer_id ? String(t.customer_id) : undefined,
      paymentMethod: (t.payment_method || (isOfficialTx ? 'BANK' : 'CASH')) as Transaction['paymentMethod'],
      paymentChannel: isOfficialTx ? 'BANK' : 'CASH',
      bankName: t.bank_name || undefined,
      bankRefNo: t.bank_ref_no || undefined,
      notes: t.notes || undefined,
      settlementStatus: debt > 0.004 ? 'DEBT' : 'PAID',
      isVat: isOfficialTx,
      vatMode: isOfficialTx ? 'VAT' : 'NON_VAT',
      amountPaid: paid,
      debtAmount: debt,
      changeDue: change,
      cashierName: t.cashier_name || 'Cashier',
      items: Array.isArray(t.items)
        ? t.items.map((i: any) => ({
            productId: String(i.product_id),
            sku: i.sku || 'ITEM',
            name: i.product_name || 'Product',
            unitPrice: parseFloat(i.unit_price) || 0,
            qty: parseFloat(i.quantity) || 1,
            discountPercent: parseFloat(i.discount_percent) || 0,
            vatRate: parseFloat(i.vat_rate) || 0,
            total: parseFloat(i.total_price) || 0,
            payable: parseFloat(i.payable_price) || 0,
          }))
        : [],
      subtotal: parseFloat(t.subtotal) || 0,
      vatTotal: parseFloat(t.vat_amount) || 0,
      discountTotal: parseFloat(t.discount_amount) || 0,
      grandTotal: payable,
      cardBillingBasis: basis,
      status:
        t.status === 'CANCELLED'
          ? 'Cancelled'
          : debt > 0.004
          ? applied > 0
            ? 'Partially Paid'
            : 'Unpaid'
          : 'Completed',
    };
  };

  const handleRowInspect = async (row: AllTransactionItem) => {
    if (row.type === 'SALE') {
      const matchedSale = sales.find(
        (s) =>
          (s.sourceId !== undefined && String(s.sourceId) === String(row.source_id)) ||
          String(s.id) === String(row.source_id) ||
          s.receiptNo === row.reference_no ||
          s.id === row.reference_no
      );
      if (matchedSale) {
        openReceipt(matchedSale);
        return;
      }
      setLoadingRowId(row.id);
      try {
        const remote = await apiClient.getTransaction(row.source_id);
        openReceipt(mapApiSaleToTransaction(remote));
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to load sale receipt.');
      } finally {
        setLoadingRowId(null);
      }
      return;
    }

    if (row.type === 'PAYMENT') {
      const matchedPay = customerPayments.find(
        (p) =>
          String(p.id) === String(row.source_id) ||
          p.paymentNo === row.reference_no ||
          p.receiptNo === row.reference_no
      );
      if (matchedPay) {
        setSelectedVoucher(matchedPay);
        return;
      }
      setSelectedVoucher({
        id: String(row.source_id),
        paymentNo: row.reference_no,
        receiptNo: row.reference_no,
        customerId: row.customer_id || '',
        customerName: row.customer_name,
        date: row.date,
        time: row.time,
        amount: row.amount,
        paymentMethod: (row.payment_method as 'CASH' | 'BANK' | 'CHEQUE') || 'BANK',
        bankName: row.bank_name || undefined,
        notes: row.notes || undefined,
        receivedBy: row.recorded_by,
        balanceBefore: 0,
        balanceAfter: 0,
      });
      return;
    }

    if (row.customer_id) {
      handleOpenCustomerLedger(row.customer_id, row.customer_name);
    }
  };

  const handleEditRow = async (row: AllTransactionItem) => {
    if (row.status === 'CANCELLED') return;
    if (row.sub_type === 'BALANCE_ALTERATION') return;

    if (row.type === 'SALE') {
      setLoadingRowId(row.id);
      setErrorMsg(null);
      try {
        const remote = await apiClient.getTransaction(row.source_id);
        setEditingSale(mapApiSaleToTransaction(remote));
      } catch (err: any) {
        const fallback = sales.find(
          (s) =>
            (s.sourceId !== undefined && String(s.sourceId) === String(row.source_id)) ||
            s.receiptNo === row.reference_no ||
            s.id === row.reference_no
        );
        if (fallback) {
          setEditingSale(fallback);
        } else {
          setErrorMsg(err?.message || 'Unable to load sale details for editing.');
        }
      } finally {
        setLoadingRowId(null);
      }
      return;
    }

    setEditingEntryItem(row);
  };

  const handleDeleteRow = (row: AllTransactionItem) => {
    if (!isAdmin) return;
    if (row.status === 'CANCELLED' || row.sub_type === 'BALANCE_ALTERATION') return;

    if (row.type === 'SALE') {
      requestAdminAuth({
        title: 'Void & Delete Sale Transaction',
        description: `Invoice ${row.reference_no} • ${row.customer_name} (${formatNaira(row.amount)})`,
        warning:
          'Voiding this sale restores deducted warehouse stock, reverses any production allocations, and removes its debt from the customer ledger.',
        onConfirm: async () => {
          await deleteSale(String(row.source_id));
          await fetchTransactions();
        },
      });
      return;
    }

    if (row.type === 'PAYMENT') {
      requestAdminAuth({
        title: 'Delete Customer Payment',
        description: `Payment ${row.reference_no} • ${row.customer_name} (${formatNaira(row.amount)})`,
        warning:
          'Deleting this payment permanently removes the receipt and reconciles the customer balance.',
        onConfirm: async () => {
          await deleteCustomerPayment(String(row.source_id));
          await fetchTransactions();
        },
      });
      return;
    }

    requestAdminAuth({
      title: 'Delete Ledger Entry',
      description: `${row.reference_no} • ${row.customer_name}`,
      warning:
        'Deleting this balance override / adjustment entry removes it permanently and recalculates the customer ledger.',
      onConfirm: async () => {
        await deleteLedgerEntry(String(row.source_id));
        await fetchTransactions();
      },
    });
  };

  const handleExportCsv = () => {
    if (rows.length === 0) return;
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Date',
      'Time',
      'Reference',
      'Type',
      'Customer',
      'Method',
      'Description',
      'Notes',
      'Debit (NGN)',
      'Credit (NGN)',
      'Status',
      'Recorded By',
    ];

    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.date,
          r.time,
          r.reference_no,
          r.type,
          r.customer_name,
          r.payment_method,
          r.description,
          r.notes || '',
          r.debit.toFixed(2),
          r.credit.toFixed(2),
          r.settlement_status || r.status,
          r.recorded_by,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const label = systemScope === 'merged' ? (activeChannel === 'official' ? 'ledger1' : 'ledger2') : 'transactions';
    link.download = `nina-${label}-${toIsoDate(new Date())}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderTypeTag = (row: AllTransactionItem) => {
    if (row.type === 'SALE') {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
          Sale
        </span>
      );
    }
    if (row.type === 'PAYMENT') {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
          Payment
        </span>
      );
    }
    if (row.type === 'BALANCE_OVERRIDE') {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-900 border border-amber-300">
          Override
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
        Adjustment
      </span>
    );
  };

  const renderStatusLabel = (row: AllTransactionItem) => {
    const s = (row.settlement_status || row.status || '').toUpperCase();
    if (s === 'CANCELLED') {
      return <span className="text-[11px] font-medium text-slate-400 line-through">Cancelled</span>;
    }
    if (s === 'OVERRIDE') {
      return <span className="text-[11px] font-medium text-amber-800">Track Override</span>;
    }
    if (s === 'UNPAID') {
      return <span className="text-[11px] font-medium text-rose-700">Unpaid</span>;
    }
    if (s === 'PARTIAL') {
      return <span className="text-[11px] font-medium text-amber-700">Partial</span>;
    }
    return <span className="text-[11px] font-medium text-emerald-700">Settled</span>;
  };

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.per_page + 1;
  const endIndex = Math.min(meta.page * meta.per_page, meta.total);

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            All Transactions
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Unified register of invoices, customer payments, and balance overrides across all accounts
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {selectedCustomerObj && (
            <button
              type="button"
              onClick={() => setAlteringCustomer(selectedCustomerObj)}
              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Clear current debt and set exact balance with Admin PIN"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Override Balance</span>
            </button>
          )}

          <button
            type="button"
            onClick={fetchTransactions}
            disabled={isLoading}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Refresh className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Strictly Separated Channel Tabs (ONLY in Admin / Merged Mode) */}
      {systemScope === 'merged' && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-1.5 print:hidden">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMergedChannel('official')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                activeChannel === 'official'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Ledger 1 (INV)
            </button>
            <button
              type="button"
              onClick={() => setMergedChannel('cash')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                activeChannel === 'cash'
                  ? 'bg-amber-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Ledger 2 (CSH)
            </button>
          </div>
          <span className="text-[11px] text-slate-500 px-2">
            Ledgers are kept strictly separated and never cross-matched
          </span>
        </div>
      )}

      {/* Compact Operational Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">Matched Records</div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-0.5 tabular-nums">
            {summary.total_count.toLocaleString('en-NG')}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {summary.sales_count} sales • {summary.payments_count} payments
            {summary.overrides_count > 0 ? ` • ${summary.overrides_count} adj` : ''}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Sales / Purchases {isDateFiltered ? '(Period)' : ''}
          </div>
          <div className="font-mono text-base font-semibold text-slate-900 mt-0.5 tabular-nums">
            {formatNaira(summary.total_sales_amount)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {isDateFiltered ? 'Filtered date range' : 'All invoiced orders'}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Payments Collected {isDateFiltered ? '(Period)' : ''}
          </div>
          <div className="font-mono text-base font-semibold text-emerald-700 mt-0.5 tabular-nums">
            {formatNaira(summary.total_collected)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {isDateFiltered ? 'Filtered date range' : 'Spot sales + debt receipts'}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Unpaid on Sales {isDateFiltered ? '(Period)' : ''}
          </div>
          <div className="font-mono text-base font-semibold text-rose-700 mt-0.5 tabular-nums">
            {formatNaira(summary.total_unpaid_sales)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Credit portion of invoices</div>
        </div>

        <div className="px-4 py-3 col-span-2 md:col-span-4 lg:col-span-1 bg-slate-50/60">
          <div className="text-[11px] font-medium text-slate-600">
            Total Balance (Entire)
          </div>
          <div
            className={`font-mono text-base font-semibold mt-0.5 tabular-nums ${
              entireBalance > 0.004
                ? 'text-rose-700'
                : entireBalance < -0.004
                ? 'text-emerald-700'
                : 'text-slate-700'
            }`}
          >
            {formatCustomerBalance(entireBalance)}{' '}
            <span className="text-[11px] font-sans font-medium">
              {entireBalance > 0.004 ? '(Debt)' : entireBalance < -0.004 ? '(Advance)' : '(Cleared)'}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {selectedCustomerObj ? 'Customer entire all-time balance' : 'Entire ledger all-time balance'}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3 print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Live Search */}
          <div className="md:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer, ref #, remarks, or staff..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* Customer Selector */}
          <div className="md:col-span-3">
            <select
              aria-label="Filter by customer"
              value={customerFilter}
              onChange={(e) => {
                setCustomerFilter(e.target.value);
                setPage(1);
              }}
              className="w-full py-1.5 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
            >
              <option value="ALL">All Customers ({activeCustomers.length})</option>
              {activeCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.company ? ` (${c.company})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Transaction Type */}
          <div className="md:col-span-2">
            <select
              aria-label="Filter by transaction type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-full py-1.5 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
            >
              <option value="ALL">All Types</option>
              <option value="SALE">Sales Invoices</option>
              <option value="PAYMENT">Customer Payments</option>
              <option value="BALANCE_OVERRIDE">Balance Overrides</option>
              <option value="ADJUSTMENT">Manual Adjustments</option>
            </select>
          </div>

          {/* Payment Method (Channel-Safe) */}
          <div className="md:col-span-2">
            <select
              aria-label="Filter by payment method"
              value={paymentMethodFilter}
              onChange={(e) => {
                setPaymentMethodFilter(e.target.value);
                setPage(1);
              }}
              className="w-full py-1.5 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
            >
              {paymentMethodOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Settlement Status */}
          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full py-1.5 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
            >
              <option value="ALL">All Statuses</option>
              <option value="SETTLED">Settled / Paid</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="UNPAID">Unpaid / Credit</option>
              <option value="OVERRIDE">Overrides</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Date Presets & Custom Range */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'year', label: 'This Year' },
                { id: 'all', label: 'All Time' },
              ] as Array<{ id: DatePreset; label: string }>
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyDatePreset(preset.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                  datePreset === preset.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <label htmlFor="tx-from-date" className="text-slate-500">
                From
              </label>
              <input
                id="tx-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="tx-to-date" className="text-slate-500">
                To
              </label>
              <input
                id="tx-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:border-slate-400"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 flex items-center justify-between gap-3 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <WarningTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={fetchTransactions}
            className="px-2.5 py-1 bg-white border border-rose-300 text-rose-800 rounded font-medium hover:bg-rose-100 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Date / Time</th>
                <th className="py-2.5 px-3">Ref #</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Description &amp; Method</th>
                <th className="py-2.5 px-3 text-right">Debit / Debt (-)</th>
                <th className="py-2.5 px-3 text-right">Credit / Paid (+)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Staff</th>
                <th className="py-2.5 px-3 text-right print:hidden">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading && rows.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-20" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-24" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-4 bg-slate-200 rounded w-14" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-32" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-48" />
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="h-3 bg-slate-200 rounded w-20 ml-auto" />
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="h-3 bg-slate-200 rounded w-20 ml-auto" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-14" />
                    </td>
                    <td className="py-3 px-3">
                      <div className="h-3 bg-slate-200 rounded w-16" />
                    </td>
                    <td className="py-3 px-3 text-right print:hidden">
                      <div className="h-3 bg-slate-200 rounded w-10 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <p className="text-sm font-medium text-slate-800">
                        No transactions found
                      </p>
                      <p className="text-xs text-slate-500">
                        No sales, payments, or balance overrides match your current date range and filter criteria.
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="mt-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-medium transition-colors cursor-pointer"
                        >
                          Clear All Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isOverride = row.type === 'BALANCE_OVERRIDE';
                  const isCancelled = row.status === 'CANCELLED';
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isOverride
                          ? 'bg-amber-50/40 hover:bg-amber-50/80'
                          : isCancelled
                          ? 'bg-slate-50/60 text-slate-400'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div className="text-slate-800 font-medium">{row.date}</div>
                        <div className="text-[10px] text-slate-400">
                          {row.time ? row.time.substring(0, 5) : '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleRowInspect(row)}
                          className="text-slate-900 hover:underline underline-offset-2 text-left cursor-pointer"
                        >
                          {row.reference_no}
                        </button>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderTypeTag(row)}
                      </td>

                      <td className="py-2.5 px-3">
                        {row.customer_id ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenCustomerLedger(row.customer_id, row.customer_name)
                            }
                            className="font-medium text-slate-900 hover:text-slate-600 hover:underline underline-offset-2 text-left cursor-pointer"
                            title="Open customer ledger statement"
                          >
                            {row.customer_name}
                          </button>
                        ) : (
                          <span className="text-slate-600">{row.customer_name}</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 max-w-md">
                        <div
                          className={`text-xs leading-snug ${
                            isOverride ? 'font-medium text-amber-950' : 'text-slate-800'
                          }`}
                        >
                          {row.description}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                          <span className="font-mono text-[10px] uppercase text-slate-500">
                            {row.payment_method}
                          </span>
                          {row.notes && !row.description.includes(row.notes) && (
                            <>
                              <span className="text-slate-300">•</span>
                              <span className="truncate max-w-xs" title={row.notes}>
                                {row.notes}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.debit > 0 ? (
                          <span className="font-medium text-rose-700">
                            -{formatNaira(row.debit)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.credit > 0 ? (
                          <span className="font-medium text-emerald-700">
                            +{formatNaira(row.credit)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderStatusLabel(row)}
                      </td>

                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {row.recorded_by}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleRowInspect(row)}
                            disabled={loadingRowId === row.id}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{row.type === 'SALE' ? 'Receipt' : row.type === 'PAYMENT' ? 'Voucher' : 'Ledger'}</span>
                          </button>

                          {!isCancelled && row.sub_type !== 'BALANCE_ALTERATION' && (
                            <button
                              type="button"
                              onClick={() => handleEditRow(row)}
                              disabled={loadingRowId === row.id}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                              title={isAdmin ? 'Edit transaction' : 'Edit transaction (Admin PIN required)'}
                            >
                              <EditPencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}

                          {isAdmin && !isCancelled && row.sub_type !== 'BALANCE_ALTERATION' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer"
                              title="Admin Only: Delete / Void transaction"
                            >
                              <Trash className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 print:hidden">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px]">
              Showing {startIndex.toLocaleString('en-NG')}–{endIndex.toLocaleString('en-NG')} of{' '}
              {meta.total.toLocaleString('en-NG')}
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>Per page:</span>
              <select
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
                className="border border-slate-200 bg-white rounded px-1.5 py-0.5 text-xs font-mono text-slate-700 focus:outline-none"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={meta.page <= 1 || isLoading}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <NavArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <span className="px-2 font-mono text-[11px] text-slate-700">
              Page {meta.page} / {meta.last_page}
            </span>

            <button
              type="button"
              onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
              disabled={meta.page >= meta.last_page || isLoading}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <NavArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Customer Ledger Modal */}
      <CustomerLedgerModal
        customer={selectedCustomerForLedger}
        onClose={() => {
          setSelectedCustomerForLedger(null);
          fetchTransactions();
        }}
      />

      {/* Absolute Balance Override Modal (when triggered from selected customer filter) */}
      <AlterBalanceModal
        isOpen={Boolean(alteringCustomer)}
        customer={alteringCustomer}
        initialChannel={activeChannel}
        onSuccess={fetchTransactions}
        onClose={() => setAlteringCustomer(null)}
      />

      {/* Payment Voucher Modal */}
      <PaymentVoucherModal
        voucher={selectedVoucher}
        onClose={() => setSelectedVoucher(null)}
      />

      {/* Full Edit Sale Modal (Anyone with Admin PIN; Admin directly) */}
      {editingSale && (
        <EditSaleModal
          sale={editingSale}
          customers={customers}
          products={products}
          onClose={() => setEditingSale(null)}
          onSave={async (saleId, updated, pin) => {
            await updateSale(saleId, updated, pin);
            await fetchTransactions();
          }}
        />
      )}

      {/* Full Edit Payment / Override Entry Modal (Anyone with Admin PIN; Admin directly) */}
      <EditPaymentOrEntryModal
        item={editingEntryItem}
        activeChannel={activeChannel}
        onSuccess={fetchTransactions}
        onClose={() => setEditingEntryItem(null)}
      />
    </div>
  );
};
