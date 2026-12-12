import React, { useState } from 'react';
import { Transaction, SaleCartItem, Customer, Product } from '../../types';
import { Trash, CheckCircle, Clock, Plus } from 'iconoir-react';
import { calculateSaleLine, calculateSaleTotals } from '../../utils/saleAccounting';

interface EditSaleModalProps {
  sale: Transaction;
  customers: Customer[];
  products: Product[];
  onClose: () => void;
  onSave: (saleId: string, updated: Partial<Transaction>) => Promise<void>;
}

export const EditSaleModal: React.FC<EditSaleModalProps> = ({ 
  sale, 
  customers, 
  products = [], 
  onClose, 
  onSave 
}) => {
  const [customerName, setCustomerName] = useState(sale?.customerName || '');
  const [isNullClient, setIsNullClient] = useState(
    (sale?.customerName || '').toLowerCase().includes('null') || 
    (sale?.customerName || '').toLowerCase().includes('walk-in')
  );
  const [settlementStatus, setSettlementStatus] = useState<'PAID' | 'DEBT'>(
    sale?.settlementStatus || (sale?.debtAmount && sale.debtAmount > 0 ? 'DEBT' : 'PAID')
  );
  const [items, setItems] = useState<SaleCartItem[]>(sale?.items ? sale.items.map(i => ({ ...i })) : []);
  const [amountPaidInput, setAmountPaidInput] = useState<number>(sale?.amountPaid ?? 0);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Add Item form state
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [newQty, setNewQty] = useState<number>(1);
  const [newPrice, setNewPrice] = useState<number>(0);
  const [newDiscount, setNewDiscount] = useState<number>(7);

  const isVat = sale?.isVat ?? (sale?.paymentChannel === 'BANK' || sale?.vatMode === 'VAT');

  // Recalculations
  const calculation = calculateSaleTotals(items.map(item => ({
    quantity: item.qty || 0,
    unitPrice: item.unitPrice || 0,
    discountPercent: item.discountPercent || 0,
    vatRate: isVat ? 0.075 : 0,
  })));
  const rawSubtotal = calculation.subtotal;
  const totalDiscount = calculation.discountAmount;
  const taxableSubtotal = rawSubtotal - totalDiscount;
  const vatTotal = calculation.vatAmount;
  const grandTotal = calculation.payableAmount;

  const isDebt = settlementStatus === 'DEBT';
  const effectiveAmountPaid = isDebt ? Math.min(amountPaidInput, grandTotal) : grandTotal;
  const debtAmount = Math.max(0, grandTotal - effectiveAmountPaid);

  const handleProductSelect = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find(p => p.id === prodId);
    if (prod) {
      setNewPrice(prod.unitPrice ?? 0);
    }
  };

  const handleAddItem = () => {
    const prod = products.find(p => p.id === selectedProductId);
    if (!prod) {
      alert('Please select a product from the catalog to add.');
      return;
    }
    const unitPrice = newPrice >= 0 ? newPrice : (prod.unitPrice ?? 0);
    const qty = newQty > 0 ? newQty : 1;
    const discountPercent = newDiscount >= 0 ? newDiscount : 0;
    const line = calculateSaleLine({ quantity: qty, unitPrice, discountPercent, vatRate: isVat ? 0.075 : 0 });
    const total = line.subtotal;
    const payable = line.payableAmount;

    const newItem: SaleCartItem = {
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      unitPrice,
      qty,
      discountPercent,
      vatRate: isVat ? 0.075 : 0,
      total,
      payable
    };

    setItems(prev => [...prev, newItem]);
    setSelectedProductId('');
    setNewQty(1);
    setNewPrice(0);
  };

  const handleQtyChange = (index: number, qtyVal: number) => {
    const validQty = Math.max(0, qtyVal);
    setItems(prev => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: validQty,
        unitPrice: cur.unitPrice,
        discountPercent: cur.discountPercent || 0,
        vatRate: isVat ? 0.075 : 0,
      });
      const total = line.subtotal;
      const payable = line.payableAmount;
      next[index] = { ...cur, qty: validQty, total, payable };
      return next;
    });
  };

  const handlePriceChange = (index: number, priceVal: number) => {
    const validPrice = Math.max(0, priceVal);
    setItems(prev => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: cur.qty,
        unitPrice: validPrice,
        discountPercent: cur.discountPercent || 0,
        vatRate: isVat ? 0.075 : 0,
      });
      const total = line.subtotal;
      const payable = line.payableAmount;
      next[index] = { ...cur, unitPrice: validPrice, total, payable };
      return next;
    });
  };

  const handleDiscountChange = (index: number, discVal: number) => {
    const validDisc = Math.min(100, Math.max(0, discVal));
    setItems(prev => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: cur.qty,
        unitPrice: cur.unitPrice,
        discountPercent: validDisc,
        vatRate: isVat ? 0.075 : 0,
      });
      next[index] = { ...cur, discountPercent: validDisc, total: line.subtotal, payable: line.payableAmount };
      return next;
    });
  };

  const handleItemNameChange = (index: number, nameVal: string) => {
    setItems(prev => {
      const next = [...prev];
      next[index] = { ...next[index], name: nameVal };
      return next;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      alert('Sale checkout must contain at least one item. Please add a product before saving.');
      return;
    }
    if (!isNullClient && !customerName.trim()) {
      alert('Client Name is compulsory! Please select a customer or type a name, or check NULL (Walk-in).');
      return;
    }
    if (isNullClient && isDebt) {
      alert('NULL (Walk-in) client payment must be on spot. Debt terms require selecting a registered customer.');
      return;
    }

    const effectiveName = isNullClient ? 'NULL (Walk-in)' : customerName.trim();
    const matchedCust = customers.find(c => c.name.toLowerCase() === effectiveName.toLowerCase());

    const updatedSale: Partial<Transaction> = {
      customerName: effectiveName,
      customerId: matchedCust?.id,
      settlementStatus,
      amountPaid: effectiveAmountPaid,
      debtAmount,
      subtotal: rawSubtotal,
      discountTotal: totalDiscount,
      vatTotal,
      grandTotal,
      items,
      status: isDebt ? (debtAmount > 0 && effectiveAmountPaid > 0 ? 'Partially Paid' : 'Unpaid') : 'Completed',
      payableWords: `NAIRA ${Math.round(grandTotal)} ONLY.`
    };

    setIsSaving(true);
    setSaveError('');
    try {
      await onSave(sale.id, updatedSale);
      onClose();
    } catch (error) {
      console.error('[EditSaleModal] Failed to save sale:', error);
      setSaveError(error instanceof Error ? error.message : 'Unable to save sale changes.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-3xl w-full p-5 space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-center pb-3 border-b border-slate-200">
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Edit Sales Checkout: {sale.receiptNo || sale.id}
            </h3>
            <p className="text-xs text-slate-500">
              Logged by: <span className="font-semibold text-slate-800">{sale.cashierName}</span> • Date: {sale.date} {sale.time}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 font-bold text-sm p-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
          {saveError && (
            <div role="alert" className="rounded border border-rose-300 bg-rose-50 p-2 text-rose-800">
              {saveError}
            </div>
          )}
          {/* Client Name & NULL Toggle */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Client / Customer Name *
              </label>
              <label className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer border transition-colors ${
                isNullClient
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}>
                <input
                  type="checkbox"
                  checked={isNullClient}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsNullClient(checked);
                    if (checked) {
                      setCustomerName('NULL (Walk-in)');
                      setSettlementStatus('PAID');
                    } else {
                      setCustomerName('');
                    }
                  }}
                  className="w-3.5 h-3.5 rounded text-slate-900 focus:ring-0"
                />
                <span>NULL (Walk-in)</span>
              </label>
            </div>

            {isNullClient ? (
              <div className="p-2 bg-slate-200/60 rounded border border-slate-300 text-slate-600 font-semibold italic">
                NULL (Walk-in Customer - Spot Payment only)
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter or edit customer name..."
                  className="flex-1 border border-slate-300 p-2 font-semibold text-slate-900 rounded bg-white focus:outline-none focus:border-indigo-600"
                />
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomerName(e.target.value);
                    }
                  }}
                  className="border border-slate-300 p-2 rounded bg-white text-xs text-slate-700 font-medium"
                >
                  <option value="">-- Choose Existing Client --</option>
                  {[...customers].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map(c => (
                    <option key={c.id} value={c.name}>
                      {c.name} {c.company ? `(${c.company})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Settlement Mode Toggle */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[11px]">
              Settlement Mode
            </label>
            <div className="grid grid-cols-2 gap-2 font-bold">
              <button
                type="button"
                onClick={() => setSettlementStatus('PAID')}
                className={`py-2 px-3 rounded border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  settlementStatus === 'PAID'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <CheckCircle className="w-3.5 h-3.5" />
                PAID ON SPOT
              </button>

              <button
                type="button"
                disabled={isNullClient}
                onClick={() => {
                  if (isNullClient) {
                    alert('NULL / Walk-in clients must pay on spot.');
                    return;
                  }
                  setSettlementStatus('DEBT');
                }}
                className={`py-2 px-3 rounded border transition-colors flex items-center justify-center gap-1.5 ${
                  isNullClient
                    ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400 border-slate-200'
                    : settlementStatus === 'DEBT'
                    ? 'bg-rose-700 text-white border-rose-700 cursor-pointer'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                }`}
                title={isNullClient ? 'NULL (Walk-in) client payment must be on spot.' : ''}
              >
                <Clock className="w-3.5 h-3.5" />
                ON CREDIT (DEBT)
              </button>
            </div>
          </div>

          {/* If Debt, Partial Amount Paid Input */}
          {settlementStatus === 'DEBT' && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md space-y-1.5">
              <label className="block font-bold text-rose-900 text-[11px]">
                Spot Deposit Paid by Customer (₦)
              </label>
              <input
                type="number"
                min="0"
                max={grandTotal}
                step="any"
                value={amountPaidInput || ''}
                onChange={(e) => setAmountPaidInput(parseFloat(e.target.value) || 0)}
                placeholder="0.00"
                className="w-full border border-rose-300 p-2 font-mono text-sm font-bold rounded bg-white text-rose-900 focus:outline-none"
              />
              <div className="flex justify-between text-[11px] font-mono text-rose-800 pt-1">
                <span>Remaining Debt:</span>
                <span className="font-bold text-rose-700">-₦{debtAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          )}

          {/* Add New Product to Sale */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
            <label className="block font-bold text-slate-800 text-[11px] uppercase tracking-wider">
              + Add Product Item to Transaction
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[10px] text-slate-500 font-semibold mb-1">Select Catalog Product</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => handleProductSelect(e.target.value)}
                  className="w-full border border-slate-300 p-1.5 rounded bg-white text-xs text-slate-800 font-medium"
                >
                  <option value="">-- Choose Product to Add --</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) {p.unitPrice !== null && p.unitPrice !== undefined && p.unitPrice > 0 ? `— ₦${Number(p.unitPrice).toLocaleString('en-NG')}` : '— (No Price Set)'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 font-semibold mb-1">Unit Price (₦)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={newPrice || ''}
                  onChange={(e) => setNewPrice(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="w-full border border-slate-300 p-1.5 rounded bg-white text-xs font-mono text-right"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 font-semibold mb-1">Qty</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={newQty}
                  onChange={(e) => setNewQty(parseFloat(e.target.value) || 1)}
                  className="w-full border border-slate-300 p-1.5 rounded bg-white text-xs font-mono text-center font-bold"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-slate-500 font-semibold mb-1">Disc %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-300 p-1.5 rounded bg-white text-xs font-mono text-center"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddItem}
                  disabled={!selectedProductId}
                  className={`w-full py-1.5 px-3 rounded text-xs font-bold flex items-center justify-center gap-1 transition-colors ${
                    selectedProductId
                      ? 'bg-[#091426] hover:bg-[#122442] text-white cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>
            </div>
          </div>

          {/* Purchased Items Table */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                Purchased Items & Quantities ({items.length})
              </label>
              <span className="text-[11px] text-slate-500">Edit item name, price, qty, or delete</span>
            </div>
            <div className="border border-slate-200 rounded overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-2">Product Name</th>
                    <th className="p-2 text-right">Unit Price (₦)</th>
                    <th className="p-2 text-center">Qty</th>
                    <th className="p-2 text-center">Disc %</th>
                    <th className="p-2 text-right">Line Total (₦)</th>
                    <th className="p-2 text-center w-12">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-400 italic">
                        No items remaining in this transaction. Use the form above to add products.
                      </td>
                    </tr>
                  ) : (
                    items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 font-sans">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => handleItemNameChange(idx, e.target.value)}
                            className="w-full border border-slate-200 hover:border-slate-400 focus:border-indigo-600 px-1.5 py-1 rounded font-semibold text-slate-900 bg-white"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.unitPrice ?? 0}
                            onChange={(e) => handlePriceChange(idx, parseFloat(e.target.value) || 0)}
                            className="w-24 text-right border border-slate-300 px-1.5 py-1 font-mono font-bold rounded bg-white text-slate-900"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={item.qty !== null && item.qty !== undefined && item.qty > 0 ? item.qty : ''}
                            onChange={(e) => handleQtyChange(idx, parseFloat(e.target.value) || 0)}
                            className="w-16 text-center border border-slate-300 px-1.5 py-1 font-mono font-bold rounded bg-white text-slate-900"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                            value={item.discountPercent || 0}
                            onChange={(e) => handleDiscountChange(idx, parseFloat(e.target.value) || 0)}
                            className="w-14 text-center border border-slate-200 px-1 py-1 font-mono rounded bg-white text-slate-800"
                          />
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">
                          ₦{(((item.qty || 0) * (item.unitPrice || 0)) * (1 - (item.discountPercent || 0) / 100)).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Delete Item from Transaction"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals Summary */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-xs font-mono">
            <div className="flex justify-between text-slate-600">
              <span>Unit Total:</span>
              <span>₦{rawSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-indigo-700">
              <span>Discount:</span>
              <span>{totalDiscount > 0 ? `-₦${totalDiscount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦0.00'}</span>
            </div>
            <div className="flex justify-between text-slate-700 pb-1 border-b border-slate-200">
              <span>Subtotal:</span>
              <span>₦{taxableSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
            {isVat ? (
              <div className="flex justify-between text-sky-800">
                <span>VAT (7.5%):</span>
                <span>+₦{vatTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-1">
              <span>Total:</span>
              <span>₦{grandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 bg-[#091426] hover:bg-[#122442] disabled:opacity-50 text-white font-bold rounded shadow-xs cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Save Checkout Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
