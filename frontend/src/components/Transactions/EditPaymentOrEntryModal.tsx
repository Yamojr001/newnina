import React, { useState, useEffect } from 'react';
import { AllTransactionItem, Customer } from '../../types';
import { useERP } from '../../context/ERPContext';
import { Key, WarningTriangle, Check } from 'iconoir-react';

interface EditPaymentOrEntryModalProps {
  item: AllTransactionItem | null;
  activeChannel: 'official' | 'cash';
  onClose: () => void;
  onSuccess?: () => void;
}

export const EditPaymentOrEntryModal: React.FC<EditPaymentOrEntryModalProps> = ({
  item,
  activeChannel,
  onClose,
  onSuccess,
}) => {
  const {
    currentUser,
    customers,
    updateCustomerPayment,
    updateLedgerEntry,
  } = useERP();

  const isAdmin = currentUser.role === 'admin';
  const isPayment = item?.type === 'PAYMENT';
  const itemChannel: 'official' | 'cash' =
    item?.channel === 'cash'
      ? 'cash'
      : item?.channel === 'official'
      ? 'official'
      : activeChannel;

  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [date, setDate] = useState<string>('');
  const [time, setTime] = useState<string>('');

  // Payment-specific fields
  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK' | 'CHEQUE'>('BANK');
  const [bankName, setBankName] = useState<string>('');
  const [bankRefNo, setBankRefNo] = useState<string>('');

  // Override / Adjustment fields
  const [debit, setDebit] = useState<string>('0');
  const [credit, setCredit] = useState<string>('0');
  const [description, setDescription] = useState<string>('');

  // Shared fields
  const [notes, setNotes] = useState<string>('');
  const [staffName, setStaffName] = useState<string>('');
  const [adminPin, setAdminPin] = useState<string>('');

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setCustomerId(item.customer_id || '');
    setCustomerName(item.customer_name || '');
    setDate((item.date || '').substring(0, 10));
    setTime(item.time || '12:00:00');
    setAmount(String(item.amount ?? 0));
    const pm = (item.payment_method || '').toUpperCase();
    if (itemChannel === 'official') {
      setPaymentMethod(pm === 'CHEQUE' ? 'CHEQUE' : 'BANK');
    } else {
      setPaymentMethod('CASH');
    }
    setBankName(item.bank_name || '');
    setBankRefNo('');
    setDebit(String(item.debit ?? 0));
    setCredit(String(item.credit ?? 0));
    setDescription(item.description || '');
    setNotes(item.notes || '');
    setStaffName(item.recorded_by || '');
    setAdminPin('');
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [item, itemChannel]);

  if (!item) return null;

  const activeCustomers: Customer[] = [...customers]
    .filter((c) => !c.isDeleted && c.status !== 'ARCHIVED')
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!customerName.trim()) {
      setErrorMsg('Customer name is required.');
      return;
    }

    if (!isAdmin && (!adminPin.trim() || adminPin.trim().length < 4)) {
      setErrorMsg('Admin Authorization PIN or Admin Password is required to save edits.');
      return;
    }

    const matchedByName = activeCustomers.find(
      (c) => c.name.toLowerCase() === customerName.trim().toLowerCase()
    );
    const resolvedCustomerId = matchedByName ? matchedByName.id : customerId || null;

    setIsSaving(true);
    try {
      if (isPayment) {
        const parsedAmount = parseFloat(amount);
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
          setErrorMsg('Enter a valid payment amount greater than zero.');
          setIsSaving(false);
          return;
        }

        await updateCustomerPayment(String(item.source_id), {
          customer_id: resolvedCustomerId,
          customer_name: customerName.trim(),
          amount: parsedAmount,
          date,
          time: time.trim() || undefined,
          payment_method: paymentMethod,
          bank_name: itemChannel === 'official' ? bankName.trim() || null : null,
          bank_ref_no: itemChannel === 'official' ? bankRefNo.trim() || null : null,
          received_by: staffName.trim() || undefined,
          notes: notes.trim(),
          ...(isAdmin ? {} : { admin_pin: adminPin.trim() }),
        });
      } else {
        const parsedDebit = Math.max(0, parseFloat(debit) || 0);
        const parsedCredit = Math.max(0, parseFloat(credit) || 0);
        if (!description.trim()) {
          setErrorMsg('Description is required.');
          setIsSaving(false);
          return;
        }

        await updateLedgerEntry(String(item.source_id), {
          customer_id: resolvedCustomerId,
          customer_name: customerName.trim(),
          date,
          time: time.trim() || undefined,
          debit: parsedDebit,
          credit: parsedCredit,
          description: description.trim(),
          notes: notes.trim(),
          recorded_by: staffName.trim() || undefined,
          ...(isAdmin ? {} : { admin_pin: adminPin.trim() }),
        });
      }

      setSuccessMsg('Transaction updated successfully.');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 650);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update transaction.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              {isPayment ? 'Edit Customer Payment' : 'Edit Ledger Entry'}: {item.reference_no}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit customer name, amount, date, payment details, and remarks
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 font-semibold text-sm p-1 cursor-pointer"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Customer Name & Account Picker */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <label className="block font-medium text-slate-700 text-xs">
              Customer / Account Name *
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Edit customer name..."
              className="w-full border border-slate-300 rounded-md px-2.5 py-2 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-slate-600"
            />
            <select
              aria-label="Reassign customer account"
              value={customerId}
              onChange={(e) => {
                const idVal = e.target.value;
                setCustomerId(idVal);
                const found = activeCustomers.find((c) => c.id === idVal);
                if (found) setCustomerName(found.name);
              }}
              className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:outline-none focus:border-slate-500"
            >
              <option value="">— Link Registered Customer —</option>
              {activeCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.company ? `(${c.company})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">Time</label>
              <input
                type="text"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder="HH:MM:SS"
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>

          {isPayment ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-700 text-[11px]">Amount (₦) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 font-mono font-semibold text-sm text-slate-900 bg-white focus:outline-none focus:border-slate-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-700 text-[11px]">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'BANK' | 'CHEQUE')}
                    className="w-full border border-slate-200 rounded-md px-2.5 py-2 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                  >
                    {itemChannel === 'official' ? (
                      <>
                        <option value="BANK">Bank Transfer</option>
                        <option value="CHEQUE">Cheque</option>
                      </>
                    ) : (
                      <option value="CASH">Cash</option>
                    )}
                  </select>
                </div>
              </div>

              {itemChannel === 'official' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-700 text-[11px]">Bank Name</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. Zenith Bank"
                      className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-700 text-[11px]">Bank Ref #</label>
                    <input
                      type="text"
                      value={bankRefNo}
                      onChange={(e) => setBankRefNo(e.target.value)}
                      placeholder="Optional transfer ref"
                      className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block font-medium text-rose-700 text-[11px]">Debit / Debt (₦)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={debit}
                    onChange={(e) => setDebit(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 font-mono font-semibold text-xs text-rose-800 bg-white focus:outline-none focus:border-slate-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-emerald-700 text-[11px]">Credit / Paid (₦)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={credit}
                    onChange={(e) => setCredit(e.target.value)}
                    className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 font-mono font-semibold text-xs text-emerald-800 bg-white focus:outline-none focus:border-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-700 text-[11px]">Description *</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                />
              </div>
            </>
          )}

          {/* Staff & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">
                {isPayment ? 'Received By' : 'Recorded By'}
              </label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">Notes / Remarks</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional audit remarks..."
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>

          {/* Admin PIN for Non-Admin Users */}
          {!isAdmin && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5">
              <label className="text-xs font-medium text-amber-950 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-amber-700" />
                <span>Admin Authorization PIN / Admin Password *</span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={adminPin}
                onChange={(e) => {
                  setAdminPin(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Enter Admin PIN to authorize edit"
                className="w-full border border-amber-300 bg-white rounded-md px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:border-amber-600"
              />
              <p className="text-[11px] text-amber-800">
                Required for all transaction edits by non-administrators and verified server-side.
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-md text-xs flex items-center gap-2">
              <WarningTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium rounded-md cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
