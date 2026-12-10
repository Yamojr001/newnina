import React, { useEffect, useState } from 'react';
import { Customer } from '../../types';
import { useERP } from '../../context/ERPContext';
import { Lock, WarningTriangle, Check, Key } from 'iconoir-react';
import { formatCustomerBalance } from '../../utils/customerBalance';

interface AlterBalanceModalProps {
  customer: Customer | null;
  onClose: () => void;
  onSuccess?: () => void;
  isOpen?: boolean;
}

export const AlterBalanceModal: React.FC<AlterBalanceModalProps> = ({ customer, onClose, onSuccess, isOpen }) => {
  const { 
    currentUser, 
    systemSettings, 
    alterCustomerBalance, 
    systemScope 
  } = useERP();

  const [channel, setChannel] = useState<'official' | 'cash'>(
    systemScope === 'cash' ? 'cash' : 'official'
  );

  const initialOpening = channel === 'official'
    ? (customer?.official_opening_debt ?? customer?.openingDebt ?? 0)
    : (customer?.cash_opening_debt ?? 0);

  const [newNetBalance, setNewNetBalance] = useState<string>(String(-initialOpening));
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setNewNetBalance(String(-initialOpening));
  }, [customer?.id, channel, initialOpening]);

  if (isOpen === false || !customer) return null;

  const isAdmin = currentUser.role === 'admin';
  const canChooseChannel = systemScope === 'merged' && isAdmin;
  const activeChannel = systemScope === 'cash' ? 'cash' : systemScope === 'official' ? 'official' : channel;
  const isLocked = activeChannel === 'official'
    ? (systemSettings?.lock_official_balance_alteration ?? false)
    : (systemSettings?.lock_cash_balance_alteration ?? false);

  const canEdit = (!isLocked || isAdmin) && (systemScope !== 'merged' || isAdmin);

  const currentOfficialDebt = customer.official_opening_debt ?? customer.openingDebt ?? 0;
  const currentCashDebt = customer.cash_opening_debt ?? 0;
  const targetCurrentDebt = activeChannel === 'official' ? currentOfficialDebt : currentCashDebt;

  const parsedNewDebt = -(parseFloat(newNetBalance) || 0);
  const debtDifference = parsedNewDebt - targetCurrentDebt;

  const handleChannelChange = (newChan: 'official' | 'cash') => {
    setChannel(newChan);
    const debtVal = newChan === 'official' ? currentOfficialDebt : currentCashDebt;
    setNewNetBalance(String(-debtVal));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMsg('A clear explanation/reason of at least 5 characters is required for auditing.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      await alterCustomerBalance(customer.id, activeChannel, parsedNewDebt, reason.trim());
      setSuccessMsg(`Customer ${activeChannel} balance altered successfully.`);
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to alter customer balance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-lg w-full p-6 space-y-5">
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              Alter Customer Balance
            </h3>
            <p className="text-xs text-slate-500">
              {customer.name} {customer.company ? `• ${customer.company}` : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-xs font-semibold p-1"
          >
            ✕
          </button>
        </div>

        {/* Channel Selection */}
        {canChooseChannel ? <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-700 block">
            Target System Channel
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleChannelChange('official')}
              className={`py-2 px-3 rounded text-xs font-medium border flex items-center justify-between transition-colors cursor-pointer ${
                channel === 'official'
                  ? 'bg-blue-50 border-blue-600 text-blue-900 font-semibold'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>Ledger 1</span>
              <span className="font-mono text-[11px] text-slate-600">
                {formatCustomerBalance(currentOfficialDebt)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelChange('cash')}
              className={`py-2 px-3 rounded text-xs font-medium border flex items-center justify-between transition-colors cursor-pointer ${
                channel === 'cash'
                  ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-semibold'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>Ledger 2</span>
              <span className="font-mono text-[11px] text-slate-600">
                {formatCustomerBalance(currentCashDebt)}
              </span>
            </button>
          </div>
        </div> : <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700">
          Editing the <strong>{activeChannel === 'official' ? 'Official' : 'Cash'}</strong> customer ledger.
        </div>}

        {/* Lock Status Alert */}
        {isLocked ? (
          <div className={`p-3 rounded border text-xs flex items-start gap-2.5 ${
            isAdmin 
              ? 'bg-amber-50 border-amber-200 text-amber-900' 
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}>
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold block">
                {isAdmin ? 'Administrator Override Active' : 'Balance Alterations Locked'}
              </span>
              <p className="text-[11px] leading-relaxed mt-0.5">
                {isAdmin
                  ? `The ${activeChannel} system is locked for general staff, but as Administrator you may proceed with authorized reconciliations.`
                  : `Customer balance alterations for the ${activeChannel} system are locked by the Administrator to prevent unauthorized changes.`}
              </p>
            </div>
          </div>
        ) : (
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Balance alterations are currently <strong>unlocked</strong> for the {activeChannel} system.</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 block">
              New Net Balance (+ Advance / - Debt)
            </label>
            <input
              type="number"
              step="any"
              disabled={!canEdit || isSubmitting}
              value={newNetBalance}
              onChange={(e) => setNewNetBalance(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded py-2 px-3 text-xs font-mono font-medium text-slate-900 focus:outline-none focus:border-slate-400 disabled:opacity-50 disabled:bg-slate-100"
              placeholder="-1000 for debt, +1000 for advance"
              required
            />
            {debtDifference !== 0 && (
              <p className="text-[11px] font-mono mt-1 text-slate-500">
                {debtDifference > 0 ? (
                  <span className="text-rose-700 font-semibold">Debt will increase by ₦{debtDifference.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.</span>
                ) : (
                  <span className="text-emerald-700 font-semibold">Debt will decrease or advance will increase by ₦{Math.abs(debtDifference).toLocaleString('en-NG', { minimumFractionDigits: 2 })}.</span>
                )}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 block">
              Mandatory Explanation / Audit Reason
            </label>
            <textarea
              disabled={!canEdit || isSubmitting}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="e.g., Opening audit reconciliation approved by General Manager..."
              className="w-full bg-slate-50 border border-slate-200 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-slate-400 disabled:opacity-50 disabled:bg-slate-100"
              required
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded text-xs flex items-center gap-2">
              <WarningTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3 py-1.5 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!canEdit || isSubmitting}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium rounded transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : 'Save Balance Alteration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
