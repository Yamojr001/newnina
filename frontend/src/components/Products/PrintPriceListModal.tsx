import React, { useState, useMemo } from 'react';
import { Product } from '../../types';
import { useERP } from '../../context/ERPContext';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';
import { Printer, Xmark, Search, Filter, Box } from 'iconoir-react';

interface PrintPriceListModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrintPriceListModal: React.FC<PrintPriceListModalProps> = ({ isOpen, onClose }) => {
  const { products, systemScope, currentUser } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showStock, setShowStock] = useState(true);
  const [showStockValuation, setShowStockValuation] = useState(currentUser?.role === 'admin');

  // Extract distinct categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [products]);

  const getStock = (p: Product) => {
    if (isOfficial) return Number(p.official_stock !== undefined ? p.official_stock : p.stockQuantity) || 0;
    if (isCash) return Number(p.cash_stock !== undefined ? p.cash_stock : 0) || 0;
    return Number(p.total_stock) || ((Number(p.official_stock) || 0) + (Number(p.cash_stock) || 0));
  };

  const getPrice = (p: Product) => {
    if (isOfficial) return p.official_price !== undefined ? p.official_price : p.unitPrice;
    if (isCash) return p.cash_price !== undefined ? p.cash_price : p.unitPrice;
    return p.official_price !== undefined ? p.official_price : p.unitPrice;
  };

  const getStockValuation = (p: Product) => {
    if (isMerged) {
      const officialStock = Math.max(0, Number(p.official_stock ?? p.stockQuantity) || 0);
      const cashStock = Math.max(0, Number(p.cash_stock) || 0);
      const officialPrice = Number(p.official_price ?? p.unitPrice) || 0;
      const cashPrice = Number(p.cash_price ?? p.unitPrice) || 0;
      return officialStock * officialPrice + cashStock * cashPrice;
    }

    return Math.max(0, getStock(p)) * (Number(getPrice(p)) || 0);
  };

  // Filtered and sorted products
  const filteredProducts = useMemo(() => {
    return products
      .filter(p => {
        const matchesSearch =
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.sku.toLowerCase().includes(search.toLowerCase()) ||
          (p.category && p.category.toLowerCase().includes(search.toLowerCase()));

        const matchesCat = selectedCategory === 'ALL' || p.category === selectedCategory;

        return matchesSearch && matchesCat;
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [products, search, selectedCategory]);
  const totalFilteredStockValue = useMemo(
    () => filteredProducts.reduce((total, product) => total + getStockValuation(product), 0),
    [filteredProducts, isOfficial, isCash, isMerged]
  );

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const currentDateStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const currentTimeStr = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
      {/* Print Style Injector for Clean A4 Output */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-price-list, #printable-price-list * {
            visibility: visible !important;
          }
          #printable-price-list {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 10mm 12mm !important;
            box-shadow: none !important;
            border: none !important;
            background: white !important;
          }
          .no-print {
            display: none !important;
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          thead {
            display: table-header-group;
          }
          tfoot {
            display: table-footer-group;
          }
          tfoot.stock-valuation-total {
            display: table-row-group !important;
          }
        }
      `}</style>

      <div className="bg-white border border-slate-200 rounded-lg shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in duration-150">
        {/* Modal Controls Toolbar (Hidden in Print) */}
        <div className="no-print p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-slate-900 text-white flex items-center justify-center shadow-xs">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{showStockValuation ? 'Print Stock Valuation Report' : 'Print Product & Price List'}</h2>
              <p className="text-[11px] text-slate-500 font-mono">
                {filteredProducts.length} items ready for printing
              </p>
            </div>
          </div>

          {/* Filters & Options */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter items..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-900 focus:outline-none focus:border-slate-800"
              />
            </div>

            {/* Category Dropdown */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="py-1.5 px-2.5 border border-slate-300 rounded text-xs bg-white text-slate-900 font-medium focus:outline-none focus:border-slate-800"
            >
              <option value="ALL">All Categories ({categories.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {/* Toggle Stock Levels */}
            <label className="flex items-center gap-1.5 text-xs text-slate-700 font-medium cursor-pointer bg-white px-2.5 py-1.5 border border-slate-300 rounded">
              <input
                type="checkbox"
                checked={showStock}
                onChange={(e) => setShowStock(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-0"
              />
              <span>Include Stock</span>
            </label>

            {currentUser?.role === 'admin' && (
              <label className="flex items-center gap-1.5 text-xs text-indigo-900 font-medium cursor-pointer bg-white px-2.5 py-1.5 border border-indigo-200 rounded">
                <input
                  type="checkbox"
                  checked={showStockValuation}
                  onChange={(e) => {
                    setShowStockValuation(e.target.checked);
                    if (e.target.checked) setShowStock(true);
                  }}
                  className="rounded border-indigo-300 text-indigo-900 focus:ring-0"
                />
                <span>Stock Valuation (selling price)</span>
              </label>
            )}

            {/* Print Action Button */}
            <button
              onClick={handlePrint}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{showStockValuation ? 'Print Valuation' : 'Print Catalog'}</span>
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
              title="Close modal"
            >
              <Xmark className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Sheet Canvas */}
        <div className="overflow-y-auto p-6 sm:p-10 bg-slate-100 flex-1 flex justify-center">
          <div
            id="printable-price-list"
            className="bg-white border border-slate-200 shadow-md p-8 sm:p-10 max-w-4xl w-full text-slate-900 space-y-6"
          >
            {/* Header: Logo, Company Name, Contact */}
            <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-4 border-b-2 border-slate-900">
              <div className="space-y-1">
                <div className="flex items-center mb-1">
                  <NinaBrandLogo variant="dark" className="h-8 w-auto object-contain" />
                </div>
                <h1 className="text-lg font-black tracking-tight text-slate-950 uppercase">
                  NINA PLAST LTD
                </h1>
                <p className="text-[11px] text-slate-600 font-medium leading-tight">
                  No. 50, Kirimbo Challawa Industrial Estate, P.O. Box 4324, Kano - Nigeria
                </p>
                <p className="text-[11px] text-slate-600 font-mono">
                  Tax Identification Number: 00989183-0001
                </p>
              </div>

              <div className="text-right sm:text-right space-y-1">
                <span className="inline-block px-3 py-1 bg-slate-900 text-white font-bold text-xs uppercase tracking-wider rounded-xs">
                  {showStockValuation
                    ? 'STOCK VALUATION REPORT'
                    : isOfficial ? 'OFFICIAL PRICE LIST' : isMerged ? 'MASTER CATALOG & PRICE LIST' : 'PRODUCT PRICE LIST'}
                </span>
                <p className="text-[11px] text-slate-500 font-mono mt-1">
                  Date: {currentDateStr} • {currentTimeStr}
                </p>
                <p className="text-[11px] text-slate-500 font-mono">
                  Issued By: {currentUser?.name}
                </p>
              </div>
            </div>

            {/* Document Subheader / Scope Info */}
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 bg-slate-50 p-2.5 rounded border border-slate-200 font-mono">
              <div>
                <span>Category Scope: </span>
                <span className="font-bold text-slate-900">{selectedCategory === 'ALL' ? 'All Product Categories' : selectedCategory}</span>
              </div>
              <div>
                <span>Total Items Listed: </span>
                <span className="font-bold text-slate-900">{filteredProducts.length} Items</span>
              </div>
              {showStockValuation && (
                <div>
                  <span>Valuation Basis: </span>
                  <span className="font-bold text-slate-900">Remaining stock × selling price</span>
                </div>
              )}
            </div>

            {/* Price List Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-800 bg-slate-100 text-slate-900 text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-2 text-center w-10">#</th>
                    <th className="py-2.5 px-3">Item Code / SKU</th>
                    <th className="py-2.5 px-3">Product Name & Description</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-2 text-center w-16">Unit</th>
                    {isMerged ? (
                      <>
                        <th className="py-2.5 px-3 text-right">Price 1 (₦)</th>
                        <th className="py-2.5 px-3 text-right">Price 2 (₦)</th>
                      </>
                    ) : (
                      <th className="py-2.5 px-3 text-right">Unit Price (₦)</th>
                    )}
                    {showStock && (
                      <th className="py-2.5 px-3 text-right w-24">Available Stock</th>
                    )}
                    {showStockValuation && (
                      <th className="py-2.5 px-3 text-right w-32">Stock Value at Selling Price (₦)</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-sans text-xs">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={(isMerged ? (showStock ? 8 : 7) : (showStock ? 7 : 6)) + (showStockValuation ? 1 : 0)} className="p-8 text-center text-slate-400 italic">
                        No product items found matching the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p, idx) => {
                      const stockVal = getStock(p);
                      const priceVal = getPrice(p);

                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2 px-2 text-center text-slate-400 font-mono text-[11px]">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                            {p.sku}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-950">
                            {p.name}
                          </td>
                          <td className="py-2 px-3 text-slate-600 font-medium">
                            {p.category || 'General'}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-600">
                            {p.unit || 'pcs'}
                          </td>
                          {isMerged ? (
                            <>
                              <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                ₦{(p.official_price !== undefined ? p.official_price : p.unitPrice).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-slate-700">
                                ₦{(p.cash_price !== undefined ? p.cash_price : p.unitPrice).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                              </td>
                            </>
                          ) : (
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-950">
                              ₦{(priceVal ?? 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </td>
                          )}
                          {showStock && (
                            <td className="py-2 px-3 text-right font-mono font-medium text-slate-800">
                              {stockVal.toLocaleString()}
                            </td>
                          )}
                          {showStockValuation && (
                            <td className="py-2 px-3 text-right font-mono font-semibold text-indigo-900">
                              ₦{getStockValuation(p).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {showStockValuation && filteredProducts.length > 0 && (
                  <tfoot className="stock-valuation-total">
                    <tr className="border-t-2 border-slate-800 bg-indigo-50 font-bold text-indigo-950">
                      <td
                        colSpan={(isMerged ? (showStock ? 8 : 7) : (showStock ? 7 : 6))}
                        className="py-3 px-3 text-right uppercase tracking-wide"
                      >
                        Cumulative remaining stock value (selling price)
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        ₦{totalFilteredStockValue.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Catalog Summary Footer */}
            <div className="pt-4 border-t-2 border-slate-300 flex flex-col sm:flex-row justify-between items-center text-xs text-slate-600 gap-2">
              <span className="font-mono">
                * Prices are subject to factory terms and conditions. VAT applicable per corporate standard.
              </span>
              <span className="font-mono text-slate-500 text-[11px]">
                Page 1 of 1 • Nina Plast ERP Systems
              </span>
            </div>

            {/* Authorization Sign-off Section */}
            <div className="pt-8 grid grid-cols-2 gap-8 text-xs font-mono border-t border-dashed border-slate-200">
              <div className="space-y-4">
                <p className="text-slate-500 uppercase tracking-wider text-[10px]">Issued By (Accounts / Sales):</p>
                <div className="h-10 border-b border-slate-400 w-48"></div>
                <p className="text-slate-800 font-semibold">{currentUser?.name}</p>
              </div>
              <div className="space-y-4 text-right flex flex-col items-end">
                <p className="text-slate-500 uppercase tracking-wider text-[10px]">Authorized Signature / Company Stamp:</p>
                <div className="h-10 border-b border-slate-400 w-48"></div>
                <p className="text-slate-800 font-semibold">Management Approval</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
