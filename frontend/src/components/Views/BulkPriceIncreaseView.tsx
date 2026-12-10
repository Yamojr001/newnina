import React, { useMemo, useState } from 'react';
import { Check, Percentage, Printer, Search } from 'iconoir-react';
import { useERP } from '../../context/ERPContext';
import { Product } from '../../types';

export const BulkPriceIncreaseView: React.FC = () => {
  const { products, systemScope, increaseProductPrices } = useERP();
  const [percentageInput, setPercentageInput] = useState('');
  const [search, setSearch] = useState('');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [isApplying, setIsApplying] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [appliedReport, setAppliedReport] = useState<{
    percentage: number;
    status: string;
    recordedAt: string;
    items: Array<{ id: string; sku: string; name: string; oldPrice: number; newPrice: number }>;
  } | null>(null);

  const getSellingPrice = (product: Product) => {
    const candidates = systemScope === 'cash'
      ? [product.cash_price, product.unitPrice]
      : systemScope === 'merged'
        ? [product.official_price, product.cash_price, product.unitPrice]
        : [product.official_price, product.unitPrice];
    return candidates
      .map(Number)
      .find(value => Number.isFinite(value) && value > 0) || 0;
  };

  const pricedProducts = useMemo(
    () => products
      .filter(product => getSellingPrice(product) > 0)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [products, systemScope]
  );

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return pricedProducts;
    return pricedProducts.filter(product =>
      product.name.toLowerCase().includes(query) ||
      product.sku.toLowerCase().includes(query) ||
      (product.category || '').toLowerCase().includes(query)
    );
  }, [pricedProducts, search]);

  const selectedProducts = pricedProducts.filter(product => !excludedIds.has(String(product.id)));
  const percentage = Number(percentageInput);
  const getIncreasedPrice = (product: Product) => Number((getSellingPrice(product) * (1 + percentage / 100)).toFixed(2));
  const validPercentage = Number.isFinite(percentage) && percentage > 0 &&
    selectedProducts.every(product => Number.isFinite(getIncreasedPrice(product)) && getIncreasedPrice(product) <= 9999999999999.99);
  const previewRows = selectedProducts.map(product => ({
    id: String(product.id),
    sku: product.sku,
    name: product.name,
    oldPrice: getSellingPrice(product),
    newPrice: getIncreasedPrice(product),
  }));
  const printableItems = appliedReport?.items || previewRows;
  const printablePercentage = appliedReport?.percentage ?? percentage;
  const printableStatus = appliedReport?.status || 'Preview';
  const printableDate = appliedReport?.recordedAt || 'Not applied';

  const toggleProduct = (productId: string, checked: boolean) => {
    setExcludedIds(previous => {
      const next = new Set(previous);
      if (checked) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const handleApply = async () => {
    if (!validPercentage || selectedProducts.length === 0 || isApplying) return;
    const reportItems = selectedProducts.map(product => ({
      id: String(product.id),
      sku: product.sku,
      name: product.name,
      oldPrice: getSellingPrice(product),
      newPrice: getIncreasedPrice(product),
    }));
    const updates = reportItems.map(item => ({ productId: item.id, price: item.newPrice }));
    const message = `Increase selling prices by ${percentage}% for ${updates.length} selected items?`;
    if (!window.confirm(message)) return;

    setIsApplying(true);
    setFeedback(null);
    try {
      const result = await increaseProductPrices(updates, percentage);
      setAppliedReport({
        percentage,
        status: result === 'synced' ? 'Applied' : 'Queued for backend sync',
        recordedAt: new Date().toLocaleString(),
        items: reportItems,
      });
      setFeedback({
        kind: 'success',
        message: result === 'synced'
          ? `Updated selling prices for ${updates.length} items.`
          : `Price increase saved for ${updates.length} items and queued for backend sync.`,
      });
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Unable to update the selected prices.',
      });
    } finally {
      setIsApplying(false);
    }
  };

  const handlePrint = () => {
    if (printableItems.length === 0 || (!appliedReport && !validPercentage)) return;
    window.print();
  };

  return (
    <div className="space-y-5">
      <style>{`
        @page { size: landscape; margin: 12mm; }
        @media print {
          body * { visibility: hidden !important; }
          .price-increase-print,
          .price-increase-print * { visibility: visible !important; }
          .price-increase-print {
            display: block !important;
            position: absolute;
            inset: 0;
            width: 100%;
            color: #0f172a;
          }
          .price-increase-print table {
            width: 100%;
            border-collapse: collapse;
          }
          .price-increase-print th,
          .price-increase-print td {
            border: 1px solid #cbd5e1;
            padding: 8px;
          }
        }
      `}</style>
      <header className="border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2">
          <Percentage className="h-6 w-6 text-sky-700" />
          <h1 className="text-xl font-bold text-slate-900">Bulk Selling Price Increase</h1>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Increase the selling price of selected priced products. All priced products start selected; uncheck any item to exclude it.
        </p>
      </header>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[minmax(220px,1fr)_auto] md:items-end">
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Increase percentage</span>
          <div className="relative max-w-xs">
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={percentageInput}
              onChange={event => setPercentageInput(event.target.value)}
              placeholder="e.g. 10"
              className="w-full rounded border border-slate-300 py-2 pl-3 pr-9 text-sm font-mono-data text-slate-900 focus:border-slate-700 focus:outline-none"
            />
            <span className="absolute right-3 top-2 text-sm text-slate-500">%</span>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-slate-700">{selectedProducts.length} of {pricedProducts.length} priced items selected</span>
          <button
            type="button"
            onClick={() => setExcludedIds(new Set())}
            className="rounded border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Select all priced
          </button>
          <button
            type="button"
            onClick={() => setExcludedIds(new Set(pricedProducts.map(product => String(product.id))))}
            className="rounded border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Deselect all
          </button>
          <button
            type="button"
            disabled={!validPercentage || selectedProducts.length === 0 || isApplying}
            onClick={handleApply}
            className="flex items-center gap-1.5 rounded bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {isApplying ? 'Applying…' : 'Apply Increase'}
          </button>
          <button
            type="button"
            disabled={printableItems.length === 0 || (!appliedReport && !validPercentage)}
            onClick={handlePrint}
            className="flex items-center gap-1.5 rounded border border-slate-300 px-4 py-2 font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Print Price Report
          </button>
        </div>
      </section>

      {feedback && (
        <div className={`rounded border px-3 py-2 text-sm ${
          feedback.kind === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : 'border-rose-200 bg-rose-50 text-rose-800'
        }`}>
          {feedback.message}
        </div>
      )}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-slate-900">Priced products</h2>
            <p className="text-xs text-slate-500">New prices are rounded to two decimal places and synchronized across Official and Cash.</p>
          </div>
          <label className="relative block sm:w-72">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search products..."
              className="w-full rounded border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-slate-700 focus:outline-none"
            />
          </label>
        </div>

        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-12 p-3">
                  <input
                    type="checkbox"
                    aria-label="Select all filtered priced products"
                    checked={filteredProducts.length > 0 && filteredProducts.every(product => !excludedIds.has(String(product.id)))}
                    onChange={event => filteredProducts.forEach(product => toggleProduct(String(product.id), event.target.checked))}
                  />
                </th>
                <th className="p-3">SKU</th>
                <th className="p-3">Product</th>
                <th className="p-3 text-right">Current selling price</th>
                <th className="p-3 text-right">Price after increase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map(product => {
                const checked = !excludedIds.has(String(product.id));
                return (
                  <tr key={product.id} className={checked ? '' : 'bg-slate-50 text-slate-500'}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={event => toggleProduct(String(product.id), event.target.checked)}
                        aria-label={`Include ${product.name} in price increase`}
                      />
                    </td>
                    <td className="p-3 font-mono text-xs">{product.sku}</td>
                    <td className="p-3 font-semibold">{product.name}</td>
                    <td className="p-3 text-right font-mono">
                      ₦{getSellingPrice(product).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-800">
                      {validPercentage
                        ? `₦${getIncreasedPrice(product).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    No priced products match this search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="price-increase-print hidden">
        <h1 className="text-2xl font-bold">Selling Price Increase Report ({printableStatus})</h1>
        <div className="mt-2 flex justify-between text-sm">
          <span>Increase: {printablePercentage}%</span>
          <span>Items: {printableItems.length}</span>
          <span>{appliedReport ? `Recorded: ${printableDate}` : `Printed: ${new Date().toLocaleString()}`}</span>
        </div>
        <table className="mt-5 text-sm">
          <thead>
            <tr>
              <th className="text-left">SKU</th>
              <th className="text-left">Product</th>
              <th className="text-right">Price before</th>
              <th className="text-right">Increase</th>
              <th className="text-right">New price</th>
            </tr>
          </thead>
          <tbody>
            {printableItems.map(item => (
              <tr key={item.id}>
                <td>{item.sku}</td>
                <td>{item.name}</td>
                <td className="text-right">
                  ₦{item.oldPrice.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </td>
                <td className="text-right">{printablePercentage}%</td>
                <td className="text-right">
                  ₦{item.newPrice.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};
