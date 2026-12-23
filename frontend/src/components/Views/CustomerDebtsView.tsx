import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { Customer, CustomerPayment, AllTransactionItem } from '../../types';
import { AddDebtModal } from '../Customers/AddDebtModal';
import { RecordPaymentModal } from '../Customers/RecordPaymentModal';
import { CustomerLedgerModal } from '../Customers/CustomerLedgerModal';
import { PaymentVoucherModal } from '../Customers/PaymentVoucherModal';
import { EditPaymentOrEntryModal } from '../Transactions/EditPaymentOrEntryModal';
import { Search, Plus, Trash, Eye, EditPencil, Bank, Coins, Network } from 'iconoir-react';
import { formatCustomerBalance } from '../../utils/customerBalance';
import { customerCardSaleCharge, customerCardSpotPaid, customerCardUnpaid } from '../../utils/saleAccounting';

export const CustomerDebtsView: React.FC = () => {
  const { 
    customers, 
    ledgerEntries, 
    customerPayments, 
    sales,
    getCustomerDebtBalance, 
    currentUser,
    openReceipt,
    deleteCustomerPayment,
    requestAdminAuth,
    systemScope
  } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const effectiveMode = isOfficial ? 'VAT' : (isCash ? 'NON_VAT' : 'ALL');

  // Active sub-tab
  const [activeSubTab, setActiveSubTab] = useState<'balances' | 'payments' | 'credit_sales'>('balances');

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'debtors' | 'advance' | 'cleared'>('all');

  // Modals state
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [payCustomerId, setPayCustomerId] = useState<string>('');
  const [showAddDebtModal, setShowAddDebtModal] = useState(false);
  const [selectedCustomerForStatement, setSelectedCustomerForStatement] = useState<Customer | null>(null);
  const [selectedPaymentVoucher, setSelectedPaymentVoucher] = useState<CustomerPayment | null>(null);
  const [editingPaymentItem, setEditingPaymentItem] = useState<AllTransactionItem | null>(null);

  const isAdmin = currentUser.role === 'admin';

  // Customer List with computed metrics
  const customersWithDebts = useMemo(() => {
    return customers.map(cust => {
      const balance = getCustomerDebtBalance(cust.id, effectiveMode);
      let entries = ledgerEntries.filter(e => e.customerId === cust.id);
      if (effectiveMode === 'VAT') {
        entries = entries.filter(e => e.channel === 'official' || (e.channel as string) === 'OFFICIAL' || e.vatMode === 'VAT' || e.paymentMethod === 'BANK' || e.isVat === true);
      } else if (effectiveMode === 'NON_VAT') {
        entries = entries.filter(e => e.channel === 'cash' || (e.channel as string) === 'CASH' || e.vatMode === 'NON_VAT' || e.paymentMethod === 'CASH' || (!e.isVat && e.vatMode !== 'VAT' && e.paymentMethod !== 'BANK'));
      }

      const totalDebit = entries.reduce((sum, e) => sum + (e.debit || 0), 0);
      const totalCredit = entries.reduce((sum, e) => sum + (e.credit || 0), 0);

      return {
        ...cust,
        accountBalance: balance,
        totalDebit,
        totalCredit,
        entriesCount: entries.length
      };
    });
  }, [customers, ledgerEntries, effectiveMode, getCustomerDebtBalance]);

  // Filtered Payments
  const filteredPayments = useMemo(() => {
    return customerPayments.filter(p => {
      const matchesSearch = 
        p.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.paymentNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.receiptNo && p.receiptNo.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (p.referenceNo && p.referenceNo.toLowerCase().includes(searchQuery.toLowerCase()));
      if (!matchesSearch) return false;

      if (effectiveMode === 'VAT') {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT') return false;
        return chan === 'official' || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT' || p.isVat === true;
      }
      if (effectiveMode === 'NON_VAT') {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'official' || ref.startsWith('INV') || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT' || p.isVat) return false;
        return chan === 'cash' || ref.startsWith('CSH') || p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT';
      }
      return true;
    });
  }, [customerPayments, searchQuery, effectiveMode]);

  // Filtered Credit Sales
  const filteredCreditSales = useMemo(() => {
    return sales.filter(s => {
      const isCredit = s.paymentMethod === 'CREDIT' || (s.debtAmount && s.debtAmount > 0);
      if (!isCredit) return false;

      const matchesSearch = 
        s.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.receiptNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.id.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;

      if (effectiveMode === 'VAT') {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || s.paymentChannel === 'CASH' || s.paymentMethod === 'CASH' || s.vatMode === 'NON_VAT') return false;
        return chan === 'official' || s.vatMode === 'VAT' || s.isVat === true;
      }
      if (effectiveMode === 'NON_VAT') {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
        return chan === 'cash' || ref.startsWith('CSH') || s.vatMode === 'NON_VAT';
      }
      return true;
    });
  }, [sales, searchQuery, effectiveMode]);

  const totalOutstandingReceivables = useMemo(() => {
    return customersWithDebts
      .filter(c => c.accountBalance > 0)
      .reduce((sum, c) => sum + c.accountBalance, 0);
  }, [customersWithDebts]);

  const totalAdvanceDeposits = useMemo(() => {
    return customersWithDebts
      .filter(c => c.accountBalance < 0)
      .reduce((sum, c) => sum + Math.abs(c.accountBalance), 0);
  }, [customersWithDebts]);

  const filteredDebtorCustomers = useMemo(() => {
    return customersWithDebts
      .filter(c => {
        const matchesSearch = 
          c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (c.company && c.company.toLowerCase().includes(searchQuery.toLowerCase())) ||
          (c.phone && c.phone.includes(searchQuery));

        if (!matchesSearch) return false;

        if (filterType === 'debtors') return c.accountBalance > 0;
        if (filterType === 'advance') return c.accountBalance < 0;
        if (filterType === 'cleared') return c.accountBalance === 0;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [customersWithDebts, searchQuery, filterType]);

  const handleOpenPay = (cust: Customer) => {
    setPayCustomerId(cust.id);
    setShowPaymentModal(true);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Customer Debt & Credit Ledger</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">Track outstanding receivables, customer credit deposits, and log collections</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddDebtModal(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adjust Debt B/F</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">Total Receivables</span>
          <div className="text-base sm:text-lg font-mono font-semibold text-rose-700">
            ₦{totalOutstandingReceivables.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">{customersWithDebts.filter(c => c.accountBalance > 0).length} customers owe</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">Advance Deposits</span>
          <div className="text-base sm:text-lg font-mono font-semibold text-emerald-800">
            ₦{totalAdvanceDeposits.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[11px] text-slate-400 block">{customersWithDebts.filter(c => c.accountBalance < 0).length} prepaid customer credits</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">Collections Recorded</span>
          <div className="text-base sm:text-lg font-mono font-semibold text-slate-900">
            {filteredPayments.length} receipts
          </div>
          <span className="text-[11px] text-slate-400 block">Collections & vouchers</span>
        </div>

        <div className="bg-white border border-slate-200 p-3.5 rounded-lg shadow-xs space-y-1">
          <span className="text-xs font-medium text-slate-500 block">Credit Invoices</span>
          <div className="text-base sm:text-lg font-mono font-semibold text-slate-900">
            {filteredCreditSales.length} orders
          </div>
          <span className="text-[11px] text-slate-400 block">Invoiced on debt terms</span>
        </div>
      </div>

      {/* Sub Tabs Navigation */}
      <div className="flex border-b border-slate-200 text-xs">
        <button
          onClick={() => setActiveSubTab('balances')}
          className={`py-2 px-4 font-medium transition-colors border-b-2 -mb-[1px] cursor-pointer ${
            activeSubTab === 'balances'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Customer Balances ({customersWithDebts.length})
        </button>
        <button
          onClick={() => setActiveSubTab('payments')}
          className={`py-2 px-4 font-medium transition-colors border-b-2 -mb-[1px] cursor-pointer ${
            activeSubTab === 'payments'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Payment Collections ({filteredPayments.length})
        </button>
        <button
          onClick={() => setActiveSubTab('credit_sales')}
          className={`py-2 px-4 font-medium transition-colors border-b-2 -mb-[1px] cursor-pointer ${
            activeSubTab === 'credit_sales'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Credit Sales Feed ({filteredCreditSales.length})
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 p-3 rounded-lg shadow-xs flex flex-wrap items-center justify-between gap-3">
        {activeSubTab === 'balances' && (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-medium text-slate-600">Filter:</span>
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                filterType === 'all' ? 'bg-slate-900 text-white font-medium' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({customersWithDebts.length})
            </button>
            <button
              onClick={() => setFilterType('debtors')}
              className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                filterType === 'debtors' ? 'bg-rose-700 text-white font-medium' : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              Debtors
            </button>
            <button
              onClick={() => setFilterType('advance')}
              className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                filterType === 'advance' ? 'bg-emerald-800 text-white font-medium' : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              Advance Credits
            </button>
            <button
              onClick={() => setFilterType('cleared')}
              className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                filterType === 'cleared' ? 'bg-slate-800 text-white font-medium' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Cleared
            </button>
          </div>
        )}

        {/* Search */}
        <div className="flex items-center gap-2 border border-slate-200 px-2.5 py-1 rounded bg-slate-50 w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search records..."
            className="w-full text-xs bg-transparent focus:outline-none text-slate-900"
          />
        </div>
      </div>

      {/* Sub-View 1: Customer Balances Table */}
      {activeSubTab === 'balances' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Phone</th>
                <th className="p-3 text-right">Debit Balance</th>
                <th className="p-3 text-right">Credit Balance</th>
                <th className="p-3 text-right">Net Position (+ Advance / - Debt)</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredDebtorCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                    No customer debt records found.
                  </td>
                </tr>
              ) : (
                filteredDebtorCustomers.map((cust) => {
                  const bal = cust.accountBalance;
                  return (
                    <tr key={cust.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-semibold text-slate-900">
                        {cust.name}
                        {cust.company && <span className="block text-[11px] font-normal text-slate-500">{cust.company}</span>}
                      </td>
                      <td className="p-3 font-mono text-[11px] text-slate-600">{cust.phone || '—'}</td>
                      <td className="p-3 text-right font-mono font-medium text-slate-700">
                        ₦{cust.totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-right font-mono font-medium text-slate-700">
                        ₦{cust.totalCredit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-right">
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold border ${
                          bal > 0
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : bal < 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}>
                          {formatCustomerBalance(bal)} {bal > 0 ? '(Debt)' : bal < 0 ? '(Advance)' : '(Cleared)'}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenPay(cust)}
                            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            Pay
                          </button>
                          <button
                            onClick={() => setSelectedCustomerForStatement(cust)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium transition-colors border border-slate-200 cursor-pointer"
                          >
                            Ledger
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
      )}

      {/* Sub-View 2: Payment Receipts Table */}
      {activeSubTab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
              <tr>
                <th className="p-3">Date & Time</th>
                <th className="p-3">Receipt / Ref #</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Method / Reference</th>
                <th className="p-3 text-right">Amount (₦)</th>
                <th className="p-3 text-right">Balance After (+ Advance / - Debt)</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400 font-sans italic">
                    No payment receipts found.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 text-slate-500">{pay.date} {pay.time}</td>
                    <td className="p-3 font-semibold text-slate-900">{pay.receiptNo || pay.paymentNo}</td>
                    <td className="p-3 font-sans font-medium text-slate-900">{pay.customerName}</td>
                    <td className="p-3 font-sans text-slate-600">{pay.bankName || pay.paymentMethod}</td>
                    <td className="p-3 text-right font-semibold text-slate-900">
                      ₦{pay.amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right">
                      <span className={pay.balanceAfter > 0 ? 'text-rose-700' : pay.balanceAfter < 0 ? 'text-emerald-800' : 'text-slate-400'}>
                        {formatCustomerBalance(pay.balanceAfter)}
                      </span>
                    </td>
                    <td className="p-3 text-center font-sans">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedPaymentVoucher(pay)}
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium rounded border border-slate-200 cursor-pointer"
                        >
                          Voucher
                        </button>
                        <button
                          onClick={() =>
                            setEditingPaymentItem({
                              id: `pay-${pay.id}`,
                              source_id: Number(pay.id) || 0,
                              type: 'PAYMENT',
                              channel:
                                String(pay.channel || '').toLowerCase() === 'cash'
                                  ? 'cash'
                                  : String(pay.channel || '').toLowerCase() === 'official'
                                  ? 'official'
                                  : isCash
                                  ? 'cash'
                                  : 'official',
                              date: pay.date,
                              time: pay.time,
                              reference_no: pay.receiptNo || pay.paymentNo,
                              customer_id: pay.customerId,
                              customer_name: pay.customerName,
                              payment_method: pay.paymentMethod,
                              bank_name: pay.bankName,
                              status: 'COMPLETED',
                              settlement_status: 'SETTLED',
                              amount: pay.amount,
                              paid: pay.amount,
                              unpaid: 0,
                              debit: 0,
                              credit: pay.amount,
                              description: `Debt Payment Received (${pay.paymentMethod})`,
                              notes: pay.notes,
                              recorded_by: pay.receivedBy,
                            })
                          }
                          className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium rounded border border-amber-200 cursor-pointer inline-flex items-center gap-1"
                          title={isAdmin ? 'Edit payment' : 'Edit payment (Admin PIN required)'}
                        >
                          <EditPencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => {
                              requestAdminAuth({
                                title: 'Delete Customer Debt Payment',
                                description: `Payment Receipt #${pay.receiptNo || pay.paymentNo} - ${pay.customerName} (₦${pay.amount.toLocaleString()})`,
                                warning: 'Deleting this debt payment will reverse the credit from the customer account and re-instate the debt balance.',
                                onConfirm: () => deleteCustomerPayment(pay.id)
                              });
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Admin Only: Delete payment"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Sub-View 3: Credit Invoices Table */}
      {activeSubTab === 'credit_sales' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Invoice #</th>
                <th className="p-3">Customer</th>
                <th className="p-3 text-right">Invoiced (₦)</th>
                <th className="p-3 text-right">Paid on Spot (₦)</th>
                <th className="p-3 text-right">Debt Incurred (₦)</th>
                <th className="p-3 text-center">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs">
              {filteredCreditSales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400 font-sans italic">
                    No credit sales found.
                  </td>
                </tr>
              ) : (
                filteredCreditSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 text-slate-500">{sale.date}</td>
                    <td className="p-3 font-semibold text-slate-900">{sale.receiptNo || sale.id}</td>
                    <td className="p-3 font-sans font-medium text-slate-900">{sale.customerName}</td>
                    <td className="p-3 text-right font-medium text-slate-900">
                      ₦{customerCardSaleCharge(sale.subtotal, sale.grandTotal, sale.cardBillingBasis ?? 'total').toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-medium text-emerald-700">
                      ₦{customerCardSpotPaid(sale.subtotal, sale.grandTotal, sale.amountPaid, sale.changeDue, sale.settlementStatus, sale.cardBillingBasis ?? 'total').toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-semibold text-amber-800">
                      ₦{customerCardUnpaid(sale.subtotal, sale.grandTotal, sale.amountPaid, sale.changeDue, sale.settlementStatus, sale.cardBillingBasis ?? 'total').toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-center font-sans">
                      <button
                        onClick={() => openReceipt(sale)}
                        className="p-1 text-slate-400 hover:text-slate-800 transition-colors inline-flex items-center"
                        title="View receipt"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Extracted Shared Modals */}
      <AddDebtModal 
        isOpen={showAddDebtModal} 
        onClose={() => setShowAddDebtModal(false)} 
      />

      <RecordPaymentModal 
        isOpen={showPaymentModal} 
        customerId={payCustomerId} 
        onClose={() => setShowPaymentModal(false)} 
      />

      <CustomerLedgerModal 
        customer={selectedCustomerForStatement} 
        onClose={() => setSelectedCustomerForStatement(null)} 
      />

      <PaymentVoucherModal 
        voucher={selectedPaymentVoucher} 
        onClose={() => setSelectedPaymentVoucher(null)} 
      />

      <EditPaymentOrEntryModal
        item={editingPaymentItem}
        activeChannel={isCash ? 'cash' : 'official'}
        onClose={() => setEditingPaymentItem(null)}
      />
    </div>
  );
};
