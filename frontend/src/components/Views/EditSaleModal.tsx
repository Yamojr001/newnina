import React, { useState } from 'react';
import { Transaction, SaleCartItem, Customer, Product } from '../../types';
import { useERP } from '../../context/ERPContext';
import { Trash, CheckCircle, Clock, Plus, Key, WarningTriangle } from 'iconoir-react';
import { calculateSaleLine, calculateSaleTotals } from '../../utils/saleAccounting';

interface EditSaleModalProps {
  sale: Transaction;
  customers: Customer[];
  products: Product[];
  initialAdminPin?: string;
  onClose: () => void;
  onSave: (saleId: string, updated: Partial<Transaction>, adminPin?: string) => Promise<void>;
}

export const EditSaleModal: React.FC<EditSaleModalProps> = ({
  sale,
  customers,
  products = [],
  initialAdminPin = '',
  onClose,
  onSave,
}) => {
  const { currentUser } = useERP();
  const isAdmin = currentUser.role === 'admin';

  const isVat =
    String(sale?.channel || '').toLowerCase() === 'official' ||
    (String(sale?.channel || '').toLowerCase() !== 'cash' &&
      (sale?.isVat ?? (sale?.paymentChannel === 'BANK' || sale?.vatMode === 'VAT')));

  const [customerId, setCustomerId] = useState<string | undefined>(sale?.customerId);
  const [customerName, setCustomerName] = useState(sale?.customerName || '');
  const [isNullClient, setIsNullClient] = useState(
    (sale?.customerName || '').toLowerCase().includes('null') ||
      (sale?.customerName || '').toLowerCase().includes('walk-in')
  );
  const [date, setDate] = useState<string>((sale?.date || '').substring(0, 10));
  const [time, setTime] = useState<string>(sale?.time || '12:00:00');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT'>(
    (sale?.paymentMethod as 'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT') || (isVat ? 'BANK' : 'CASH')
  );
  const [bankName, setBankName] = useState<string>(sale?.bankName || '');
  const [bankRefNo, setBankRefNo] = useState<string>(sale?.bankRefNo || '');
  const [cashierName, setCashierName] = useState<string>(sale?.cashierName || '');
  const [notes, setNotes] = useState<string>(sale?.notes || '');
  const [settlementStatus, setSettlementStatus] = useState<'PAID' | 'DEBT'>(
    sale?.settlementStatus || (sale?.debtAmount && sale.debtAmount > 0 ? 'DEBT' : 'PAID')
  );
  const [items, setItems] = useState<SaleCartItem[]>(
    sale?.items ? sale.items.map((i) => ({ ...i })) : []
  );
  const [amountPaidInput, setAmountPaidInput] = useState<number>(sale?.amountPaid ?? 0);
  const [adminPin, setAdminPin] = useState<string>(initialAdminPin);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Add Item form state
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [newQty, setNewQty] = useState<number>(1);
  const [newPrice, setNewPrice] = useState<number>(0);
  const [newDiscount, setNewDiscount] = useState<number>(7);

  // Recalculations
  const calculation = calculateSaleTotals(
    items.map((item) => ({
      quantity: item.qty || 0,
      unitPrice: item.unitPrice || 0,
      discountPercent: item.discountPercent || 0,
      vatRate: isVat ? 0.075 : 0,
    }))
  );
  const rawSubtotal = calculation.subtotal;
  const totalDiscount = calculation.discountAmount;
  const taxableSubtotal = rawSubtotal - totalDiscount;
  const vatTotal = calculation.vatAmount;
  const grandTotal = calculation.payableAmount;

  const isDebt = settlementStatus === 'DEBT';
  const usesUnitTotal = sale?.cardBillingBasis === 'unit_total';
  const cardCharge = usesUnitTotal ? (rawSubtotal > 0.004 ? rawSubtotal : grandTotal) : grandTotal;
  const effectiveAmountPaid = isDebt ? Math.min(amountPaidInput, cardCharge) : cardCharge;
  const debtAmount = Math.max(0, cardCharge - effectiveAmountPaid);

  // Channel-safe payment method options
  const paymentMethodOptions: Array<{ value: 'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT'; label: string }> = isVat
    ? [
        { value: 'BANK', label: 'Bank Transfer' },
        { value: 'CHEQUE', label: 'Cheque' },
        { value: 'CREDIT', label: 'Credit' },
      ]
    : [
        { value: 'CASH', label: 'Cash' },
        { value: 'CREDIT', label: 'Credit' },
      ];

  const handleProductSelect = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setNewPrice(prod.unitPrice ?? 0);
    }
  };

  const handleAddItem = () => {
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) {
      setSaveError('Please select a product from the catalog to add.');
      return;
    }
    const unitPrice = newPrice >= 0 ? newPrice : prod.unitPrice ?? 0;
    const qty = newQty > 0 ? newQty : 1;
    const discountPercent = newDiscount >= 0 ? newDiscount : 0;
    const line = calculateSaleLine({
      quantity: qty,
      unitPrice,
      discountPercent,
      vatRate: isVat ? 0.075 : 0,
    });

    const newItem: SaleCartItem = {
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      unitPrice,
      qty,
      discountPercent,
      vatRate: isVat ? 0.075 : 0,
      total: line.subtotal,
      payable: line.payableAmount,
    };

    setItems((prev) => [...prev, newItem]);
    setSelectedProductId('');
    setNewQty(1);
    setNewPrice(0);
    setSaveError('');
  };

  const handleQtyChange = (index: number, qtyVal: number) => {
    const validQty = Math.max(0, qtyVal);
    setItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: validQty,
        unitPrice: cur.unitPrice,
        discountPercent: cur.discountPercent || 0,
        vatRate: isVat ? 0.075 : 0,
      });
      next[index] = { ...cur, qty: validQty, total: line.subtotal, payable: line.payableAmount };
      return next;
    });
  };

  const handlePriceChange = (index: number, priceVal: number) => {
    const validPrice = Math.max(0, priceVal);
    setItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: cur.qty,
        unitPrice: validPrice,
        discountPercent: cur.discountPercent || 0,
        vatRate: isVat ? 0.075 : 0,
      });
      next[index] = { ...cur, unitPrice: validPrice, total: line.subtotal, payable: line.payableAmount };
      return next;
    });
  };

  const handleDiscountChange = (index: number, discVal: number) => {
    const validDisc = Math.min(100, Math.max(0, discVal));
    setItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      const line = calculateSaleLine({
        quantity: cur.qty,
        unitPrice: cur.unitPrice,
        discountPercent: validDisc,
        vatRate: isVat ? 0.075 : 0,
      });
      next[index] = {
        ...cur,
        discountPercent: validDisc,
        total: line.subtotal,
        payable: line.payableAmount,
      };
      return next;
    });
  };

  const handleItemNameChange = (index: number, nameVal: string) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], name: nameVal };
      return next;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');

    if (items.length === 0) {
      setSaveError('Transaction must contain at least one item. Add a product before saving.');
      return;
    }
    if (!isNullClient && !customerName.trim()) {
      setSaveError('Customer Name is required (or check NULL Walk-in).');
      return;
    }
    if (isNullClient && isDebt) {
      setSaveError('Walk-in client sales must be paid on spot. Select a registered customer for debt terms.');
      return;
    }
    if (!isAdmin && (!adminPin.trim() || adminPin.trim().length < 4)) {
      setSaveError('Admin Authorization PIN or Admin Password is required to save edits.');
      return;
    }

    const effectiveName = isNullClient ? 'NULL (Walk-in)' : customerName.trim();
    const matchedByName = customers.find(
      (c) => c.name.toLowerCase() === effectiveName.toLowerCase()
    );
    const resolvedCustomerId = isNullClient
      ? undefined
      : matchedByName
      ? matchedByName.id
      : customerId;

    const updatedSale: Partial<Transaction> = {
      customerName: effectiveName,
      customerId: resolvedCustomerId,
      date: date || sale.date,
      time: time || sale.time,
      paymentMethod,
      bankName: paymentMethod === 'BANK' || paymentMethod === 'CHEQUE' ? bankName.trim() || undefined : undefined,
      bankRefNo: paymentMethod === 'BANK' || paymentMethod === 'CHEQUE' ? bankRefNo.trim() || undefined : undefined,
      cashierName: cashierName.trim() || sale.cashierName,
      notes: notes.trim(),
      settlementStatus,
      amountPaid: effectiveAmountPaid,
      debtAmount,
      subtotal: rawSubtotal,
      discountTotal: totalDiscount,
      vatTotal,
      grandTotal,
      items,
      status: isDebt
        ? debtAmount > 0 && effectiveAmountPaid > 0
          ? 'Partially Paid'
          : 'Unpaid'
        : 'Completed',
      payableWords: `NAIRA ${Math.round(grandTotal)} ONLY.`,
    };

    setIsSaving(true);
    try {
      const targetId = sale.sourceId ? String(sale.sourceId) : sale.id;
      await onSave(targetId, updatedSale, isAdmin ? undefined : adminPin.trim());
      onClose();
    } catch (error) {
      console.error('[EditSaleModal] Failed to save sale:', error);
      setSaveError(error instanceof Error ? error.message : 'Unable to save transaction changes.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-3xl w-full p-5 space-y-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-base text-slate-900">
              Edit Sale Transaction: {sale.receiptNo || sale.id}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Full transaction edit — customer name, date, payment method, line items, and remarks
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

        <form onSubmit={handleSubmit} className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
          {saveError && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-rose-800 flex items-center gap-2"
            >
              <WarningTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Client Name & Customer Account */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-700 text-xs">
                Customer / Client Name *
              </label>
              <label
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer border transition-colors ${
                  isNullClient
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isNullClient}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsNullClient(checked);
                    if (checked) {
                      setCustomerId(undefined);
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
              <div className="p-2 bg-slate-100 rounded border border-slate-200 text-slate-600 italic">
                NULL (Walk-in Customer — Spot Payment only)
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Edit customer name freely..."
                  className="sm:col-span-7 border border-slate-300 px-2.5 py-2 font-medium text-slate-900 rounded-md bg-white focus:outline-none focus:border-slate-600"
                />
                <select
                  aria-label="Assign existing customer"
                  value={customerId || ''}
                  onChange={(e) => {
                    const idVal = e.target.value;
                    if (!idVal) {
                      setCustomerId(undefined);
                      return;
                    }
                    const found = customers.find((c) => c.id === idVal);
                    setCustomerId(idVal);
                    if (found) setCustomerName(found.name);
                  }}
                  className="sm:col-span-5 border border-slate-300 px-2.5 py-2 rounded-md bg-white text-xs text-slate-700 focus:outline-none focus:border-slate-600"
                >
                  <option value="">— Link Registered Customer —</option>
                  {[...customers]
                    .filter((c) => !c.isDeleted && c.status !== 'ARCHIVED')
                    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.company ? `(${c.company})` : ''}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Date, Time, Payment Method, Staff */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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

            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT')}
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              >
                {paymentMethodOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-700 text-[11px]">Cashier / Staff</label>
              <input
                type="text"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                placeholder="Staff name"
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>

          {/* Bank Details (if BANK or CHEQUE) & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(paymentMethod === 'BANK' || paymentMethod === 'CHEQUE') && (
              <>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-700 text-[11px]">Bank Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Optional bank name"
                    className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-700 text-[11px]">Bank / Cheque Ref #</label>
                  <input
                    type="text"
                    value={bankRefNo}
                    onChange={(e) => setBankRefNo(e.target.value)}
                    placeholder="Optional reference"
                    className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
                  />
                </div>
              </>
            )}

            <div
              className={`space-y-1 ${
                paymentMethod === 'BANK' || paymentMethod === 'CHEQUE' ? '' : 'sm:col-span-3'
              }`}
            >
              <label className="block font-medium text-slate-700 text-[11px]">Notes / Remarks</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Transaction remarks or audit note..."
                className="w-full border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>

          {/* Settlement Mode Toggle */}
          <div className="space-y-1.5">
            <label className="block font-medium text-slate-700 text-[11px]">
              Settlement Mode
            </label>
            <div className="grid grid-cols-2 gap-2 font-medium">
              <button
                type="button"
                onClick={() => setSettlementStatus('PAID')}
                className={`py-2 px-3 rounded-md border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  settlementStatus === 'PAID'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Paid on Spot</span>
              </button>

              <button
                type="button"
                disabled={isNullClient}
                onClick={() => {
                  if (isNullClient) return;
                  setSettlementStatus('DEBT');
                }}
                className={`py-2 px-3 rounded-md border transition-colors flex items-center justify-center gap-1.5 ${
                  isNullClient
                    ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400 border-slate-200'
                    : settlementStatus === 'DEBT'
                    ? 'bg-rose-700 text-white border-rose-700 cursor-pointer'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 cursor-pointer'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>On Credit (Debt)</span>
              </button>
            </div>
          </div>

          {/* If Debt, Partial Amount Paid Input */}
          {settlementStatus === 'DEBT' && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1.5">
              <label className="block font-medium text-rose-900 text-[11px]">
                Spot Deposit Paid by Customer (₦)
              </label>
              <input
                type="number"
                min="0"
                max={cardCharge}
                step="any"
                value={amountPaidInput || ''}
                onChange={(e) => setAmountPaidInput(parseFloat(e.target.value) || 0)}
                placeholder="0.00"
                className="w-full border border-rose-300 p-2 font-mono text-sm font-semibold rounded-md bg-white text-rose-900 focus:outline-none"
              />
              <div className="flex justify-between text-[11px] font-mono text-rose-800 pt-1">
                <span>
                  Remaining Debt ({usesUnitTotal ? 'Unit Total' : 'Invoice Total'} ₦
                  {cardCharge.toLocaleString('en-NG', { minimumFractionDigits: 2 })}):
                </span>
                <span className="font-semibold text-rose-700">
                  -₦{debtAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          )}

          {/* Add New Product to Sale */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <label className="block font-medium text-slate-700 text-[11px]">
              Add Product Line to Transaction
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[10px] text-slate-500 mb-1">Catalog Product</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => handleProductSelect(e.target.value)}
                  className="w-full border border-slate-200 p-1.5 rounded-md bg-white text-xs text-slate-800"
                >
                  <option value="">— Choose Product —</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}){' '}
                      {p.unitPrice !== null && p.unitPrice !== undefined && p.unitPrice > 0
                        ? `— ₦${Number(p.unitPrice).toLocaleString('en-NG')}`
                        : '— (No Price)'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 mb-1">Unit Price (₦)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={newPrice || ''}
                  onChange={(e) => setNewPrice(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="w-full border border-slate-200 p-1.5 rounded-md bg-white text-xs font-mono text-right"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 mb-1">Qty</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={newQty}
                  onChange={(e) => setNewQty(parseFloat(e.target.value) || 1)}
                  className="w-full border border-slate-200 p-1.5 rounded-md bg-white text-xs font-mono text-center font-semibold"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-slate-500 mb-1">Disc %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 p-1.5 rounded-md bg-white text-xs font-mono text-center"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddItem}
                  disabled={!selectedProductId}
                  className={`w-full py-1.5 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
                    selectedProductId
                      ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Purchased Items Table */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="font-medium text-slate-700 text-[11px]">
                Line Items ({items.length})
              </label>
              <span className="text-[11px] text-slate-500">Edit item name, price, qty, or remove</span>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium uppercase text-[10px]">
                  <tr>
                    <th className="p-2">Item Name</th>
                    <th className="p-2 text-right">Unit Price (₦)</th>
                    <th className="p-2 text-center">Qty</th>
                    <th className="p-2 text-center">Disc %</th>
                    <th className="p-2 text-right">Line Total (₦)</th>
                    <th className="p-2 text-center w-10">Rm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-400 font-sans italic">
                        No items in this transaction. Add at least one product above.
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
                            className="w-full border border-slate-200 focus:border-slate-500 px-2 py-1 rounded text-slate-900 bg-white font-medium"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.unitPrice ?? 0}
                            onChange={(e) => handlePriceChange(idx, parseFloat(e.target.value) || 0)}
                            className="w-24 text-right border border-slate-200 px-1.5 py-1 font-mono font-medium rounded bg-white text-slate-900"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.qty !== null && item.qty !== undefined && item.qty > 0 ? item.qty : ''}
                            onChange={(e) => handleQtyChange(idx, parseFloat(e.target.value) || 0)}
                            className="w-16 text-center border border-slate-200 px-1.5 py-1 font-mono font-semibold rounded bg-white text-slate-900"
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
                        <td className="p-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          ₦
                          {(
                            (item.qty || 0) *
                            (item.unitPrice || 0) *
                            (1 - (item.discountPercent || 0) / 100)
                          ).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Remove line item"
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
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs font-mono">
            <div className="flex justify-between text-slate-600">
              <span>Unit Total:</span>
              <span>₦{rawSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Discount:</span>
              <span>
                {totalDiscount > 0
                  ? `-₦${totalDiscount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                  : '₦0.00'}
              </span>
            </div>
            <div className="flex justify-between text-slate-700 pb-1 border-b border-slate-200">
              <span>Subtotal:</span>
              <span>₦{taxableSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
            {isVat && (
              <div className="flex justify-between text-slate-700">
                <span>VAT (7.5%):</span>
                <span>+₦{vatTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-slate-900 border-t border-slate-200 pt-1">
              <span>Grand Total:</span>
              <span>₦{grandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>

          {/* Admin Authorization PIN (Required for all non-admin users, verified server-side) */}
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
                  setSaveError('');
                }}
                placeholder="Enter Admin PIN to authorize transaction edit"
                className="w-full border border-amber-300 bg-white rounded-md px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:border-amber-600"
              />
              <p className="text-[11px] text-amber-800">
                Verified directly on the server before saving changes.
              </p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3.5 py-2 border border-slate-200 text-slate-700 font-medium rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-medium rounded-md cursor-pointer"
            >
              {isSaving ? 'Saving Changes...' : 'Save Transaction Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
