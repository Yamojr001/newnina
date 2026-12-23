import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { appliedSalePayment, customerCardSpotPaid, customerCardUnpaid, outstandingSaleBalance } from '../../utils/saleAccounting';
import { useERP } from '../../context/ERPContext';
import { apiClient } from '../../services/apiClient';
import { formatCustomerBalance } from '../../utils/customerBalance';
import { Transaction } from '../../types';
import { EditSaleModal } from './EditSaleModal';
import { ErrorBoundary } from '../Common/ErrorBoundary';
import { Cart, Trash, Printer, Plus, Search, UserPlus, Check, CheckCircle, Clock, ClockRotateRight, EditPencil, Lock, Key, Xmark, Bank, Coins, Network, NavArrowLeft, NavArrowRight, Refresh } from 'iconoir-react';

export const SalesPOSView: React.FC = () => {
  const { 
    currentUser,
    products, 
    cartItems, 
    addToCart, 
    updateCartItemPrice,
    updateCartItemQty,
    removeFromCart, 
    clearCart, 
    paymentMethod, 
    setPaymentMethod,
    paymentChannel,
    setPaymentChannel,
    settlementStatus,
    setSettlementStatus, 
    processCurrentSale,
    submitSale,
    submitAllSales,
    updateSale,
    verifyAdminEditPin,
    adminEditPinSettings,
    customers,
    addCustomer,
    addProduct,
    getCustomerDebtBalance,
    sales,
    openReceipt,
    deleteSale,
    requestAdminAuth,
    hasPermission,
    systemScope
  } = useERP();

  const canManageCustomerCard = hasPermission('view_customers') || hasPermission('view_debts') || ['admin', 'general_manager', 'finance_manager', 'sales_manager'].includes(currentUser.role);

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [unitPriceInput, setUnitPriceInput] = useState<number | string>('');
  const [saveAsCatalogPrice, setSaveAsCatalogPrice] = useState<boolean>(true);
  const [quantity, setQuantity] = useState<number | string>('');
  const [discountPercent, setDiscountPercent] = useState<number | string>(7);

  // Searchable Product Dropdown State
  const [productSearch, setProductSearch] = useState<string>('');
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState<boolean>(false);
  const [showAddProductModal, setShowAddProductModal] = useState<boolean>(false);

  // New Product Form State
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdName, setNewProdName] = useState('');
  const [newProdUnit, setNewProdUnit] = useState<string>('pcs');
  const [newProdPrice, setNewProdPrice] = useState<number>(3500);
  const [newProdCost, setNewProdCost] = useState<number>(2200);
  const [newProdStock, setNewProdStock] = useState<number>(1000);
  const [newProdReorder, setNewProdReorder] = useState<number>(200);
  const [newProdLocation, setNewProdLocation] = useState<string>('Finished Goods Bay A');
  
  // Customer selection & search
  const [selectedCustomerName, setSelectedCustomerName] = useState<string>('');
  const [isNullClient, setIsNullClient] = useState<boolean>(false);
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState<boolean>(false);
  const [vatNumber, setVatNumber] = useState<string>('');
  const [creditAmountPaid, setCreditAmountPaid] = useState<number>(0);
  const [isProcessingSale, setIsProcessingSale] = useState(false);

  // Sale Editing & Admin Authorization States
  const [editingSale, setEditingSale] = useState<Transaction | null>(null);
  const [showAuthPinModal, setShowAuthPinModal] = useState<boolean>(false);
  const [pendingSaleToEdit, setPendingSaleToEdit] = useState<Transaction | null>(null);
  const [authPinInput, setAuthPinInput] = useState<string>('');
  const [authPinError, setAuthPinError] = useState<string>('');

  // Filtered sales history for active scope: Admin sees all; Managers see strictly their Bank or Cash channel (both paid & debt)
  const filteredSalesHistory = useMemo(() => {
    return sales.filter(s => {
      if (systemScope === 'official') {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') return false;
        return chan === 'official' || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || s.vatMode === 'VAT' || s.isVat === true;
      }
      if (systemScope === 'cash') {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
        return (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT');
      }
      if (currentUser.role === 'admin' || currentUser.vatMode === 'ALL' || systemScope === 'merged') {
        return true; // Admin sees ALL sales transactions
      }
      if (currentUser.vatMode === 'VAT') {
        return s.paymentChannel === 'BANK' || s.paymentMethod === 'BANK' || s.vatMode === 'VAT' || s.isVat === true;
      }
      if (currentUser.vatMode === 'NON_VAT') {
        return (s.paymentChannel === 'CASH' || s.paymentMethod === 'CASH' || s.vatMode === 'NON_VAT') &&
               s.paymentChannel !== 'BANK' && s.paymentMethod !== 'BANK' && !s.isVat;
      }
      return true;
    });
  }, [sales, currentUser, systemScope]);

  // Server-side Paginated Invoice History State (shows ALL invoices in DB across pages — zero 100/1000 row cap)
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyPerPage, setHistoryPerPage] = useState<number>(50);
  const [historySearchInput, setHistorySearchInput] = useState<string>('');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyCustomerId, setHistoryCustomerId] = useState<string>('ALL');
  const [historyPaymentMethod, setHistoryPaymentMethod] = useState<string>('ALL');
  const [historySettlement, setHistorySettlement] = useState<string>('ALL');
  const [historyFromDate, setHistoryFromDate] = useState<string>('');
  const [historyToDate, setHistoryToDate] = useState<string>('');
  const [historyMergedChannel, setHistoryMergedChannel] = useState<'official' | 'cash'>('official');
  const [remoteHistoryRows, setRemoteHistoryRows] = useState<Transaction[] | null>(null);
  const [remoteHistoryMeta, setRemoteHistoryMeta] = useState<{ total: number; page: number; per_page: number; last_page: number } | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setHistorySearch(historySearchInput.trim());
      setHistoryPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [historySearchInput]);

  const fetchSalesHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const res = await apiClient.getPaginatedTransactions({
        page: historyPage,
        per_page: historyPerPage,
        search: historySearch || undefined,
        customer_id: historyCustomerId !== 'ALL' ? historyCustomerId : undefined,
        payment_method: historyPaymentMethod !== 'ALL' ? historyPaymentMethod : undefined,
        settlement_status: historySettlement !== 'ALL' ? historySettlement : undefined,
        from_date: historyFromDate || undefined,
        to_date: historyToDate || undefined,
        channel_filter: systemScope === 'merged' ? historyMergedChannel : undefined,
      });

      const localSubMap = new Map<string, Transaction['submissionStatus']>();
      for (const s of sales) {
        if (s.submissionStatus === 'SUBMITTED') {
          localSubMap.set(String(s.id), 'SUBMITTED');
          if (s.receiptNo) localSubMap.set(String(s.receiptNo), 'SUBMITTED');
          if (s.sourceId !== undefined) localSubMap.set(String(s.sourceId), 'SUBMITTED');
        }
      }

      const mapped: Transaction[] = (res.data || []).map((t: any) => {
        const rawRecNo = t.receipt_no ? String(t.receipt_no) : String(t.id);
        const cleanRecNo = /-\d{8}-/i.test(rawRecNo) ? String(t.id) : rawRecNo;
        const txChannel = String(t.channel || '').toLowerCase();
        const isOfficialTx =
          txChannel === 'official' ||
          (!txChannel && (t.payment_method === 'BANK' || t.payment_method === 'CHEQUE' || parseFloat(t.vat_amount) > 0));
        const payable = parseFloat(t.payable_amount) || 0;
        const paid = parseFloat(t.amount_paid) || 0;
        const changeDue = parseFloat(t.change_due) || 0;
        const basis: 'total' | 'unit_total' = t.card_billing_basis === 'unit_total' ? 'unit_total' : 'total';
        const debt = customerCardUnpaid(parseFloat(t.subtotal) || 0, payable, paid, changeDue, t.settlement_status, basis);

        const subStatus =
          localSubMap.get(String(t.id)) ||
          localSubMap.get(cleanRecNo) ||
          'UNSUBMITTED';

        return {
          id: cleanRecNo,
          sourceId: Number(t.id) || undefined,
          receiptNo: cleanRecNo,
          channel: (isOfficialTx ? 'official' : 'cash') as 'official' | 'cash',
          customerName: t.customer_name || 'Walk-in Customer',
          customerId: t.customer_id ? String(t.customer_id) : undefined,
          date: (t.date || '').substring(0, 10),
          time: t.time || '12:00:00',
          bankName: t.bank_name || undefined,
          bankRefNo: t.bank_ref_no || undefined,
          notes: t.notes || undefined,
          items: Array.isArray(t.items)
            ? t.items.map((i: any) => ({
                productId: String(i.product_id),
                sku: i.sku || 'ITEM',
                name: i.product_name || 'Product',
                unitPrice: parseFloat(i.unit_price) || 0,
                qty: parseFloat(i.quantity) || 1,
                discountPercent: parseFloat(i.discount_percent) || 0,
                vatRate: parseFloat(i.vat_rate) || 0,
                total: parseFloat(i.total_price) || 0,
                payable: parseFloat(i.payable_price) || 0,
              }))
            : [],
          subtotal: parseFloat(t.subtotal) || 0,
          vatTotal: parseFloat(t.vat_amount) || 0,
          discountTotal: parseFloat(t.discount_amount) || 0,
          grandTotal: payable,
          cardBillingBasis: basis,
          amountPaid: paid,
          debtAmount: debt,
          changeDue,
          paymentMethod: (t.payment_method || (isOfficialTx ? 'BANK' : 'CASH')) as Transaction['paymentMethod'],
          paymentChannel: (isOfficialTx ? 'BANK' : 'CASH') as 'BANK' | 'CASH',
          settlementStatus:
            ['PARTIAL', 'PARTIALLY_PAID', 'UNPAID', 'DEBT'].includes(String(t.settlement_status || '').toUpperCase()) || debt > 0.004
              ? 'DEBT'
              : 'PAID',
          isVat: isOfficialTx,
          vatMode: isOfficialTx ? 'VAT' : 'NON_VAT',
          cashierName: t.cashier_name || 'System Admin',
          status:
            String(t.status || '').toUpperCase() === 'CANCELLED'
              ? 'Cancelled'
              : t.status === 'COMPLETED'
              ? 'Completed'
              : t.status || 'Completed',
          submissionStatus: subStatus,
        };
      });

      setRemoteHistoryRows(mapped);
      setRemoteHistoryMeta(res.meta);
    } catch (err) {
      console.warn('[SalesPOSView] Falling back to local sales history:', err);
      setRemoteHistoryRows(null);
      setRemoteHistoryMeta(null);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [historyPage, historyPerPage, historySearch, historyCustomerId, historyPaymentMethod, historySettlement, historyFromDate, historyToDate, systemScope, historyMergedChannel, sales]);

  useEffect(() => {
    fetchSalesHistory();
  }, [fetchSalesHistory]);

  // Local fallback pagination if server is unreachable
  const localFilteredHistory = useMemo(() => {
    return filteredSalesHistory.filter((s) => {
      if (systemScope === 'merged') {
        const ch = String(s.channel || '').toLowerCase();
        if (historyMergedChannel === 'official' && ch === 'cash') return false;
        if (historyMergedChannel === 'cash' && ch === 'official') return false;
      }
      if (historyFromDate && s.date < historyFromDate) return false;
      if (historyToDate && s.date > historyToDate) return false;
      if (historySearch) {
        const q = historySearch.toLowerCase();
        const hit =
          (s.receiptNo || '').toLowerCase().includes(q) ||
          (s.id || '').toLowerCase().includes(q) ||
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.cashierName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [filteredSalesHistory, systemScope, historyMergedChannel, historyFromDate, historyToDate, historySearch]);

  const displayedHistoryRows = useMemo(() => {
    if (remoteHistoryRows !== null) return remoteHistoryRows;
    const start = (historyPage - 1) * historyPerPage;
    return localFilteredHistory.slice(start, start + historyPerPage);
  }, [remoteHistoryRows, localFilteredHistory, historyPage, historyPerPage]);

  const effectiveHistoryMeta = useMemo(() => {
    if (remoteHistoryMeta !== null) return remoteHistoryMeta;
    const total = localFilteredHistory.length;
    const lastPage = Math.max(1, Math.ceil(total / historyPerPage));
    return {
      total,
      page: Math.min(historyPage, lastPage),
      per_page: historyPerPage,
      last_page: lastPage,
    };
  }, [remoteHistoryMeta, localFilteredHistory.length, historyPage, historyPerPage]);

  const unsubmittedSales = useMemo(() => {
    return displayedHistoryRows.filter(s => s.submissionStatus !== 'SUBMITTED' && s.status !== 'Cancelled' && !s.isDeleted);
  }, [displayedHistoryRows]);

  // Get current customer debt balance
  const currentCustomerObj = customers.find(c => c.name.toLowerCase() === selectedCustomerName.toLowerCase());
  const currentCustDebtBal = currentCustomerObj ? getCustomerDebtBalance(currentCustomerObj.id) : 0;

  // Add Customer Modal State
  const [showAddCustomerModal, setShowAddCustomerModal] = useState<boolean>(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustTin, setNewCustTin] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  const selectedProduct = products.find(prod => prod.id === selectedProductId);
  const isSelectedProductUnpriced = selectedProduct ? (selectedProduct.unitPrice === null || selectedProduct.unitPrice === 0) : false;

  // Update unitPriceInput when product selection changes
  useEffect(() => {
    if (selectedProductId) {
      const p = products.find(prod => prod.id === selectedProductId);
      if (p) {
        setUnitPriceInput(p.unitPrice !== null && p.unitPrice > 0 ? p.unitPrice : '');
        setSaveAsCatalogPrice(p.unitPrice === null || p.unitPrice === 0);
      }
    } else {
      setUnitPriceInput('');
      setSaveAsCatalogPrice(false);
    }
  }, [selectedProductId, products]);

  // Keyboard Shortcuts (HCI Best Practice for POS Terminals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        handleProcessSale();
      } else if (e.key === 'F4') {
        e.preventDefault();
        clearCart();
      } else if (e.key === 'Escape') {
        handleCloseAddCustomerModal();
        setShowAddProductModal(false);
        setIsProductDropdownOpen(false);
        setIsCustomerDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cartItems, selectedCustomerName, vatNumber, paymentMethod, creditAmountPaid]);

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim()) {
      alert('Product Name is required.');
      return;
    }

    const autoSku = newProdSku.trim() || `SKU-${Date.now().toString().slice(-6)}`;

    const created = addProduct({
      sku: autoSku,
      name: newProdName.trim(),
      category: 'General',
      unit: newProdUnit,
      unitPrice: Number(newProdPrice) || 0,
      costPerUnit: newProdCost,
      stockQuantity: newProdStock,
      reorderPoint: newProdReorder,
      location: newProdLocation.trim() || 'Warehouse A'
    });

    setSelectedProductId(created.id);
    setUnitPriceInput(created.unitPrice);

    // Reset Form
    setNewProdSku('');
    setNewProdName('');
    setNewProdUnit('pcs');
    setNewProdPrice(3500);
    setNewProdCost(2200);
    setNewProdStock(1000);
    setNewProdReorder(200);
    setNewProdLocation('Finished Goods Bay A');

    setShowAddProductModal(false);
    setIsProductDropdownOpen(false);
  };

  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.sku.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.category.toLowerCase().includes(productSearch.toLowerCase())
  );

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) {
      alert('Please select a product first.');
      return;
    }
    const numQty = typeof quantity === 'number' ? quantity : parseFloat(quantity as string);
    if (isNaN(numQty) || numQty <= 0) {
      alert('Please enter a valid quantity greater than 0.');
      return;
    }
    const numPrice = typeof unitPriceInput === 'number' ? unitPriceInput : (parseFloat(unitPriceInput as string) || 0);
    if (numPrice <= 0) {
      alert('Please enter a valid unit price greater than 0.');
      return;
    }
    const numDisc = typeof discountPercent === 'number' ? discountPercent : (parseFloat(discountPercent as string) || 0);

    addToCart(selectedProductId, numQty, numDisc, numPrice, saveAsCatalogPrice && isSelectedProductUnpriced);
    setQuantity('');
    setDiscountPercent(7);
  };

  const handleOpenAddCustomerModal = () => {
    setNewCustName('');
    setNewCustCompany('');
    setNewCustTin('');
    setNewCustPhone('');
    setNewCustEmail('');
    setNewCustAddress('');
    setShowAddCustomerModal(true);
    setIsCustomerDropdownOpen(false);
  };

  const handleCloseAddCustomerModal = () => {
    setNewCustName('');
    setNewCustCompany('');
    setNewCustTin('');
    setNewCustPhone('');
    setNewCustEmail('');
    setNewCustAddress('');
    setShowAddCustomerModal(false);
  };

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) {
      alert('Customer Name is required');
      return;
    }
    const created = addCustomer({
      name: newCustName.trim(),
      company: newCustCompany.trim() || undefined,
      tin: newCustTin.trim() || null,
      phone: newCustPhone.trim() || 'N/A',
      email: newCustEmail.trim() || undefined,
      address: newCustAddress.trim() || undefined,
    });
    setSelectedCustomerName(created.name);
    setNewCustName('');
    setNewCustCompany('');
    setNewCustTin('');
    setNewCustPhone('');
    setNewCustEmail('');
    setNewCustAddress('');
    setShowAddCustomerModal(false);
    setIsCustomerDropdownOpen(false);
  };

  const filteredCustomers = customers
    .filter(c => 
      c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.company && c.company.toLowerCase().includes(customerSearch.toLowerCase())) ||
      c.phone.includes(customerSearch)
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const handleProcessSale = async () => {
    if (isProcessingSale) return;
    if (cartItems.length === 0) {
      alert('Your cart is empty. Add items to sale before processing.');
      return;
    }

    // Guarantee channel purity
    if (effectiveChannel === 'BANK' && paymentMethod === 'CASH') {
      setPaymentMethod('BANK');
      setPaymentChannel('BANK');
    } else if (effectiveChannel === 'CASH' && paymentMethod === 'BANK') {
      setPaymentMethod('CASH');
      setPaymentChannel('CASH');
    }

    const isDebt = settlementStatus === 'DEBT' || paymentMethod === 'CREDIT';

    // Client name is compulsory unless NULL is selected
    if (!isNullClient && (!selectedCustomerName || selectedCustomerName.trim() === '')) {
      alert('Client Name is compulsory! Please select a customer or check "NULL (Walk-in)" for walk-in spot sales.');
      return;
    }

    if (isNullClient && isDebt) {
      alert('NULL (Walk-in) client payment must be on spot. Debt terms require selecting a registered customer account.');
      return;
    }

    const effectiveCustomerName = isNullClient ? 'NULL (Walk-in)' : selectedCustomerName;
    setIsProcessingSale(true);
    try {
      await processCurrentSale(effectiveCustomerName, vatNumber, isDebt ? creditAmountPaid : undefined);
      setSettlementStatus('DEBT');
      setCreditAmountPaid(0);
      setHistoryPage(1);
      fetchSalesHistory();
    } finally {
      setIsProcessingSale(false);
    }

    // Reset selection after checkout
    setSelectedCustomerName('');
    setIsNullClient(false);
  };

  const handleInitiateEdit = (sale: Transaction) => {
    // Open EditSaleModal directly — Admin saves immediately; non-admins enter Admin PIN inside the modal (verified server-side)
    setEditingSale(sale);
  };

  const handleVerifyPinAndOpenEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authPinInput.trim()) {
      setAuthPinError('Please enter the Admin Authorization PIN or Admin Password.');
      return;
    }
    const isValid = await verifyAdminEditPin(authPinInput.trim());
    if (isValid) {
      const saleToEdit = pendingSaleToEdit;
      setShowAuthPinModal(false);
      setPendingSaleToEdit(null);
      setAuthPinInput('');
      setAuthPinError('');
      if (saleToEdit) {
        setEditingSale(saleToEdit);
      }
    } else {
      setAuthPinError('Invalid PIN or Password. Please check the Admin PIN in Settings (default: NINA26) or enter your administrator password.');
    }
  };

  // Summary Calculations
  const rawSubtotal = cartItems.reduce((acc, i) => acc + i.total, 0);
  const totalDiscount = cartItems.reduce((acc, i) => acc + (i.total * (i.discountPercent / 100)), 0);
  const taxableSubtotal = rawSubtotal - totalDiscount;
  const effectiveChannel = systemScope === 'official' 
    ? 'BANK' 
    : systemScope === 'cash' 
    ? 'CASH' 
    : (currentUser.vatMode === 'VAT' ? 'BANK' : (currentUser.vatMode === 'NON_VAT' ? 'CASH' : paymentChannel));
  const isVatActive = effectiveChannel === 'BANK';
  const totalVat = isVatActive ? taxableSubtotal * 0.075 : 0;
  const grandTotal = taxableSubtotal + totalVat;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-2 border-b border-slate-200 gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">POS Sales Terminal</h2>
          <p className="text-xs text-slate-500">Counter sale processing, invoice generation, & instant receipting (Press F2 to Process)</p>
        </div>

        {/* Searchable Customer Dropdown with Balance Badge & NULL Checkbox */}
        <div className="relative flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600 font-semibold uppercase tracking-wider">Client:</span>

          {/* NULL (Walk-in) Checkbox Toggle */}
          <label className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer border transition-colors ${
            isNullClient
              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}>
            <input
              type="checkbox"
              checked={isNullClient}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsNullClient(checked);
                if (checked) {
                  setSelectedCustomerName('NULL (Walk-in)');
                  setSettlementStatus('PAID');
                  setCreditAmountPaid(rawSubtotal);
                  setIsCustomerDropdownOpen(false);
                } else {
                  setSelectedCustomerName('');
                }
              }}
              className="w-3.5 h-3.5 rounded text-slate-900 focus:ring-0"
            />
            <span>NULL (Walk-in)</span>
          </label>

          <div className="relative">
            <button
              type="button"
              disabled={isNullClient}
              onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
              className={`border rounded-md px-3 py-1.5 text-xs font-semibold flex items-center gap-2 min-w-[200px] justify-between shadow-2xs ${
                isNullClient
                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed italic'
                  : 'bg-white border-slate-300 text-slate-900 hover:border-slate-800'
              }`}
            >
              <span className="truncate">{isNullClient ? 'NULL (Walk-in Spot Sale)' : (selectedCustomerName || 'Select Customer *')}</span>
              <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            </button>

            {/* Dropdown Menu */}
            {isCustomerDropdownOpen && (
              <div className="absolute right-0 mt-1 w-80 bg-white border border-slate-200 rounded-md shadow-xl z-30 p-2 space-y-2">
                <div className="flex items-center gap-1.5 border border-slate-300 rounded px-2 py-1 bg-slate-50">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="Search existing customer..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full text-xs bg-transparent focus:outline-none"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {filteredCustomers.length === 0 ? (
                    <div className="p-3 text-center text-slate-400 italic">No customer matches search</div>
                  ) : (
                    filteredCustomers.map((cust) => {
                      const cBal = getCustomerDebtBalance(cust.id);
                      return (
                        <button
                          key={cust.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomerName(cust.name);
                            setIsCustomerDropdownOpen(false);
                            setCustomerSearch('');
                          }}
                          className={`w-full text-left p-2 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 ${
                            selectedCustomerName === cust.name ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          <div className="truncate">
                            <div className="font-semibold text-slate-900 truncate">{cust.name}</div>
                            {cust.company && <div className="text-[10px] text-slate-500 truncate">{cust.company}</div>}
                          </div>

                          {canManageCustomerCard && (
                            <div className="text-right flex-shrink-0">
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                cBal > 0
                                  ? 'text-rose-700 bg-rose-50 border-rose-200'
                                  : cBal < 0
                                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                    : 'text-slate-400 border-slate-200'
                              }`}>
                                {formatCustomerBalance(cBal)}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {canManageCustomerCard && (
                  <div className="pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={handleOpenAddCustomerModal}
                      className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-md flex items-center justify-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      + Add New Customer
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Selected Customer Balance Callout Pill (Restricted to Admin, General Manager, Finance) */}
          {canManageCustomerCard && (() => {
            const matched = customers.find(c => c.name.toLowerCase() === selectedCustomerName.toLowerCase());
            if (!matched) return null;
            const bal = getCustomerDebtBalance(matched.id);
            return (
              <div className="hidden md:flex items-center">
                <span className={`px-2.5 py-1 rounded text-xs font-mono font-bold border ${
                  bal > 0
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : bal < 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-500 border-slate-200'
                }`} title={bal > 0 ? 'Customer owes company debt' : bal < 0 ? 'Customer has an advance with the company' : 'Account is cleared'}>
                  Balance: {formatCustomerBalance(bal)} {bal > 0 ? '(Debt)' : bal < 0 ? '(Advance)' : '(Cleared)'}
                </span>
              </div>
            );
          })()}

          {canManageCustomerCard && (
            <button
              type="button"
              onClick={handleOpenAddCustomerModal}
              className="p-1.5 bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
              title="Register New Customer"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* POS Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Input Panel */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-5 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-[#091426] mb-3 flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <Plus className="w-4 h-4 text-sky-600" />
              Add Product Line
            </h2>

            <form onSubmit={handleAddItem} className="space-y-3">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono-data">
                    Product Item *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAddProductModal(true)}
                    className="text-[10px] font-bold text-sky-600 hover:underline"
                  >
                    + New Item
                  </button>
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsProductDropdownOpen(!isProductDropdownOpen)}
                    className="w-full border border-slate-300 p-2 text-xs text-[#0d1c2d] bg-white rounded-md flex items-center justify-between text-left hover:border-[#091426]"
                  >
                    {selectedProductId ? (
                      (() => {
                        const sel = products.find(p => p.id === selectedProductId);
                        return sel ? (
                          <div className="truncate">
                            <span className="font-bold text-[#091426]">{sel.name}</span>
                            <span className="text-[10px] text-slate-500 ml-1.5 font-mono-data">({sel.sku})</span>
                          </div>
                        ) : <span className="text-slate-400">Select a product...</span>;
                      })()
                    ) : (
                      <span className="text-slate-400">Search and select product...</span>
                    )}
                    <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 ml-1" />
                  </button>

                  {/* Dropdown Menu */}
                  {isProductDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-2xl z-30 p-2 space-y-2 max-h-72 flex flex-col">
                      <div className="flex items-center gap-1.5 border border-slate-300 rounded px-2.5 py-1.5 bg-slate-50">
                        <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                        <input
                          type="text"
                          autoFocus
                          placeholder="Search product name, SKU..."
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          className="w-full text-xs bg-transparent focus:outline-none text-[#091426]"
                        />
                      </div>

                      <div className="overflow-y-auto flex-1 divide-y divide-slate-100 text-xs">
                        {filteredProducts.length === 0 ? (
                          <div className="p-3 text-center text-slate-400 italic">No matching products</div>
                        ) : (
                          filteredProducts.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                const scopedPrice = effectiveChannel === 'BANK'
                                  ? (p.official_price && p.official_price > 0 ? p.official_price : p.unitPrice)
                                  : (p.cash_price && p.cash_price > 0 ? p.cash_price : p.unitPrice);
                                setSelectedProductId(p.id);
                                setUnitPriceInput(scopedPrice);
                                setIsProductDropdownOpen(false);
                                setProductSearch('');
                              }}
                              className={`w-full text-left p-2 hover:bg-sky-50 transition-colors flex items-center justify-between ${
                                selectedProductId === p.id ? 'bg-sky-50 font-bold text-[#091426]' : 'text-slate-700'
                              }`}
                            >
                              <div>
                                <div className="font-bold text-[#091426]">{p.name}</div>
                                <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5 font-mono-data">
                                  <span>{p.sku}</span>
                                  <span>•</span>
                                  <span>{p.category}</span>
                                </div>
                              </div>
                              <div className="text-right flex-shrink-0 font-mono-data">
                                <div className="text-[10px] font-bold text-slate-800">
                                  {p.unitPrice !== null && p.unitPrice > 0 ? (
                                    `₦${p.unitPrice.toLocaleString('en-NG')}`
                                  ) : (
                                    <span className="text-amber-700 bg-amber-50 px-1 py-0.5 rounded border border-amber-200">Unpriced</span>
                                  )}
                                </div>
                                <div className={`text-[9px] font-bold ${p.stockQuantity < 0 ? 'text-purple-700' : p.stockQuantity === 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                                  {p.stockQuantity < 0 
                                    ? `Deficit: -${Math.abs(p.stockQuantity)}` 
                                    : p.stockQuantity === 0 
                                    ? 'Stock: 0 (Deficit OK)' 
                                    : `Stock: ${p.stockQuantity}`}
                                </div>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Editable Unit Price Field */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono-data">
                    Unit Price (₦) *
                  </label>
                  {selectedProduct && (
                    selectedProduct.unitPrice === null || selectedProduct.unitPrice === 0 ? (
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-300">
                        Unpriced • Set Initial Price
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-mono-data">
                        Catalog: ₦{selectedProduct.unitPrice.toLocaleString()}
                      </span>
                    )
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={unitPriceInput ?? ''}
                  onChange={(e) => setUnitPriceInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-slate-400 p-2 text-xs font-mono-data font-bold text-slate-900 bg-amber-50/80 rounded-md focus:border-[#091426] focus:ring-1 focus:ring-[#091426] shadow-2xs"
                />

                {/* Price Save / Current Transaction indicator */}
                {selectedProduct && (
                  <div className="mt-1.5 text-[11px]">
                    {selectedProduct.unitPrice === null || selectedProduct.unitPrice === 0 ? (
                      <label className="flex items-center gap-1.5 cursor-pointer text-emerald-800 font-semibold bg-emerald-50/80 border border-emerald-200 p-1.5 rounded">
                        <input
                          type="checkbox"
                          checked={saveAsCatalogPrice}
                          onChange={(e) => setSaveAsCatalogPrice(e.target.checked)}
                          className="rounded text-emerald-700 focus:ring-0"
                        />
                        <span>Save as master catalog price for future sales</span>
                      </label>
                    ) : (
                      <p className="text-[10px] text-slate-500 italic bg-slate-50 p-1.5 rounded border border-slate-200">
                        Price edit applies to <strong>this transaction only</strong> (Catalog price remains ₦{selectedProduct.unitPrice.toLocaleString()}).
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1 uppercase tracking-wider font-mono-data">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="Enter Qty..."
                    className="w-full border border-slate-400 p-2 text-xs font-mono-data font-bold text-slate-900 bg-white placeholder-slate-400 rounded-md focus:border-[#091426] focus:ring-1 focus:ring-[#091426] shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1 uppercase tracking-wider font-mono-data">
                    Discount (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    placeholder="7%"
                    className="w-full border border-slate-400 p-2 text-xs font-mono-data font-bold text-slate-900 bg-white placeholder-slate-400 rounded-md focus:border-[#091426] focus:ring-1 focus:ring-[#091426] shadow-2xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-[#091426] text-white py-2.5 font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#122442] transition-colors rounded-md uppercase tracking-wider shadow-xs"
              >
                <Cart className="w-3.5 h-3.5" />
                Add Item Line
              </button>
            </form>
          </div>

          {/* Payment Dimensions Selector: Channel & Settlement */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            {systemScope === 'merged' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono-data">
                  <span className="flex items-center gap-1">
                    <Network className="w-3.5 h-3.5 text-indigo-600" />
                    <span>1. Transaction Channel</span>
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded font-mono-data font-bold bg-slate-900 text-white">
                    {effectiveChannel === 'BANK' ? 'Series INV' : 'Series CSH'}
                  </span>
                </div>
                <div className="grid grid-cols-2 border border-slate-300 rounded-md overflow-hidden text-xs font-bold shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentChannel('BANK');
                      setPaymentMethod('BANK');
                    }}
                    className={`py-2 px-3 transition-colors flex items-center justify-center gap-1.5 ${
                      paymentChannel === 'BANK' ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>Channel 1 (INV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentChannel('CASH');
                      setPaymentMethod('CASH');
                    }}
                    className={`py-2 px-3 transition-colors flex items-center justify-center gap-1.5 ${
                      paymentChannel === 'CASH' ? 'bg-amber-600 text-slate-950 font-bold' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>Channel 2 (CSH)</span>
                  </button>
                </div>
              </div>
            )}

                {/* Settlement Mode (Paid on Spot vs On Credit / Debt) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono-data">
                    <span>2. Settlement Mode</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono-data font-bold ${
                      settlementStatus === 'PAID' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' : 'bg-rose-100 text-rose-900 border border-rose-200'
                    }`}>
                      {settlementStatus === 'PAID' ? 'PAID ON SPOT' : 'ON CREDIT (DEBT)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 border border-slate-300 rounded-md overflow-hidden text-xs font-bold shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSettlementStatus('PAID');
                        setCreditAmountPaid(rawSubtotal);
                      }}
                      className={`py-2 px-3 transition-colors flex items-center justify-center gap-1.5 ${
                        settlementStatus === 'PAID' ? 'bg-emerald-700 text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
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
                          alert('NULL / Walk-in clients must pay on spot. Debt terms require selecting a registered customer.');
                          return;
                        }
                        setSettlementStatus('DEBT');
                        setCreditAmountPaid(0);
                      }}
                      className={`py-2 px-3 transition-colors flex items-center justify-center gap-1.5 ${
                        isNullClient
                          ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400'
                          : settlementStatus === 'DEBT' ? 'bg-rose-700 text-white' : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                      }`}
                      title={isNullClient ? 'NULL (Walk-in) client payment must be on spot.' : ''}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      ON CREDIT (DEBT)
                    </button>
                  </div>
                </div>

            {settlementStatus === 'DEBT' && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-md space-y-2 text-xs">
                <div className="flex items-center justify-between text-rose-800 font-bold">
                  <span>Customer Ledger Credit Entry</span>
                  {canManageCustomerCard && currentCustDebtBal !== 0 && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono-data font-bold border ${
                      currentCustDebtBal > 0 
                        ? 'bg-rose-200 text-rose-900 border-rose-300' 
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}>
                      Balance: {formatCustomerBalance(currentCustDebtBal)} {currentCustDebtBal > 0 ? '(Debt)' : '(Advance)'}
                    </span>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase font-mono-data">
                    Paid Now Deposit (₦):
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={rawSubtotal}
                    step="any"
                    value={creditAmountPaid}
                    onChange={(e) => setCreditAmountPaid(parseFloat(e.target.value) || 0)}
                    className="w-full mt-1 border border-rose-300 rounded p-1.5 font-mono-data font-bold text-xs bg-white text-[#091426]"
                  />
                  <div className="mt-1 text-[11px] font-bold text-rose-700 flex justify-between font-mono-data">
                    <span>Unpaid Debt Ledger Amount (Unit Total):</span>
                    <span>₦{Math.max(0, rawSubtotal - creditAmountPaid).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <p className="mt-1.5 text-[10px] text-rose-600 font-mono-data">
                    * Balance will be posted to customer's account debt ledger.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Sale Items Table & Summary */}
        <section className="lg:col-span-8 flex flex-col gap-3">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-[420px] shadow-xs">
            <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex justify-between items-center text-xs">
              <h2 className="font-bold text-[#091426] flex items-center gap-2">
                <span>Sale Checkout Invoice</span>
                <span className="font-mono-data text-slate-500 text-[11px]">(Client: {selectedCustomerName})</span>
              </h2>
              <span className="font-mono-data text-[11px] text-slate-500">
                Shortcut: [F2] Process Sale | [F4] Clear
              </span>
            </div>

            {/* Cart Table */}
            <div className="flex-1 overflow-y-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-slate-100 text-left border-b border-slate-200 sticky top-0 font-mono-data">
                  <tr>
                    <th className="px-2 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-center w-10 text-xs">#</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-xs">Item</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-right text-xs">Price</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-right text-xs">Qty</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-right text-xs">Subtotal</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-right text-xs">Disc</th>
                    <th className="px-3 py-2 font-extrabold text-slate-800 border-r border-slate-200 uppercase text-right text-xs">Payable</th>
                    <th className="px-2 py-2 text-center font-extrabold text-slate-800 text-xs">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono-data">
                  {cartItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400 italic">
                        Sale invoice is empty. Add item lines from left panel.
                      </td>
                    </tr>
                  ) : (
                    cartItems.map((item, idx) => {
                      const itemDisc = item.total * (item.discountPercent / 100);
                      const itemVat = isVatActive ? (item.total - itemDisc) * 0.075 : 0;
                      const itemPayable = (item.total - itemDisc) + itemVat;

                      return (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors bg-white">
                          <td className="px-2 py-2.5 border-r border-slate-200 text-center font-mono-data font-bold text-slate-600 text-xs">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-bold text-slate-900 text-sm">{item.name}</td>
                          <td className="px-2 py-1.5 border-r border-slate-200 text-right">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={item.unitPrice !== null && item.unitPrice !== undefined ? item.unitPrice : ''}
                              onChange={(e) => updateCartItemPrice(idx, parseFloat(e.target.value) || 0)}
                              className="w-24 px-1.5 py-0.5 border border-slate-300 rounded text-right font-mono-data font-bold text-slate-900 focus:border-[#091426] bg-amber-50/40 text-xs"
                              title="Edit price for this transaction"
                            />
                          </td>
                          <td className="px-2 py-1.5 border-r border-slate-200 text-center">
                            <input
                              type="number"
                              min="1"
                              step="any"
                              value={item.qty !== null && item.qty !== undefined && item.qty > 0 ? item.qty : ''}
                              onChange={(e) => updateCartItemQty(idx, parseFloat(e.target.value) || 1)}
                              className="w-20 px-1.5 py-0.5 border border-slate-300 rounded text-center font-mono-data font-black text-slate-900 focus:border-[#091426] bg-amber-50/40 text-xs"
                              title="Edit quantity for this item"
                            />
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-bold text-slate-900 text-sm">
                            ₦{item.total.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-bold text-rose-700 text-xs">
                            {itemDisc > 0 ? `-₦${itemDisc.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦0.00'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-black text-[#091426] bg-amber-50/30 text-sm">
                            ₦{itemPayable.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <button
                              onClick={() => removeFromCart(idx)}
                              className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50 transition-colors"
                              title="Remove item"
                            >
                              <Trash className="w-3.5 h-3.5 mx-auto" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Calculations Footer */}
            <div className="bg-slate-50 p-3.5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3 items-center">
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase font-mono-data">Unit Total</span>
                <span className="font-mono-data text-sm font-bold text-[#091426]">
                  ₦{rawSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase font-mono-data">Discount</span>
                <span className="font-mono-data text-sm font-bold text-emerald-700">
                  {totalDiscount > 0 ? `-₦${totalDiscount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦0.00'}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase font-mono-data">Subtotal</span>
                <span className="font-mono-data text-sm font-bold text-[#091426]">
                  ₦{taxableSubtotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase font-mono-data">
                  {isVatActive ? 'VAT (7.5% Sales)' : 'VAT (0% Replacement)'}
                </span>
                <span className={`font-mono-data text-sm font-bold ${isVatActive && totalVat > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                  {totalVat > 0 ? `+₦${totalVat.toLocaleString('en-NG', { minimumFractionDigits: 2 })}` : '₦0.00'}
                </span>
              </div>
              <div className="text-right col-span-2 sm:col-span-1">
                <span className="block text-[10px] font-bold text-slate-500 uppercase font-mono-data">Total</span>
                <span className="font-mono-data text-xl font-extrabold text-[#091426]">
                  ₦{grandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3">
            <button
              onClick={clearCart}
              className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 py-2.5 font-bold text-xs flex items-center justify-center gap-2 transition-colors rounded-md uppercase font-mono-data"
            >
              <Trash className="w-3.5 h-3.5" />
              Clear [F4]
            </button>
            <button
              onClick={handleProcessSale}
              disabled={isProcessingSale}
              className="flex-[2] bg-[#091426] hover:bg-[#122442] text-white py-2.5 font-bold text-xs flex items-center justify-center gap-2 transition-colors rounded-md shadow-sm uppercase font-mono-data disabled:cursor-wait disabled:opacity-70"
            >
              <Printer className="w-4 h-4 text-sky-400" />
              {isProcessingSale ? 'Syncing sale & assigning invoice number…' : 'Process Sale & Print Receipt [F2]'}
            </button>
          </div>
        </section>
      </div>

      {/* Sales History Log Section (Full server-side paginated across ALL invoices — zero cap) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-3 pb-3 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <ClockRotateRight className="w-4 h-4 text-slate-600" />
              <span>Sales Transaction History</span>
            </h3>
            <span className="px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-200 rounded font-mono text-xs font-semibold">
              {effectiveHistoryMeta.total.toLocaleString('en-NG')} invoices
            </span>

            {systemScope === 'merged' && (
              <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryMergedChannel('official');
                    setHistoryPage(1);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    historyMergedChannel === 'official' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ledger 1 (INV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryMergedChannel('cash');
                    setHistoryPage(1);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    historyMergedChannel === 'cash' ? 'bg-amber-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ledger 2 (CSH)
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Refresh */}
            <button
              type="button"
              onClick={fetchSalesHistory}
              disabled={isLoadingHistory}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="Refresh invoice history"
            >
              <Refresh className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {/* Submit Page Button */}
            <button
              onClick={() => {
                if (unsubmittedSales.length === 0) return;
                if (window.confirm(`Submit all ${unsubmittedSales.length} unsubmitted checkout(s) on this page? Once submitted, any future editing will require the Admin authorization PIN.`)) {
                  submitAllSales(unsubmittedSales.map(s => s.id));
                }
              }}
              disabled={unsubmittedSales.length === 0}
              className={`px-3 py-1.5 rounded font-medium text-xs flex items-center gap-1.5 transition-all ${
                unsubmittedSales.length > 0
                  ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                  : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              }`}
              title={unsubmittedSales.length > 0 ? `Submit ${unsubmittedSales.length} unsubmitted invoice(s) on this page` : 'All invoices on this page are submitted'}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Submit Page {unsubmittedSales.length > 0 ? `(${unsubmittedSales.length})` : ''}</span>
            </button>
          </div>
        </div>

        {/* Search & Multi-Param Filter Strip for Full Invoice History */}
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
            <div className="relative lg:col-span-4">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearchInput}
                onChange={(e) => setHistorySearchInput(e.target.value)}
                placeholder="Search invoice #, customer, item, staff, bank..."
                className="w-full pl-8 pr-6 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
              />
              {historySearchInput && (
                <button
                  type="button"
                  onClick={() => setHistorySearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <select
              aria-label="Filter invoices by customer"
              value={historyCustomerId}
              onChange={(e) => {
                setHistoryCustomerId(e.target.value);
                setHistoryPage(1);
              }}
              className="lg:col-span-3 border border-slate-200 rounded px-2 py-1.5 text-xs bg-white text-slate-800"
            >
              <option value="ALL">All Customers</option>
              {[...customers]
                .filter((c) => !c.isDeleted && c.status !== 'ARCHIVED')
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>

            <select
              aria-label="Filter invoices by payment method"
              value={historyPaymentMethod}
              onChange={(e) => {
                setHistoryPaymentMethod(e.target.value);
                setHistoryPage(1);
              }}
              className="lg:col-span-2 border border-slate-200 rounded px-2 py-1.5 text-xs bg-white text-slate-800"
            >
              <option value="ALL">All Methods</option>
              {(systemScope === 'cash' || (systemScope === 'merged' && historyMergedChannel === 'cash')) ? (
                <>
                  <option value="CASH">Cash</option>
                  <option value="CREDIT">Credit</option>
                </>
              ) : (
                <>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="CREDIT">Credit</option>
                </>
              )}
            </select>

            <select
              aria-label="Filter invoices by settlement status"
              value={historySettlement}
              onChange={(e) => {
                setHistorySettlement(e.target.value);
                setHistoryPage(1);
              }}
              className="lg:col-span-3 border border-slate-200 rounded px-2 py-1.5 text-xs bg-white text-slate-800"
            >
              <option value="ALL">All Statuses</option>
              <option value="SETTLED">Paid in Full</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="UNPAID">Unpaid / On Credit</option>
              <option value="CANCELLED">Voided / Cancelled</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-slate-500">From</span>
                <input
                  type="date"
                  value={historyFromDate}
                  onChange={(e) => {
                    setHistoryFromDate(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="border border-slate-200 rounded px-2 py-1 font-mono text-xs bg-white text-slate-800"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-500">To</span>
                <input
                  type="date"
                  value={historyToDate}
                  onChange={(e) => {
                    setHistoryToDate(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="border border-slate-200 rounded px-2 py-1 font-mono text-xs bg-white text-slate-800"
                />
              </div>
              {(historySearchInput || historyCustomerId !== 'ALL' || historyPaymentMethod !== 'ALL' || historySettlement !== 'ALL' || historyFromDate || historyToDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistorySearchInput('');
                    setHistorySearch('');
                    setHistoryCustomerId('ALL');
                    setHistoryPaymentMethod('ALL');
                    setHistorySettlement('ALL');
                    setHistoryFromDate('');
                    setHistoryToDate('');
                    setHistoryPage(1);
                  }}
                  className="text-xs text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 font-medium uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 border-r border-slate-200">Invoice No</th>
                <th className="px-3 py-2 border-r border-slate-200">Date &amp; Time</th>
                <th className="px-3 py-2 border-r border-slate-200">Customer</th>
                <th className="px-3 py-2 border-r border-slate-200">Settlement</th>
                <th className="px-3 py-2 border-r border-slate-200 text-center">Submission</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right">Items</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right">Paid Spot</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right">Grand Total</th>
                <th className="px-3 py-2 text-center">Receipt &amp; Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono-data">
              {isLoadingHistory && displayedHistoryRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 font-sans">
                    Loading invoice history...
                  </td>
                </tr>
              ) : displayedHistoryRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 font-sans italic">
                    No sales invoices match your current filter.
                  </td>
                </tr>
              ) : (
                displayedHistoryRows.map(sale => {
                  const basis = sale.cardBillingBasis ?? 'total';
                  const unpaidAmt = customerCardUnpaid(sale.subtotal, sale.grandTotal, sale.amountPaid, sale.changeDue, sale.settlementStatus, basis);
                  const spotPaidAmt = customerCardSpotPaid(sale.subtotal, sale.grandTotal, sale.amountPaid, sale.changeDue, sale.settlementStatus, basis);
                  const isDebt = unpaidAmt > 0.004;
                  const isSubmitted = sale.submissionStatus === 'SUBMITTED';

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50 transition-colors bg-white">
                      <td className="px-3 py-2.5 font-bold text-sky-900 border-r border-slate-100">{sale.receiptNo || sale.id}</td>
                      <td className="px-3 py-2.5 text-slate-600 border-r border-slate-100">{sale.date} {sale.time}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-900 border-r border-slate-100">{sale.customerName}</td>
                      <td className="px-3 py-2.5 border-r border-slate-100">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isDebt
                            ? 'bg-rose-100 text-rose-900 border border-rose-200'
                            : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                        }`}>
                          {isDebt ? (spotPaidAmt > 0 ? 'PARTIAL (DEBT)' : 'ON CREDIT (DEBT)') : 'PAID ON SPOT'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 border-r border-slate-100 text-center">
                        {isSubmitted ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                            SUBMITTED
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            NOT SUBMITTED
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-700 border-r border-slate-100">{sale.items.length} items</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700 border-r border-slate-100">
                        ₦{spotPaidAmt.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-[#091426] border-r border-slate-100">
                        ₦{(sale.grandTotal || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => openReceipt(sale)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-bold text-[10px] border border-slate-300 transition-colors inline-flex items-center gap-1 shadow-2xs"
                            title="View / Print Receipt"
                          >
                            <Printer className="w-3 h-3 text-sky-600" />
                            Receipt
                          </button>

                          {!isSubmitted ? (
                            <>
                              <button
                                onClick={() => {
                                  if (window.confirm(`Submit checkout "${sale.receiptNo || sale.id}"? Once submitted, editing will require Admin authorization.`)) {
                                    submitSale(sale.id);
                                  }
                                }}
                                className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold text-[10px] transition-colors inline-flex items-center gap-1 shadow-2xs"
                                title="Submit Checkout"
                              >
                                <Check className="w-3 h-3" />
                                Submit
                              </button>

                              <button
                                onClick={() => handleInitiateEdit(sale)}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded font-bold text-[10px] transition-colors inline-flex items-center gap-1 shadow-2xs"
                                title="Edit Unsubmitted Checkout"
                              >
                                <EditPencil className="w-3 h-3 text-amber-700" />
                                Edit
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => handleInitiateEdit(sale)}
                              className="px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded font-bold text-[10px] transition-colors inline-flex items-center gap-1 shadow-2xs"
                              title="Edit Submitted Checkout (Admin or PIN Authorization required)"
                            >
                              <Lock className="w-3 h-3 text-slate-400" />
                              Edit
                            </button>
                          )}

                          {sale.status === 'Cancelled' || sale.isDeleted ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                              VOIDED
                            </span>
                          ) : currentUser.role === 'admin' ? (
                            <button
                              type="button"
                              onClick={() => {
                                requestAdminAuth({
                                  title: 'Void & Delete Invoice',
                                  description: `Invoice #${sale.receiptNo || sale.id} - ${sale.customerName} (₦${(sale.grandTotal || 0).toLocaleString()})`,
                                  warning: `Deleting this invoice will restock ${sale.items?.length || 0} product(s) back into warehouse inventory, reverse the invoice amount from the customer's balance, and delete the transaction.`,
                                  onConfirm: async () => {
                                    await deleteSale(sale.sourceId ? String(sale.sourceId) : sale.id);
                                    await fetchSalesHistory();
                                  }
                                });
                              }}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded font-bold text-[10px] transition-colors inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                              title="Admin Only: Void & Delete Invoice"
                            >
                              <Trash className="w-3 h-3 text-rose-600" />
                              Void
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px]">
              Showing{' '}
              {effectiveHistoryMeta.total === 0
                ? 0
                : ((effectiveHistoryMeta.page - 1) * effectiveHistoryMeta.per_page + 1).toLocaleString('en-NG')}
              –
              {Math.min(
                effectiveHistoryMeta.page * effectiveHistoryMeta.per_page,
                effectiveHistoryMeta.total
              ).toLocaleString('en-NG')}{' '}
              of {effectiveHistoryMeta.total.toLocaleString('en-NG')}
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>Per page:</span>
              <select
                value={historyPerPage}
                onChange={(e) => {
                  setHistoryPerPage(Number(e.target.value));
                  setHistoryPage(1);
                }}
                className="border border-slate-200 bg-white rounded px-1.5 py-0.5 text-xs font-mono text-slate-700 focus:outline-none"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={250}>250</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
              disabled={effectiveHistoryMeta.page <= 1 || isLoadingHistory}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
            >
              <NavArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <span className="px-2 font-mono text-[11px] text-slate-700">
              Page {effectiveHistoryMeta.page} / {effectiveHistoryMeta.last_page}
            </span>
            <button
              type="button"
              onClick={() => setHistoryPage((p) => Math.min(effectiveHistoryMeta.last_page, p + 1))}
              disabled={effectiveHistoryMeta.page >= effectiveHistoryMeta.last_page || isLoadingHistory}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <NavArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-h-[90vh] overflow-y-auto max-w-md w-full p-4 space-y-3">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-xs text-[#091426] flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-sky-600" />
                Register New Customer Profile
              </h3>
              <button onClick={handleCloseAddCustomerModal} className="text-slate-400 hover:text-slate-600 font-bold text-xs">✕</button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Customer Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alhaji Bello & Sons"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Company Name</label>
                <input
                  type="text"
                  placeholder="Trading Name"
                  value={newCustCompany}
                  onChange={(e) => setNewCustCompany(e.target.value)}
                  className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Customer TIN (Optional)</label>
                <input
                  type="text"
                  placeholder="Tax identification number"
                  value={newCustTin}
                  onChange={(e) => setNewCustTin(e.target.value)}
                  className="w-full border border-slate-300 p-2 text-xs font-mono-data rounded-md focus:border-[#091426]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Phone (Optional)</label>
                  <input
                    type="text"
                    placeholder="+234... (Optional)"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="w-full border border-slate-300 p-2 text-xs font-mono-data rounded-md focus:border-[#091426]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Email</label>
                  <input
                    type="email"
                    placeholder="email@domain.com"
                    value={newCustEmail}
                    onChange={(e) => setNewCustEmail(e.target.value)}
                    className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseAddCustomerModal}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-bold rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#091426] text-white text-xs font-bold rounded-md hover:bg-[#122442]"
                >
                  Save & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Product Modal */}
      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-lg w-full p-4 space-y-3">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-xs text-[#091426] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-sky-600" />
                Register Product SKU
              </h3>
              <button onClick={() => setShowAddProductModal(false)} className="text-slate-400 hover:text-slate-600 font-bold text-xs">✕</button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">SKU Code</label>
                  <input
                    type="text"
                    placeholder="e.g. BKT-20L-001"
                    value={newProdSku}
                    onChange={(e) => setNewProdSku(e.target.value)}
                    className="w-full border border-slate-300 p-2 text-xs font-mono-data rounded-md focus:border-[#091426]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Unit</label>
                  <input
                    type="text"
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    placeholder="pcs / doz / ctn"
                    className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1 uppercase font-mono-data">Product Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 20L Heavy Duty Bucket with Lid"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono-data">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase">Price (₦) *</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(parseFloat(e.target.value) || 0)}
                    className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase">Stock Qty</label>
                  <input
                    type="number"
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(parseFloat(e.target.value) || 0)}
                    className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 uppercase">Low Stock</label>
                  <input
                    type="number"
                    value={newProdReorder}
                    onChange={(e) => setNewProdReorder(parseFloat(e.target.value) || 0)}
                    className="w-full border border-slate-300 p-2 text-xs rounded-md focus:border-[#091426]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-bold rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#091426] text-white text-xs font-bold rounded-md hover:bg-[#122442]"
                >
                  Save & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Authorization PIN Modal */}
      {showAuthPinModal && pendingSaleToEdit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                    Admin Authorization Required
                  </h3>
                  <p className="text-[10px] text-slate-500">Submitted Sale #{pendingSaleToEdit.receiptNo || pendingSaleToEdit.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAuthPinModal(false);
                  setPendingSaleToEdit(null);
                  setAuthPinInput('');
                  setAuthPinError('');
                }}
                className="text-slate-400 hover:text-slate-600 font-bold text-xs"
              >
                <Xmark className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              This checkout has already been submitted and locked. To edit this transaction, please enter the <strong className="text-slate-900 font-bold">Admin Authorization PIN or Admin Password</strong>.
            </p>

            <form onSubmit={handleVerifyPinAndOpenEdit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Admin PIN or Password
                </label>
                <div className="relative">
                  <input
                    type="text"
                    maxLength={32}
                    autoFocus
                    value={authPinInput}
                    onChange={(e) => {
                      setAuthPinInput(e.target.value);
                      setAuthPinError('');
                    }}
                    placeholder="Enter 6-char PIN or Admin password"
                    className="w-full border border-slate-300 p-2.5 font-mono text-center text-lg font-black tracking-wider rounded-md bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                  />
                  <Key className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                </div>
                {authPinError && (
                  <p className="text-[11px] text-rose-600 font-medium mt-1">
                    {authPinError}
                  </p>
                )}
              </div>

              <div className="bg-slate-50 border border-slate-200 p-2.5 rounded text-[11px] text-slate-500 space-y-1">
                <span className="font-semibold text-slate-700 block">Authorization Key:</span>
                {currentUser.role === 'admin' ? (
                  <span>
                    Admin session active. Your active PIN is: <strong className="font-mono text-slate-900 bg-slate-200 px-1.5 py-0.5 rounded">{adminEditPinSettings.pin}</strong>. You can also click the override button below.
                  </span>
                ) : (
                  <span>
                    Contact the Administrator to receive the authorization PIN configured in System Settings or enter the Admin password.
                  </span>
                )}
              </div>
              

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                {currentUser.role === 'admin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const saleToEdit = pendingSaleToEdit;
                      setShowAuthPinModal(false);
                      setPendingSaleToEdit(null);
                      setAuthPinInput('');
                      setAuthPinError('');
                      if (saleToEdit) {
                        setEditingSale(saleToEdit);
                      }
                    }}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-md flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Instant Admin Override
                  </button>
                ) : <div />}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAuthPinModal(false);
                      setPendingSaleToEdit(null);
                      setAuthPinInput('');
                      setAuthPinError('');
                    }}
                    className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-bold rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-[#091426] hover:bg-[#122442] text-white text-xs font-bold rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Authorize & Edit
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Sale Modal */}
      {editingSale && (
        <ErrorBoundary fallbackTitle="Unable to open Sale Edit Modal">
          <EditSaleModal
            sale={editingSale}
            customers={customers}
            products={products}
            onClose={() => setEditingSale(null)}
            onSave={async (saleId, updated, pin) => {
              await updateSale(saleId, updated, pin);
              await fetchSalesHistory();
            }}
          />
        </ErrorBoundary>
      )}
    </div>
  );
};
