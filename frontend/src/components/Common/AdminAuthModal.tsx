import React, { useState, useEffect, useRef } from 'react';
import { useERP } from '../../context/ERPContext';
import { Lock, Key, ShieldAlert, Check, Xmark } from 'iconoir-react';

export const AdminAuthModal: React.FC = () => {
  const { 
    adminAuthRequest, 
    cancelAdminAuth, 
    verifyAdminEditPin, 
    currentUser, 
    adminEditPinSettings 
  } = useERP();

  const [enteredPin, setEnteredPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (adminAuthRequest) {
      setEnteredPin('');
      setErrorMsg('');
      setIsVerifying(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [adminAuthRequest]);

  if (!adminAuthRequest) return null;

  const handleAuthorize = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!enteredPin.trim()) {
      setErrorMsg('Please enter the Admin Authorization PIN or Admin Password.');
      return;
    }

    setIsVerifying(true);
    setErrorMsg('');

    try {
      const isValid = await verifyAdminEditPin(enteredPin.trim());
      if (isValid) {
        const actionToExecute = adminAuthRequest.onConfirm;
        await actionToExecute();
        cancelAdminAuth();
      } else {
        setErrorMsg('Invalid Authorization PIN or Password. Deletion aborted.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification error occurred.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleAdminOverride = async () => {
    setIsVerifying(true);
    try {
      const actionToExecute = adminAuthRequest.onConfirm;
      await actionToExecute();
      cancelAdminAuth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'The requested change could not be completed.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div 
        className="bg-white rounded-lg shadow-xl border border-slate-300 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="bg-rose-900 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-rose-800 border border-rose-700 flex items-center justify-center text-rose-200">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-tight">Admin Authorization Required</h3>
              <p className="text-[11px] text-rose-200">Security Clearance for System Modification</p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelAdminAuth}
            className="text-rose-300 hover:text-white p-1 rounded transition-colors cursor-pointer"
            title="Cancel"
          >
            <Xmark className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleAuthorize} className="p-5 space-y-4">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
              {adminAuthRequest.title}
            </h4>
            <p className="text-xs text-slate-700 font-semibold bg-slate-50 border border-slate-200 p-2 rounded">
              {adminAuthRequest.description}
            </p>
          </div>

          {adminAuthRequest.warning && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 leading-relaxed space-y-1">
              <span className="font-bold block uppercase tracking-wide text-amber-950">Action Consequence Notice:</span>
              <p>{adminAuthRequest.warning}</p>
            </div>
          )}

          {/* PIN Input */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide">
              Admin PIN or Master Password
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                type="password"
                maxLength={32}
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Enter 6-char PIN or Admin Password"
                className="w-full border border-slate-300 p-2.5 font-mono text-center text-lg font-black tracking-widest rounded bg-white text-slate-900 focus:outline-none focus:border-rose-700 focus:ring-1 focus:ring-rose-700"
              />
              <Key className="w-4 h-4 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
            </div>
            {errorMsg && (
              <p className="text-[11px] text-rose-700 font-semibold mt-1 bg-rose-50 p-1.5 rounded border border-rose-200">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Admin Helper */}
          {currentUser.role === 'admin' && (
            <div className="p-2.5 bg-slate-100 rounded text-[11px] text-slate-600 flex justify-between items-center">
              <span>Admin session active. Active PIN: <strong className="font-mono text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-300">{adminEditPinSettings.pin}</strong></span>
            </div>
          )}

          {/* Modal Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
            {currentUser.role === 'admin' ? (
              <button
                type="button"
                onClick={handleAdminOverride}
                disabled={isVerifying}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Instant Admin Override
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelAdminAuth}
                disabled={isVerifying}
                className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-bold rounded hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVerifying}
                className="px-4 py-1.5 bg-rose-800 hover:bg-rose-900 text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {isVerifying ? 'Verifying...' : 'Authorize & Delete'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
