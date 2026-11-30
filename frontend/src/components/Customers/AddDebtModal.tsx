import React, { useState, useEffect, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';

interface AddDebtModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddDebtModal: React.FC<AddDebtModalProps> = ({ isOpen, onClose }) => {
  const { customers, addPreviousDebt, requestAdminAuth } = useERP();

  const sortedCustomers = useMemo(() => {
    return [...customers].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [customers]);

  const [customerId, setCustomerId] = useState<string>(sortedCustomers[0]?.id || '');
  const [amount, setAmount] = useState<number>(0);
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setAmount(0);
      setNotes('');
      setDate(new Date().toISOString().split('T')[0]);
      if (sortedCustomers.length > 0) {
        setCustomerId(sortedCustomers[0].id);
      }
    }
  }, [isOpen, sortedCustomers]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || amount <= 0) {
      alert('Please select a customer and enter a valid debt amount');
      return;
    }

    const targetCust = customers.find(c => c.id === customerId);

    requestAdminAuth({
      title: 'Authorize Balance B/F Adjustment',
      description: `Customer: ${targetCust?.name || customerId} - Amount: ₦${amount.toLocaleString()}`,
      warning: `Adjusting balance brought forward by ₦${amount.toLocaleString()} directly alters customer ledger accounting records. Admin PIN is required.`,
      onConfirm: () => {
        addPreviousDebt(customerId, amount, notes.trim() || undefined, date);
        setAmount(0);
        setNotes('');
        onClose();
      }
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <h3 className="font-semibold text-sm text-slate-900">Adjust Customer Balance B/F</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xs font-semibold">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Customer Account *</label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-slate-400"
            >
              {sortedCustomers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Debt Amount (₦) *</label>
            <input
              type="number"
              step="any"
              min="1"
              required
              value={amount || ''}
              onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
              placeholder="e.g. 50000"
              className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 font-semibold focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Adjustment Reason / Notes</label>
            <input
              type="text"
              placeholder="e.g. Prior opening balance carried forward from old physical ledger"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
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
              Post Adjustment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
