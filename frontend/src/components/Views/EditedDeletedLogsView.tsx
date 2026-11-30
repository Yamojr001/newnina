import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { 
  Trash, 
  EditPencil, 
  Filter, 
  Calendar, 
  Search, 
  Refresh, 
  Download, 
  ShieldCheck, 
  Eye, 
  Clock, 
  NavArrowLeft, 
  NavArrowRight, 
  WarningTriangle, 
  CheckCircle,
  Box,
  Page,
  Cart,
  CreditCard,
  Industry,
  Group
} from 'iconoir-react';

export interface EditedOrDeletedRecord {
  id: string;
  timestamp: string; // ISO string
  actionType: 'DELETED' | 'EDITED' | 'VOIDED';
  itemType: 'INVOICE' | 'PRODUCT' | 'EXPENSE' | 'PAYMENT' | 'PRODUCTION' | 'CUSTOMER' | 'REPORT' | 'OTHER';
  referenceNo: string;
  itemName: string;
  actorName: string;
  actorRole: string;
  reason?: string;
  details: string;
  amount?: number;
  metadata?: Record<string, any>;
}

export const EditedDeletedLogsView: React.FC = () => {
  const { 
    auditLogs, 
    sales, 
    products, 
    expenses, 
    customerPayments, 
    productionBatches, 
    customers, 
    reports,
    fetchRemoteAuditLogs,
    currentUser 
  } = useERP();

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'DELETED' | 'EDITED'>('ALL');
  const [itemTypeFilter, setItemTypeFilter] = useState<string>('ALL');
  
  // Date filters
  const [datePreset, setDatePreset] = useState<'ALL_TIME' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM'>('ALL_TIME');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Editable Pagination
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSizeInput, setPageSizeInput] = useState<string>('25');

  // Modal inspection
  const [selectedItem, setSelectedItem] = useState<EditedOrDeletedRecord | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Sync / Refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchRemoteAuditLogs();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Compile all edited and deleted items from both direct entities and audit logs
  const allRecords: EditedOrDeletedRecord[] = useMemo(() => {
    const list: EditedOrDeletedRecord[] = [];
    const seenKeys = new Set<string>();

    // 1. Deleted & Cancelled Invoices / Sales
    for (const s of sales) {
      if (s.isDeleted || (s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') {
        const time = s.deletedAt || s.date || new Date().toISOString();
        const key = `INV_DEL_${s.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: time,
            actionType: 'DELETED',
            itemType: 'INVOICE',
            referenceNo: s.id,
            itemName: `Sale for ${s.customerName || 'Walk-in'} (${s.items?.length || 0} item lines)`,
            actorName: s.deletedBy || s.cashierName || 'Admin Authorized',
            actorRole: 'Sales & Inventory Admin',
            reason: s.voidReason || 'Invoice cancelled and restocked to warehouse inventory',
            details: `Voided & deleted invoice #${s.id}. Restocked sold quantities and reversed ₦${(s.grandTotal || 0).toLocaleString()} from customer card.`,
            amount: s.grandTotal,
            metadata: {
              customer: s.customerName,
              items: s.items,
              grandTotal: s.grandTotal,
              paymentMethod: s.paymentMethod,
              isVat: s.isVat || s.vatMode === 'VAT'
            }
          });
        }
      }
    }

    // 2. Deleted Products
    for (const p of products) {
      if (p.isDeleted) {
        const key = `PROD_DEL_${p.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: p.deletedAt || new Date().toISOString(),
            actionType: 'DELETED',
            itemType: 'PRODUCT',
            referenceNo: p.sku || p.id,
            itemName: p.name,
            actorName: p.deletedBy || 'System Administrator',
            actorRole: 'Inventory Admin',
            details: `Product SKU "${p.sku}" (${p.name}) catalog entry deleted and hidden from active sales checkout.`,
            amount: p.unitPrice || 0,
            metadata: { ...p }
          });
        }
      }
    }

    // 3. Deleted Operational Expenses
    for (const e of expenses) {
      if (e.isDeleted) {
        const key = `EXP_DEL_${e.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: e.deletedAt || e.date || new Date().toISOString(),
            actionType: 'DELETED',
            itemType: 'EXPENSE',
            referenceNo: e.referenceNo || e.id,
            itemName: `${e.category}: ${e.description}`,
            actorName: e.deletedBy || 'Finance Officer',
            actorRole: 'Finance & Accounting',
            details: `Expense voucher #${e.referenceNo || e.id} for ₦${(e.amount || 0).toLocaleString()} deleted and reversed from factory operating statement.`,
            amount: e.amount,
            metadata: { ...e }
          });
        }
      }
    }

    // 4. Deleted Customer Payments
    for (const cp of customerPayments) {
      if (cp.isDeleted) {
        const key = `PAY_DEL_${cp.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: cp.deletedAt || cp.date || new Date().toISOString(),
            actionType: 'DELETED',
            itemType: 'PAYMENT',
            referenceNo: cp.paymentNo || cp.receiptNo || cp.id,
            itemName: `Debt Payment from ${cp.customerName}`,
            actorName: cp.deletedBy || cp.receivedBy || 'Finance Cashier',
            actorRole: 'Finance Admin',
            details: `Payment voucher #${cp.paymentNo || cp.id} for ₦${(cp.amount || 0).toLocaleString()} deleted. Customer debt balance re-instated.`,
            amount: cp.amount,
            metadata: { ...cp }
          });
        }
      }
    }

    // 5. Deleted Production Batches
    for (const b of productionBatches) {
      if (b.isDeleted || (b.status as string) === 'CANCELLED') {
        const key = `BATCH_DEL_${b.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: b.deletedAt || b.date || new Date().toISOString(),
            actionType: 'DELETED',
            itemType: 'PRODUCTION',
            referenceNo: b.batchNo || b.id,
            itemName: `${b.productName || 'Plastic Product'} (${b.quantityKg} pcs)`,
            actorName: b.deletedBy || b.supervisorName || 'Production Manager',
            actorRole: 'Manufacturing',
            details: `Manufacturing batch #${b.batchNo} cancelled/deleted and warehouse inventory adjusted.`,
            amount: b.quantityKg,
            metadata: { ...b }
          });
        }
      }
    }

    // 6. Deleted Customers
    for (const c of customers) {
      if (c.isDeleted) {
        const key = `CUST_DEL_${c.id}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({
            id: key,
            timestamp: c.deletedAt || new Date().toISOString(),
            actionType: 'DELETED',
            itemType: 'CUSTOMER',
            referenceNo: c.phone || c.id,
            itemName: c.name,
            actorName: c.deletedBy || 'System Administrator',
            actorRole: 'Customer Accounts',
            details: `Customer profile for "${c.name}" deleted/archived. Ledger history archived.`,
            metadata: { ...c }
          });
        }
      }
    }

    // 7. Audit Log Events matching ACTUAL item edits or deletions
    for (const log of auditLogs) {
      const act = (log.action || '').toUpperCase();
      const det = (log.details || '').toUpperCase();

      // Exclude system security, authentication, logins, PIN changes, and admin profile updates
      if (
        log.category === 'AUTHENTICATION' ||
        log.category === 'SECURITY' ||
        act.startsWith('AUTH_') ||
        act.startsWith('PIN_') ||
        act === 'USER_PROFILE_UPDATED' ||
        act === 'SUBMIT_SALE'
      ) {
        continue;
      }

      // Exclude normal operational warehouse loading manifest dispatches (non-edits)
      if (
        act === 'UPDATE_INVENTORY' ||
        det.includes('MANIFEST') ||
        det.includes('LOADING SLIP') ||
        det.includes('LOADED/PICKED UP') ||
        det.includes('CLEARED AND MARKED')
      ) {
        continue;
      }

      // Exclude newly added items, customer registrations, and initial price setup
      if (
        act.startsWith('CREATE_') ||
        act.startsWith('ADD_') ||
        act.startsWith('RECORD_') ||
        act === 'INITIAL_PRODUCT_PRICE' ||
        det.startsWith('REGISTERED') ||
        det.startsWith('CREATED') ||
        det.includes('SAVED MASTER CATALOG PRICE FOR') ||
        det.includes('SET INITIAL CATALOG PRICE')
      ) {
        continue;
      }

      // Check if this is an actual deletion event
      const isDelete = (
        act.includes('DELETE') ||
        act.includes('VOID') ||
        (act.includes('CANCEL') && !det.includes('DISCOUNT')) ||
        det.includes('DELETED') ||
        det.includes('VOIDED')
      );

      // Check if this is an actual modification/edit to an existing item
      const isActualEdit = !isDelete && (
        act === 'UPDATE_PRODUCT' ||
        act === 'EDIT_PRODUCT' ||
        act === 'UPDATE_CUSTOMER' ||
        act === 'EDIT_CUSTOMER' ||
        act === 'UPDATE_SALE' ||
        act === 'EDIT_SALE' ||
        act === 'EDIT_INVOICE' ||
        act === 'UPDATE_EXPENSE' ||
        act === 'EDIT_EXPENSE' ||
        act === 'ADJUST_STOCK' ||
        act === 'INVENTORY_ADJUSTMENT' ||
        det.includes('UPDATED PRODUCT SKU') ||
        det.includes('MODIFIED SALE CHECKOUT') ||
        det.includes('UPDATED PROFILE DETAILS FOR CUSTOMER') ||
        det.includes('MANUAL INVENTORY STOCK ADJUSTMENT')
      );

      if (!isDelete && !isActualEdit) continue;

      const logActionType: 'DELETED' | 'EDITED' | 'VOIDED' = 
        act.includes('VOID') ? 'VOIDED' : (isDelete ? 'DELETED' : 'EDITED');

      // Determine item module
      let logItemType: EditedOrDeletedRecord['itemType'] = 'OTHER';
      if (log.category === 'SALES' || act.includes('INVOICE') || act.includes('SALE') || det.includes('INVOICE') || det.includes('SALE')) {
        logItemType = 'INVOICE';
      } else if (log.category === 'PRODUCTS' || act.includes('PRODUCT') || det.includes('SKU')) {
        logItemType = 'PRODUCT';
      } else if (log.category === 'FINANCE' || act.includes('PAYMENT') || det.includes('PAYMENT')) {
        logItemType = 'PAYMENT';
      } else if (log.category === 'PRODUCTION' || act.includes('BATCH') || det.includes('BATCH')) {
        logItemType = 'PRODUCTION';
      } else if (log.category === 'CUSTOMERS' || act.includes('CUSTOMER') || det.includes('CUSTOMER')) {
        logItemType = 'CUSTOMER';
      } else if (log.category === 'INVENTORY' || act.includes('INVENTORY') || act.includes('STOCK')) {
        logItemType = 'PRODUCT';
      } else if (act.includes('EXPENSE') || det.includes('EXPENSE')) {
        logItemType = 'EXPENSE';
      }

      // Avoid duplicating deleted entities already collected from direct state
      const refKey = (log.metadata?.referenceNo || log.metadata?.receiptNo || log.metadata?.productId || log.metadata?.saleId || '').toString();
      if (isDelete && refKey && (seenKeys.has(`INV_DEL_${refKey}`) || seenKeys.has(`PROD_DEL_${refKey}`) || seenKeys.has(`CUST_DEL_${refKey}`))) {
        continue;
      }

      const key = `LOG_${log.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({
          id: key,
          timestamp: log.timestamp,
          actionType: logActionType,
          itemType: logItemType,
          referenceNo: (log.metadata?.referenceNo || log.metadata?.receiptNo || log.id).slice(-12),
          itemName: log.action.replace(/_/g, ' '),
          actorName: log.userName || 'System User',
          actorRole: log.userRole || 'Authorized Operator',
          details: log.details || 'Audit action logged by system',
          metadata: log.metadata || { ...log }
        });
      }
    }

    // Sort: LATEST FIRST (descending chronological order)
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [sales, products, expenses, customerPayments, productionBatches, customers, reports, auditLogs]);

  // Apply filters (Search, Action Type, Item Type, Date Range)
  const filteredRecords = useMemo(() => {
    return allRecords.filter(r => {
      // 1. Action filter
      if (actionFilter === 'DELETED' && r.actionType !== 'DELETED' && r.actionType !== 'VOIDED') return false;
      if (actionFilter === 'EDITED' && r.actionType !== 'EDITED') return false;

      // 2. Item Type filter
      if (itemTypeFilter !== 'ALL' && r.itemType !== itemTypeFilter) return false;

      // 3. Date filtering
      if (startDate || endDate) {
        const itemDate = r.timestamp.slice(0, 10);
        if (startDate && itemDate < startDate) return false;
        if (endDate && itemDate > endDate) return false;
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches = 
          r.referenceNo.toLowerCase().includes(q) ||
          r.itemName.toLowerCase().includes(q) ||
          r.actorName.toLowerCase().includes(q) ||
          r.actorRole.toLowerCase().includes(q) ||
          r.details.toLowerCase().includes(q) ||
          (r.reason && r.reason.toLowerCase().includes(q));
        if (!matches) return false;
      }

      return true;
    });
  }, [allRecords, actionFilter, itemTypeFilter, startDate, endDate, searchQuery]);

  // Pagination calculation
  const totalItems = filteredRecords.length;
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedRecords = useMemo(() => {
    const startIdx = (validCurrentPage - 1) * safePageSize;
    return filteredRecords.slice(startIdx, startIdx + safePageSize);
  }, [filteredRecords, validCurrentPage, safePageSize]);

  // Handle page size edit
  const handlePageSizeChange = (valStr: string) => {
    setPageSizeInput(valStr);
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed) && parsed > 0) {
      setPageSize(Math.min(parsed, 1000));
      setCurrentPage(1);
    }
  };

  // Quick Date Presets
  const applyDatePreset = (preset: typeof datePreset) => {
    setDatePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (preset === 'ALL_TIME') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'TODAY') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'YESTERDAY') {
      const yest = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
      setStartDate(yest);
      setEndDate(yest);
    } else if (preset === 'THIS_WEEK') {
      const day = now.getDay();
      const diffToMon = (day === 0 ? -6 : 1) - day;
      const mon = new Date(now.getTime() + diffToMon * 86400000).toISOString().slice(0, 10);
      setStartDate(mon);
      setEndDate(todayStr);
    } else if (preset === 'THIS_MONTH') {
      const firstOfMonth = `${todayStr.slice(0, 7)}-01`;
      setStartDate(firstOfMonth);
      setEndDate(todayStr);
    }
    setCurrentPage(1);
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredRecords.length === 0) {
      alert('No edited or deleted records available to export for this criteria.');
      return;
    }
    const headers = ['Timestamp', 'Action Type', 'Item Type', 'Reference No', 'Item Description', 'Actor Name', 'Actor Role', 'Audit Details'];
    const rows = filteredRecords.map(r => [
      `"${new Date(r.timestamp).toLocaleString('en-NG')}"`,
      r.actionType,
      r.itemType,
      `"${r.referenceNo}"`,
      `"${r.itemName.replace(/"/g, '""')}"`,
      `"${r.actorName}"`,
      `"${r.actorRole}"`,
      `"${r.details.replace(/"/g, '""')}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Nina_Plast_Edited_Deleted_Audit_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-3 border-b border-[#c5c6cd] gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#091426] tracking-tight">Edited & Deleted Audit Records</h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#091426] text-white font-mono uppercase tracking-wider">
              Admin PIN Security Log
            </span>
          </div>
          <p className="text-xs text-[#45474c] mt-0.5">
            Immutable chronological register of all modified, deleted, and voided invoices, products, expenses, customer payments, and production records.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 bg-white border border-[#c5c6cd] hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Refresh className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-sky-600' : 'text-slate-500'}`} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors uppercase tracking-wider cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono block">
            Total Modification Events
          </span>
          <span className="text-2xl font-bold font-mono text-[#091426] mt-1 block">
            {allRecords.length}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 block">Across all factory subsystems</span>
        </div>

        <div className="bg-white border border-rose-200 p-3.5 rounded shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 font-mono block">
            Deleted / Voided Items
          </span>
          <span className="text-2xl font-bold font-mono text-rose-700 mt-1 block">
            {allRecords.filter(r => r.actionType === 'DELETED' || r.actionType === 'VOIDED').length}
          </span>
          <span className="text-[10px] text-rose-600/80 mt-0.5 block">Protected by Admin Master PIN</span>
        </div>

        <div className="bg-white border border-amber-200 p-3.5 rounded shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 font-mono block">
            Edited / Updated Records
          </span>
          <span className="text-2xl font-bold font-mono text-amber-800 mt-1 block">
            {allRecords.filter(r => r.actionType === 'EDITED').length}
          </span>
          <span className="text-[10px] text-amber-700/80 mt-0.5 block">Price, quantity & discount adjustments</span>
        </div>

        <div className="bg-white border border-[#c5c6cd] p-3.5 rounded shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono block">
            Matching Filter Results
          </span>
          <span className="text-2xl font-bold font-mono text-sky-800 mt-1 block">
            {filteredRecords.length}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 block">Sorted latest first</span>
        </div>
      </div>

      {/* Comprehensive Filter & Search Toolbar */}
      <div className="bg-white border border-[#c5c6cd] p-3 rounded space-y-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by invoice #, product SKU, item name, operator, or reason..."
              className="w-full pl-9 pr-3 py-1.5 border border-[#c5c6cd] rounded text-xs text-[#091426] placeholder-slate-400 focus:outline-none focus:border-[#091426]"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            )}
          </div>

          {/* Action Filter Pills */}
          <div className="flex items-center gap-1 text-xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase font-mono mr-1">Action:</span>
            {(['ALL', 'DELETED', 'EDITED'] as const).map(act => (
              <button
                key={act}
                onClick={() => {
                  setActionFilter(act);
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                  actionFilter === act
                    ? 'bg-[#091426] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {act}
              </button>
            ))}
          </div>

          {/* Item Type Dropdown */}
          <div className="flex items-center gap-1.5 text-xs">
            <label className="text-[10px] font-bold text-slate-500 uppercase font-mono">Module:</label>
            <select
              value={itemTypeFilter}
              onChange={(e) => {
                setItemTypeFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="border border-[#c5c6cd] rounded px-2.5 py-1 text-xs text-slate-800 bg-white font-medium focus:outline-none"
            >
              <option value="ALL">All Modules</option>
              <option value="INVOICE">Invoices & Sales</option>
              <option value="PRODUCT">Products & SKUs</option>
              <option value="EXPENSE">Expenses</option>
              <option value="PAYMENT">Customer Payments</option>
              <option value="PRODUCTION">Production Batches</option>
              <option value="CUSTOMER">Customers</option>
            </select>
          </div>
        </div>

        {/* Date Filter & Presets Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase font-mono flex items-center gap-1 mr-1">
              <Calendar className="w-3 h-3 text-slate-400" />
              Date:
            </span>
            {(['ALL_TIME', 'TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'CUSTOM'] as const).map(p => (
              <button
                key={p}
                onClick={() => applyDatePreset(p)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  datePreset === p 
                    ? 'bg-sky-900 text-white font-bold' 
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p === 'ALL_TIME' ? 'All Time' : p === 'THIS_WEEK' ? 'This Week' : p === 'THIS_MONTH' ? 'This Month' : p.charAt(0) + p.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          {/* Custom Date Inputs */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-slate-500 uppercase font-mono">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('CUSTOM');
                  setCurrentPage(1);
                }}
                className="border border-[#c5c6cd] rounded px-2 py-0.5 text-xs text-slate-800 bg-white"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-slate-500 uppercase font-mono">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('CUSTOM');
                  setCurrentPage(1);
                }}
                className="border border-[#c5c6cd] rounded px-2 py-0.5 text-xs text-slate-800 bg-white"
              />
            </div>
            {(startDate || endDate) && (
              <button
                onClick={() => applyDatePreset('ALL_TIME')}
                className="text-[10px] text-rose-600 font-bold hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white border border-[#c5c6cd] rounded overflow-hidden shadow-xs">
        <div className="p-3 bg-[#eef4ff] border-b border-[#c5c6cd] flex flex-wrap justify-between items-center gap-2 text-xs">
          <div className="flex items-center gap-2 font-mono">
            <span className="font-bold text-[#091426]">
              Showing {paginatedRecords.length} records
            </span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-500">
              Page {validCurrentPage} of {totalPages} ({totalItems} total matching)
            </span>
          </div>

          {/* Editable Pagination Size Controls */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-600 uppercase font-mono">
              Items Per Page:
            </span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min="1"
                max="500"
                value={pageSizeInput}
                onChange={(e) => handlePageSizeChange(e.target.value)}
                className="w-16 px-2 py-0.5 border border-[#c5c6cd] rounded text-xs font-mono font-bold text-[#091426] text-center bg-white focus:outline-none focus:border-[#091426]"
                title="Edit pagination number directly"
              />
              <span className="text-[10px] text-slate-400 font-mono">(editable)</span>
            </div>
            <div className="flex items-center gap-1 ml-2">
              {[10, 25, 50, 100].map(sz => (
                <button
                  key={sz}
                  onClick={() => {
                    setPageSize(sz);
                    setPageSizeInput(String(sz));
                    setCurrentPage(1);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                    pageSize === sz ? 'bg-[#091426] text-white' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase text-[10px] font-mono">
              <tr>
                <th className="p-3">Timestamp / Date</th>
                <th className="p-3 text-center">Action</th>
                <th className="p-3">Module</th>
                <th className="p-3">Reference / Item</th>
                <th className="p-3">Authorized By</th>
                <th className="p-3">Audit Details & Consequence</th>
                <th className="p-3 text-right">Value (₦)</th>
                <th className="p-3 text-center">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c5c6cd]/40 font-mono text-xs">
              {paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-slate-400 font-sans italic">
                    No edited or deleted records match the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedRecords.map(item => {
                  const dateObj = new Date(item.timestamp);
                  const formattedDate = dateObj.toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: '2-digit' });
                  const formattedTime = dateObj.toLocaleTimeString('en-NG', { hour12: false });

                  return (
                    <tr key={item.id} className="hover:bg-[#eef4ff]/30 transition-colors">
                      {/* Timestamp */}
                      <td className="p-3 whitespace-nowrap text-slate-600">
                        <div className="font-bold text-[#091426]">{formattedDate}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                          <Clock className="w-2.5 h-2.5" />
                          {formattedTime}
                        </div>
                      </td>

                      {/* Action Badge */}
                      <td className="p-3 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          item.actionType === 'DELETED' 
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : item.actionType === 'VOIDED'
                            ? 'bg-purple-100 text-purple-900 border border-purple-300'
                            : 'bg-amber-100 text-amber-900 border border-amber-300'
                        }`}>
                          {item.actionType}
                        </span>
                      </td>

                      {/* Module Badge */}
                      <td className="p-3 whitespace-nowrap">
                        <span className="font-bold text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                          {item.itemType}
                        </span>
                      </td>

                      {/* Reference & Item */}
                      <td className="p-3">
                        <div className="font-bold text-[#091426] text-xs font-mono">{item.referenceNo}</div>
                        <div className="text-[11px] text-slate-600 font-sans truncate max-w-[220px]" title={item.itemName}>
                          {item.itemName}
                        </div>
                      </td>

                      {/* Authorized By */}
                      <td className="p-3 whitespace-nowrap">
                        <div className="font-bold text-[#091426]">{item.actorName}</div>
                        <div className="text-[10px] text-slate-400 font-sans">{item.actorRole}</div>
                      </td>

                      {/* Details & Consequence */}
                      <td className="p-3 text-slate-700 font-sans text-xs">
                        <p className="line-clamp-2" title={item.details}>
                          {item.details}
                        </p>
                        {item.reason && (
                          <span className="text-[10px] text-rose-700 font-mono block mt-0.5">
                            Reason: {item.reason}
                          </span>
                        )}
                      </td>

                      {/* Value (₦) */}
                      <td className="p-3 text-right font-bold text-slate-900 whitespace-nowrap">
                        {item.amount !== undefined && item.amount !== null ? (
                          <span>₦{item.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* View Details */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setSelectedItem(item)}
                          className="px-2 py-1 bg-slate-100 hover:bg-[#091426] hover:text-white text-slate-700 rounded text-[10px] font-bold font-mono transition-colors cursor-pointer inline-flex items-center gap-1"
                          title="Inspect raw audit trail details"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Interactive Pagination Bar */}
        <div className="p-3 bg-[#eef4ff] border-t border-[#c5c6cd] flex flex-col sm:flex-row justify-between items-center gap-3 text-xs">
          <div className="text-slate-600 font-mono">
            Showing <strong className="text-[#091426]">{Math.min(totalItems, (validCurrentPage - 1) * safePageSize + 1)}</strong> to <strong className="text-[#091426]">{Math.min(totalItems, validCurrentPage * safePageSize)}</strong> of <strong className="text-[#091426]">{totalItems}</strong> events
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(1)}
              disabled={validCurrentPage === 1}
              className="px-2 py-1 bg-white border border-[#c5c6cd] rounded font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              First
            </button>
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={validCurrentPage === 1}
              className="px-2.5 py-1 bg-white border border-[#c5c6cd] rounded font-bold text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              <NavArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <span className="font-mono font-bold text-slate-800 px-2">
              Page {validCurrentPage} of {totalPages}
            </span>

            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={validCurrentPage >= totalPages}
              className="px-2.5 py-1 bg-white border border-[#c5c6cd] rounded font-bold text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              <span>Next</span>
              <NavArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setCurrentPage(totalPages)}
              disabled={validCurrentPage >= totalPages}
              className="px-2 py-1 bg-white border border-[#c5c6cd] rounded font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              Last
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Detailed Audit Inspection */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#c5c6cd] rounded max-w-2xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-start pb-3 border-b border-[#c5c6cd]">
              <div>
                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  selectedItem.actionType === 'DELETED' 
                    ? 'bg-rose-100 text-rose-800'
                    : selectedItem.actionType === 'VOIDED'
                    ? 'bg-purple-100 text-purple-900'
                    : 'bg-amber-100 text-amber-900'
                }`}>
                  {selectedItem.actionType}
                </span>
                <h2 className="text-base font-bold text-[#091426] mt-1 font-mono">
                  {selectedItem.itemType} Reference #{selectedItem.referenceNo}
                </h2>
                <p className="text-xs text-slate-500 font-sans mt-0.5">
                  Logged on {new Date(selectedItem.timestamp).toLocaleString('en-NG')}
                </p>
              </div>

              <button
                onClick={() => setSelectedItem(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 font-mono">Authorized Operator</span>
                  <p className="font-bold text-slate-900 mt-0.5">{selectedItem.actorName}</p>
                  <p className="text-[10px] text-slate-500">{selectedItem.actorRole}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 font-mono">Financial Value</span>
                  <p className="font-bold text-slate-900 mt-0.5 font-mono">
                    {selectedItem.amount ? `₦${selectedItem.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'N/A'}
                  </p>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500 font-mono block mb-1">
                  Action Summary & System Consequence
                </span>
                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-slate-800 font-sans leading-relaxed">
                  {selectedItem.details}
                </div>
              </div>

              {selectedItem.metadata && Object.keys(selectedItem.metadata).length > 0 && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 font-mono block mb-1">
                    Raw Event Metadata
                  </span>
                  <pre className="p-3 bg-slate-900 text-emerald-400 font-mono text-[11px] rounded overflow-x-auto max-h-48 leading-relaxed">
                    {JSON.stringify(selectedItem.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#c5c6cd] flex justify-end">
              <button
                onClick={() => setSelectedItem(null)}
                className="px-4 py-1.5 bg-[#091426] text-white text-xs font-bold rounded uppercase tracking-wider hover:bg-slate-800 cursor-pointer"
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
