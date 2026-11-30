import React, { useState, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { NIGERIAN_BANKS } from './NigerianBanks';

interface RecordPaymentModalProps {
  isOpen: boolean;
  customerId: string;
  onClose: () => void;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  customerId,
  onClose,
}) => {
  const { customers, recordCustomerPayment, getCustomerDebtBalance, systemScope } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const defaultMethod = isOfficial ? 'BANK' : 'CASH';

  const [amount, setAmount] = useState<number>(0);
  const [method, setMethod] = useState<'CASH' | 'BANK' | 'CHEQUE'>(defaultMethod);
  const [bankName, setBankName] = useState<string>('Access Bank Plc');
  const [customBank, setCustomBank] = useState<string>('');
  const [receiptNo, setReceiptNo] = useState<string>('');
  const [refNo, setRefNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);

  const customer = customers.find((c) => c.id === customerId);
  const targetMode = isOfficial ? 'VAT' : (isCash ? 'NON_VAT' : 'ALL');
  const currentBalance = customerId ? getCustomerDebtBalance(customerId, targetMode) : 0;

  useEffect(() => {
    if (isOpen && customerId) {
      setMethod(isOfficial ? 'BANK' : 'CASH');
      const bal = getCustomerDebtBalance(customerId, targetMode);
      setAmount(bal > 0 ? bal : 0);
    }
  }, [isOpen, customerId, isOfficial, targetMode]);

  if (!isOpen || !customer) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) {
      alert('Payment amount must be greater than 0');
      return;
    }

    const effectiveBank = method === 'CASH' ? undefined : (bankName === 'Other / Custom Bank' ? customBank : bankName);

    recordCustomerPayment({
      customerId: customer.id,
      customerName: customer.name,
      amount,
      paymentMethod: method,
      bankName: effectiveBank,
      receiptNo: receiptNo.trim() || undefined,
      referenceNo: refNo.trim() || undefined,
      notes: notes.trim() || undefined,
      date,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-lg max-w-md w-full p-5 space-y-4">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <h3 className="font-semibold text-sm text-slate-900">Record Customer Payment</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xs font-semibold">
            ✕
          </button>
        </div>

        {/* Current Balance Overview */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">Customer:</span>
            <span className="font-semibold text-slate-900">{customer.name}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-500">Current Balance:</span>
            <span className="font-mono font-medium">
              {currentBalance > 0 ? (
                <span className="text-rose-700 font-bold">-₦{currentBalance.toLocaleString()} (Owes Debt)</span>
              ) : currentBalance < 0 ? (
                <span className="text-emerald-700 font-bold">+₦{Math.abs(currentBalance).toLocaleString()} (In Credit Deposit)</span>
              ) : (
                <span className="text-slate-500">₦0.00 (Cleared)</span>
              )}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Amount (₦) *</label>
            <input
              type="number"
              min="1"
              step="any"
              required
              value={amount || ''}
              onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
              placeholder="e.g. 50000"
              className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 font-semibold focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Channel *</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as any)}
                disabled={isOfficial || isCash}
                className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-slate-400 disabled:bg-slate-100 disabled:text-slate-600"
              >
                {isOfficial && (
                  <>
                    <option value="BANK">Bank Transfer</option>
                    <option value="CHEQUE">Bank Cheque</option>
                  </>
                )}
                {isCash && (
                  <option value="CASH">Cash Payment</option>
                )}
                {!isOfficial && !isCash && (
                  <>
                    <option value="CASH">Cash Payment</option>
                    <option value="BANK">Bank Transfer</option>
                    <option value="CHEQUE">Bank Cheque</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          {(method === 'BANK' || method === 'CHEQUE') && (
            <div className="space-y-2 p-2.5 bg-slate-50 border border-slate-200 rounded">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Destination Bank *</label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full border border-slate-200 p-1.5 text-xs rounded bg-white text-slate-900 font-medium"
                >
                  {NIGERIAN_BANKS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              {bankName === 'Other / Custom Bank' && (
                <div>
                  <input
                    type="text"
                    placeholder="Enter bank name..."
                    value={customBank}
                    onChange={(e) => setCustomBank(e.target.value)}
                    className="w-full border border-slate-200 p-1.5 text-xs rounded bg-white text-slate-900"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Receipt # (Optional)</label>
              <input
                type="text"
                value={receiptNo}
                onChange={(e) => setReceiptNo(e.target.value)}
                placeholder="e.g. RCP-00123"
                className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 text-xs"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Bank Reference</label>
              <input
                type="text"
                placeholder="e.g. TRF-99281"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Notes</label>
            <input
              type="text"
              placeholder="e.g. Payment for invoice or advance deposit"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 text-xs"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-slate-200 text-slate-700 text-xs font-medium rounded hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded transition-colors"
            >
              Confirm Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
