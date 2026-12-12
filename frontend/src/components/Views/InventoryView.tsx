import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { InventoryRecord } from '../../types';
import { Box, WarningTriangle, CheckCircle, Search, FilterList, RefreshDouble, Trash, Bank, Coins, Network, Printer, Calendar } from 'iconoir-react';
import { PrintPriceListModal } from '../Products/PrintPriceListModal';

type InventoryDatePreset = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export const InventoryView: React.FC = () => {
  const { inventory, products, productionBatches, sales, adjustStock, deleteInventoryRecord, hasPermission, requestAdminAuth, currentUser, systemScope } = useERP();
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  // Date boundary calculations (default: Today)
  const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const weekStart = new Date();
  weekStart.setDate(now.getDate() - 7);
  const weekStartStr = toLocalDateStr(weekStart);
  const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const [datePreset, setDatePreset] = useState<InventoryDatePreset>('TODAY');
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const { startDate, endDate } = useMemo(() => {
    switch (datePreset) {
      case 'TODAY':
        return { startDate: todayStr, endDate: todayStr };
      case 'THIS_WEEK':
        return { startDate: weekStartStr, endDate: todayStr };
      case 'THIS_MONTH':
        return { startDate: monthStartStr, endDate: todayStr };
      case 'CUSTOM':
      default: {
        const s = customFrom || todayStr;
        const e = customTo || todayStr;
        return s <= e ? { startDate: s, endDate: e } : { startDate: e, endDate: s };
      }
    }
  }, [datePreset, todayStr, weekStartStr, monthStartStr, customFrom, customTo]);

  const applyPreset = (preset: InventoryDatePreset) => {
    setDatePreset(preset);
    if (preset === 'TODAY') {
      setCustomFrom(todayStr);
      setCustomTo(todayStr);
    } else if (preset === 'THIS_WEEK') {
      setCustomFrom(weekStartStr);
      setCustomTo(todayStr);
    } else if (preset === 'THIS_MONTH') {
      setCustomFrom(monthStartStr);
      setCustomTo(todayStr);
    }
  };

  const handleCustomDateChange = (from: string, to: string) => {
    setCustomFrom(from);
    setCustomTo(to);
    setDatePreset('CUSTOM');
  };

  // Role checks
  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isVatUser = currentUser?.vatMode === 'VAT' || isOfficial;
  const isNonVatUser = currentUser?.vatMode === 'NON_VAT' || isCash;
  const isSalesManager = isVatUser || isNonVatUser || (currentUser?.role as string) === 'sales_cashier' || (currentUser?.role as string) === 'sales_manager';
  const isStrictSalesManager = isSalesManager && currentUser?.role !== 'admin' && currentUser?.role !== 'general_manager' && systemScope !== 'merged';

  // Period-filtered Inventory calculations (defaults to Today)
  const periodInventory = useMemo(() => {
    const prodById = new Map<string, typeof products[0]>();
    const prodBySku = new Map<string, typeof products[0]>();
    const prodByName = new Map<string, typeof products[0]>();

    for (const p of products) {
      if (p.isDeleted) continue;
      prodById.set(String(p.id), p);
      if (p.sku) prodBySku.set(p.sku.trim().toUpperCase(), p);
      if (p.name) prodByName.set(p.name.trim().toLowerCase(), p);
    }

    const prodInPeriod = new Map<string, number>();
    const prodAfterEnd = new Map<string, number>();
    for (const b of productionBatches) {
      if (b.isDeleted || (b.status as string) === 'CANCELLED') continue;
      const batchChannel = String(b.channel || 'OFFICIAL').toUpperCase();
      if (isOfficial && batchChannel !== 'OFFICIAL') continue;
      if (isCash && batchChannel !== 'CASH') continue;

      const d = b.date ? b.date.substring(0, 10) : '';
      const qty = Number(b.quantityKg) || 0;
      const p = (b.productId && prodById.get(String(b.productId))) ||
                (b.productName && prodByName.get(b.productName.trim().toLowerCase()));
      if (!p) continue;
      const pId = String(p.id);

      if (!d || (d >= startDate && d <= endDate)) {
        prodInPeriod.set(pId, (prodInPeriod.get(pId) || 0) + qty);
      } else if (d > endDate) {
        prodAfterEnd.set(pId, (prodAfterEnd.get(pId) || 0) + qty);
      }
    }

    const soldInPeriod = new Map<string, number>();
    const soldAfterEnd = new Map<string, number>();
    for (const s of sales) {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED' || s.isDeleted) continue;
      if (isVatUser && !(s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true)) continue;
      if (isNonVatUser && (s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true)) continue;

      const d = s.date ? s.date.substring(0, 10) : '';
      for (const item of (s.items || [])) {
        const qty = Number(item.qty) || 0;
        const p = (item.productId && prodById.get(String(item.productId))) ||
                  (item.sku && prodBySku.get(item.sku.trim().toUpperCase())) ||
                  (item.name && prodByName.get(item.name.trim().toLowerCase()));
        if (!p) continue;
        const pId = String(p.id);

        if (!d || (d >= startDate && d <= endDate)) {
          soldInPeriod.set(pId, (soldInPeriod.get(pId) || 0) + qty);
        } else if (d > endDate) {
          soldAfterEnd.set(pId, (soldAfterEnd.get(pId) || 0) + qty);
        }
      }
    }

    return inventory.map(item => {
      const cleanId = String(item.id).replace(/^inv-/, '');
      const prod = prodById.get(cleanId) || prodBySku.get((item.sku || '').trim().toUpperCase());
      const pId = prod ? String(prod.id) : cleanId;

      const produced = prodInPeriod.get(pId) || 0;
      const directSold = soldInPeriod.get(pId) || 0;
      const coverUsed = prod?.is_cover && prod.parent_product_id
        ? (soldInPeriod.get(String(prod.parent_product_id)) || 0)
        : 0;
      const sold = directSold + coverUsed;

      const afterProd = prodAfterEnd.get(pId) || 0;
      const afterDirectSold = soldAfterEnd.get(pId) || 0;
      const afterCoverSold = prod?.is_cover && prod.parent_product_id
        ? (soldAfterEnd.get(String(prod.parent_product_id)) || 0)
        : 0;
      const afterSold = afterDirectSold + afterCoverSold;

      const closingAtEnd = item.available - (afterProd - afterSold);
      const openingStock = closingAtEnd - (produced - sold);

      return {
        ...item,
        openingStock,
        produced,
        sold,
        available: item.available,
      };
    });
  }, [inventory, products, productionBatches, sales, startDate, endDate, isOfficial, isCash, isVatUser, isNonVatUser]);

  // Adjustment Modal State
  const [adjustingItem, setAdjustingItem] = useState<InventoryRecord | null>(null);
  const [targetStockQty, setTargetStockQty] = useState<string>('0');
  const [adjustReason, setAdjustReason] = useState<string>('Physical Count Audit');

  const filtered = periodInventory.filter((item) => {
    const matchCat = filterCategory === 'ALL' || item.category === filterCategory;
    const matchStat = filterStatus === 'ALL' || item.status === filterStatus;
    const matchSearch =
      item.productName.toLowerCase().includes(search.toLowerCase()) ||
      item.sku.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchStat && matchSearch;
  });

  const totalSKUs = periodInventory.length;
  const totalAvailable = periodInventory.reduce((acc, i) => acc + i.available, 0);
  const lowStockCount = periodInventory.filter((i) => i.status === 'LOW STOCK').length;
  const outOfStockCount = periodInventory.filter((i) => i.status === 'OUT OF STOCK').length;

  const categories = Array.from(new Set(periodInventory.map((i) => i.category)));

  const handleApplyAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingItem) return;
    const parsedTarget = parseFloat(targetStockQty);
    if (isNaN(parsedTarget)) {
      alert('Please enter a valid stock quantity.');
      return;
    }
    const cleanProdId = String(adjustingItem.id).replace(/^inv-/, '');
    const quantityChange = parsedTarget - adjustingItem.available;
    if (quantityChange !== 0) {
      adjustStock(cleanProdId, quantityChange, adjustReason);
    }
    setAdjustingItem(null);
    setTargetStockQty('0');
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
            Shared Official stock balance, production receipts, and sales across both systems.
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
            SHARED STOCK SOURCE: OFFICIAL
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

        <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Available Stock</span>
            <span className="font-mono-data text-2xl font-bold text-[#091426] mt-1 block">{totalAvailable.toLocaleString()}</span>
          </div>
          <div className="w-10 h-10 bg-emerald-50 rounded flex items-center justify-center text-emerald-700">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Low Stock Warnings</span>
            <span className="font-mono-data text-2xl font-bold text-amber-600 mt-1 block">{lowStockCount} Items</span>
          </div>
          <div className="w-10 h-10 bg-amber-50 rounded flex items-center justify-center text-amber-600">
            <WarningTriangle className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white border border-[#c5c6cd] p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#45474c] uppercase tracking-wider block">Out of Stock</span>
            <span className="font-mono-data text-2xl font-bold text-[#ba1a1a] mt-1 block">{outOfStockCount} Items</span>
          </div>
          <div className="w-10 h-10 bg-rose-50 rounded flex items-center justify-center text-[#ba1a1a]">
            <WarningTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Date Period Filter Bar (Default: Today) */}
      <div className="bg-white border border-[#c5c6cd] p-3 flex flex-wrap justify-between items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-[#45474c]" />
          <span className="text-xs font-bold text-[#091426]">Period:</span>
          {[
            { id: 'TODAY', label: 'Today' },
            { id: 'THIS_WEEK', label: 'This Week' },
            { id: 'THIS_MONTH', label: 'This Month' },
            { id: 'CUSTOM', label: 'Range' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id as InventoryDatePreset)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer ${
                datePreset === preset.id
                  ? 'bg-[#091426] text-white shadow-2xs'
                  : 'bg-[#eef4ff] text-[#45474c] hover:bg-[#dbe9ff]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-slate-50 border border-[#c5c6cd] rounded px-2 py-0.5">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">From:</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => handleCustomDateChange(e.target.value, customTo)}
              className="text-xs font-mono-data bg-transparent text-slate-800 focus:outline-none cursor-pointer"
            />
          </div>
          <div className="flex items-center gap-1 bg-slate-50 border border-[#c5c6cd] rounded px-2 py-0.5">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">To:</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => handleCustomDateChange(customFrom, e.target.value)}
              className="text-xs font-mono-data bg-transparent text-slate-800 focus:outline-none cursor-pointer"
            />
          </div>
          <span className="text-[11px] font-mono-data font-bold text-sky-900 bg-sky-50 px-2 py-1 rounded border border-sky-200">
            {startDate} to {endDate}
          </span>
        </div>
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
                <th className="p-3 text-right">Opening</th>
                <th className="p-3 text-right">Produced</th>
                <th className="p-3 text-right">Sold</th>
                <th className="p-3 text-right">Available Stock</th>
                <th className="p-3 text-right">Min Threshold</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c5c6cd]/40">
              {filtered.map((item) => {
                const soldQty = item.sold;

                return (
                  <tr key={item.id} className="hover:bg-[#eef4ff]/40 transition-colors">
                    <td className="p-3 font-mono-data font-bold text-[#091426]">{item.sku}</td>
                    <td className="p-3 font-semibold text-[#0d1c2d]">{item.productName}</td>
                    <td className="p-3 text-[#45474c]">{item.location}</td>

                    <td className="p-3 font-mono-data text-right text-[#45474c]">{item.openingStock.toLocaleString()}</td>
                    <td className="p-3 font-mono-data text-right text-emerald-700 font-semibold">+{item.produced.toLocaleString()}</td>
                    <td className="p-3 font-mono-data text-right text-[#ba1a1a] font-semibold">-{soldQty.toLocaleString()}</td>
                    <td className="p-3 font-mono-data text-right font-bold text-sm bg-slate-50">
                      {item.available < 0 ? (
                        <span className="text-rose-700 font-black">-{Math.abs(item.available).toLocaleString()}</span>
                      ) : (
                        <span className="text-[#091426]">{item.available.toLocaleString()}</span>
                      )}
                    </td>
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
                        <button
                          onClick={() => {
                            setAdjustingItem(item);
                            setTargetStockQty(String(item.available));
                          }}
                          className="p-1.5 bg-[#e5efff] text-[#091426] hover:bg-[#1e293b] hover:text-white rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                          title="Adjust Stock"
                        >
                          <RefreshDouble className="w-3 h-3" />
                          Adjust
                        </button>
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
                <label className="block font-bold text-slate-700 mb-1">Exact New Stock Quantity</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={targetStockQty}
                  onChange={(e) => setTargetStockQty(e.target.value)}
                  className="w-full border p-2 font-mono-data text-sm rounded"
                  placeholder="Enter exact stock count"
                />
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  Enter the exact physical stock count (replaces current stock directly).
                  {!isNaN(parseFloat(targetStockQty)) && parseFloat(targetStockQty) !== adjustingItem.available && (
                    <strong className="ml-1 text-[#091426]">
                      Net change: {parseFloat(targetStockQty) - adjustingItem.available > 0 ? '+' : ''}
                      {(parseFloat(targetStockQty) - adjustingItem.available).toLocaleString()}
                    </strong>
                  )}
                </span>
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
