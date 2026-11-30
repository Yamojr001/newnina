import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { Product } from '../../types';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';
import { Printer, Search, Package } from 'iconoir-react';

const formatPrice = (value: number | null | undefined) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `₦${Number(value).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const PriceListView: React.FC = () => {
  const { products, systemScope, currentUser } = useERP();
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(products.filter(p => !p.isDeleted).map(p => String(p.id))));
  const knownProductIds = useRef(new Set(products.filter(p => !p.isDeleted).map(p => String(p.id))));

  const isMerged = systemScope === 'merged';
  const scopeLabel = systemScope === 'official' ? 'Official Price List' : systemScope === 'cash' ? 'Cash Price List' : 'Combined Price List';

  const productsForList = useMemo(
    () => products
      .filter(product => !product.isDeleted)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return productsForList.filter(product => !query || product.name.toLowerCase().includes(query) || product.sku.toLowerCase().includes(query));
  }, [productsForList, search]);

  const selectedProducts = useMemo(
    () => productsForList.filter(product => selectedIds.has(String(product.id))),
    [productsForList, selectedIds]
  );
  const filteredProductIds = useMemo(
    () => new Set(filteredProducts.map(product => String(product.id))),
    [filteredProducts]
  );

  useEffect(() => {
    const currentIds = new Set(products.filter(product => !product.isDeleted).map(product => String(product.id)));
    setSelectedIds(previous => {
      const next = new Set([...previous].filter(id => currentIds.has(id)));
      currentIds.forEach(id => {
        if (!knownProductIds.current.has(id)) next.add(id);
      });
      return next;
    });
    knownProductIds.current = currentIds;
  }, [products]);

  const getPrice = (product: Product) => {
    if (systemScope === 'official') return product.official_price ?? product.unitPrice;
    if (systemScope === 'cash') return product.cash_price ?? product.unitPrice;
    return null;
  };

  const allSelected = productsForList.length > 0 && selectedIds.size === productsForList.length;

  const toggleProduct = (productId: string) => {
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleAllProducts = () => {
    setSelectedIds(allSelected ? new Set() : new Set(productsForList.map(product => String(product.id))));
  };

  const handlePrint = () => window.print();

  return (
    <div className="space-y-5" id="price-list-page">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #price-list-print, #price-list-print * { visibility: visible !important; }
          #price-list-print {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            width: 100% !important;
            padding: 10mm 12mm !important;
            margin: 0 !important;
            border: 0 !important;
            box-shadow: none !important;
            background: white !important;
          }
          .price-list-no-print { display: none !important; }
          .price-list-excluded { display: none !important; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
        }
        @media screen {
          .price-list-filtered-out { display: none !important; }
        }
      `}</style>

      <div className="price-list-no-print flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-sky-700" />
            <h2 className="text-xl font-bold text-[#091426]">Price List</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">Browse the complete product catalog and print the current prices for this portal.</p>
        </div>
        <button
          type="button"
          onClick={handlePrint}
          disabled={selectedProducts.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded bg-[#091426] px-4 py-2 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Printer className="h-4 w-4" />
          Print Selected ({selectedProducts.length})
        </button>
      </div>

      <section className="price-list-no-print flex flex-col gap-3 rounded border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search product name or SKU..."
            className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:justify-end">
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
            <input type="checkbox" checked={allSelected} onChange={toggleAllProducts} className="h-4 w-4 accent-slate-900" />
            Select all products
          </label>
          <span className="font-mono-data text-slate-500">{selectedProducts.length} of {productsForList.length} selected</span>
        </div>
      </section>

      <section id="price-list-print" className="overflow-hidden rounded border border-slate-200 bg-white shadow-xs">
        <header className="flex flex-col gap-3 border-b-2 border-slate-900 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <NinaBrandLogo variant="dark" className="mb-2 h-7 w-auto object-contain" />
            <h1 className="text-lg font-black uppercase tracking-wide text-slate-950">Nina Plast Ltd</h1>
            <p className="mt-1 text-[11px] text-slate-500">Product catalog • Prices in Nigerian Naira (₦)</p>
          </div>
          <div className="sm:text-right">
            <span className="inline-flex rounded bg-slate-900 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">{scopeLabel}</span>
            <p className="mt-2 text-[11px] text-slate-500">Printed {new Date().toLocaleDateString('en-GB')}</p>
            <p className="text-[11px] text-slate-500">Prepared by {currentUser.name || 'Staff'}</p>
          </div>
        </header>

        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <span className="font-semibold text-slate-600">Selected items for printing</span>
          <span className="font-bold text-slate-900">{selectedProducts.length} items</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#eef4ff] text-[10px] uppercase tracking-wide text-slate-700">
              <tr>
                <th className="price-list-no-print px-3 py-3 text-center">Include</th>
                <th className="px-3 py-3">Item</th>
                <th className="px-3 py-3 text-right">Unit price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <tr className="price-list-no-print"><td colSpan={3} className="px-4 py-12 text-center text-slate-400">No products match the search.</td></tr>
              ) : null}
              {productsForList.map(product => (
                <tr
                  key={product.id}
                  className={`hover:bg-slate-50 ${filteredProductIds.has(String(product.id)) ? '' : 'price-list-filtered-out'} ${selectedIds.has(String(product.id)) ? '' : 'price-list-excluded'}`}
                >
                  <td className="price-list-no-print px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(String(product.id))}
                      onChange={() => toggleProduct(String(product.id))}
                      aria-label={`Include ${product.name} in printed price list`}
                      className="h-4 w-4 accent-slate-900"
                    />
                  </td>
                  <td className="px-3 py-3 font-semibold text-slate-950">{product.name}</td>
                  {isMerged ? (
                    <td className="px-3 py-3 text-right font-mono-data font-bold text-slate-900">
                      <span className="block">Official: {formatPrice(product.official_price ?? product.unitPrice)}</span>
                      <span className="mt-1 block text-slate-600">Cash: {formatPrice(product.cash_price ?? product.unitPrice)}</span>
                    </td>
                  ) : (
                    <td className="px-3 py-3 text-right font-mono-data font-bold text-slate-900">{formatPrice(getPrice(product))}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
