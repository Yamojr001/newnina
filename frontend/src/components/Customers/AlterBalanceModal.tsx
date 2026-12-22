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
  initialChannel?: 'official' | 'cash';
}

type ModalMode = 'absolute' | 'opening';
type BalanceDirection = 'debt' | 'cleared' | 'advance';

const FIXED_OVERRIDE_COMMENT = 'Admin override for customer financial track initiation';

export const AlterBalanceModal: React.FC<AlterBalanceModalProps> = ({
  customer,
  onClose,
  onSuccess,
  isOpen,
  initialChannel,
}) => {
  const {
    currentUser,
    systemSettings,
    alterCustomerBalance,
    setAbsoluteCustomerBalance,
    getCustomerDebtBalance,
    systemScope,
  } = useERP();

  const [mode, setMode] = useState<ModalMode>('absolute');
  const [channel, setChannel] = useState<'official' | 'cash'>(
    initialChannel || (systemScope === 'cash' ? 'cash' : 'official')
  );

  // Absolute Balance Override state
  const [direction, setDirection] = useState<BalanceDirection>('debt');
  const [targetAmount, setTargetAmount] = useState<string>('0');
  const [extraNotes, setExtraNotes] = useState<string>('');
  const [adminPin, setAdminPin] = useState<string>('');

  // Legacy Opening B/F Edit state
  const [newOpeningNet, setNewOpeningNet] = useState<string>('0');
  const [openingReason, setOpeningReason] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeChannel: 'official' | 'cash' =
    systemScope === 'cash'
      ? 'cash'
      : systemScope === 'official'
      ? 'official'
      : channel;

  useEffect(() => {
    if (!customer || isOpen === false) return;
    const resolvedChannel: 'official' | 'cash' =
      systemScope === 'cash'
        ? 'cash'
        : systemScope === 'official'
        ? 'official'
        : initialChannel || 'official';
    setChannel(resolvedChannel);
    setMode('absolute');
    setDirection('debt');
    setTargetAmount('');
    setExtraNotes('');
    setAdminPin('');
    setOpeningReason('');
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [customer?.id, isOpen, initialChannel, systemScope]);

  const currentOfficialOpening = customer?.official_opening_debt ?? customer?.openingDebt ?? 0;
  const currentCashOpening = customer?.cash_opening_debt ?? 0;
  const targetOpeningDebt = activeChannel === 'official' ? currentOfficialOpening : currentCashOpening;

  useEffect(() => {
    setNewOpeningNet(String(-targetOpeningDebt));
  }, [customer?.id, activeChannel, targetOpeningDebt]);

  if (isOpen === false || !customer) return null;

  const isAdmin = currentUser.role === 'admin';
  const isAdminOrGM = currentUser.role === 'admin' || currentUser.role === 'general_manager';
  const canChooseChannel = systemScope === 'merged' && isAdminOrGM;

  // Strictly separated live balances per channel
  const officialLiveDebt = getCustomerDebtBalance(customer.id, 'VAT');
  const cashLiveDebt = getCustomerDebtBalance(customer.id, 'NON_VAT');
  const currentLiveDebt = activeChannel === 'official' ? officialLiveDebt : cashLiveDebt;

  // Absolute balance calculations (UI sign: + Advance, - Debt; internal debt sign: + Debt, - Advance)
  const parsedPositiveAmount = Math.abs(parseFloat(targetAmount) || 0);
  const signedTargetNetBalance =
    direction === 'cleared'
      ? 0
      : direction === 'debt'
      ? -parsedPositiveAmount
      : parsedPositiveAmount;
  const targetInternalDebt = -signedTargetNetBalance;

  // Legacy opening B/F edit permissions
  const isOpeningLocked =
    activeChannel === 'official'
      ? (systemSettings?.lock_official_balance_alteration ?? false)
      : (systemSettings?.lock_cash_balance_alteration ?? false);
  const canEditOpening = (!isOpeningLocked || isAdmin) && (systemScope !== 'merged' || isAdmin);
  const parsedNewOpeningDebt = -(parseFloat(newOpeningNet) || 0);
  const openingDebtDiff = parsedNewOpeningDebt - targetOpeningDebt;

  // Absolute override is available to any manager in their active channel, or Admin/GM in merged mode (always gated by Admin PIN)
  const canDoAbsolute = systemScope !== 'merged' || isAdminOrGM;

  const handleAmountChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('-')) {
      setDirection('debt');
      setTargetAmount(trimmed.slice(1));
      return;
    }
    if (trimmed.startsWith('+')) {
      setDirection('advance');
      setTargetAmount(trimmed.slice(1));
      return;
    }
    setTargetAmount(raw);
    if (direction === 'cleared' && raw !== '' && parseFloat(raw) > 0) {
      setDirection('debt');
    }
  };

  const handleChannelChange = (newChan: 'official' | 'cash') => {
    setChannel(newChan);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleAbsoluteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canDoAbsolute) return;

    if (direction !== 'cleared' && (targetAmount.trim() === '' || isNaN(parseFloat(targetAmount)))) {
      setErrorMsg('Enter a valid target balance amount (or select Cleared ₦0.00).');
      return;
    }

    if (!adminPin.trim() || adminPin.trim().length < 4) {
      setErrorMsg('Admin Authorization PIN or Admin Password is required.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await setAbsoluteCustomerBalance(
        customer.id,
        activeChannel,
        signedTargetNetBalance,
        adminPin.trim(),
        extraNotes.trim() || undefined
      );
      setSuccessMsg(
        `Balance reset & initiated to ${formatCustomerBalance(targetInternalDebt)} successfully.`
      );
      setAdminPin('');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to apply absolute balance override.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditOpening) return;

    if (!openingReason.trim() || openingReason.trim().length < 5) {
      setErrorMsg('A clear explanation/reason of at least 5 characters is required for auditing.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await alterCustomerBalance(customer.id, activeChannel, parsedNewOpeningDebt, openingReason.trim());
      setSuccessMsg('Opening balance updated successfully.');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to alter opening balance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatBalanceWithStatus = (debtVal: number) => {
    const label = debtVal > 0.004 ? '(Debt)' : debtVal < -0.004 ? '(Advance)' : '(Cleared)';
    return `${formatCustomerBalance(debtVal)} ${label}`;
  };

  const activeLedgerLabel =
    systemScope === 'merged'
      ? activeChannel === 'official'
        ? 'Ledger 1 (INV)'
        : 'Ledger 2 (CSH)'
      : 'Customer Account Ledger';

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              Customer Balance Control
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {customer.name} {customer.company ? `• ${customer.company}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-xs font-semibold p-1 cursor-pointer"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('absolute');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`py-1.5 px-2.5 rounded-md font-medium transition-colors cursor-pointer ${
              mode === 'absolute'
                ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Absolute Balance Override
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('opening');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`py-1.5 px-2.5 rounded-md font-medium transition-colors cursor-pointer ${
              mode === 'opening'
                ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Edit Opening B/F
          </button>
        </div>

        {/* Channel Selection (Visible ONLY in Admin / Merged Scope — strictly separate ledgers) */}
        {canChooseChannel && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 block">
              Select Target Ledger (Isolated — Never Matched Across Channels)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleChannelChange('official')}
                className={`py-2 px-3 rounded-md text-xs border flex items-center justify-between transition-colors cursor-pointer ${
                  activeChannel === 'official'
                    ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>Ledger 1 (INV)</span>
                <span
                  className={`font-mono text-[11px] ${
                    activeChannel === 'official' ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  {formatCustomerBalance(mode === 'absolute' ? officialLiveDebt : currentOfficialOpening)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleChannelChange('cash')}
                className={`py-2 px-3 rounded-md text-xs border flex items-center justify-between transition-colors cursor-pointer ${
                  activeChannel === 'cash'
                    ? 'bg-amber-900 border-amber-900 text-white font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>Ledger 2 (CSH)</span>
                <span
                  className={`font-mono text-[11px] ${
                    activeChannel === 'cash' ? 'text-amber-100' : 'text-slate-600'
                  }`}
                >
                  {formatCustomerBalance(mode === 'absolute' ? cashLiveDebt : currentCashOpening)}
                </span>
              </button>
            </div>
          </div>
        )}

        {mode === 'absolute' ? (
          /* ================= ABSOLUTE BALANCE OVERRIDE MODE ================= */
          <form onSubmit={handleAbsoluteSubmit} className="space-y-4">
            {/* Current Live Balance Readout */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Current Live Balance • {activeLedgerLabel}
                </span>
                <span className="text-[11px] text-slate-400">
                  All existing balance in this ledger will be cleared first
                </span>
              </div>
              <div
                className={`font-mono text-sm font-semibold text-right shrink-0 ${
                  currentLiveDebt > 0.004
                    ? 'text-rose-700'
                    : currentLiveDebt < -0.004
                    ? 'text-emerald-700'
                    : 'text-slate-700'
                }`}
              >
                {formatBalanceWithStatus(currentLiveDebt)}
              </div>
            </div>

            {/* Balance Direction Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 block">
                New Balance Type
              </label>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDirection('debt')}
                  className={`py-2 px-2 rounded-md border font-medium transition-colors cursor-pointer ${
                    direction === 'debt'
                      ? 'bg-rose-50 border-rose-500 text-rose-900 font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Debt (-)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDirection('cleared');
                    setTargetAmount('0');
                  }}
                  className={`py-2 px-2 rounded-md border font-medium transition-colors cursor-pointer ${
                    direction === 'cleared'
                      ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Cleared (₦0)
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('advance')}
                  className={`py-2 px-2 rounded-md border font-medium transition-colors cursor-pointer ${
                    direction === 'advance'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Advance (+)
                </button>
              </div>
            </div>

            {/* Target Amount Input */}
            {direction !== 'cleared' && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  New Current {direction === 'debt' ? 'Debt' : 'Advance'} Amount (₦)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={!canDoAbsolute || isSubmitting}
                  value={targetAmount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-md py-2 px-3 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-slate-400 disabled:opacity-50"
                  placeholder="Enter exact amount (e.g. 250000)"
                  required
                />
              </div>
            )}

            {/* Clear Two-Step Override Preview */}
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5 text-xs">
              <div className="font-semibold text-amber-950">What this override will post:</div>
              <div className="text-[11px] text-amber-900 space-y-0.5 font-mono">
                <div>
                  1. Clear current balance:{' '}
                  <span className="font-semibold">{formatBalanceWithStatus(currentLiveDebt)}</span> → ₦0.00
                </div>
                <div>
                  2. Initiate new balance:{' '}
                  <span className="font-semibold">{formatBalanceWithStatus(targetInternalDebt)}</span>
                </div>
              </div>
              {systemScope === 'merged' && (
                <p className="text-[11px] text-amber-800 pt-0.5">
                  Affects <strong>{activeLedgerLabel}</strong> only. The other ledger remains completely untouched.
                </p>
              )}
            </div>

            {/* Fixed Audit Comment + Optional Remark */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 block">
                Recorded Ledger Comment
              </label>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium text-slate-800">
                {FIXED_OVERRIDE_COMMENT}
              </div>
              <input
                type="text"
                disabled={!canDoAbsolute || isSubmitting}
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="Optional extra remark (appended after standard comment)"
                className="w-full bg-white border border-slate-200 rounded-md py-1.5 px-3 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>

            {/* Mandatory Admin PIN Verification */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-slate-500" />
                <span>Admin Authorization PIN / Admin Password</span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                disabled={!canDoAbsolute || isSubmitting}
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                placeholder="Enter Admin PIN to authorize override"
                className="w-full bg-white border border-slate-300 rounded-md py-2 px-3 text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-600"
                required
              />
              <p className="text-[11px] text-slate-500">
                Required for every absolute balance override and verified directly on the server.
              </p>
            </div>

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
                disabled={isSubmitting}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={!canDoAbsolute || isSubmitting}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
              >
                {isSubmitting ? 'Applying Override...' : 'Clear & Set Absolute Balance'}
              </button>
            </div>
          </form>
        ) : (
          /* ================= LEGACY OPENING BALANCE B/F EDIT MODE ================= */
          <div className="space-y-4">
            {isOpeningLocked ? (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  isAdmin
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold block">
                    {isAdmin ? 'Administrator Override Active' : 'Opening Balance Alterations Locked'}
                  </span>
                  <p className="text-[11px] leading-relaxed mt-0.5">
                    {isAdmin
                      ? 'Opening balance edits are locked for general staff, but as Administrator you may proceed.'
                      : 'Opening balance edits are locked by Administrator. Use "Absolute Balance Override" with Admin PIN to reset the current balance.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Opening balance B/F editing is unlocked for this ledger.</span>
              </div>
            )}

            <form onSubmit={handleOpeningSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  New Opening Balance B/F (+ Advance / - Debt)
                </label>
                <input
                  type="number"
                  step="any"
                  disabled={!canEditOpening || isSubmitting}
                  value={newOpeningNet}
                  onChange={(e) => setNewOpeningNet(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-md py-2 px-3 text-xs font-mono font-medium text-slate-900 focus:outline-none focus:border-slate-400 disabled:opacity-50 disabled:bg-slate-100"
                  placeholder="-1000 for debt, +1000 for advance"
                  required
                />
                {openingDebtDiff !== 0 && (
                  <p className="text-[11px] font-mono mt-1 text-slate-500">
                    {openingDebtDiff > 0 ? (
                      <span className="text-rose-700 font-semibold">
                        Opening debt will increase by ₦
                        {openingDebtDiff.toLocaleString('en-NG', { minimumFractionDigits: 2 })}.
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">
                        Opening debt will decrease / advance increase by ₦
                        {Math.abs(openingDebtDiff).toLocaleString('en-NG', {
                          minimumFractionDigits: 2,
                        })}
                        .
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  Mandatory Explanation / Audit Reason
                </label>
                <textarea
                  disabled={!canEditOpening || isSubmitting}
                  value={openingReason}
                  onChange={(e) => setOpeningReason(e.target.value)}
                  rows={3}
                  placeholder="e.g., Opening audit reconciliation approved by General Manager..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-md p-2 text-xs text-slate-900 focus:outline-none focus:border-slate-400 disabled:opacity-50 disabled:bg-slate-100"
                  required
                />
              </div>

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
                  disabled={isSubmitting}
                  className="px-3 py-1.5 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={!canEditOpening || isSubmitting}
                  className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  {isSubmitting ? 'Saving...' : 'Save Opening Balance'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
