import React from 'react';
import { CustomerPayment } from '../../types';
import { Printer } from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';

interface PaymentVoucherModalProps {
  voucher: CustomerPayment | null;
  onClose: () => void;
}

export const PaymentVoucherModal: React.FC<PaymentVoucherModalProps> = ({ voucher, onClose }) => {
  if (!voucher) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full p-6 space-y-4">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <h3 className="font-semibold text-sm text-slate-900">Payment Voucher</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded flex items-center gap-1 border border-slate-200 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xs font-semibold">
              ✕
            </button>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded space-y-3 text-xs">
          <div className="text-center border-b border-slate-200 pb-2 flex flex-col items-center">
            <NinaBrandLogo variant="dark" className="h-6 w-auto object-contain mb-1" />
            <p className="text-[11px] text-slate-500">Customer Payment / Advance Voucher</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-500 block text-[10px]">VOUCHER NO:</span>
              <span className="font-mono font-semibold text-slate-900">{voucher.receiptNo || voucher.paymentNo}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 block text-[10px]">DATE & TIME:</span>
              <span className="font-mono text-slate-700">{voucher.date} {voucher.time}</span>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-2 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Received From:</span>
              <span className="font-semibold text-slate-900">{voucher.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Channel:</span>
              <span className="font-medium text-slate-800">{voucher.paymentMethod} {voucher.bankName ? `(${voucher.bankName})` : ''}</span>
            </div>
            {voucher.notes && (
              <div className="flex justify-between">
                <span className="text-slate-500">Remarks:</span>
                <span className="text-slate-600 italic">{voucher.notes}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded flex justify-between items-center text-xs font-semibold">
            <span className="text-emerald-900">AMOUNT RECEIVED:</span>
            <span className="font-mono text-sm text-emerald-800">
              ₦{voucher.amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between pt-2 text-xs font-mono border-t border-slate-200">
            <div>
              <span className="text-slate-400 block text-[10px]">BALANCE BEFORE:</span>
              <span className="font-semibold">
                {voucher.balanceBefore > 0 ? (
                  <span className="text-rose-700">-₦{voucher.balanceBefore.toLocaleString()} (Debt)</span>
                ) : voucher.balanceBefore < 0 ? (
                  <span className="text-emerald-700">+₦{Math.abs(voucher.balanceBefore).toLocaleString()} (Credit)</span>
                ) : (
                  <span className="text-slate-600">₦0.00</span>
                )}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-400 block text-[10px]">BALANCE AFTER:</span>
              <span className="font-semibold">
                {voucher.balanceAfter > 0 ? (
                  <span className="text-rose-700">-₦{voucher.balanceAfter.toLocaleString()} (Debt)</span>
                ) : voucher.balanceAfter < 0 ? (
                  <span className="text-emerald-700">+₦{Math.abs(voucher.balanceAfter).toLocaleString()} (Credit)</span>
                ) : (
                  <span className="text-slate-600">₦0.00</span>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded hover:bg-slate-800 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
