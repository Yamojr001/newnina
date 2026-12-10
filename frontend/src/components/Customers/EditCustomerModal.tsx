import React, { useState, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { Customer } from '../../types';
import { EditPencil } from 'iconoir-react';

interface EditCustomerModalProps {
  isOpen: boolean;
  customer: Customer | null;
  onClose: () => void;
}

export const EditCustomerModal: React.FC<EditCustomerModalProps> = ({ isOpen, customer, onClose }) => {
  const { updateCustomer, requestAdminAuth } = useERP();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [tin, setTin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('RETAIL');
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [openingType, setOpeningType] = useState<'DEBT' | 'CREDIT'>('DEBT');

  useEffect(() => {
    if (customer && isOpen) {
      setName(customer.name || '');
      setCompany(customer.company || '');
      setTin(customer.tin || '');
      setPhone(customer.phone || '');
      setEmail(customer.email || '');
      setAddress(customer.address || '');
      setCategory(customer.category || 'RETAIL');
      const initialDebt = customer.openingDebt || 0;
      setOpeningBalance(Math.abs(initialDebt));
      setOpeningType(initialDebt < 0 ? 'CREDIT' : 'DEBT');
    }
  }, [customer, isOpen]);

  if (!isOpen || !customer) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Customer name is required.');
      return;
    }

    const calculatedOpeningDebt = openingType === 'DEBT' ? openingBalance : -openingBalance;

    requestAdminAuth({
      title: 'Authorize Customer & Balance Update',
      description: `Customer Account: "${customer.name}"`,
      warning: `Modifying customer account details and opening balance for "${customer.name}" requires Admin PIN authorization.`,
      onConfirm: () => {
        updateCustomer(customer.id, {
          name: name.trim(),
          company: company.trim() || undefined,
          tin: tin.trim() || null,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          address: address.trim() || undefined,
          category,
          openingDebt: calculatedOpeningDebt,
        });
        onClose();
      }
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-lg max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <div className="flex items-center gap-1.5">
            <EditPencil className="w-4 h-4 text-sky-600" />
            <h3 className="font-semibold text-sm text-slate-900">Edit Customer Profile</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xs font-semibold">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Customer / Contact Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alhaji Sani Garba"
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Company / Enterprise Name</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Garba Plastic Depot & Sons"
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
              <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 08031234567"
                className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 font-mono text-xs focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 text-xs focus:outline-none focus:border-slate-400"
              >
                <option value="RETAIL">Retail</option>
                <option value="WHOLESALE">Wholesale</option>
                <option value="DISTRIBUTOR">Distributor</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. sani.garba@example.com"
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Physical / Delivery Address</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Shop 14, Singer Market, Kano"
              className="w-full border border-slate-200 p-2 rounded bg-white text-slate-900 focus:outline-none focus:border-slate-400 resize-none"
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
                  className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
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
                  className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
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

          <p className="text-[11px] text-slate-500 italic pt-1">
            * Saving changes requires Admin PIN authorization.
          </p>

          <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-slate-200 text-slate-700 rounded hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded transition-colors font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
