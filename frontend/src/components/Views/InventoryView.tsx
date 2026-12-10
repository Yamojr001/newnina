import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { InventoryRecord } from '../../types';
import { Box, WarningTriangle, CheckCircle, Search, FilterList, RefreshDouble, Trash, Bank, Coins, Network, Printer } from 'iconoir-react';
import { PrintPriceListModal } from '../Products/PrintPriceListModal';

export const InventoryView: React.FC = () => {
  const { inventory, sales, adjustStock, deleteInventoryRecord, hasPermission, requestAdminAuth, currentUser, systemScope } = useERP();
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  // Role checks
  const isVatUser = currentUser?.vatMode === 'VAT' || systemScope === 'official';
  const isNonVatUser = currentUser?.vatMode === 'NON_VAT' || systemScope === 'cash';
  const isSalesManager = isVatUser || isNonVatUser || (currentUser?.role as string) === 'sales_cashier' || (currentUser?.role as string) === 'sales_manager';
  const isStrictSalesManager = isSalesManager && currentUser?.role !== 'admin' && currentUser?.role !== 'general_manager' && systemScope !== 'merged';

  // Sales count map for sales manager channel
  const modeSoldMap = useMemo(() => {
    if (!isStrictSalesManager) return null;
    const map = new Map<string, number>();
    for (const s of sales) {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED' || s.isDeleted) continue;
      if (isVatUser && !(s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true)) continue;
      if (isNonVatUser && (s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true)) continue;
      for (const it of (s.items || [])) {
        const qty = Number(it.qty) || 0;
        if (it.sku) map.set(it.sku.toUpperCase(), (map.get(it.sku.toUpperCase()) || 0) + qty);
        if (it.productId) map.set(String(it.productId), (map.get(String(it.productId)) || 0) + qty);
      }
    }
    return map;
  }, [sales, isStrictSalesManager, isVatUser, isNonVatUser]);

  // Adjustment Modal State
  const [adjustingItem, setAdjustingItem] = useState<InventoryRecord | null>(null);
  const [adjustQty, setAdjustQty] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<string>('Physical Count Audit');

  const filtered = inventory.filter((item) => {
    const matchCat = filterCategory === 'ALL' || item.category === filterCategory;
    const matchStat = filterStatus === 'ALL' || item.status === filterStatus;
    const matchSearch =
      item.productName.toLowerCase().includes(search.toLowerCase()) ||
      item.sku.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchStat && matchSearch;
  });

  const totalSKUs = inventory.length;
  const totalAvailable = inventory.reduce((acc, i) => acc + i.available, 0);
  const totalOfficialStock = inventory.reduce((acc, i) => acc + (i.official_stock || 0), 0);
  const totalCashStock = inventory.reduce((acc, i) => acc + (i.cash_stock || 0), 0);
  const lowStockCount = inventory.filter((i) => i.status === 'LOW STOCK').length;
  const outOfStockCount = inventory.filter((i) => i.status === 'OUT OF STOCK').length;

  const categories = Array.from(new Set(inventory.map((i) => i.category)));

  const handleApplyAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingItem) return;
    const cleanProdId = String(adjustingItem.id).replace(/^inv-/, '');
    adjustStock(cleanProdId, adjustQty, adjustReason);
    setAdjustingItem(null);
    setAdjustQty(0);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end pb-2 border-b border-[#c5c6cd] gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#091426]">Stock Inventory Balance</h2>
          </div>
          <p className="text-xs text-[#45474c]">
            {systemScope === 'merged' 
              ? 'Consolidated overview showing Section 1, Section 2, and Total physical inventory'
              : 'Real-time finished goods inventory balance, receipts, and availability positions'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPrintModal(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-[#091426] text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer border border-[#c5c6cd] uppercase tracking-wider shadow-2xs"
            title="Print master product catalog and price list"
          >
            <Printer className="w-4 h-4 text-[#45474c]" />
            <span>Print Price List</span>
          </button>
          <div className="bg-[#eef4ff] border border-[#c5c6cd] px-3 py-1 text-xs font-mono-data font-semibold text-[#091426] rounded">
            {systemScope === 'merged' ? 'CONSOLIDATED: Total = Stock A + Stock B' : 'FORMULA: Available = (Opening + Produced) - Sold'}
          </div>
        </div>
      </div>

      {/* Bento Cards Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Total SKUs</span>
            <span className="font-mono-data text-2xl font-bold text-[#091426] mt-1 block">{totalSKUs} Active</span>
          </div>
          <div className="w-10 h-10 bg-[#eef4ff] rounded flex items-center justify-center text-[#091426]">
            <Box className="w-5 h-5" />
          </div>
        </div>

        {systemScope === 'merged' ? (
          <>
            <div className="bg-white border border-blue-200 p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wider block">Stock A</span>
                <span className="font-mono-data text-2xl font-bold text-blue-900 mt-1 block">
                  {totalOfficialStock.toLocaleString()}
                </span>
              </div>
              <div className="w-10 h-10 bg-blue-50 rounded flex items-center justify-center text-blue-800">
                <CheckCircle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-emerald-200 p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider block">Stock B</span>
                <span className="font-mono-data text-2xl font-bold text-emerald-900 mt-1 block">
                  {totalCashStock.toLocaleString()}
                </span>
              </div>
              <div className="w-10 h-10 bg-emerald-50 rounded flex items-center justify-center text-emerald-800">
                <CheckCircle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-300 p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block">Total Available</span>
                <span className="font-mono-data text-2xl font-bold text-[#091426] mt-1 block">
                  {totalAvailable.toLocaleString()}
                </span>
              </div>
              <div className="w-10 h-10 bg-slate-100 rounded flex items-center justify-center text-slate-800">
                <Box className="w-5 h-5" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">
                  Available Stock
                </span>
                <span className="font-mono-data text-2xl font-bold text-[#091426] mt-1 block">
                  {totalAvailable.toLocaleString()}
                </span>
              </div>
              <div className="w-10 h-10 bg-emerald-50 rounded flex items-center justify-center text-emerald-700">
                <CheckCircle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Low Stock Warnings</span>
                <span className="font-mono-data text-2xl font-bold text-amber-600 mt-1 block">
                  {lowStockCount} Items
                </span>
              </div>
              <div className="w-10 h-10 bg-amber-50 rounded flex items-center justify-center text-amber-600">
                <WarningTriangle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Out of Stock</span>
                <span className="font-mono-data text-2xl font-bold text-[#ba1a1a] mt-1 block">
                  {outOfStockCount} Items
                </span>
              </div>
              <div className="w-10 h-10 bg-rose-50 rounded flex items-center justify-center text-[#ba1a1a]">
                <WarningTriangle className="w-5 h-5" />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Filter Controls Bar */}
      <div className="bg-white border border-[#c5c6cd] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#45474c]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU or item name..."
            className="w-full border border-[#c5c6cd] px-3 py-1.5 text-xs text-[#0d1c2d] rounded focus:outline-none focus:border-[#091426]"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-[#45474c] font-medium">
            <FilterList className="w-3.5 h-3.5" />
            Stock Status:
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="border border-[#c5c6cd] px-2 py-1 text-xs rounded bg-white text-[#0d1c2d]"
          >
            <option value="ALL">All Statuses</option>
            <option value="NORMAL">Normal</option>
            <option value="LOW STOCK">Low Stock</option>
            <option value="OUT OF STOCK">Out of Stock</option>
          </select>
        </div>
      </div>

      {/* Master Inventory Table */}
      <div className="bg-white border border-[#c5c6cd] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs text-left">
            <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase">
              <tr>
                <th className="p-3">SKU Code</th>
                <th className="p-3">Item Description</th>
                <th className="p-3">Location</th>
                {systemScope === 'merged' ? (
                  <>
                    <th className="p-3 text-right text-blue-900">Stock A</th>
                    <th className="p-3 text-right text-emerald-900">Stock B</th>
                    <th className="p-3 text-right">Total Available</th>
                  </>
                ) : (
                  <>
                    <th className="p-3 text-right">Opening</th>
                    <th className="p-3 text-right">Produced</th>
                    <th className="p-3 text-right">Sold</th>
                    <th className="p-3 text-right">Available Stock</th>
                  </>
                )}
                <th className="p-3 text-right">Min Threshold</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c5c6cd]/40">
              {filtered.map((item) => {
                const soldQty = item.sold;

                const offStock = item.official_stock || 0;
                const cshStock = item.cash_stock || 0;
                const totStock = item.total_stock || (offStock + cshStock);

                return (
                  <tr key={item.id} className="hover:bg-[#eef4ff]/40 transition-colors">
                    <td className="p-3 font-mono-data font-bold text-[#091426]">{item.sku}</td>
                    <td className="p-3 font-semibold text-[#0d1c2d]">{item.productName}</td>
                    <td className="p-3 text-[#45474c]">{item.location}</td>

                    {systemScope === 'merged' ? (
                      <>
                        <td className="p-3 font-mono-data text-right font-bold text-blue-900 bg-blue-50/40">
                          {offStock.toLocaleString()}
                        </td>
                        <td className="p-3 font-mono-data text-right font-bold text-emerald-900 bg-emerald-50/40">
                          {cshStock.toLocaleString()}
                        </td>
                        <td className="p-3 font-mono-data text-right font-bold text-sm bg-slate-50">
                          {totStock < 0 ? (
                            <span className="text-rose-700 font-black">-{Math.abs(totStock).toLocaleString()}</span>
                          ) : (
                            <span className="text-[#091426]">{totStock.toLocaleString()}</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="p-3 font-mono-data text-right text-[#45474c]">{item.openingStock.toLocaleString()}</td>
                        <td className="p-3 font-mono-data text-right text-emerald-700 font-semibold">+{item.produced.toLocaleString()}</td>
                        <td className="p-3 font-mono-data text-right text-[#ba1a1a] font-semibold">-{soldQty.toLocaleString()}</td>
                        <td className="p-3 font-mono-data text-right font-bold text-sm bg-slate-50">
                          {item.available < 0 ? (
                            <span className="text-rose-700 font-black">
                              -{Math.abs(item.available).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[#091426]">
                              {item.available.toLocaleString()}
                            </span>
                          )}
                        </td>
                      </>
                    )}
                  <td className="p-3 font-mono-data text-right text-[#45474c]">{item.minStock.toLocaleString()}</td>
                  <td className="p-3 text-center">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        item.available < 0
                          ? 'bg-purple-100 text-purple-900 border border-purple-300'
                          : item.status === 'NORMAL'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'LOW STOCK'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {item.available < 0 ? 'DEFICIT / MINUS (-)' : item.status}
                    </span>
                  </td>
                  <td className="p-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                        {systemScope !== 'merged' ? (
                        <button
                          onClick={() => {
                            setAdjustingItem(item);
                            setAdjustQty(0);
                          }}
                          className="p-1.5 bg-[#e5efff] text-[#091426] hover:bg-[#1e293b] hover:text-white rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                          title="Adjust Stock"
                        >
                          <RefreshDouble className="w-3 h-3" />
                          Adjust
                        </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">Choose Official or Cash to adjust</span>
                        )}
                        {hasPermission('adjust_inventory') && (
                        <button
                          onClick={() => {
                            requestAdminAuth({
                              title: 'Delete Inventory Record',
                              description: `Record for "${item.productName}" (${item.sku})`,
                              warning: 'This inventory ledger entry will be deleted.',
                              onConfirm: () => deleteInventoryRecord(item.id)
                            });
                          }}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete Record (Admin PIN Required)"
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                        )}
                    </div>
                  </td>
                </tr>
              );
            })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Stock Adjustment Modal */}
      {adjustingItem && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded shadow-2xl max-w-md w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-[#091426]">Stock Adjustment: {adjustingItem.productName}</h3>
              <button onClick={() => setAdjustingItem(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleApplyAdjustment} className="space-y-3 text-xs">
              <div>
                <p className="text-slate-600 mb-1">
                  Current Available Stock: <strong className="font-mono-data text-black">{adjustingItem.available}</strong>
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Quantity Adjustment (+/-)</label>
                <input
                  type="number"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(parseFloat(e.target.value) || 0)}
                  className="w-full border p-2 font-mono-data text-sm rounded"
                  placeholder="e.g. +500 or -200"
                />
                <span className="text-[10px] text-slate-500 mt-0.5 block">Use positive number to add stock, negative to reduce.</span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason for Adjustment</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full border p-2 rounded"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAdjustingItem(null)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#091426] text-white font-bold rounded hover:opacity-90"
                >
                  Confirm Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Master Price List Print Modal */}
      <PrintPriceListModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
      />
    </div>
  );
};
