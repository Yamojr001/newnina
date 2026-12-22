import React from 'react';
import { useERP } from '../../context/ERPContext';
import { Printer, ArrowLeft, Trash } from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';
import { calculateSaleLine } from '../../utils/saleAccounting';

export const ReceiptModal: React.FC = () => {
  const { viewReceipt, closeReceipt, deleteSale, requestAdminAuth, customers, currentUser } = useERP();
  const isAdmin = currentUser.role === 'admin';

  if (!viewReceipt) return null;

  const isReceiptVat = 
    (viewReceipt.receiptNo?.startsWith('CSH-') || viewReceipt.vatMode === 'NON_VAT' || (viewReceipt.paymentChannel === 'CASH' && !(viewReceipt.vatTotal && viewReceipt.vatTotal > 0)))
      ? false
      : Boolean(
          viewReceipt.vatMode === 'VAT' ||
          viewReceipt.isVat === true ||
          viewReceipt.receiptNo?.startsWith('INV-') ||
          (viewReceipt.vatTotal !== undefined && viewReceipt.vatTotal > 0)
        );

  const matchingCustomer = customers.find(c => 
    (viewReceipt.customerId && c.id === viewReceipt.customerId) ||
    (c.name && viewReceipt.customerName && c.name.toLowerCase() === viewReceipt.customerName.toLowerCase())
  );
  const accNo = matchingCustomer?.phone || viewReceipt.customerId || '4001802';
  const customerTin = matchingCustomer?.tin || viewReceipt.vatNumber || '—';

  const firstItemWithVat = viewReceipt.items.find(i => typeof i.vatRate === 'number' && i.vatRate > 0);
  const invoiceVatPct = isReceiptVat
    ? (firstItemWithVat?.vatRate ? Number((firstItemWithVat.vatRate * 100).toFixed(1)) : 7.5)
    : 0;

  const formatDateDDMMYYYY = (dateStr?: string) => {
    if (!dateStr) return '';
    if (dateStr.includes('/')) return dateStr;
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  };

  const handlePrint = () => {
    const originalTitle = document.title;
    document.title = '';
    window.print();
    setTimeout(() => {
      document.title = originalTitle;
    }, 1000);
  };

  const handleDelete = () => {
    requestAdminAuth({
      title: 'Void & Delete Invoice Receipt',
      description: `Invoice Receipt #${viewReceipt.id} (${viewReceipt.customerName || 'Walk-in Customer'}) - Total: ₦${(viewReceipt.grandTotal || 0).toLocaleString()}`,
      warning: `Deleting this invoice will restock ${viewReceipt.items?.length || 0} product lines back into warehouse inventory, reverse the invoice amount from the customer card, and mark the invoice as cancelled.`,
      onConfirm: async () => {
        await deleteSale(viewReceipt.id);
        closeReceipt();
      }
    });
  };

  return (
    <div className="space-y-4">
      <style>{`
        @page {
          size: A4 portrait;
          margin: 0;
        }
        @media print {
          html, body {
            width: 210mm !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden;
          }
          .print-container, .print-container * {
            visibility: visible;
          }
          .print-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100% !important;
            max-width: 210mm !important;
            margin: 0 auto !important;
            padding: 12mm 15mm !important;
            box-shadow: none !important;
            border: none !important;
            background: #ffffff !important;
          }
          .print-container table {
            width: 100% !important;
            table-layout: fixed !important;
            font-size: 12px !important;
          }
          .print-container th,
          .print-container td {
            padding: 6px 4px !important;
          }
          .print-container td.nowrap-price {
            white-space: nowrap !important;
            font-size: 11px !important;
          }
          .print-container .font-mono-data,
          .print-container .font-mono {
            font-family: 'Gotham', 'Gotham Medium', 'GothamPro', 'Montserrat', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
            font-weight: 500;
            font-variant-numeric: tabular-nums !important;
          }
          .print-container .font-bold,
          .print-container td.invoice-qty-col {
            font-weight: 700 !important;
          }
          .print-container .font-black {
            font-weight: 900 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
      {/* Top Action Controls */}
      <div className="flex justify-between items-center pb-2 border-b border-[#c5c6cd] no-print">
        <button
          onClick={closeReceipt}
          className="px-3 py-1.5 bg-[#eef4ff] text-[#091426] text-xs font-bold rounded flex items-center gap-1.5 hover:bg-[#dbe9ff] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Sales
        </button>

        <div className="flex gap-2">
          {isAdmin && (
            <button
              onClick={handleDelete}
              className="px-3 py-1.5 bg-rose-100 text-rose-800 text-xs font-bold rounded flex items-center gap-1.5 hover:bg-rose-200 transition-colors uppercase tracking-wider cursor-pointer"
            >
              <Trash className="w-4 h-4" />
              Void / Delete Sale
            </button>
          )}
          <button
            onClick={handlePrint}
            className="px-4 py-2 bg-[#091426] text-white text-xs font-bold rounded flex items-center gap-2 hover:opacity-90 transition-opacity uppercase tracking-wider shadow-sm cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print A4 Invoice / Receipt
          </button>
        </div>
      </div>

      {/* Printable Receipt Canvas */}
      <div className="max-w-4xl mx-auto bg-white border border-[#c5c6cd] p-10 shadow-xl rounded-sm print-container space-y-6 text-[#0d1c2d]">
        {/* Top Header: Company Name & Address on TOP LEFT, Customer & Invoice Meta on TOP RIGHT */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pb-4 border-b-2 border-slate-900/80">
          {/* TOP LEFT: Brand & Company Address (Only for VAT orders; Replacement header for Cash/Non-VAT) */}
          {isReceiptVat ? (
            <div className="w-full sm:w-1/2 space-y-1 text-left">
              <div className="flex items-center mb-1.5">
                <NinaBrandLogo variant="dark" className="h-10 w-auto object-contain" />
              </div>
              <p className="text-[11px] text-slate-800 font-sans tracking-wide">
                TEL: /
              </p>
              <p className="text-[11px] text-slate-800 font-mono-data font-medium">
                Tax Code : 00989183-0001
              </p>
              <p className="text-[10px] text-slate-700 font-sans mt-0.5 leading-tight">
                No. 50, Kirimbo Challawa Industrial Estate, P.O.Box 4324 Kano - Nigeria
              </p>
            </div>
          ) : (
            <div className="w-full sm:w-1/2 space-y-1 text-left flex flex-col justify-start pt-1">
              <div className="text-3xl sm:text-4xl font-black text-[#091426] tracking-wider uppercase font-sans">
                Replacement
              </div>
            </div>
          )}

          {/* TOP RIGHT: Customer & Invoice Details with authentic underline ruled lines */}
          <div className="w-full sm:w-1/2 text-sm text-slate-950 font-sans space-y-2">
            {/* Row 1: Name */}
            <div className="flex items-end">
              <span className="font-bold text-slate-900 w-20 shrink-0 text-sm">Name :</span>
              <span className="flex-1 font-bold text-base text-slate-950 px-2 pb-0.5 border-b border-slate-400">
                {viewReceipt.customerName || 'Walk-in Customer'}
              </span>
            </div>

            {/* Row 2: Inv# and Acc No */}
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7 flex items-end">
                <span className="font-bold text-slate-900 w-20 shrink-0 text-sm">Inv# :</span>
                <span className="flex-1 font-mono-data font-bold text-sm text-slate-950 px-1 pb-0.5 border-b border-slate-400 truncate">
                  {viewReceipt.receiptNo || viewReceipt.id}
                </span>
              </div>
              <div className="col-span-5 flex items-end">
                <span className="font-bold text-slate-900 shrink-0 pr-1 text-sm">Acc No:</span>
                <span className="flex-1 font-mono-data font-semibold text-sm text-slate-900 px-1 pb-0.5 border-b border-slate-400 truncate">
                  {accNo}
                </span>
              </div>
            </div>

            {/* Row 3: Date and Time */}
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7 flex items-end">
                <span className="font-bold text-slate-900 w-20 shrink-0 text-sm">Date :</span>
                <span className="flex-1 font-mono-data font-semibold text-sm text-slate-900 px-1 pb-0.5 border-b border-slate-400">
                  {formatDateDDMMYYYY(viewReceipt.date)}
                </span>
              </div>
              <div className="col-span-5 flex items-end">
                <span className="flex-1 font-mono-data font-semibold text-sm text-slate-900 px-1 pb-0.5 border-b border-slate-400 text-left">
                  {viewReceipt.time || '11:15:58'}
                </span>
              </div>
            </div>

            {/* Row 4: Customer TIN */}
            <div className="flex items-end">
              <span className="font-bold text-slate-900 w-20 shrink-0 text-sm">TIN :</span>
              <span className="flex-1 font-mono-data font-semibold text-sm text-slate-900 px-2 pb-0.5 border-b border-slate-400">
                {customerTin}
              </span>
            </div>
          </div>
        </div>

        {/* Purchased Items Table */}
        <div className="border border-[#c5c6cd] rounded-xs overflow-hidden">
          <table className="w-full text-center border-collapse text-[13px] table-fixed">
            <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#091426] uppercase text-xs">
              <tr>
                <th className="p-2 w-[4%] text-center border-r border-[#c5c6cd]/60">#</th>
                <th className="p-2 w-[20%] text-center break-words border-r border-[#c5c6cd]/60">Item Description</th>
                <th className="p-2 text-center w-[16%] border-r border-[#c5c6cd]/60">Unit Price</th>
                <th className="p-2 text-center w-[5%] border-r border-[#c5c6cd]/60">Qty</th>
                <th className="p-2 text-center w-[16%] border-r border-[#c5c6cd]/60">Unit Total</th>
                <th className="p-2 text-center w-[11%] border-r border-[#c5c6cd]/60">Discount</th>
                <th className="p-2 text-center w-[12%] border-r border-[#c5c6cd]/60">VAT ({invoiceVatPct}%)</th>
                <th className="p-2 text-center w-[16%]">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c5c6cd]/50">
              {(() => {
                // Legacy imported invoices stored header discount_amount while sale_items.discount_percent was NULL (0).
                // When header discountTotal > 0 and no line item has a per-line discountPercent, derive the proportional rate for display.
                const hasLineDiscount = viewReceipt.items.some(i => (i.discountPercent || 0) > 0);
                const legacyDiscountPct =
                  !hasLineDiscount && (viewReceipt.discountTotal || 0) > 0 && (viewReceipt.subtotal || 0) > 0
                    ? ((viewReceipt.discountTotal || 0) / viewReceipt.subtotal) * 100
                    : 0;

                return viewReceipt.items.map((item, idx) => {
                  const discPercent = (item.discountPercent || 0) > 0 ? (item.discountPercent || 0) : legacyDiscountPct;
                  const vatRate = isReceiptVat ? (item.vatRate || 0.075) : 0;
                  const line = calculateSaleLine({
                    quantity: item.qty,
                    unitPrice: item.unitPrice,
                    discountPercent: discPercent,
                    vatRate,
                  });
                  const itemGrossTotal = line.subtotal;
                  const discAmount = line.discountAmount;
                  const vatAmount = line.vatAmount;
                  const itemPayable = line.payableAmount;

                  return (
                    <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                      <td className="p-2 text-center font-mono-data font-bold text-slate-700 text-xs border-r border-[#c5c6cd]/40">
                        {idx + 1}
                      </td>
                      <td className="p-2 text-left font-bold text-[#091426] text-xs sm:text-[13px] break-words border-r border-[#c5c6cd]/40">
                        {item.name}
                      </td>
                      <td className="p-2 font-mono-data text-center nowrap-price whitespace-nowrap text-xs text-slate-800 border-r border-[#c5c6cd]/40">
                        {(item.unitPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td 
                        className="p-2 text-center font-bold text-xs sm:text-[13px] text-[#091426] nowrap-price whitespace-nowrap border-r border-[#c5c6cd]/40 invoice-qty-col" 
                        style={{ fontWeight: 700 }}
                      >
                        {item.qty.toLocaleString('en-US')}
                      </td>
                      <td className="p-2 font-mono-data text-center text-slate-800 nowrap-price whitespace-nowrap text-xs border-r border-[#c5c6cd]/40">
                        {itemGrossTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-2 font-mono-data text-center nowrap-price whitespace-nowrap text-xs text-slate-800 border-r border-[#c5c6cd]/40">
                        {(discAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-2 font-mono-data text-center nowrap-price whitespace-nowrap text-xs text-slate-800 border-r border-[#c5c6cd]/40">
                        {(vatAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-2 font-mono-data text-center font-black text-xs text-[#091426] nowrap-price whitespace-nowrap">
                        {itemPayable.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>

        {/* Financial Summary Calculation Breakdown */}
        <div className="flex justify-end items-start gap-6 pt-2">
          {/* Numerical Breakdown */}
          <div className="w-80 space-y-2 text-sm">
            <div className="flex justify-between text-[#45474c]">
              <span className="font-medium">Unit Total:</span>
              <span className="font-mono-data font-bold text-[#091426]">
                ₦{viewReceipt.subtotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-[#45474c]">
              <span className="font-medium">Discount:</span>
              <span className="font-mono-data font-bold text-emerald-700">
                {viewReceipt.discountTotal > 0 ? `-₦${viewReceipt.discountTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '₦0.00'}
              </span>
            </div>
            <div className="flex justify-between text-[#45474c] pb-1 border-b border-slate-200">
              <span className="font-medium">Subtotal (Unit Total - Discount):</span>
              <span className="font-mono-data font-bold text-[#091426]">
                ₦{Math.max(0, viewReceipt.subtotal - (viewReceipt.discountTotal || 0)).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-[#45474c]">
              <span className="font-medium">{isReceiptVat ? 'VAT (7.5%):' : 'VAT (0% Replacement):'}</span>
              <span className={`font-mono-data font-bold ${viewReceipt.vatTotal > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                {viewReceipt.vatTotal > 0 ? `+₦${viewReceipt.vatTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '₦0.00'}
              </span>
            </div>
            <div className="flex justify-between font-black text-lg text-[#091426] pt-2 border-t-2 border-[#091426]">
              <span>TOTAL:</span>
              <span className="font-mono-data">
                ₦{viewReceipt.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Digital Verification & Stamp Footer */}
        <div className="pt-6 border-t border-[#c5c6cd] flex justify-between items-center text-[11px] text-[#45474c]">
          <div aria-hidden="true" />

          <div className="text-right">
            <div className="border-b border-[#091426] w-36 mb-1 ml-auto"></div>
            <p className="font-bold text-[#091426]">Authorized Signatory</p>
            {/* {isReceiptVat && (
              <p className="text-[10px]">Nina Plast Quality Control</p>
            )} */}
          </div>
        </div>
      </div>
    </div>
  );
};
