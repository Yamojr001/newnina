import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { 
  Download, 
  Printer, 
  Filter, 
  Calendar, 
  Trash, 
  Box, 
  Search, 
  StatsReport,
  Page,
  Coins,
  Building,
  Bank,
  Network
} from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';
import { appliedSalePayment } from '../../utils/saleAccounting';

type ReportSection = 'general' | 'financial' | 'stock';
type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR' | 'CUSTOM';

export const ReportsView: React.FC = () => {
  const { 
    currentUser, 
    reports, 
    sales, 
    expenses, 
    customerPayments, 
    products, 
    productionBatches, 
    deleteReport,
    requestAdminAuth,
    deleteSale,
    systemScope
  } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';

  // Active Report Section: General Executive Overview vs Financial Statement vs Stock Movement
  const [activeReportSection, setActiveReportSection] = useState<ReportSection>('general');

  // Date boundary calculations (Local time aware)
  const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const todayStr = toLocalDateStr(now);

  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = toLocalDateStr(yesterday);

  const weekStart = new Date();
  weekStart.setDate(now.getDate() - 7);
  const weekStartStr = toLocalDateStr(weekStart);

  const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const yearStartStr = `${now.getFullYear()}-01-01`;

  // Period Preset & Custom Date State (defaults to Today)
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  // Filters State
  const [reportType, setReportType] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [stockSearchQuery, setStockSearchQuery] = useState<string>('');
  const [stockCategoryFilter, setStockCategoryFilter] = useState<string>('ALL');
  const [hideZeroMoneyEarned, setHideZeroMoneyEarned] = useState<boolean>(true);
  const [adminAuditViewMode, setAdminAuditViewMode] = useState<'company' | 'official'>('company');
  const isCompanyAdminAudit = isMerged && adminAuditViewMode === 'company';

  const handlePrintStockMode = (mode: 'company' | 'official') => {
    setAdminAuditViewMode(mode);
    setTimeout(() => {
      window.print();
    }, 50);
  };

  // Channel & Role flags - both Official and Cash have full GM report authority
  const isVatUser = isOfficial;
  const isNonVatUser = isCash;
  const isSalesManager = false;
  const isStrictSalesManager = false;

  // Active Start & End Date computation
  const { startDate, endDate } = useMemo(() => {
    switch (datePreset) {
      case 'TODAY':
        return { startDate: todayStr, endDate: todayStr };
      case 'YESTERDAY':
        return { startDate: yesterdayStr, endDate: yesterdayStr };
      case 'THIS_WEEK':
        return { startDate: weekStartStr, endDate: todayStr };
      case 'THIS_MONTH':
        return { startDate: monthStartStr, endDate: todayStr };
      case 'THIS_YEAR':
        return { startDate: yearStartStr, endDate: todayStr };
      case 'CUSTOM':
      default: {
        const s = customFrom || monthStartStr;
        const e = customTo || todayStr;
        return s <= e ? { startDate: s, endDate: e } : { startDate: e, endDate: s };
      }
    }
  }, [datePreset, todayStr, yesterdayStr, weekStartStr, monthStartStr, yearStartStr, customFrom, customTo]);

  // Handle Preset selection
  const applyPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === 'TODAY') {
      setCustomFrom(todayStr);
      setCustomTo(todayStr);
    } else if (preset === 'YESTERDAY') {
      setCustomFrom(yesterdayStr);
      setCustomTo(yesterdayStr);
    } else if (preset === 'THIS_WEEK') {
      setCustomFrom(weekStartStr);
      setCustomTo(todayStr);
    } else if (preset === 'THIS_MONTH') {
      setCustomFrom(monthStartStr);
      setCustomTo(todayStr);
    } else if (preset === 'THIS_YEAR') {
      setCustomFrom(yearStartStr);
      setCustomTo(todayStr);
    }
  };

  // Handle manual date input changes
  const handleCustomDateChange = (from: string, to: string) => {
    setCustomFrom(from);
    setCustomTo(to);
    setDatePreset('CUSTOM');
  };

  const normalizeDate = (d?: string) => d ? d.substring(0, 10) : '';

  // ========================================================
  // 1. GENERAL REPORT MASTER AGGREGATIONS
  // ========================================================
  const generalReportData = useMemo(() => {
    // A. Sales in period filtered by user scope
    const salesInPeriod = sales.filter(s => {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      const d = normalizeDate(s.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isVatUser) {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') return false;
        return (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || s.vatMode === 'VAT' || s.isVat === true;
      }
      if (isNonVatUser) {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
        return ((s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') && (s.paymentChannel as string) !== 'BANK' && (s.paymentMethod as string) !== 'BANK' && !s.isVat;
      }
      return true;
    });

    const totalGrossSales = salesInPeriod.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const totalSpotPaid = salesInPeriod.reduce((sum, s) => sum + appliedSalePayment(s.amountPaid, s.changeDue), 0);
    const totalCreditSales = salesInPeriod.reduce((sum, s) => sum + (s.debtAmount || 0), 0);
    const totalVatSales = salesInPeriod.reduce((sum, s) => sum + (s.vatTotal || 0), 0);

    // Channel breakdown
    const vatBankSales = salesInPeriod.filter(s => s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true);
    const nonVatCashSales = salesInPeriod.filter(s => !vatBankSales.includes(s));

    const vatBankGross = vatBankSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const nonVatCashGross = nonVatCashSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);

    // B. Customer Debt Recovery Payments in period
    const paymentsInPeriod = customerPayments.filter(p => {
      const d = normalizeDate(p.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isVatUser) return p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT';
      if (isNonVatUser) return p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT';
      return true;
    });
    const totalDebtRecovered = paymentsInPeriod.reduce((sum, p) => sum + (p.amount || 0), 0);
    const totalCashInflow = totalSpotPaid + totalDebtRecovered;

    // C. Operating Expenses in period
    const expensesInPeriod = isSalesManager ? [] : expenses.filter(e => {
      const d = normalizeDate(e.date);
      return !d || (d >= startDate && d <= endDate);
    });
    const totalOperatingExpenses = expensesInPeriod.reduce((sum, e) => sum + (e.amount || 0), 0);

    // Categorized expenses
    const expCatMap = new Map<string, number>();
    for (const exp of expensesInPeriod) {
      const cat = exp.category || exp.department || 'Operational';
      expCatMap.set(cat, (expCatMap.get(cat) || 0) + (exp.amount || 0));
    }
    const expenseCategoryBreakdown = Array.from(expCatMap.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: totalOperatingExpenses > 0 ? (amount / totalOperatingExpenses) * 100 : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    // D. Factory Production Runs in period
    const batchesInPeriod = productionBatches.filter(b => {
      const d = normalizeDate(b.date);
      return !d || (d >= startDate && d <= endDate);
    });
    const totalBatchesCount = batchesInPeriod.length;
    const totalKgProduced = batchesInPeriod.reduce((sum, b) => sum + (Number(b.quantityKg) || 0), 0);

    // E. Net Operating Margin
    const netOperatingSurplus = totalGrossSales - totalOperatingExpenses - (isNonVatUser ? 0 : totalVatSales);

    // F. Top Selling Products
    const productSalesMap = new Map<string, { sku: string; name: string; qty: number; revenue: number }>();
    for (const s of salesInPeriod) {
      for (const item of (s.items || [])) {
        const key = item.sku || item.name || 'UNKNOWN';
        const existing = productSalesMap.get(key);
        const qty = Number(item.qty) || 0;
        const rev = Number(item.payable || item.total) || 0;
        if (existing) {
          existing.qty += qty;
          existing.revenue += rev;
        } else {
          productSalesMap.set(key, {
            sku: item.sku || 'N/A',
            name: item.name || 'Unspecified Item',
            qty,
            revenue: rev
          });
        }
      }
    }
    const topProductsSold = Array.from(productSalesMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 7);

    // G. Day-by-Day Chronological Trend
    const dailyMap = new Map<string, {
      date: string;
      salesCount: number;
      grossSales: number;
      spotCollected: number;
      debtCollected: number;
      expenses: number;
      productionKg: number;
    }>();

    const getDailyBucket = (dateStr: string) => {
      const d = dateStr.substring(0, 10);
      let bucket = dailyMap.get(d);
      if (!bucket) {
        bucket = {
          date: d,
          salesCount: 0,
          grossSales: 0,
          spotCollected: 0,
          debtCollected: 0,
          expenses: 0,
          productionKg: 0
        };
        dailyMap.set(d, bucket);
      }
      return bucket;
    };

    for (const s of salesInPeriod) {
      if (s.date) {
        const b = getDailyBucket(s.date);
        b.salesCount += 1;
        b.grossSales += (s.grandTotal || 0);
        b.spotCollected += appliedSalePayment(s.amountPaid, s.changeDue);
      }
    }

    for (const p of paymentsInPeriod) {
      if (p.date) {
        const b = getDailyBucket(p.date);
        b.debtCollected += (p.amount || 0);
      }
    }

    for (const e of expensesInPeriod) {
      if (e.date) {
        const b = getDailyBucket(e.date);
        b.expenses += (e.amount || 0);
      }
    }

    for (const b of batchesInPeriod) {
      if (b.date) {
        const bucket = getDailyBucket(b.date);
        bucket.productionKg += (Number(b.quantityKg) || 0);
      }
    }

    const dailyBreakdown = Array.from(dailyMap.values())
      .sort((a, b) => b.date.localeCompare(a.date));

    return {
      salesCount: salesInPeriod.length,
      totalGrossSales,
      totalSpotPaid,
      totalCreditSales,
      totalVatSales,
      vatBankSalesCount: vatBankSales.length,
      vatBankGross,
      nonVatCashSalesCount: nonVatCashSales.length,
      nonVatCashGross,
      paymentsCount: paymentsInPeriod.length,
      totalDebtRecovered,
      totalCashInflow,
      expensesCount: expensesInPeriod.length,
      totalOperatingExpenses,
      expenseCategoryBreakdown,
      totalBatchesCount,
      totalKgProduced,
      netOperatingSurplus,
      topProductsSold,
      dailyBreakdown
    };
  }, [sales, customerPayments, expenses, productionBatches, startDate, endDate, isVatUser, isNonVatUser, isSalesManager]);

  // ========================================================
  // 2. FINANCIAL / OPERATIONS AUDIT DATA
  // ========================================================
  const userSales = useMemo(() => {
    return sales.filter(s => {
      const d = normalizeDate(s.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isVatUser) {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') return false;
        return (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || s.vatMode === 'VAT' || s.isVat === true;
      }
      if (isNonVatUser) {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
        return ((s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') && (s.paymentChannel as string) !== 'BANK' && (s.paymentMethod as string) !== 'BANK' && !s.isVat;
      }
      return true;
    });
  }, [sales, isVatUser, isNonVatUser, startDate, endDate]);

  const userPayments = useMemo(() => {
    return customerPayments.filter(p => {
      const d = normalizeDate(p.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isVatUser) return p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT';
      if (isNonVatUser) return p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT';
      return true;
    });
  }, [customerPayments, isVatUser, isNonVatUser, startDate, endDate]);

  const filteredReports = useMemo(() => {
    return reports.filter(r => {
      const d = normalizeDate(r.date);
      if (d && (d < startDate || d > endDate)) return false;
      if (isSalesManager && r.type !== 'Sales') return false;

      const matchType = reportType === 'ALL' || r.type === reportType;
      const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
      if (isVatUser) {
        if (r.type === 'Sales' && r.vatMode && r.vatMode !== 'VAT') return false;
      } else if (isNonVatUser) {
        if (r.type === 'Sales' && r.vatMode && r.vatMode !== 'NON_VAT') return false;
      }
      return matchType && matchStatus;
    });
  }, [reports, isSalesManager, isVatUser, isNonVatUser, reportType, statusFilter, startDate, endDate]);

  const totalSalesGross = userSales.reduce((acc, s) => acc + s.grandTotal, 0);
  const totalExp = isSalesManager ? 0 : expenses.filter(e => {
    const d = normalizeDate(e.date);
    return !d || (d >= startDate && d <= endDate);
  }).reduce((acc, e) => acc + e.amount, 0);
  const totalVat = isNonVatUser ? 0 : userSales.reduce((acc, s) => acc + s.vatTotal, 0);
  const totalDebtPayments = userPayments.reduce((acc, p) => acc + p.amount, 0);
  const netOperatingProfit = totalSalesGross - totalExp - totalVat;

  // ========================================================
  // 3. STOCK AUDIT & INVENTORY REPORT COMPUTATIONS
  // ========================================================
  const stockReportRows = useMemo(() => {
    // Quick lookup maps to link sales and production batches directly to products
    const prodById = new Map<string, typeof products[0]>();
    const prodBySku = new Map<string, typeof products[0]>();
    const prodByName = new Map<string, typeof products[0]>();

    for (const p of products) {
      if (p.isDeleted) continue;
      prodById.set(String(p.id), p);
      if (p.sku) prodBySku.set(p.sku.trim().toUpperCase(), p);
      if (p.name) prodByName.set(p.name.trim().toLowerCase(), p);
    }

    const prodNetInPeriod = new Map<string, number>();
    const prodGrossInPeriod = new Map<string, number>();
    for (const b of productionBatches) {
      if (b.isDeleted || (b.status as string) === 'CANCELLED') continue;
      const batchChannel = String(b.channel || 'OFFICIAL').toUpperCase();
      if (isOfficial && batchChannel !== 'OFFICIAL') continue;
      if (isCash && batchChannel !== 'CASH') continue;
      const d = normalizeDate(b.date);
      if (d && (d < startDate || d > endDate)) continue;
      const netQty = Number(b.quantityKg) || 0;
      const grossQty = Number(b.grossQuantityKg ?? b.quantityKg) || 0;

      const p = (b.productId && prodById.get(String(b.productId))) ||
                (b.productName && prodByName.get(b.productName.trim().toLowerCase()));
      if (p) {
        const pId = String(p.id);
        prodNetInPeriod.set(pId, (prodNetInPeriod.get(pId) || 0) + netQty);
        prodGrossInPeriod.set(pId, (prodGrossInPeriod.get(pId) || 0) + grossQty);
      }
    }

    const soldOfficialInPeriod = new Map<string, number>();
    const soldCashInPeriod = new Map<string, number>();
    const revOfficialInPeriod = new Map<string, number>();
    const revCashInPeriod = new Map<string, number>();

    for (const s of sales) {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED' || s.isDeleted) continue;
      const d = normalizeDate(s.date);
      if (d && (d < startDate || d > endDate)) continue;
      const isOfficialSale = s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true;
      if (isVatUser && !isOfficialSale) continue;
      if (isNonVatUser && isOfficialSale) continue;

      for (const item of (s.items || [])) {
        const qty = Number(item.qty) || 0;
        const revenue = Number(item.payable || item.total) || (qty * (Number(item.unitPrice) || 0));

        const p = (item.productId && prodById.get(String(item.productId))) ||
                  (item.sku && prodBySku.get(item.sku.trim().toUpperCase())) ||
                  (item.name && prodByName.get(item.name.trim().toLowerCase()));

        if (p) {
          const pId = String(p.id);
          if (isOfficialSale) {
            soldOfficialInPeriod.set(pId, (soldOfficialInPeriod.get(pId) || 0) + qty);
            revOfficialInPeriod.set(pId, (revOfficialInPeriod.get(pId) || 0) + revenue);
          } else {
            soldCashInPeriod.set(pId, (soldCashInPeriod.get(pId) || 0) + qty);
            revCashInPeriod.set(pId, (revCashInPeriod.get(pId) || 0) + revenue);
          }
        }
      }
    }

    return products.filter(p => !p.isDeleted).map(p => {
      const pIdStr = String(p.id);

      const producedNet = prodNetInPeriod.get(pIdStr) || 0;
      const producedGross = prodGrossInPeriod.get(pIdStr) || 0;
      const parentProduct = p.parent_product_id
        ? prodById.get(String(p.parent_product_id))
        : undefined;
      const directOfficialSold = soldOfficialInPeriod.get(pIdStr) || 0;
      const directCashSold = soldCashInPeriod.get(pIdStr) || 0;
      const coverOfficialUsed = p.is_cover && parentProduct
        ? (soldOfficialInPeriod.get(String(parentProduct.id)) || 0)
        : 0;
      const coverCashUsed = p.is_cover && parentProduct
        ? (soldCashInPeriod.get(String(parentProduct.id)) || 0)
        : 0;

      const soldOfficial = directOfficialSold + coverOfficialUsed;
      const soldCash = directCashSold + coverCashUsed;
      const soldTotal = soldOfficial + soldCash;
      const revOfficial = revOfficialInPeriod.get(pIdStr) || 0;
      const revCash = revCashInPeriod.get(pIdStr) || 0;

      const produced = isCompanyAdminAudit ? producedGross : producedNet;
      const sold = isCompanyAdminAudit
        ? soldTotal
        : ((isOfficial || (isMerged && adminAuditViewMode === 'official')) ? soldOfficial : soldCash);
      const moneyEarned = isCompanyAdminAudit
        ? (revOfficial + revCash)
        : ((isOfficial || (isMerged && adminAuditViewMode === 'official')) ? revOfficial : revCash);

      const available = Number(p.official_stock !== undefined ? p.official_stock : p.stockQuantity) || 0;
      const netMovement = produced - sold;
      const opening = available - netMovement;
      const minStock = Number(p.reorderPoint) || 100;

      const status: 'NORMAL' | 'LOW STOCK' | 'OUT OF STOCK' =
        available <= 0
          ? (available === 0 ? 'OUT OF STOCK' : 'LOW STOCK')
          : (available <= minStock ? 'LOW STOCK' : 'NORMAL');

      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        isCover: Boolean(p.is_cover),
        parentSku: parentProduct?.sku || '',
        parentName: parentProduct?.name || '',
        category: p.category || 'General',
        location: p.location || 'Factory Store Bay A',
        opening,
        produced,
        soldCash,
        soldOfficial,
        sold,
        netMovement,
        available,
        moneyEarned,
        minStock,
        status
      };
    });
  }, [products, productionBatches, sales, startDate, endDate, isVatUser, isNonVatUser, isOfficial, isCash, isMerged, isCompanyAdminAudit, adminAuditViewMode]);

  const filteredStockRows = useMemo(() => {
    return stockReportRows.filter(row => {
      if (hideZeroMoneyEarned && (row.sold <= 0 || (row.moneyEarned <= 0 && !row.isCover))) return false;
      const matchCat = stockCategoryFilter === 'ALL' || row.category === stockCategoryFilter;
      const q = stockSearchQuery.trim().toLowerCase();
      const matchSearch = !q ||
        row.name.toLowerCase().includes(q) ||
        row.sku.toLowerCase().includes(q) ||
        row.parentName.toLowerCase().includes(q) ||
        row.parentSku.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [stockReportRows, stockCategoryFilter, stockSearchQuery, hideZeroMoneyEarned]);

  const stockCategories = useMemo(() => {
    return Array.from(new Set(products.map(p => p.category || 'General')));
  }, [products]);

  const totalStockOpening = filteredStockRows.reduce((sum, r) => sum + r.opening, 0);
  const totalStockProduced = filteredStockRows.reduce((sum, r) => sum + r.produced, 0);
  const totalStockSoldCash = filteredStockRows.reduce((sum, r) => sum + r.soldCash, 0);
  const totalStockSoldOfficial = filteredStockRows.reduce((sum, r) => sum + r.soldOfficial, 0);
  const totalStockSold = filteredStockRows.reduce((sum, r) => sum + r.sold, 0);
  const totalStockAvailable = filteredStockRows.reduce((sum, r) => sum + r.available, 0);
  const totalStockMoneyEarned = filteredStockRows.reduce((sum, r) => sum + r.moneyEarned, 0);
  const totalStockNetDelta = totalStockProduced - totalStockSold;

  // ========================================================
  // EXPORT CSV HANDLER
  // ========================================================
  const handleExportCSV = () => {
    if (activeReportSection === 'general') {
      const headers = ['Date', 'Invoices Issued', 'Gross Invoiced (NGN)', 'Spot Paid (NGN)', 'Debt Collected (NGN)', 'Operating Expenses (NGN)', 'Production (KG)', 'Net Daily Cashflow (NGN)'];
      const rows = generalReportData.dailyBreakdown.map(r => [
        r.date,
        r.salesCount,
        r.grossSales.toFixed(2),
        r.spotCollected.toFixed(2),
        r.debtCollected.toFixed(2),
        r.expenses.toFixed(2),
        r.productionKg.toFixed(2),
        (r.spotCollected + r.debtCollected - r.expenses).toFixed(2)
      ]);
      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `Nina_Plast_General_Report_${startDate}_to_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (activeReportSection === 'stock') {
      const headers = isCompanyAdminAudit
        ? ['SKU Code', 'Item Description', 'Product Type', 'Parent Product', 'Category', 'Location', `Opening Stock (${startDate})`, 'Produced in Period', 'Sold (Cash)', 'Sold (Official)', 'Total Sold', `Remaining Stock (${endDate})`, 'Money Earned (NGN)', 'Stock Status']
        : ['SKU Code', 'Item Description', 'Product Type', 'Parent Product', 'Category', 'Location', `Opening Stock (${startDate})`, `Remaining Stock (${endDate})`, 'Produced in Period', 'Sold / Used in Period', 'Money Earned (NGN)', 'Stock Status'];

      const rows = filteredStockRows.map(r => isCompanyAdminAudit
        ? [
            r.sku,
            `"${r.name.replace(/"/g, '""')}"`,
            r.isCover ? 'Cover' : 'Product',
            r.parentSku ? `"${`${r.parentSku} — ${r.parentName}`.replace(/"/g, '""')}"` : '',
            r.category,
            r.location,
            r.opening,
            r.produced,
            r.soldCash,
            r.soldOfficial,
            r.sold,
            r.available,
            r.moneyEarned.toFixed(2),
            r.status
          ]
        : [
            r.sku,
            `"${r.name.replace(/"/g, '""')}"`,
            r.isCover ? 'Cover' : 'Product',
            r.parentSku ? `"${`${r.parentSku} — ${r.parentName}`.replace(/"/g, '""')}"` : '',
            r.category,
            r.location,
            r.opening,
            r.available,
            r.produced,
            r.sold,
            r.moneyEarned.toFixed(2),
            r.status
          ]
      );
      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `Nina_Plast_Stock_Report_${startDate}_to_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const headers = ['Date', 'Reference No', 'Client/Department', 'Category', 'Status', 'Net Amount', 'Gross Total'];
      const rows = filteredReports.map(r => [
        r.date, r.referenceNo, r.clientDepartment, r.category, r.status, r.netAmount, r.grossTotal
      ]);
      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `Nina_Plast_Financial_Report_${startDate}_to_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end pb-2 border-b border-[#c5c6cd] gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-[#091426]">Audits, Financial & General Reports</h2>
          </div>
          <p className="text-xs text-[#45474c] mt-0.5">
            Consolidated factory performance, audited financial statements, and period-based stock movement ledgers
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            onClick={handleExportCSV}
            className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-bold rounded flex items-center gap-1.5 hover:bg-emerald-800 transition-colors uppercase tracking-wider cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            EXPORT EXCEL (CSV)
          </button>

          {isMerged && activeReportSection === 'stock' ? (
            <>
              <button
                type="button"
                onClick={() => handlePrintStockMode('company')}
                className="px-3 py-1.5 bg-[#091426] text-white text-xs font-bold rounded flex items-center gap-1.5 hover:bg-[#122442] transition-colors uppercase tracking-wider cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                PRINT COMPANY VIEW
              </button>
              <button
                type="button"
                onClick={() => handlePrintStockMode('official')}
                className="px-3 py-1.5 bg-slate-700 text-white text-xs font-bold rounded flex items-center gap-1.5 hover:bg-slate-800 transition-colors uppercase tracking-wider cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                PRINT OFFICIAL VIEW
              </button>
            </>
          ) : (
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 bg-[#091426] text-white text-xs font-bold rounded flex items-center gap-1.5 hover:bg-[#122442] transition-colors uppercase tracking-wider cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              PRINT REPORT
            </button>
          )}
        </div>
      </div>

      {/* Primary Section Switcher Tabs */}
      <div className="flex border-b border-[#c5c6cd] gap-6 text-xs font-bold uppercase tracking-wider no-print">
        <button
          type="button"
          onClick={() => setActiveReportSection('general')}
          className={`pb-2.5 transition-colors cursor-pointer flex items-center gap-2 ${
            activeReportSection === 'general'
              ? 'border-b-2 border-[#091426] text-[#091426]'
              : 'text-slate-400 hover:text-slate-700'
          }`}
        >
          <StatsReport className="w-4 h-4 text-emerald-700" />
          <span>General Business Report</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveReportSection('financial')}
          className={`pb-2.5 transition-colors cursor-pointer flex items-center gap-2 ${
            activeReportSection === 'financial'
              ? 'border-b-2 border-[#091426] text-[#091426]'
              : 'text-slate-400 hover:text-slate-700'
          }`}
        >
          <Page className="w-4 h-4 text-sky-700" />
          <span>Operations & Financial Statement</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveReportSection('stock');
            applyPreset('TODAY');
          }}
          className={`pb-2.5 transition-colors cursor-pointer flex items-center gap-2 ${
            activeReportSection === 'stock'
              ? 'border-b-2 border-[#091426] text-[#091426]'
              : 'text-slate-400 hover:text-slate-700'
          }`}
        >
          <Box className="w-4 h-4 text-amber-700" />
          <span>Stock Audit & Inventory Movement</span>
        </button>
      </div>

      {/* Universal Date View & Range Filter Bar (Works for General, Financial, and Stock Movement) */}
      <div className="bg-white border border-[#c5c6cd] p-3 flex flex-wrap justify-between items-center gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-[#45474c]" />
          <span className="text-xs font-bold text-[#091426]">Date View:</span>
          {(activeReportSection === 'stock'
            ? [
                { id: 'TODAY', label: 'Daily (Today)' },
                { id: 'THIS_WEEK', label: 'Weekly' },
                { id: 'CUSTOM', label: 'Range' },
              ]
            : [
                { id: 'TODAY', label: 'Daily (Today)' },
                { id: 'YESTERDAY', label: 'Yesterday' },
                { id: 'THIS_WEEK', label: 'Weekly' },
                { id: 'THIS_MONTH', label: 'Monthly' },
                { id: 'THIS_YEAR', label: 'Yearly' },
              ]
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id as DatePreset)}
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

        {/* Custom Range: from --/--/-- to --/--/-- in each page */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-700 text-[11px]">Custom Range:</span>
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

        {/* Section-Specific Secondary Filters */}
        {activeReportSection === 'financial' && (
          <div className="w-full pt-2 border-t border-slate-200 flex items-center justify-end gap-3 text-xs text-[#45474c]">
            <div className="flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" />
              Filter Type:
            </div>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="border border-[#c5c6cd] px-2 py-1 text-xs rounded bg-white text-[#0d1c2d]"
            >
              {isSalesManager ? (
                <option value="ALL">Sales Ledger Only</option>
              ) : (
                <>
                  <option value="ALL">All Ledger Entries</option>
                  <option value="Sales">Sales Only</option>
                  <option value="Expense">Expenses Only</option>
                  <option value="Production">Production Logs</option>
                </>
              )}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-[#c5c6cd] px-2 py-1 text-xs rounded bg-white text-[#0d1c2d]"
            >
              <option value="ALL">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Processing">Processing</option>
              <option value="Archived">Archived</option>
              <option value="Overdue">Overdue</option>
            </select>
          </div>
        )}

        {activeReportSection === 'stock' && (
          <div className="w-full pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              {isMerged && (
                <div className="inline-flex rounded border border-[#c5c6cd] bg-slate-50 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAdminAuditViewMode('company')}
                    className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                      adminAuditViewMode === 'company' ? 'bg-[#091426] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Company View (Admin)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminAuditViewMode('official')}
                    className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                      adminAuditViewMode === 'official' ? 'bg-[#091426] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Official Stock View
                  </button>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideZeroMoneyEarned}
                  onChange={(e) => setHideZeroMoneyEarned(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#091426] focus:ring-0 cursor-pointer"
                />
                <span>Only show sold products and covers used</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 border border-[#c5c6cd] rounded px-2.5 py-1 bg-white">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search SKU or item..."
                  value={stockSearchQuery}
                  onChange={(e) => setStockSearchQuery(e.target.value)}
                  className="text-xs bg-transparent focus:outline-none w-36 sm:w-48 text-[#091426]"
                />
              </div>

              <select
                value={stockCategoryFilter}
                onChange={(e) => setStockCategoryFilter(e.target.value)}
                className="border border-[#c5c6cd] px-2 py-1 text-xs rounded bg-white text-[#0d1c2d]"
              >
                <option value="ALL">All Categories</option>
                {stockCategories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* SECTION 1: GENERAL BUSINESS REPORT                       */}
      {/* ======================================================== */}
      {activeReportSection === 'general' && (
        <div className="space-y-4">
          {/* Executive Scorecard Bento Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-[#c5c6cd] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                  Gross Invoiced Sales
                </span>
                <span className="text-[10px] font-mono-data text-slate-500 font-semibold">
                  {generalReportData.salesCount} Invoices
                </span>
              </div>
              <span className="font-mono-data text-2xl font-black text-[#091426] mt-1 block">
                ₦{generalReportData.totalGrossSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
              <div className="text-[11px] text-slate-500 mt-1 flex justify-between font-mono-data">
                <span>Spot: ₦{generalReportData.totalSpotPaid.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
                <span className="text-amber-800">Credit: ₦{generalReportData.totalCreditSales.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
              </div>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                  Total Cash / Bank Inflow
                </span>
                <Coins className="w-3.5 h-3.5 text-emerald-700" />
              </div>
              <span className="font-mono-data text-2xl font-black text-emerald-800 mt-1 block">
                ₦{generalReportData.totalCashInflow.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
              <div className="text-[11px] text-slate-500 mt-1 flex justify-between font-mono-data">
                <span>Recoveries: +₦{generalReportData.totalDebtRecovered.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
                <span className="text-emerald-700 font-semibold">{generalReportData.paymentsCount} Receipts</span>
              </div>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                  Factory Output (Runs)
                </span>
                <Building className="w-3.5 h-3.5 text-sky-700" />
              </div>
              <span className="font-mono-data text-2xl font-black text-sky-900 mt-1 block">
                +{generalReportData.totalKgProduced.toLocaleString()} <span className="text-xs font-normal text-slate-500">pcs</span>
              </span>
              <div className="text-[11px] text-slate-500 mt-1 font-mono-data">
                {generalReportData.totalBatchesCount} Production Batches Completed
              </div>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                  Operating Expenses
                </span>
                <span className="text-[10px] font-mono-data text-rose-800 font-semibold">
                  {generalReportData.expensesCount} Records
                </span>
              </div>
              <span className="font-mono-data text-2xl font-black text-rose-800 mt-1 block">
                ₦{generalReportData.totalOperatingExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
              <div className="text-[11px] text-slate-500 mt-1 font-mono-data">
                Operational & Maintenance Costs
              </div>
            </div>

            <div className="bg-[#091426] border border-[#c5c6cd] p-4 text-white">
              <span className="text-[10px] font-bold text-[#00a472] uppercase tracking-wider block">
                Net Operating Balance
              </span>
              <span className={`font-mono-data text-2xl font-black mt-1 block ${generalReportData.netOperatingSurplus >= 0 ? 'text-[#4edea3]' : 'text-rose-400'}`}>
                ₦{generalReportData.netOperatingSurplus.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
              <div className="text-[11px] text-slate-300 mt-1 font-mono-data">
                Sales - Operating Costs - VAT
              </div>
            </div>
          </div>

          {/* Detailed Dual-Column Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Column: Channels & Expenses Breakdown */}
            <div className="lg:col-span-6 space-y-4">
              {/* Sales Channel & VAT Distribution */}
              <div className="bg-white border border-[#c5c6cd] rounded p-4">
                <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider mb-3 pb-2 border-b border-slate-200">
                  Sales Channels & VAT Analysis ({startDate} to {endDate})
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="flex justify-between items-center p-2.5 bg-sky-50 rounded border border-sky-100">
                    <div>
                      <span className="font-bold text-sky-950 block">Bank Transfer (7.5% VAT Channel)</span>
                      <span className="text-[11px] text-slate-600 font-mono-data">
                        {generalReportData.vatBankSalesCount} Invoices • ₦{generalReportData.totalVatSales.toLocaleString('en-US', { minimumFractionDigits: 2 })} VAT
                      </span>
                    </div>
                    <span className="font-mono-data font-bold text-sm text-sky-900">
                      ₦{generalReportData.vatBankGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="flex justify-between items-center p-2.5 bg-emerald-50 rounded border border-emerald-100">
                    <div>
                      <span className="font-bold text-emerald-950 block">Cash Dispatch (Non-VAT Channel)</span>
                      <span className="text-[11px] text-slate-600 font-mono-data">
                        {generalReportData.nonVatCashSalesCount} Invoices • Non-VAT Cash Orders
                      </span>
                    </div>
                    <span className="font-mono-data font-bold text-sm text-emerald-900">
                      ₦{generalReportData.nonVatCashGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="flex justify-between items-center p-2.5 bg-slate-50 rounded border border-slate-200">
                    <div>
                      <span className="font-bold text-slate-800 block">Total Combined Invoiced Turnover</span>
                      <span className="text-[11px] text-slate-500 font-mono-data">Consolidated Factory Turnover</span>
                    </div>
                    <span className="font-mono-data font-black text-sm text-slate-900">
                      ₦{generalReportData.totalGrossSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>

              {/* Operating Expenses Categorization */}
              <div className="bg-white border border-[#c5c6cd] rounded p-4">
                <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-200">
                  <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                    Operating Expenses by Category
                  </h3>
                  <span className="text-xs font-mono-data font-bold text-rose-800">
                    Total: ₦{generalReportData.totalOperatingExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                {generalReportData.expenseCategoryBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No expenses recorded for this timeframe.</p>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2">Category</th>
                        <th className="p-2 text-right">Amount (₦)</th>
                        <th className="p-2 text-right w-16">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-data">
                      {generalReportData.expenseCategoryBreakdown.map(cat => (
                        <tr key={cat.category} className="hover:bg-slate-50">
                          <td className="p-2 font-sans font-medium text-slate-800">{cat.category}</td>
                          <td className="p-2 text-right font-bold text-slate-900">
                            ₦{cat.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-2 text-right text-slate-500 text-[11px]">
                            {cat.percentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Right Column: Top Best-Selling Products */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white border border-[#c5c6cd] rounded p-4">
                <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider mb-3 pb-2 border-b border-slate-200">
                  Top Performing Products in Period
                </h3>
                {generalReportData.topProductsSold.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-6 text-center">No product sales transactions recorded in this period.</p>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2 w-8 text-center">#</th>
                        <th className="p-2">SKU</th>
                        <th className="p-2">Product Description</th>
                        <th className="p-2 text-right">Units Sold</th>
                        <th className="p-2 text-right">Turnover</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-data">
                      {generalReportData.topProductsSold.map((prod, idx) => (
                        <tr key={prod.sku} className="hover:bg-slate-50">
                          <td className="p-2 text-center text-slate-400 text-[11px]">{idx + 1}</td>
                          <td className="p-2 font-bold text-sky-900">{prod.sku}</td>
                          <td className="p-2 font-sans font-semibold text-slate-800">{prod.name}</td>
                          <td className="p-2 text-right font-black text-emerald-800">
                            {prod.qty.toLocaleString()} <span className="text-[10px] text-slate-500 font-normal font-sans">pcs</span>
                          </td>
                          <td className="p-2 text-right font-bold text-slate-900">
                            ₦{prod.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Production & Manufacturing Snapshot */}
              <div className="bg-white border border-[#c5c6cd] rounded p-4">
                <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider mb-3 pb-2 border-b border-slate-200">
                  Factory Manufacturing Highlights
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Units Produced</span>
                    <span className="font-mono-data font-black text-lg text-slate-900 mt-1 block">
                      +{generalReportData.totalKgProduced.toLocaleString()} pcs
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Production Runs</span>
                    <span className="font-mono-data font-black text-lg text-sky-900 mt-1 block">
                      {generalReportData.totalBatchesCount} Batches
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Master Chronological Performance Ledger Table */}
          <div className="bg-white border border-[#c5c6cd] overflow-hidden shadow-xs print-container">
            <div className="p-3 bg-[#eef4ff] border-b border-[#c5c6cd] flex justify-between items-center">
              <div>
                <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                  Daily Chronological Audit Ledger ({datePreset}: {startDate} to {endDate})
                </h3>
                <span className="text-[10px] text-slate-500 font-mono-data">
                  Operational activity aggregated day-by-day across sales, debt collection, factory output, and disbursements
                </span>
              </div>
              <span className="text-[11px] font-mono-data font-bold text-slate-700">
                {generalReportData.dailyBreakdown.length} Active Days
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3 text-center">Invoices</th>
                    <th className="p-3 text-right">Gross Invoiced (₦)</th>
                    <th className="p-3 text-right">Spot Paid (₦)</th>
                    <th className="p-3 text-right text-emerald-800">Debt Recovered (₦)</th>
                    <th className="p-3 text-right text-rose-800">Expenses (₦)</th>
                    <th className="p-3 text-right text-sky-800">Production (Qty)</th>
                    <th className="p-3 text-right font-black text-slate-900">Net Cash Inflow (₦)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c5c6cd]/40 font-mono-data text-xs">
                  {generalReportData.dailyBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 font-sans italic">
                        No financial or manufacturing operations recorded within {startDate} to {endDate}.
                      </td>
                    </tr>
                  ) : (
                    generalReportData.dailyBreakdown.map((row) => {
                      const netDailyInflow = row.spotCollected + row.debtCollected - row.expenses;
                      return (
                        <tr key={row.date} className="hover:bg-[#eef4ff]/30 transition-colors">
                          <td className="p-3 font-bold text-[#091426]">{row.date}</td>
                          <td className="p-3 text-center text-slate-600">{row.salesCount}</td>
                          <td className="p-3 text-right font-bold text-slate-800">
                            ₦{row.grossSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right text-slate-700">
                            ₦{row.spotCollected.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right font-bold text-emerald-800">
                            ₦{row.debtCollected.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right font-bold text-rose-700">
                            ₦{row.expenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right text-sky-800 font-bold">
                            {row.productionKg > 0 ? `+${row.productionKg.toLocaleString()} pcs` : '—'}
                          </td>
                          <td className="p-3 text-right font-black text-sm bg-slate-50">
                            <span className={netDailyInflow >= 0 ? 'text-emerald-800' : 'text-rose-700'}>
                              ₦{netDailyInflow.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-[#eef4ff] font-bold text-[#091426] border-t-2 border-[#c5c6cd]">
                  <tr>
                    <td className="p-3 uppercase">Total for Period:</td>
                    <td className="p-3 text-center">{generalReportData.salesCount}</td>
                    <td className="p-3 text-right font-mono-data text-sm">
                      ₦{generalReportData.totalGrossSales.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono-data">
                      ₦{generalReportData.totalSpotPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono-data text-emerald-800">
                      ₦{generalReportData.totalDebtRecovered.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono-data text-rose-800">
                      ₦{generalReportData.totalOperatingExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono-data text-sky-800">
                      +{generalReportData.totalKgProduced.toLocaleString()} pcs
                    </td>
                    <td className="p-3 text-right font-mono-data text-sm font-black text-emerald-900 bg-emerald-50">
                      ₦{(generalReportData.totalCashInflow - generalReportData.totalOperatingExpenses).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Warehouse / Management Signatures (Visible on Print) */}
            <div className="hidden print:grid grid-cols-3 gap-6 text-center text-xs font-sans mt-8 pt-6 border-t border-slate-300 p-4">
              <div className="space-y-6">
                <div className="border-b border-slate-400 pb-1 h-8"></div>
                <span className="font-bold text-slate-900 block text-[11px] uppercase">Managing Director</span>
              </div>
              <div className="space-y-6">
                <div className="border-b border-slate-400 pb-1 h-8"></div>
                <span className="font-bold text-slate-900 block text-[11px] uppercase">Finance Officer / Controller</span>
              </div>
              <div className="space-y-6">
                <div className="border-b border-slate-400 pb-1 h-8"></div>
                <span className="font-bold text-slate-900 block text-[11px] uppercase">Factory General Manager</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 2: OPERATIONS & FINANCIAL STATEMENT             */}
      {/* ======================================================== */}
      {activeReportSection === 'financial' && (
        <div className="space-y-4">
          {/* Financial Summary Bento Cards */}
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${isSalesManager ? 'lg:grid-cols-2' : 'lg:grid-cols-5'} gap-3`}>
            <div className="bg-white border border-[#c5c6cd] p-4">
              <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                {isVatUser ? 'Bank & VAT Sales Revenue' : (isNonVatUser ? 'Cash Sales Revenue' : 'Gross Sales Revenue')}
              </span>
              <span className="font-mono-data text-2xl font-extrabold text-[#091426] mt-1 block">
                ₦{totalSalesGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4">
              <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                Total Debt Recoveries Collected
              </span>
              <span className="font-mono-data text-2xl font-extrabold text-emerald-800 mt-1 block">
                ₦{totalDebtPayments.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>

            {!isSalesManager && (
              <div className="bg-white border border-[#c5c6cd] p-4">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">Total Operating Expenses</span>
                <span className="font-mono-data text-2xl font-extrabold text-[#ba1a1a] mt-1 block">
                  ₦{totalExp.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}

            {!isNonVatUser && (
              <div className="bg-white border border-[#c5c6cd] p-4">
                <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">VAT Collected (7.5%)</span>
                <span className="font-mono-data text-2xl font-extrabold text-sky-800 mt-1 block">
                  ₦{totalVat.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}

            {!isSalesManager && (
              <div className="bg-[#091426] border border-[#c5c6cd] p-4 text-white">
                <span className="text-[10px] font-bold text-[#00a472] uppercase tracking-wider block">Net Operating Profit</span>
                <span className="font-mono-data text-2xl font-extrabold text-[#4edea3] mt-1 block">
                  ₦{netOperatingProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          {/* Master Reports Ledger Table */}
          <div className="bg-white border border-[#c5c6cd] overflow-hidden shadow-xs print-container">
            <div className="p-3 bg-[#eef4ff] border-b border-[#c5c6cd] flex justify-between items-center">
              <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                Statement of Operations ({datePreset}: {startDate} to {endDate})
              </h3>
              <span className="text-[11px] font-mono-data text-[#45474c]">{filteredReports.length} Records Found</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Reference No</th>
                    <th className="p-3">Client / Department</th>
                    <th className="p-3">Category</th>
                    <th className="p-3 text-center no-print">Status</th>
                    <th className="p-3 text-right">Net Amount</th>
                    <th className="p-3 text-right">Gross Total</th>
                    <th className="p-3 text-center no-print">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c5c6cd]/40">
                  {filteredReports.map((item) => (
                    <tr key={item.id} className="hover:bg-[#eef4ff]/40 transition-colors">
                      <td className="p-3 font-mono-data text-[#45474c]">{item.date}</td>
                      <td className="p-3 font-mono-data font-bold text-[#091426]">{item.referenceNo}</td>
                      <td className="p-3 font-semibold text-[#0d1c2d]">{item.clientDepartment}</td>
                      <td className="p-3 text-[#45474c]">{item.category}</td>
                      <td className="p-3 text-center no-print">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            item.status === 'Completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'Processing'
                              ? 'bg-amber-100 text-amber-800'
                              : item.status === 'Overdue'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="p-3 font-mono-data text-right text-[#45474c]">
                        ₦{item.netAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 font-mono-data text-right font-bold text-[#091426]">
                        ₦{item.grossTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-center no-print">
                        <button
                          onClick={() => {
                            requestAdminAuth({
                              title: 'Delete Audited Report Record',
                              description: `Record Ref #${item.referenceNo} (${item.clientDepartment || item.category})`,
                              warning: 'This action will delete the record and preserve it in the system audit trail.',
                              onConfirm: () => deleteReport(item.id)
                            });
                          }}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete Report Entry (Admin PIN Required)"
                        >
                          <Trash className="w-3.5 h-3.5 mx-auto" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#eef4ff] font-bold text-[#091426] border-t border-[#c5c6cd]">
                  <tr>
                    <td colSpan={4} className="hidden print:table-cell p-3 text-right uppercase">Ledger Total:</td>
                    <td colSpan={5} className="print:hidden p-3 text-right uppercase">Ledger Total:</td>
                    <td className="p-3 font-mono-data text-right">
                      ₦{filteredReports.reduce((acc, r) => acc + r.netAmount, 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 font-mono-data text-right text-base text-[#091426]">
                      ₦{filteredReports.reduce((acc, r) => acc + r.grossTotal, 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="no-print"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Audited Customer Debt Recovery Payments Table */}
          <div className="bg-white border border-[#c5c6cd] overflow-hidden shadow-xs print-container mt-6">
            <div className="p-3 bg-emerald-950 text-white border-b border-[#c5c6cd] flex justify-between items-center">
              <h3 className="font-bold text-xs uppercase tracking-wider text-emerald-200">
                Audited Customer Debt Recovery Payments Collected ({isVatUser ? 'Bank / Transfer' : (isNonVatUser ? 'Cash' : 'All Methods')})
              </h3>
              <span className="text-[11px] font-mono-data text-emerald-300">{userPayments.length} Payment Receipts</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 border-b border-[#c5c6cd] font-bold text-slate-700 uppercase">
                  <tr>
                    <th className="p-3">Date & Time</th>
                    <th className="p-3">Payment Receipt #</th>
                    <th className="p-3">Customer Name</th>
                    <th className="p-3 text-center">Payment Method</th>
                    <th className="p-3">Collector / Received By</th>
                    <th className="p-3 text-right">Amount Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c5c6cd]/40">
                  {userPayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-500 italic">
                        No payment collection vouchers recorded for this period.
                      </td>
                    </tr>
                  ) : (
                    userPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-emerald-50/50 transition-colors">
                        <td className="p-3 font-mono-data text-slate-600">
                          {pay.date} <span className="text-[10px] text-slate-400">({pay.time})</span>
                        </td>
                        <td className="p-3 font-mono-data font-bold text-slate-900">{pay.paymentNo}</td>
                        <td className="p-3 font-semibold text-slate-800">{pay.customerName}</td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              pay.paymentMethod === 'BANK'
                                ? 'bg-sky-100 text-sky-800 border border-sky-300'
                                : pay.paymentMethod === 'CASH'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-800 border border-amber-300'
                            }`}
                          >
                            {pay.paymentMethod === 'BANK' ? 'BANK TRANSFER' : pay.paymentMethod}
                          </span>
                        </td>
                        <td className="p-3 text-slate-700 font-medium">{pay.receivedBy || 'Sales Cashier'}</td>
                        <td className="p-3 font-mono-data text-right font-bold text-emerald-900 text-sm">
                          ₦{pay.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-100 font-bold text-slate-900 border-t border-[#c5c6cd]">
                  <tr>
                    <td colSpan={5} className="p-3 text-right uppercase">Total Payments Collected:</td>
                    <td className="p-3 font-mono-data text-right text-base text-emerald-900">
                      ₦{userPayments.reduce((acc, p) => acc + p.amount, 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 3: STOCK MOVEMENT & INVENTORY REPORT            */}
      {/* ======================================================== */}
      {activeReportSection === 'stock' && (
        <div className="space-y-4">
          {/* Stock KPI Cards Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-[#c5c6cd] p-4">
              <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                Remaining Warehouse Stock
              </span>
              <span className="font-mono-data text-2xl font-black text-slate-900 mt-1 block">
                {totalStockAvailable.toLocaleString()} <span className="text-xs font-normal text-slate-500">units</span>
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Physical closing inventory
              </span>
            </div>

            <div className="bg-white border border-[#c5c6cd] p-4">
              <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">
                Sold / Used in Period ({datePreset})
              </span>
              <span className="font-mono-data text-2xl font-black text-[#ba1a1a] mt-1 block">
                {totalStockSold.toLocaleString()} <span className="text-xs font-normal text-slate-500">pcs</span>
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                {startDate} to {endDate}
              </span>
            </div>

            <div className="bg-[#091426] border border-[#c5c6cd] p-4 text-white">
              <span className="text-[10px] font-bold text-sky-300 uppercase tracking-wider block">
                Money Earned from Sales
              </span>
              <span className="font-mono-data text-2xl font-black text-white mt-1 block">
                ₦{totalStockMoneyEarned.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[11px] text-sky-200/70 mt-0.5 block">
                Sales revenue generated in period
              </span>
            </div>
          </div>

          {/* Master Stock Audit & Movement Report Table */}
          <div className="bg-white border border-[#c5c6cd] overflow-hidden shadow-xs print-container">
            {/* Printable Brand Header */}
            <div className="hidden print:flex justify-between items-start border-b-2 border-[#091426] pb-3 mb-3 p-3">
              <div>
                <NinaBrandLogo variant="dark" className="h-8 w-auto object-contain mb-1" />
                <p className="text-[10px] text-slate-600 font-semibold">
                  No. 50, Kirimbo Challawa Industrial Estate, P.O. Box 4324, Kano - Nigeria
                </p>
                <p className="text-[10px] text-slate-600 font-mono-data">
                  Tax Code: 00989183-0001 • Factory Stock Audit & Sales Ledger
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block bg-[#091426] text-white text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider mb-0.5">
                  {isMerged ? (adminAuditViewMode === 'company' ? 'AUDITED STOCK REPORT (COMPANY VIEW)' : 'AUDITED STOCK REPORT (OFFICIAL VIEW)') : 'AUDITED STOCK REPORT'}
                </span>
                <p className="font-mono-data text-[10px] font-bold text-slate-900">
                  {startDate} to {endDate} ({datePreset})
                </p>
                {/* <p className="text-[9px] text-slate-500 font-mono-data">
                  Nina Plast Quality Control & Audit
                </p> */}
              </div>
            </div>

            <div className="p-3 bg-[#eef4ff] border-b border-[#c5c6cd] flex flex-wrap justify-between items-center gap-2">
              <div>
                <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                  Stock Audit & Item Sales Performance ({datePreset}: {startDate} to {endDate})
                </h3>
                <span className="text-[10px] text-slate-500 font-mono-data">
                  {isStrictSalesManager
                    ? 'Showing units sold, cover usage, and current warehouse stock for your channel'
                    : 'Showing units sold, cover usage, and current warehouse stock | Money Earned = sales revenue generated in timeframe'}
                </span>
              </div>
              <span className="text-[11px] font-mono-data font-bold text-[#45474c]">
                {filteredStockRows.length} {hideZeroMoneyEarned ? 'Sold Products & Used Covers' : 'Product SKUs'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs stock-audit-print-table">
                <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase text-[11px]">
                  <tr>
                    <th className="p-3 no-print">SKU Code</th>
                    <th className="p-3">Item Description</th>
                    <th className="p-3 text-right text-slate-700 audit-nowrap">Opening</th>
                    {isCompanyAdminAudit ? (
                      <>
                        <th className="p-3 text-right text-emerald-800 audit-nowrap">Produced</th>
                        <th className="p-3 text-right text-amber-800 no-print print:hidden">Sold (Cash)</th>
                        <th className="p-3 text-right text-sky-800 no-print print:hidden">Sold (Official)</th>
                        <th className="p-3 text-right text-rose-800 audit-nowrap">Total Sold</th>
                        <th className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-emerald-700">Remaining</th>
                      </>
                    ) : (
                      <>
                        <th className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-emerald-700">Remaining</th>
                        <th className="p-3 text-right text-emerald-800 audit-nowrap">Produced</th>
                        <th className="p-3 text-right text-rose-800 audit-nowrap">Sold / Used</th>
                      </>
                    )}
                    <th className="p-3 pl-8 audit-col-money audit-nowrap text-right font-black text-sky-900">
                      Money Earned
                    </th>
                    <th className="p-3 text-center no-print">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c5c6cd]/40 font-mono-data text-xs">
                  {filteredStockRows.length === 0 ? (
                    <tr>
                      <td colSpan={isCompanyAdminAudit ? 10 : 8} className="print:hidden p-8 text-center text-slate-400 font-sans italic">
                        {hideZeroMoneyEarned
                          ? 'No products or covers were sold/used in this period.'
                          : 'No product inventory matches the selected criteria.'}
                      </td>
                      <td colSpan={6} className="hidden print:table-cell p-8 text-center text-slate-400 font-sans italic">
                        {hideZeroMoneyEarned 
                          ? 'No products with sales revenue recorded in this period.' 
                          : 'No product inventory matches the selected criteria.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStockRows.map(row => (
                      <tr key={row.id} className="hover:bg-[#eef4ff]/30 transition-colors">
                        <td className="p-3 font-bold text-[#091426] no-print">{row.sku}</td>
                        <td className="p-3 font-sans">
                          <span className="font-semibold text-[#0d1c2d] block">{row.name}</span>
                        </td>
                        <td className="p-3 text-right font-semibold text-slate-700 audit-nowrap">
                          {row.opening < 0 ? (
                            <span className="text-rose-700">-{Math.abs(row.opening).toLocaleString()}</span>
                          ) : (
                            <span>{row.opening.toLocaleString()}</span>
                          )}
                        </td>
                        {isCompanyAdminAudit ? (
                          <>
                            <td className="p-3 text-right font-semibold text-emerald-800 audit-nowrap">
                              +{row.produced.toLocaleString()}
                            </td>
                            <td className="p-3 text-right font-semibold text-amber-800 no-print print:hidden">
                              {row.soldCash.toLocaleString()}
                            </td>
                            <td className="p-3 text-right font-semibold text-sky-900 no-print print:hidden">
                              {row.soldOfficial.toLocaleString()}
                            </td>
                            <td className="p-3 text-right font-bold text-[#ba1a1a] audit-nowrap">
                              {row.sold.toLocaleString()}
                            </td>
                            <td className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-sm bg-emerald-50/30">
                              {row.available < 0 ? (
                                <span className="text-rose-700">-{Math.abs(row.available).toLocaleString()}</span>
                              ) : (
                                <span className="text-emerald-700">{row.available.toLocaleString()}</span>
                              )}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-sm bg-emerald-50/30">
                              {row.available < 0 ? (
                                <span className="text-rose-700">-{Math.abs(row.available).toLocaleString()}</span>
                              ) : (
                                <span className="text-emerald-700">{row.available.toLocaleString()}</span>
                              )}
                            </td>
                            <td className="p-3 text-right font-semibold text-emerald-800 audit-nowrap">
                              +{row.produced.toLocaleString()}
                            </td>
                            <td className="p-3 text-right font-bold text-[#ba1a1a] audit-nowrap">
                              {row.sold.toLocaleString()}
                            </td>
                          </>
                        )}
                        <td className="p-3 pl-8 audit-col-money audit-nowrap text-right font-black text-sm text-[#091426] bg-emerald-50/40">
                          <span className="print:hidden">₦{row.moneyEarned.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          <span className="hidden print:inline">{row.moneyEarned.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                        </td>
                        <td className="p-3 text-center font-sans no-print">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              row.available < 0
                                ? 'bg-purple-100 text-purple-900 border border-purple-300'
                                : row.status === 'NORMAL'
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.status === 'LOW STOCK'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {row.available < 0 ? 'DEFICIT (-)' : row.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-[#eef4ff] font-bold text-[#091426] border-t-2 border-[#c5c6cd]">
                  <tr>
                    <td colSpan={1} className="hidden print:table-cell p-3 text-right font-sans uppercase">Total Stock Audit:</td>
                    <td colSpan={2} className="print:hidden p-3 text-right font-sans uppercase">Total Stock Audit:</td>
                    <td className="p-3 text-right font-black text-base text-slate-700 audit-nowrap">
                      {totalStockOpening.toLocaleString()}
                    </td>
                    {isCompanyAdminAudit ? (
                      <>
                        <td className="p-3 text-right font-black text-base text-emerald-900 audit-nowrap">
                          +{totalStockProduced.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-bold text-amber-900 no-print print:hidden">
                          {totalStockSoldCash.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-bold text-sky-900 no-print print:hidden">
                          {totalStockSoldOfficial.toLocaleString()}
                        </td>
                        <td className="p-3 text-right text-rose-800 audit-nowrap">
                          -{totalStockSold.toLocaleString()}
                        </td>
                        <td className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-base text-emerald-700">
                          {totalStockAvailable.toLocaleString()}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="p-3 pr-8 audit-col-remaining audit-nowrap text-right font-black text-base text-emerald-700">
                          {totalStockAvailable.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-black text-base text-emerald-900 audit-nowrap">
                          +{totalStockProduced.toLocaleString()}
                        </td>
                        <td className="p-3 text-right text-rose-800 audit-nowrap">
                          -{totalStockSold.toLocaleString()}
                        </td>
                      </>
                    )}
                    <td className="p-3 pl-8 audit-col-money audit-nowrap text-right font-black text-base text-emerald-900">
                      <span className="print:hidden">₦{totalStockMoneyEarned.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="hidden print:inline">{totalStockMoneyEarned.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                    </td>
                    <td className="no-print"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
