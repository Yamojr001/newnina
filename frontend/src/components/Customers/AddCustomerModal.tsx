import React, { useState, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({ isOpen, onClose }) => {
  const { addCustomer, requestAdminAuth } = useERP();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [tin, setTin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [openingType, setOpeningType] = useState<'DEBT' | 'CREDIT'>('DEBT');

  const resetForm = () => {
    setName('');
    setCompany('');
    setTin('');
    setPhone('');
    setEmail('');
    setAddress('');
    setOpeningBalance(0);
    setOpeningType('DEBT');
  };

  // Automatically reset all fields to empty whenever modal is opened
  useEffect(() => {
    if (isOpen) {
      resetForm();
    }
  }, [isOpen]);

  const handleClose = () => {
    resetForm();
    onClose();
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Customer name is required');
      return;
    }

    const calculatedOpeningDebt = openingType === 'DEBT' ? openingBalance : -openingBalance;

    const executeCreateCustomer = () => {
      addCustomer({
        name: name.trim(),
        company: company.trim() || undefined,
        tin: tin.trim() || null,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        category: 'RETAIL',
        creditLimit: 0,
        openingDebt: calculatedOpeningDebt,
      });

      resetForm();
      onClose();
    };

    if (openingBalance > 0) {
      requestAdminAuth({
        title: 'Authorize Opening Balance Registration',
        description: `Customer: ${name.trim()} - Initial ${openingType === 'DEBT' ? 'Debt (Owed)' : 'Credit (Advance)'}: ₦${openingBalance.toLocaleString()}`,
        warning: `Adding an opening balance of ₦${openingBalance.toLocaleString()} will immediately affect customer ledger balances. Admin PIN is required.`,
        onConfirm: () => {
          executeCreateCustomer();
        }
      });
    } else {
      executeCreateCustomer();
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-lg max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <h3 className="font-semibold text-sm text-slate-900">Register New Customer</h3>
          <button onClick={handleClose} className="text-slate-400 hover:text-slate-700 text-xs font-semibold">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Customer / Contact Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Alhaji Sani Garba"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Company / Enterprise Name</label>
            <input
              type="text"
              placeholder="e.g. Garba Plastic Depot & Sons"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Customer TIN (Optional)</label>
            <input
              type="text"
              value={tin}
              onChange={(e) => setTin(e.target.value)}
              placeholder="Enter customer tax identification number"
              className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone Number (Optional)</label>
              <input
                type="text"
                placeholder="+234 803 000 0000 (Optional)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                placeholder="sani.garba@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Business / Delivery Address</label>
            <input
              type="text"
              placeholder="Plot 45 Kantin Kwari Market, Kano"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          {/* Opening Balance */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-medium text-slate-700">Opening Balance (₦)</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOpeningType('DEBT')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    openingType === 'DEBT'
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  - Debt (Owed)
                </button>
                <button
                  type="button"
                  onClick={() => setOpeningType('CREDIT')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    openingType === 'CREDIT'
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  + Advance
                </button>
              </div>
            </div>

            <input
              type="number"
              min="0"
              step="any"
              value={openingBalance || ''}
              onChange={(e) => setOpeningBalance(parseFloat(e.target.value) || 0)}
              placeholder="0.00"
              className="w-full border border-slate-200 p-2 font-mono rounded bg-white text-slate-900 font-semibold focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleClose}
              className="px-3 py-1.5 border border-slate-200 text-slate-700 text-xs font-medium rounded hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded transition-colors"
            >
              Create Customer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
