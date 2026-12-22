import React, { useState, useEffect, useCallback } from 'react';
import { Customer, CustomerLedgerEntry } from '../../types';
import { useERP } from '../../context/ERPContext';
import { apiClient } from '../../services/apiClient';
import { AlterBalanceModal } from './AlterBalanceModal';
import { Printer, Lock, Refresh } from 'iconoir-react';
import { formatCustomerBalance } from '../../utils/customerBalance';

interface CustomerLedgerModalProps {
  customer: Customer | null;
  onClose: () => void;
}

interface RemoteLedgerPayload {
  opening_debt: number;
  registered_opening_debt?: number;
  purchases: number;
  paid: number;
  adjustments: number;
  current_balance: number;
  is_date_filtered?: boolean;
  from_date?: string | null;
  to_date?: string | null;
  channel: 'official' | 'cash' | 'merged';
  ledger: Array<{
    id: string;
    channel: 'official' | 'cash';
    date: string;
    time?: string;
    type: string;
    reference_no: string;
    description: string;
    debit: number;
    credit: number;
    running_balance: number;
    payment_method?: string;
    recorded_by?: string;
    notes?: string | null;
  }>;
}

const toLocalIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const CustomerLedgerModal: React.FC<CustomerLedgerModalProps> = ({ customer, onClose }) => {
  const { getCustomerDebtBalance, getCustomerLedger, systemScope, systemSettings, customers } = useERP();

  // Strictly keep Ledger 1 (Official) and Ledger 2 (Cash) separated — never mix two different channel ledgers
  const [selectedMergedChannel, setSelectedMergedChannel] = useState<'official' | 'cash'>('official');
  const [showAlterModal, setShowAlterModal] = useState<boolean>(false);
  const [remoteData, setRemoteData] = useState<RemoteLedgerPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [datePreset, setDatePreset] = useState<'all' | 'month' | 'year' | 'custom'>('all');

  const liveCustomer = customer ? (customers.find(c => c.id === customer.id) || customer) : null;
  const activeChannel: 'official' | 'cash' =
    systemScope === 'official'
      ? 'official'
      : systemScope === 'cash'
      ? 'cash'
      : selectedMergedChannel;

  const effectiveMode: 'VAT' | 'NON_VAT' = activeChannel === 'official' ? 'VAT' : 'NON_VAT';
  const isDateFiltered = fromDate !== '' || toDate !== '';

  const applyDatePreset = (preset: 'all' | 'month' | 'year') => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toLocalIso(start));
      setToDate(toLocalIso(now));
    } else if (preset === 'year') {
      setFromDate(`${now.getFullYear()}-01-01`);
      setToDate(`${now.getFullYear()}-12-31`);
    }
  };

  const fetchLedger = useCallback(async () => {
    if (!liveCustomer) return;
    setIsLoading(true);
    try {
      const res: RemoteLedgerPayload = await apiClient.getCustomerLedger(
        liveCustomer.id,
        systemScope === 'merged' ? activeChannel : undefined,
        fromDate || undefined,
        toDate || undefined
      );
      if (res && Array.isArray(res.ledger)) {
        setRemoteData(res);
      }
    } catch (err) {
      console.warn('[CustomerLedgerModal] Falling back to local ledger:', err);
      setRemoteData(null);
    } finally {
      setIsLoading(false);
    }
  }, [liveCustomer?.id, activeChannel, systemScope, fromDate, toDate]);

  useEffect(() => {
    setFromDate('');
    setToDate('');
    setDatePreset('all');
  }, [customer?.id]);

  useEffect(() => {
    if (liveCustomer) {
      setRemoteData(null);
      fetchLedger();
    }
  }, [liveCustomer?.id, activeChannel, fromDate, toDate, fetchLedger]);

  if (!liveCustomer) return null;

  // Fallback local ledger if offline
  const localLedger: CustomerLedgerEntry[] = getCustomerLedger(liveCustomer.id, effectiveMode);
  const localBal = getCustomerDebtBalance(liveCustomer.id, effectiveMode);

  const officialBal = getCustomerDebtBalance(liveCustomer.id, 'VAT');
  const cashBal = getCustomerDebtBalance(liveCustomer.id, 'NON_VAT');

  const currentOpening = remoteData !== null
    ? Number(remoteData.opening_debt) || 0
    : (activeChannel === 'official'
        ? (liveCustomer.official_opening_debt ?? liveCustomer.openingDebt ?? 0)
        : (liveCustomer.cash_opening_debt ?? 0));

  const currentPurchases = remoteData !== null
    ? Number(remoteData.purchases) || 0
    : (activeChannel === 'official'
        ? (liveCustomer.official_purchases ?? liveCustomer.purchases ?? 0)
        : (liveCustomer.cash_purchases ?? liveCustomer.purchases ?? 0));

  const currentPaid = remoteData !== null
    ? Number(remoteData.paid) || 0
    : (activeChannel === 'official'
        ? (liveCustomer.official_paid ?? liveCustomer.paid ?? 0)
        : (liveCustomer.cash_paid ?? liveCustomer.paid ?? 0));

  const currentAdjustments = remoteData !== null
    ? Number(remoteData.adjustments) || 0
    : (activeChannel === 'official'
        ? (liveCustomer.official_adjustments ?? liveCustomer.adjustments ?? 0)
        : (liveCustomer.cash_adjustments ?? liveCustomer.adjustments ?? 0));

  const bal = remoteData !== null ? Number(remoteData.current_balance) || 0 : localBal;

  const displayRows = remoteData !== null
    ? remoteData.ledger.map(r => ({
        id: r.id,
        date: r.date,
        referenceNo: r.reference_no,
        type: r.type,
        description: r.description,
        notes: r.notes || undefined,
        debit: Number(r.debit) || 0,
        credit: Number(r.credit) || 0,
        runningBalance: Number(r.running_balance) || 0,
        recordedBy: r.recorded_by,
      }))
    : localLedger.map(e => ({
        id: e.id,
        date: e.date,
        referenceNo: e.referenceNo,
        type: e.type,
        description: e.description,
        notes: e.notes,
        debit: e.debit || 0,
        credit: e.credit || 0,
        runningBalance: e.runningBalance ?? 0,
        recordedBy: e.recordedBy,
      }));

  const isTallied = Math.abs((currentOpening + currentPurchases + currentAdjustments - currentPaid) - bal) < 0.05;

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-4xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              Customer Ledger Statement: {liveCustomer.name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {liveCustomer.company || 'Direct Account'} {liveCustomer.phone ? `• Tel: ${liveCustomer.phone}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchLedger}
              disabled={isLoading}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh statement from server"
            >
              <Refresh className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowAlterModal(true)}
              className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded flex items-center gap-1.5 border border-amber-200 transition-colors cursor-pointer"
              title="Set absolute current balance or alter opening balance"
            >
              <span>Alter / Override Balance</span>
              {((systemSettings?.official_balance_locked && activeChannel === 'official') ||
                (systemSettings?.cash_balance_locked && activeChannel === 'cash')) && (
                <Lock className="w-3 h-3 text-amber-700" />
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 text-xs font-semibold p-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Strictly Separate Ledger Tabs (Visible ONLY in Admin / Merged Scope) */}
        {systemScope === 'merged' && (
          <div className="flex items-center justify-between gap-2 bg-slate-100 p-1 rounded border border-slate-200 text-xs font-medium">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedMergedChannel('official')}
                className={`px-3 py-1.5 rounded transition-all cursor-pointer flex items-center gap-2 ${
                  activeChannel === 'official' ? 'bg-slate-900 text-white font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Ledger 1 (INV)</span>
                <span className={`font-mono text-[11px] ${activeChannel === 'official' ? 'text-slate-200' : 'text-slate-500'}`}>
                  {formatCustomerBalance(officialBal, 2)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMergedChannel('cash')}
                className={`px-3 py-1.5 rounded transition-all cursor-pointer flex items-center gap-2 ${
                  activeChannel === 'cash' ? 'bg-amber-900 text-white font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Ledger 2 (CSH)</span>
                <span className={`font-mono text-[11px] ${activeChannel === 'cash' ? 'text-amber-100' : 'text-slate-500'}`}>
                  {formatCustomerBalance(cashBal, 2)}
                </span>
              </button>
            </div>
            <span className="text-[11px] text-slate-500 px-2 hidden sm:inline">
              Separate channel ledgers — never cross-matched
            </span>
          </div>
        )}

        {/* Date Filter Bar — Filters Purchases & Payments only; Balance always stays Entire All-Time */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded border border-slate-200 text-xs print:hidden">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: 'All Time' },
              { id: 'month', label: 'This Month' },
              { id: 'year', label: `Year ${new Date().getFullYear()}` },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyDatePreset(p.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  datePreset === p.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="flex items-center gap-1">
              <span className="text-slate-500">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setFromDate(e.target.value);
                }}
                className="border border-slate-200 rounded px-1.5 py-0.5 font-mono text-[11px] bg-white text-slate-800"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-slate-500">To</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setToDate(e.target.value);
                }}
                className="border border-slate-200 rounded px-1.5 py-0.5 font-mono text-[11px] bg-white text-slate-800"
              />
            </div>
            {isDateFiltered && (
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Show All
              </button>
            )}
          </div>
        </div>

        {/* Customer Metrics Grid */}
        <div className={`grid grid-cols-2 ${Math.abs(currentAdjustments) > 0.004 ? 'md:grid-cols-5' : 'md:grid-cols-4'} gap-2.5`}>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              {isDateFiltered && fromDate ? 'Balance B/F (Period)' : 'Opening Balance B/F'}
            </span>
            <div className="font-mono text-base font-semibold text-slate-800 mt-0.5">
              {formatCustomerBalance(currentOpening)}
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              {isDateFiltered && fromDate ? `Cumulative before ${fromDate}` : 'Registered opening balance'}
            </span>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              {isDateFiltered ? 'Purchases (Period)' : 'Total Purchases'}
            </span>
            <div className="font-mono text-base font-semibold text-slate-900 mt-0.5">
              ₦{currentPurchases.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              {isDateFiltered ? 'Filtered date range only' : 'All invoiced sales orders'}
            </span>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[11px] font-medium text-slate-500 block">
              {isDateFiltered ? 'Total Paid (Period)' : 'Total Paid'}
            </span>
            <div className="font-mono text-base font-semibold text-emerald-700 mt-0.5">
              ₦{currentPaid.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              {isDateFiltered ? 'Filtered date range only' : 'Spot paid + debt receipts'}
            </span>
          </div>

          {Math.abs(currentAdjustments) > 0.004 && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg">
              <span className="text-[11px] font-medium text-amber-800 block">
                Overrides / Adjustments
              </span>
              <div className="font-mono text-base font-semibold text-amber-900 mt-0.5">
                {formatCustomerBalance(currentAdjustments)}
              </div>
              <span className="text-[10px] text-amber-700 block mt-1">
                {isDateFiltered ? 'Overrides in selected period' : 'Admin track overrides'}
              </span>
            </div>
          )}

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-slate-500 block">
                Total Balance (Entire)
              </span>
              {!isDateFiltered && isTallied && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded shrink-0">
                  ✓ Reconciled
                </span>
              )}
            </div>
            <div className="font-mono text-base font-semibold mt-0.5">
              <span className={bal > 0 ? 'text-rose-700' : bal < 0 ? 'text-emerald-700' : 'text-slate-600'}>
                {formatCustomerBalance(bal)} {bal > 0 ? '(Debt)' : bal < 0 ? '(Advance)' : '(Cleared)'}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              {isDateFiltered
                ? 'Entire all-time account balance'
                : Math.abs(currentAdjustments) > 0.004
                ? 'B/F + Purchases + Overrides - Paid'
                : 'B/F + Purchases - Paid = Net'}
            </span>
          </div>
        </div>

        {/* Statement Table */}
        <div className="overflow-y-auto flex-1 border border-slate-200 rounded">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-medium text-slate-600 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="p-2.5 font-medium">Date</th>
                <th className="p-2.5 font-medium">Ref #</th>
                <th className="p-2.5 font-medium">Description</th>
                <th className="p-2.5 font-medium text-right text-rose-700">Debit / Debt (-)</th>
                <th className="p-2.5 font-medium text-right text-emerald-700">Credit / Paid (+)</th>
                <th className="p-2.5 font-medium text-right">Running Balance (+ Advance / - Debt)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs text-slate-700">
              {isLoading && displayRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400 font-sans">
                    Loading authoritative ledger statement...
                  </td>
                </tr>
              ) : displayRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400 font-sans italic">
                    No ledger entries recorded for this ledger.
                  </td>
                </tr>
              ) : (
                displayRows.map((entry) => {
                  const isOverride = entry.type === 'BALANCE_OVERRIDE' || entry.type === 'BALANCE_OVERRIDE_CLEAR';
                  return (
                    <tr key={entry.id} className={isOverride ? 'bg-amber-50/50 hover:bg-amber-50 transition-colors' : 'hover:bg-slate-50/80 transition-colors'}>
                      <td className="p-2.5 text-slate-500 whitespace-nowrap">{entry.date}</td>
                      <td className="p-2.5 font-semibold text-slate-900 whitespace-nowrap">{entry.referenceNo}</td>
                      <td className="p-2.5 font-sans text-slate-800">
                        <div className={isOverride ? 'font-medium text-amber-950' : ''}>{entry.description}</div>
                        {entry.notes && !entry.description.includes(entry.notes) && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{entry.notes}</div>
                        )}
                      </td>
                      <td className="p-2.5 text-right font-medium text-rose-700 whitespace-nowrap">
                        {entry.debit > 0 ? `-₦${entry.debit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-medium text-emerald-700 whitespace-nowrap">
                        {entry.credit > 0 ? `+₦${entry.credit.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-semibold whitespace-nowrap">
                        <span className={entry.runningBalance > 0 ? 'text-rose-700' : entry.runningBalance < 0 ? 'text-emerald-700' : 'text-slate-600'}>
                          {formatCustomerBalance(entry.runningBalance)}
                        </span>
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
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      <AlterBalanceModal
        isOpen={showAlterModal}
        customer={liveCustomer}
        initialChannel={activeChannel}
        onSuccess={fetchLedger}
        onClose={() => setShowAlterModal(false)}
      />
    </div>
  );
};
