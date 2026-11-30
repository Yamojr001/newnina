import React, { useState } from 'react';
import { Customer } from '../../types';
import { useERP } from '../../context/ERPContext';
import { AlterBalanceModal } from './AlterBalanceModal';
import { Printer, Lock, Key, Check } from 'iconoir-react';

interface CustomerLedgerModalProps {
  customer: Customer | null;
  onClose: () => void;
}

export const CustomerLedgerModal: React.FC<CustomerLedgerModalProps> = ({ customer, onClose }) => {
  const { getCustomerDebtBalance, getCustomerLedger, systemScope, systemSettings, sales, customerPayments, currentUser } = useERP();

  const [activeTab, setActiveTab] = useState<'AUTO' | 'OFFICIAL' | 'CASH' | 'MERGED'>('AUTO');
  const [showAlterModal, setShowAlterModal] = useState<boolean>(false);

  if (!customer) return null;

  // Resolve effective channel filter - strictly lock if not in merged scope
  const effectiveMode = systemScope === 'official'
    ? 'VAT'
    : systemScope === 'cash'
    ? 'NON_VAT'
    : (activeTab === 'OFFICIAL' ? 'VAT' : (activeTab === 'CASH' ? 'NON_VAT' : 'ALL'));

  const bal = getCustomerDebtBalance(customer.id, effectiveMode);
  const ledger = getCustomerLedger(customer.id, effectiveMode);

  const officialBal = getCustomerDebtBalance(customer.id, 'VAT');
  const cashBal = getCustomerDebtBalance(customer.id, 'NON_VAT');
  const mergedBal = Math.round((officialBal + cashBal) * 100) / 100;

  const officialOpening = customer.official_opening_debt !== undefined ? customer.official_opening_debt : (customer.openingDebt || 0);
  const cashOpening = customer.cash_opening_debt !== undefined ? customer.cash_opening_debt : 0;
  const mergedOpening = officialOpening + cashOpening;

  const currentOpening = effectiveMode === 'VAT' ? officialOpening : (effectiveMode === 'NON_VAT' ? cashOpening : mergedOpening);

  // Compute Purchases and Payments for this customer
  const isCust = (recCustId?: string, recCustName?: string) => {
    if (recCustId && recCustId === customer.id) return true;
    if (recCustName) {
      const lower = recCustName.toLowerCase();
      if (lower === customer.name.toLowerCase()) return true;
      if (customer.company && lower.includes(customer.company.toLowerCase())) return true;
    }
    return false;
  };

  const custSales = sales.filter(s => {
    if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
    return isCust(s.customerId, s.customerName);
  });

  const officialSales = custSales.filter(s => s.vatMode === 'VAT' || s.isVat === true || s.paymentChannel === 'BANK');
  const cashSales = custSales.filter(s => s.vatMode === 'NON_VAT' || (s.isVat === false && s.vatMode !== 'VAT' && s.paymentChannel !== 'BANK'));

  const rawOfficialPurchases = officialSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
  const rawOfficialSpotPaid = officialSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);

  const rawCashPurchases = cashSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
  const rawCashSpotPaid = cashSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);

  const custPayments = customerPayments.filter(p => isCust(p.customerId, p.customerName));
  const rawOfficialDirectPaid = custPayments
    .filter(p => p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT' || p.channel === 'official')
    .reduce((sum, p) => sum + (p.amount || 0), 0);
  const rawCashDirectPaid = custPayments
    .filter(p => p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT' || p.channel === 'cash')
    .reduce((sum, p) => sum + (p.amount || 0), 0);

  const officialPurchases = customer.official_purchases !== undefined ? Number(customer.official_purchases) : rawOfficialPurchases;
  const cashPurchases = customer.cash_purchases !== undefined ? Number(customer.cash_purchases) : rawCashPurchases;

  const officialTotalPaid = customer.official_paid !== undefined ? Number(customer.official_paid) : (rawOfficialSpotPaid + rawOfficialDirectPaid);
  const cashTotalPaid = customer.cash_paid !== undefined ? Number(customer.cash_paid) : (rawCashSpotPaid + rawCashDirectPaid);

  const totalPurchases = customer.total_purchases !== undefined ? Number(customer.total_purchases) : (officialPurchases + cashPurchases);
  const totalPaid = customer.total_paid !== undefined ? Number(customer.total_paid) : (officialTotalPaid + cashTotalPaid);

  const currentPurchases = effectiveMode === 'VAT' ? officialPurchases : (effectiveMode === 'NON_VAT' ? cashPurchases : totalPurchases);
  const currentPaid = effectiveMode === 'VAT' ? officialTotalPaid : (effectiveMode === 'NON_VAT' ? cashTotalPaid : totalPaid);

  const isTallied = Math.abs((currentOpening + currentPurchases - currentPaid) - bal) < 0.05;

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-4xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-base text-slate-900">
                Customer Ledger Statement: {customer.name}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {customer.company || 'Direct Account'} {customer.phone ? `• Tel: ${customer.phone}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAlterModal(true)}
              disabled={systemScope === 'merged' && currentUser.role !== 'admin'}
              className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded flex items-center gap-1.5 border border-amber-200 transition-colors cursor-pointer"
              title="Alter Opening Balance or reconcile card"
            >
              <span>Alter Balance</span>
              {((systemSettings.official_balance_locked && effectiveMode === 'VAT') ||
                (systemSettings.cash_balance_locked && effectiveMode === 'NON_VAT')) && (
                <Lock className="w-3 h-3 text-amber-700" />
              )}
            </button>
            <button
              onClick={() => window.print()}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 text-xs font-semibold p-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Channel Statement Filter Tabs (Visible ONLY in Merged / Executive Scope) */}
        {systemScope === 'merged' ? (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded border border-slate-200 text-xs font-medium">
            <button
              onClick={() => setActiveTab('MERGED')}
              className={`px-3 py-1 rounded transition-all cursor-pointer ${
                effectiveMode === 'ALL' ? 'bg-white text-slate-900 font-bold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Consolidated Statement
            </button>
            <button
              onClick={() => setActiveTab('OFFICIAL')}
              className={`px-3 py-1 rounded transition-all cursor-pointer ${
                effectiveMode === 'VAT' ? 'bg-slate-900 text-white font-bold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ledger 1
            </button>
            <button
              onClick={() => setActiveTab('CASH')}
              className={`px-3 py-1 rounded transition-all cursor-pointer ${
                effectiveMode === 'NON_VAT' ? 'bg-slate-900 text-white font-bold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ledger 2
            </button>
          </div>
        ) : null}

        {/* Customer Metrics Grid: Purchases, Paid, Opening Balance B/F, Net Debt */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          {/* Card 1: Total Purchases */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              Total Purchases
            </span>
            <div className="font-mono text-base font-semibold text-slate-900 mt-0.5">
              ₦{currentPurchases.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </div>
            {effectiveMode === 'ALL' ? (
              <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                L1: ₦{officialPurchases.toLocaleString('en-NG', { maximumFractionDigits: 0 })} • L2: ₦{cashPurchases.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 block mt-1">
                Invoiced sales orders
              </span>
            )}
          </div>

          {/* Card 2: Total Payments */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              Total Paid
            </span>
            <div className="font-mono text-base font-semibold text-emerald-700 mt-0.5">
              ₦{currentPaid.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </div>
            {effectiveMode === 'ALL' ? (
              <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                L1: ₦{officialTotalPaid.toLocaleString('en-NG', { maximumFractionDigits: 0 })} • L2: ₦{cashTotalPaid.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 block mt-1">
                Spot paid + debt receipts
              </span>
            )}
          </div>

          {/* Card 3: Opening Balance */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              Opening Balance B/F
            </span>
            <div className="font-mono text-base font-semibold text-slate-800 mt-0.5">
              ₦{currentOpening.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </div>
            {effectiveMode === 'ALL' ? (
              <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                L1: ₦{officialOpening.toLocaleString('en-NG', { maximumFractionDigits: 0 })} • L2: ₦{cashOpening.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 block mt-1">
                Registered opening debt
              </span>
            )}
          </div>

          {/* Card 4: Net Balance */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 block">
                Current Net Balance
              </span>
              {isTallied && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded">
                  ✓ Reconciled
                </span>
              )}
            </div>
            <div className="font-mono text-base font-semibold mt-0.5">
              {bal > 0 ? (
                <span className="text-rose-700">-₦{bal.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Debt)</span>
              ) : bal < 0 ? (
                <span className="text-emerald-700">+₦{Math.abs(bal).toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Advance)</span>
              ) : (
                <span className="text-slate-600">₦0.00 (Cleared)</span>
              )}
            </div>
            {effectiveMode === 'ALL' ? (
              <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                L1 Debt: ₦{officialBal.toLocaleString('en-NG', { maximumFractionDigits: 0 })} • L2: ₦{cashBal.toLocaleString('en-NG', { maximumFractionDigits: 0 })}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 block mt-1">
                B/F + Purchases - Paid = Net
              </span>
            )}
          </div>
        </div>

        {/* Statement Table */}
        <div className="overflow-y-auto flex-1 border border-slate-200 rounded">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-medium text-slate-600 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="p-2.5 font-medium">Date</th>
                <th className="p-2.5 font-medium">Ref #</th>
                {systemScope === 'merged' && <th className="p-2.5 font-medium">Channel</th>}
                <th className="p-2.5 font-medium">Description</th>
                <th className="p-2.5 font-medium text-right text-rose-700">Debit / Debt (-)</th>
                <th className="p-2.5 font-medium text-right text-emerald-700">Credit / Paid (+)</th>
                <th className="p-2.5 font-medium text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs text-slate-700">
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={systemScope === 'merged' ? 7 : 6} className="p-6 text-center text-slate-400 font-sans italic">
                    No ledger entries recorded for this channel scope.
                  </td>
                </tr>
              ) : (
                ledger.map((entry) => {
                  const isOfficialEntry = entry.isVat || entry.paymentMethod === 'BANK' || entry.paymentMethod === 'CHEQUE' || entry.vatMode === 'VAT';
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-2.5 text-slate-500">{entry.date}</td>
                      <td className="p-2.5 font-semibold text-slate-900">{entry.referenceNo}</td>
                      {systemScope === 'merged' && (
                        <td className="p-2.5 font-sans">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                            {isOfficialEntry ? 'INV' : 'CSH'}
                          </span>
                        </td>
                      )}
                      <td className="p-2.5 font-sans text-slate-800">{entry.description}</td>
                      <td className="p-2.5 text-right font-medium text-rose-700">
                        {entry.debit > 0 ? `-₦${entry.debit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-medium text-emerald-700">
                        {entry.credit > 0 ? `+₦${entry.credit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-semibold">
                        {entry.runningBalance !== undefined ? (
                          entry.runningBalance > 0 ? (
                            <span className="text-rose-700">-₦{entry.runningBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                          ) : entry.runningBalance < 0 ? (
                            <span className="text-emerald-700">+₦{Math.abs(entry.runningBalance).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                          ) : (
                            <span className="text-slate-600">₦0.00</span>
                          )
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-2 flex justify-end border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      <AlterBalanceModal
        isOpen={showAlterModal}
        customer={customer}
        onClose={() => setShowAlterModal(false)}
      />
    </div>
  );
};
