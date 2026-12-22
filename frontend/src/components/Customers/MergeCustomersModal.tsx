import React, { useMemo, useState, useEffect } from 'react';
import { Customer } from '../../types';
import { useERP } from '../../context/ERPContext';
import { Check, Key, Refresh, Search, WarningTriangle } from 'iconoir-react';
import { formatCustomerBalance } from '../../utils/customerBalance';

interface MergeCustomersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const normalizeNameTokens = (name: string): string[] =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['alh', 'alhaji', 'ltd', 'limited', 'ent', 'enterprises', 'sons', 'nig', 'nigeria', 'plastic', 'plastics', 'company', 'and'].includes(w));

export const MergeCustomersModal: React.FC<MergeCustomersModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const {
    customers,
    currentUser,
    systemScope,
    getCustomerDebtBalance,
    mergeCustomers,
  } = useERP();

  const isAdmin = currentUser.role === 'admin';

  const [targetId, setTargetId] = useState<string>('');
  const [duplicateId, setDuplicateId] = useState<string>('');
  const [filterText, setFilterText] = useState<string>('');
  const [adminPin, setAdminPin] = useState<string>('');
  const [isMerging, setIsMerging] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetId('');
      setDuplicateId('');
      setFilterText('');
      setAdminPin('');
      setErrorMsg(null);
      setSuccessMsg(null);
      setIsMerging(false);
    }
  }, [isOpen]);

  const activeCustomers: Customer[] = useMemo(
    () =>
      customers
        .filter((c) => !c.isDeleted && c.status !== 'ARCHIVED')
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [customers]
  );

  const filteredOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return activeCustomers;
    return activeCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q))
    );
  }, [activeCustomers, filterText]);

  // Detect likely duplicate customer pairs automatically for quick selection
  const suspectedDuplicates = useMemo(() => {
    const pairs: Array<{ a: Customer; b: Customer; reason: string }> = [];
    const seen = new Set<string>();

    for (let i = 0; i < activeCustomers.length && pairs.length < 6; i++) {
      const a = activeCustomers[i];
      const normA = a.name.trim().toLowerCase().replace(/\s+/g, ' ');
      const tokensA = normalizeNameTokens(a.name);

      for (let j = i + 1; j < activeCustomers.length && pairs.length < 6; j++) {
        const b = activeCustomers[j];
        const normB = b.name.trim().toLowerCase().replace(/\s+/g, ' ');
        const key = `${a.id}:${b.id}`;
        if (seen.has(key)) continue;

        if (normA === normB) {
          seen.add(key);
          pairs.push({ a, b, reason: 'Exact name match' });
          continue;
        }

        if (normA.length >= 5 && normB.length >= 5 && (normA.includes(normB) || normB.includes(normA))) {
          seen.add(key);
          pairs.push({ a, b, reason: 'Similar name' });
          continue;
        }

        if (a.phone && b.phone && a.phone.replace(/\D/g, '').length >= 8 && a.phone.replace(/\D/g, '') === b.phone.replace(/\D/g, '')) {
          seen.add(key);
          pairs.push({ a, b, reason: 'Same phone' });
          continue;
        }

        if (tokensA.length >= 2) {
          const tokensB = normalizeNameTokens(b.name);
          const shared = tokensA.filter((t) => tokensB.includes(t));
          if (shared.length >= 2) {
            seen.add(key);
            pairs.push({ a, b, reason: 'Matching name words' });
          }
        }
      }
    }

    return pairs;
  }, [activeCustomers]);

  if (!isOpen) return null;

  const targetCustomer = activeCustomers.find((c) => c.id === targetId) || null;
  const duplicateCustomer = activeCustomers.find((c) => c.id === duplicateId) || null;

  const getBal = (cust: Customer | null, chan: 'official' | 'cash') =>
    cust ? getCustomerDebtBalance(cust.id, chan === 'official' ? 'VAT' : 'NON_VAT') : 0;

  const targetOffBal = getBal(targetCustomer, 'official');
  const dupOffBal = getBal(duplicateCustomer, 'official');
  const combinedOffBal = Math.round((targetOffBal + dupOffBal) * 100) / 100;

  const targetCashBal = getBal(targetCustomer, 'cash');
  const dupCashBal = getBal(duplicateCustomer, 'cash');
  const combinedCashBal = Math.round((targetCashBal + dupCashBal) * 100) / 100;

  const activeChan: 'official' | 'cash' = systemScope === 'cash' ? 'cash' : 'official';
  const targetActiveBal = activeChan === 'official' ? targetOffBal : targetCashBal;
  const dupActiveBal = activeChan === 'official' ? dupOffBal : dupCashBal;
  const combinedActiveBal = activeChan === 'official' ? combinedOffBal : combinedCashBal;

  const formatBalLabel = (val: number) => {
    const suffix = val > 0.004 ? '(Debt)' : val < -0.004 ? '(Advance)' : '(Cleared)';
    return `${formatCustomerBalance(val)} ${suffix}`;
  };

  const handleSwap = () => {
    setTargetId(duplicateId);
    setDuplicateId(targetId);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!targetCustomer || !duplicateCustomer) {
      setErrorMsg('Select both the customer to keep and the duplicate customer to remove.');
      return;
    }
    if (targetCustomer.id === duplicateCustomer.id) {
      setErrorMsg('You must select two different customer accounts.');
      return;
    }
    if (!isAdmin && (!adminPin.trim() || adminPin.trim().length < 4)) {
      setErrorMsg('Admin Authorization PIN or Admin Password is required to merge accounts.');
      return;
    }

    setIsMerging(true);
    try {
      const res = await mergeCustomers(
        targetCustomer.id,
        duplicateCustomer.id,
        isAdmin ? undefined : adminPin.trim()
      );
      setSuccessMsg(
        `${res.message} (${res.moved.transactions} invoice(s), ${res.moved.payments} payment(s), ${res.moved.ledger_entries} ledger row(s) moved).`
      );
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 1100);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to merge customer accounts.');
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              Merge Duplicate Customer Accounts
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Combine all invoices, payments, ledger entries, and balances into one primary customer and remove the duplicate.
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

        {/* Suspected Duplicates Quick Suggestions */}
        {suspectedDuplicates.length > 0 && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <div className="text-[11px] font-medium text-slate-600">
              Possible Duplicate Accounts Detected ({suspectedDuplicates.length}) — Click to load:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suspectedDuplicates.map(({ a, b, reason }) => (
                <button
                  key={`${a.id}-${b.id}`}
                  type="button"
                  onClick={() => {
                    setTargetId(a.id);
                    setDuplicateId(b.id);
                    setErrorMsg(null);
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded text-[11px] text-slate-700 transition-colors cursor-pointer text-left"
                >
                  <span className="font-medium text-slate-900">{a.name}</span>
                  <span className="text-slate-400 mx-1">↔</span>
                  <span className="font-medium text-slate-900">{b.name}</span>
                  <span className="text-[10px] text-slate-400 ml-1">({reason})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filter box for large customer directories */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter customer lists by name, company, or phone..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Two Customer Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Primary Customer (KEEP) */}
            <div className="p-3.5 bg-emerald-50/40 border border-emerald-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-emerald-950 text-xs">
                  1. Primary Customer
                </label>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  STAYS
                </span>
              </div>

              <select
                required
                value={targetId}
                onChange={(e) => {
                  setTargetId(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full border border-emerald-300 bg-white rounded-md px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
              >
                <option value="">— Select customer to KEEP —</option>
                {filteredOptions.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.id === duplicateId}>
                    {c.name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>

              {targetCustomer && (
                <div className="pt-1 space-y-1 text-[11px] text-slate-600">
                  <div>Phone: <span className="font-mono text-slate-800">{targetCustomer.phone || '—'}</span></div>
                  {systemScope === 'merged' ? (
                    <div className="font-mono space-y-0.5">
                      <div>Ledger 1: <strong className="text-slate-900">{formatBalLabel(targetOffBal)}</strong></div>
                      <div>Ledger 2: <strong className="text-slate-900">{formatBalLabel(targetCashBal)}</strong></div>
                    </div>
                  ) : (
                    <div className="font-mono">
                      Balance: <strong className="text-slate-900">{formatBalLabel(targetActiveBal)}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Duplicate Customer (REMOVE) */}
            <div className="p-3.5 bg-rose-50/40 border border-rose-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-rose-950 text-xs">
                  2. Duplicate Customer
                </label>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                  MERGED &amp; REMOVED
                </span>
              </div>

              <select
                required
                value={duplicateId}
                onChange={(e) => {
                  setDuplicateId(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full border border-rose-300 bg-white rounded-md px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-rose-600"
              >
                <option value="">— Select duplicate to REMOVE —</option>
                {filteredOptions.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.id === targetId}>
                    {c.name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>

              {duplicateCustomer && (
                <div className="pt-1 space-y-1 text-[11px] text-slate-600">
                  <div>Phone: <span className="font-mono text-slate-800">{duplicateCustomer.phone || '—'}</span></div>
                  {systemScope === 'merged' ? (
                    <div className="font-mono space-y-0.5">
                      <div>Ledger 1: <strong className="text-slate-900">{formatBalLabel(dupOffBal)}</strong></div>
                      <div>Ledger 2: <strong className="text-slate-900">{formatBalLabel(dupCashBal)}</strong></div>
                    </div>
                  ) : (
                    <div className="font-mono">
                      Balance: <strong className="text-slate-900">{formatBalLabel(dupActiveBal)}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Swap Direction Helper */}
          {(targetId || duplicateId) && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleSwap}
                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Refresh className="w-3 h-3" />
                <span>Swap Primary ↔ Duplicate</span>
              </button>
            </div>
          )}

          {/* Resulting Merge Summary Preview */}
          {targetCustomer && duplicateCustomer && (
            <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
              <div className="font-semibold text-amber-950 text-xs">
                Merge Outcome Preview
              </div>
              <ul className="space-y-1 text-[11px] text-amber-900">
                <li>
                  • <strong>{targetCustomer.name}</strong> remains active and receives every invoice, payment, override, and opening balance from <strong>{duplicateCustomer.name}</strong>.
                </li>
                <li>
                  • <strong>{duplicateCustomer.name}</strong> is permanently archived and removed from active customer lists.
                </li>
                {systemScope === 'merged' ? (
                  <>
                    <li className="font-mono">
                      • Ledger 1 (INV) Combined Balance:{' '}
                      <strong>{formatBalLabel(combinedOffBal)}</strong>
                    </li>
                    <li className="font-mono">
                      • Ledger 2 (CSH) Combined Balance:{' '}
                      <strong>{formatBalLabel(combinedCashBal)}</strong>
                    </li>
                  </>
                ) : (
                  <li className="font-mono">
                    • Resulting Combined Balance:{' '}
                    <strong>{formatBalLabel(combinedActiveBal)}</strong>
                  </li>
                )}
                <li>
                  • Channel separation is preserved: each ledger merges strictly within its own channel and never cross-matches.
                </li>
              </ul>
            </div>
          )}

          {/* Admin PIN Input (Required for Non-Admin Users) */}
          {!isAdmin && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-slate-500" />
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
                placeholder="Enter Admin PIN to authorize customer merge"
                className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:border-slate-600"
              />
              <p className="text-[11px] text-slate-500">
                Merging accounts is irreversible and requires server-verified Admin authorization.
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
              disabled={isMerging}
              className="px-3.5 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!targetCustomer || !duplicateCustomer || isMerging}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium rounded-md cursor-pointer"
            >
              {isMerging ? 'Merging Accounts...' : 'Merge & Remove Duplicate'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
