import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { Transaction } from '../../types';
import { 
  Truck, 
  Printer, 
  Search, 
  Check, 
  FilterList, 
  Box, 
  Packages, 
  Calendar, 
  RefreshDouble,
  Download,
  InfoCircle,
  Bank,
  Coins,
  Network
} from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';

export const PickupManifestView: React.FC = () => {
  const { sales, currentUser, markSalesAsPickedUp, unmarkSalesAsPickedUp, systemScope } = useERP();

  // Role & VAT Mode Detection
  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';
  const userRole = currentUser.role;
  const isVatUser = isOfficial || currentUser.vatMode === 'VAT';
  const isNonVatUser = isCash || currentUser.vatMode === 'NON_VAT';
  const isGeneralOrAdmin = isMerged || userRole === 'admin' || userRole === 'general_manager';

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'ALL'>('TODAY');
  const [clearanceFilter, setClearanceFilter] = useState<'PENDING' | 'CLEARED' | 'ALL'>('PENDING');
  const [vatFilter, setVatFilter] = useState<'ALL' | 'VAT' | 'NON_VAT'>(() => {
    if (isOfficial || isVatUser) return 'VAT';
    if (isCash || isNonVatUser) return 'NON_VAT';
    return 'ALL';
  });

  // Selected Invoices Map
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  // Date calculation helper (Local time aware)
  const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const todayStr = toLocalDateStr(now);

  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = toLocalDateStr(yesterday);

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(now.getDate() - 7);
  const sevenDaysAgoStr = toLocalDateStr(sevenDaysAgo);

  // Clearance counts
  const pendingCount = useMemo(() => {
    return sales.filter(s => {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      const isSaleVat = s.isVat === true || s.vatMode === 'VAT' || s.paymentChannel === 'BANK';
      if (isVatUser && !isSaleVat) return false;
      if (isNonVatUser && isSaleVat) return false;
      return s.pickupStatus !== 'CLEARED';
    }).length;
  }, [sales, isVatUser, isNonVatUser]);

  const clearedCount = useMemo(() => {
    return sales.filter(s => {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      const isSaleVat = s.isVat === true || s.vatMode === 'VAT' || s.paymentChannel === 'BANK';
      if (isVatUser && !isSaleVat) return false;
      if (isNonVatUser && isSaleVat) return false;
      return s.pickupStatus === 'CLEARED';
    }).length;
  }, [sales, isVatUser, isNonVatUser]);

  // Filter sales based on user permissions, VAT mode, clearance status, and search
  const availableSales = useMemo(() => {
    return sales.filter(s => {
      // Exclude cancelled sales
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;

      // Clearance Status Filter: default 'PENDING' hides already printed / cleared invoices
      const isCleared = s.pickupStatus === 'CLEARED';
      if (clearanceFilter === 'PENDING' && isCleared) return false;
      if (clearanceFilter === 'CLEARED' && !isCleared) return false;

      // VAT Mode Filtering Rules:
      // - VAT sales manager can ONLY see & select VAT sales (isVat === true or vatMode === 'VAT' or paymentChannel === 'BANK')
      // - Non-VAT sales manager can ONLY see & select Non-VAT sales (isVat === false or vatMode === 'NON_VAT')
      // - General Manager & Admin can view and select both
      const isSaleVat = s.isVat === true || s.vatMode === 'VAT' || s.paymentChannel === 'BANK';

      if (isVatUser && !isSaleVat) {
        return false;
      }
      if (isNonVatUser && isSaleVat) {
        return false;
      }

      // If General Manager / Admin has a manual VAT filter selected:
      if (isGeneralOrAdmin) {
        if (vatFilter === 'VAT' && !isSaleVat) return false;
        if (vatFilter === 'NON_VAT' && isSaleVat) return false;
      }

      // Date Filtering
      const saleDate = s.date ? s.date.substring(0, 10) : '';
      if (dateFilter === 'TODAY' && saleDate !== todayStr) return false;
      if (dateFilter === 'YESTERDAY' && saleDate !== yesterdayStr) return false;
      if (dateFilter === 'THIS_WEEK' && saleDate < sevenDaysAgoStr) return false;

      // Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchReceipt = (s.receiptNo || '').toLowerCase().includes(query);
        const matchId = (s.id || '').toLowerCase().includes(query);
        const matchItem = (s.items || []).some(i => (i.name || '').toLowerCase().includes(query) || (i.sku || '').toLowerCase().includes(query));
        if (!matchReceipt && !matchId && !matchItem) return false;
      }

      return true;
    });
  }, [sales, isVatUser, isNonVatUser, isGeneralOrAdmin, vatFilter, dateFilter, clearanceFilter, searchQuery, todayStr, yesterdayStr, sevenDaysAgoStr]);

  // Toggle invoice selection
  const handleToggleSelect = (saleId: string) => {
    setSelectedInvoiceIds(prev => {
      const next = new Set(prev);
      if (next.has(saleId)) {
        next.delete(saleId);
      } else {
        next.add(saleId);
      }
      return next;
    });
  };

  // Select / Deselect All
  const handleSelectAll = () => {
    if (selectedInvoiceIds.size === availableSales.length) {
      setSelectedInvoiceIds(new Set());
    } else {
      setSelectedInvoiceIds(new Set(availableSales.map(s => s.id)));
    }
  };

  // Retrieve selected sales objects
  const selectedSales = useMemo(() => {
    return sales.filter(s => selectedInvoiceIds.has(s.id));
  }, [sales, selectedInvoiceIds]);

  // Consolidate Items by Item Description / SKU across ALL selected invoices
  // Example: Invoice 1 bought Basket: 10, Invoice 2 bought Basket: 13, Invoice 4 bought Basket: 30
  // Consolidated output: "Basket" -> Total Qty: 53 (10 + 13 + 30)
  const consolidatedItems = useMemo(() => {
    interface AggregatedItem {
      sku: string;
      name: string;
      unit: string;
      totalQty: number;
      contributions: Array<{ receiptNo: string; qty: number }>;
    }

    const map = new Map<string, AggregatedItem>();

    for (const sale of selectedSales) {
      const ref = sale.id;
      for (const item of (sale.items || [])) {
        const key = (item.sku || item.name || 'UNKNOWN').trim().toUpperCase();
        const existing = map.get(key);
        const qty = Number(item.qty) || 0;

        if (existing) {
          existing.totalQty += qty;
          existing.contributions.push({ receiptNo: ref, qty });
        } else {
          map.set(key, {
            sku: item.sku || 'N/A',
            name: item.name || 'Unspecified Item',
            unit: 'pcs',
            totalQty: qty,
            contributions: [{ receiptNo: ref, qty }]
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [selectedSales]);

  const totalUnitsToLoad = consolidatedItems.reduce((sum, item) => sum + item.totalQty, 0);

  const manifestId = useMemo(() => {
    return `PK-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${selectedInvoiceIds.size || 1}`;
  }, [now, selectedInvoiceIds.size]);

  // Sorted invoice numbers for the bottom of the loading manifest
  const invoiceNumbers = useMemo(() => {
    return selectedSales
      .map(s => s.receiptNo || s.id)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [selectedSales]);

  // Print Handler: prints loading manifest and marks selected invoices as CLEARED
  const handlePrintManifest = () => {
    const idsToClear = Array.from(selectedInvoiceIds);
    window.print();
    markSalesAsPickedUp(idsToClear, manifestId);
    setSelectedInvoiceIds(new Set());
    setAlertMessage(`Warehouse Loading Slip printed. ${idsToClear.length} invoice(s) marked as Cleared & Picked Up.`);
    setTimeout(() => setAlertMessage(null), 6000);
  };

  // Mark selected invoices as cleared without opening browser print dialog
  const handleMarkClearedWithoutPrint = () => {
    const idsToClear = Array.from(selectedInvoiceIds);
    if (idsToClear.length === 0) return;
    if (window.confirm(`Mark ${idsToClear.length} selected invoice(s) as Cleared & Picked Up? They will be removed from the Pending Pick-Up list.`)) {
      markSalesAsPickedUp(idsToClear, manifestId);
      setSelectedInvoiceIds(new Set());
      setAlertMessage(`${idsToClear.length} invoice(s) marked as Cleared & Picked Up.`);
      setTimeout(() => setAlertMessage(null), 6000);
    }
  };

  // CSV Export for Pick-Up
  const handleExportCSV = () => {
    const headers = ['#', 'Item Description', 'Total Qty to Load', 'Invoices Included'];
    const rows = consolidatedItems.map((item, idx) => [
      idx + 1,
      item.name,
      item.totalQty,
      item.contributions.map(c => `${c.receiptNo} (${c.qty})`).join(' + ')
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Pickup_Manifest_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* Alert / Toast Message */}
      {alertMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded text-xs font-semibold text-emerald-900 flex justify-between items-center no-print">
          <span>{alertMessage}</span>
          <button 
            type="button" 
            onClick={() => setAlertMessage(null)} 
            className="text-emerald-700 hover:text-emerald-950 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Screen Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-2 border-b border-[#c5c6cd] gap-3 no-print">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#091426] flex items-center gap-2">
              <Truck className="w-5 h-5 text-sky-700" />
              Warehouse Pick-Up & Dispatch Manifest
            </h2>
          </div>
          <p className="text-xs text-[#45474c]">
            Select confirmed sales invoices to generate warehouse loading slips with consolidated product quantities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedInvoiceIds.size > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleMarkClearedWithoutPrint}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Mark invoices as Cleared without printing"
              >
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Mark Cleared
              </button>
              <button
                type="button"
                onClick={handlePrintManifest}
                className="px-3.5 py-1.5 bg-[#091426] hover:bg-[#122442] text-white text-xs font-bold rounded flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-sky-400" />
                Print & Clear Invoices
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role / Policy Banner */}
      <div className="p-3 bg-sky-50 border border-sky-200 rounded-md text-xs text-sky-900 flex items-start gap-2 no-print">
        <InfoCircle className="w-4 h-4 text-sky-700 mt-0.5 flex-shrink-0" />
        <div className="space-y-0.5">
          <p className="font-bold">Security & Loading Policy:</p>
          <p className="text-[11px] text-sky-800">
            {isVatUser && '• Logged in as VAT Sales Manager: You can only view and generate loading slips for 7.5% VAT / Bank Transfer sales.'}
            {isNonVatUser && '• Logged in as Non-VAT Sales Manager: You can only view and generate loading slips for Cash / Non-VAT sales.'}
            {isGeneralOrAdmin && '• Logged in as Operations Management: You have full authority to generate loading orders across VAT, Non-VAT, or combined customer invoices.'}
            {' '}Invoices created by the General Manager with VAT are accessible by VAT Sales, and invoices with Non-VAT are accessible by Non-VAT Sales. Pick-Up papers print product items and consolidated quantities without displaying customer details.
          </p>
        </div>
      </div>

      {/* Main Grid: Left Selection Table, Right Consolidated Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Available Invoices Selection Table */}
        <section className="lg:col-span-6 bg-white border border-[#c5c6cd] rounded shadow-xs overflow-hidden no-print">
          {/* Filters Bar */}
          <div className="p-3 bg-slate-50 border-b border-[#c5c6cd] space-y-2">
            {/* Clearance Status Tabs (Pending vs Cleared) */}
            <div className="flex items-center justify-between pb-1 border-b border-slate-200">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setClearanceFilter('PENDING');
                    setSelectedInvoiceIds(new Set());
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer border ${
                    clearanceFilter === 'PENDING'
                      ? 'bg-sky-900 text-white border-sky-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Pending Pick-Up ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClearanceFilter('CLEARED');
                    setSelectedInvoiceIds(new Set());
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer border ${
                    clearanceFilter === 'CLEARED'
                      ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Cleared & Loaded ({clearedCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClearanceFilter('ALL');
                    setSelectedInvoiceIds(new Set());
                  }}
                  className={`px-2 py-1 rounded text-xs font-semibold transition-colors cursor-pointer border ${
                    clearanceFilter === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All ({sales.length})
                </button>
              </div>

              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[11px] font-bold text-sky-800 hover:text-sky-950 underline cursor-pointer"
              >
                {selectedInvoiceIds.size === availableSales.length && availableSales.length > 0 ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              {/* Search */}
              <div className="sm:col-span-7 flex items-center gap-1.5 border border-[#c5c6cd] rounded px-2 py-1 bg-white">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by receipt # or product item..."
                  className="w-full text-xs bg-transparent focus:outline-none text-[#091426]"
                />
              </div>

              {/* Date Filter */}
              <div className="sm:col-span-5 flex items-center gap-1">
                <select
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value as any)}
                  className="w-full border border-[#c5c6cd] rounded px-2 py-1 text-xs bg-white text-[#091426] font-medium"
                >
                  <option value="TODAY">Today</option>
                  <option value="YESTERDAY">Yesterday</option>
                  <option value="THIS_WEEK">This Week</option>
                  <option value="ALL">All Time</option>
                </select>
              </div>
            </div>

            {/* VAT Filter Toggle (Only for Admin / General Manager) */}
            {isGeneralOrAdmin && (
              <div className="flex items-center gap-2 pt-1 border-t border-slate-200 text-xs">
                <span className="text-[10px] text-slate-500 font-bold uppercase">Channel:</span>
                <div className="flex items-center gap-1">
                  {(['ALL', 'VAT', 'NON_VAT'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setVatFilter(mode)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer border ${
                        vatFilter === mode
                          ? 'bg-[#091426] text-white border-[#091426]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {mode === 'ALL' ? 'All Channels' : mode === 'VAT' ? '7.5% VAT (Bank)' : 'Non-VAT (Cash)'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Invoices List Table */}
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] text-[11px] uppercase sticky top-0">
                <tr>
                  <th className="p-2.5 w-8 text-center">
                    <input
                      type="checkbox"
                      checked={selectedInvoiceIds.size > 0 && selectedInvoiceIds.size === availableSales.length}
                      onChange={handleSelectAll}
                      className="rounded text-sky-800 focus:ring-0"
                    />
                  </th>
                  <th className="p-2.5">Receipt #</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Channel</th>
                  <th className="p-2.5 text-right">Items & Qty</th>
                  <th className="p-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#c5c6cd]/50 font-mono-data text-xs">
                {availableSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400 font-sans italic">
                      {clearanceFilter === 'PENDING'
                        ? 'No pending invoices waiting for pick-up. All processed invoices have been cleared.'
                        : 'No invoices match the selected clearance or date filters.'}
                    </td>
                  </tr>
                ) : (
                  availableSales.map(sale => {
                    const isSelected = selectedInvoiceIds.has(sale.id);
                    const isVat = sale.isVat === true || sale.vatMode === 'VAT' || sale.paymentChannel === 'BANK';
                    const itemsCount = sale.items?.length || 0;
                    const itemsQty = (sale.items || []).reduce((acc, i) => acc + (Number(i.qty) || 0), 0);
                    const isCleared = sale.pickupStatus === 'CLEARED';

                    return (
                      <tr 
                        key={sale.id}
                        onClick={() => handleToggleSelect(sale.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-sky-50 font-medium' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(sale.id)}
                            className="rounded text-sky-800 focus:ring-0"
                          />
                        </td>
                        <td className="p-2.5 font-bold text-sky-900">
                          {sale.receiptNo || sale.id}
                        </td>
                        <td className="p-2.5 text-[#45474c] text-[11px]">
                          {sale.date}
                        </td>
                        <td className="p-2.5 font-sans">
                          <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            isVat 
                              ? 'bg-sky-50 text-sky-800 border-sky-300' 
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          }`}>
                            {isVat ? 'VAT (Bank)' : 'Non-VAT (Cash)'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-bold text-slate-900">
                          {itemsCount} lines ({itemsQty})
                        </td>
                        <td className="p-2.5 text-center font-sans" onClick={(e) => e.stopPropagation()}>
                          {isCleared ? (
                            <div className="flex items-center justify-center gap-1">
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                CLEARED
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`Reopen invoice #${sale.receiptNo || sale.id} for pick-up?`)) {
                                    unmarkSalesAsPickedUp([sale.id]);
                                  }
                                }}
                                title="Reopen invoice for loading"
                                className="text-[10px] text-slate-500 hover:text-rose-700 underline font-semibold cursor-pointer"
                              >
                                Reopen
                              </button>
                            </div>
                          ) : (
                            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              PENDING
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="p-2.5 bg-slate-50 border-t border-[#c5c6cd] text-[11px] text-slate-600 flex justify-between items-center">
            <span>{selectedInvoiceIds.size} of {availableSales.length} invoices selected</span>
            {selectedInvoiceIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedInvoiceIds(new Set())}
                className="text-rose-700 hover:text-rose-900 font-semibold cursor-pointer"
              >
                Clear Selection
              </button>
            )}
          </div>
        </section>

        {/* Right Column: Pick-Up Paper Preview & Printable Document */}
        <section className="lg:col-span-6 space-y-3">
          {/* Printable Pick-Up Document Container */}
          <div className="print-container bg-white border border-[#c5c6cd] rounded p-6 shadow-sm print:border-none print:shadow-none print:p-0">
            {/* Pick-Up Paper Header */}
            <div className="border-b-2 border-slate-900 pb-3 mb-4 space-y-1">
              <div className="flex justify-between items-start">
                <div>
                  <NinaBrandLogo variant="dark" className="h-8 w-auto object-contain mb-1" />
                  <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                    Warehouse Pick-Up & Loading Manifest
                  </h2>
                  <p className="text-[11px] text-slate-500 font-sans">
                    Factory Store & Logistics Loading Bay • Kano, Nigeria
                  </p>
                </div>

                <div className="text-right font-mono-data text-xs space-y-0.5">
                  <div className="font-bold text-slate-900">
                    MANIFEST: {manifestId}
                  </div>
                  <div className="text-slate-500 text-[11px]">
                    Date: {todayStr} • {now.toTimeString().split(' ')[0].substring(0, 5)}
                  </div>
                  <div className="text-[10px] font-bold text-sky-800 uppercase bg-sky-50 px-2 py-0.5 rounded border border-sky-200 inline-block mt-1">
                    WAREHOUSE LOADING SLIP
                  </div>
                </div>
              </div>
            </div>

            {/* Consolidated Items Table */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                  Consolidated Items To Load ({consolidatedItems.length} Products)
                </span>
                <span className="font-mono-data font-bold text-emerald-800">
                  Total Units: +{totalUnitsToLoad.toLocaleString()}
                </span>
              </div>

              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 border-y border-slate-300 font-bold text-slate-800 text-[11px] uppercase">
                  <tr>
                    <th className="p-2 w-8 text-center">#</th>
                    <th className="p-2">Item Description</th>
                    <th className="p-2 text-right">Aggregated Qty</th>
                    <th className="p-2 text-center w-12">Loaded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono-data text-xs">
                  {consolidatedItems.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-slate-400 font-sans italic">
                        Select one or more invoices on the left to aggregate loading quantities.
                      </td>
                    </tr>
                  ) : (
                    consolidatedItems.map((item, idx) => (
                      <tr key={item.sku || idx} className="hover:bg-slate-50">
                        <td className="p-2 text-center text-slate-500 text-[11px]">{idx + 1}</td>
                        <td className="p-2 font-sans font-bold text-slate-900">
                          {item.name}
                        </td>
                        <td className="p-2 text-right font-black text-sm text-emerald-800">
                          {item.totalQty.toLocaleString()}
                        </td>
                        <td className="p-2 text-center">
                          <div className="w-4 h-4 border-2 border-slate-400 rounded-xs mx-auto"></div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {consolidatedItems.length > 0 && (
                  <tfoot className="border-t-2 border-slate-900 bg-slate-50 font-bold">
                    <tr>
                      <td colSpan={2} className="p-2.5 text-right font-sans uppercase text-[11px] text-slate-700">
                        Grand Total Loading Quantity:
                      </td>
                      <td className="p-2.5 text-right font-mono-data text-base font-black text-slate-900">
                        {totalUnitsToLoad.toLocaleString()}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Invoices On This Manifest */}
            <div className="mt-8 pt-4 border-t-2 border-slate-900 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px] font-sans">
                  Invoices On This Manifest ({invoiceNumbers.length})
                </span>
                <span className="text-[11px] font-mono-data font-bold text-slate-700">
                  Total: {invoiceNumbers.length} {invoiceNumbers.length === 1 ? 'Invoice' : 'Invoices'}
                </span>
              </div>

              {invoiceNumbers.length === 0 ? (
                <p className="text-slate-400 text-xs italic font-sans py-2">
                  No invoices selected.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {invoiceNumbers.map((invNo, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 bg-slate-100 border border-slate-300 text-slate-900 font-mono-data font-bold text-xs rounded-xs print:bg-white print:border-slate-400"
                    >
                      {invNo}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
