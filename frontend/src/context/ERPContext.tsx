import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import { 
  User, 
  Role,
  Permission, 
  Product, 
  InventoryRecord, 
  Transaction, 
  ProductionBatch, 
  ExpenseRecord, 
  ReportEntry, 
  CriticalAlert,
  SaleCartItem,
  Customer,
  CustomerLedgerEntry,
  CustomerPayment,
  CashbackTier,
  CashbackSettlement,
  CustomerMonthlyCashback,
  AdminEditPinSettings,
  AuditLogEntry,
  AuditPriority,
  AuditCategory,
  AdminAuthRequest,
  SystemScope,
  SystemSettings
} from '../types';
import { apiClient, isRetryableApiFailure } from '../services/apiClient';
import { detectDeviceInfo, getCachedClientIp, setCachedClientIp } from '../utils/deviceDetector';

export const DEFAULT_CASHBACK_TIERS: CashbackTier[] = [
  { id: 'tier-1', name: 'Tier 1 (₦0 - ₦1,000,000)', minAmount: 0, maxAmount: 1000000, ratePercent: 2 },
  { id: 'tier-2', name: 'Tier 2 (₦1,000,001 - ₦2,000,000)', minAmount: 1000001, maxAmount: 2000000, ratePercent: 3 },
  { id: 'tier-3', name: 'Tier 3 (₦2,000,001 - ₦6,000,000)', minAmount: 2000001, maxAmount: 6000000, ratePercent: 5 },
  { id: 'tier-4', name: 'Tier 4 (₦6,000,001 and Above)', minAmount: 6000001, maxAmount: 999999999, ratePercent: 6 },
];

export const EMPTY_USER: User = {
  id: '',
  name: '',
  username: '',
  email: '',
  code: '',
  role: 'sales_cashier',
  roleTitle: '',
  avatarUrl: '',
  permissions: [],
  status: 'Inactive',
  vatMode: 'ALL'
};

export type ViewTab = 
  | 'dashboard' 
  | 'dashboard_details'
  | 'sales' 
  | 'pickup'
  | 'customers'
  | 'discounts'
  | 'debts'
  | 'production' 
  | 'inventory' 
  | 'products' 
  | 'price_list'
  | 'price_increase'
  | 'expenses' 
  | 'reports' 
  | 'users' 
  | 'settings'
  | 'logs'
  | 'edited_deleted'
  | 'receipt';

interface ERPContextType {
  // Dual-System Engine & Scope State
  systemScope: SystemScope;
  setSystemScope: (scope: SystemScope) => void;
  systemSettings: SystemSettings | null;
  refreshSystemSettings: () => Promise<void>;
  toggleBalanceLock: (target: 'official' | 'cash' | 'both', lock: boolean) => Promise<void>;
  alterCustomerBalance: (customerId: string, channel: 'official' | 'cash', newOpeningDebt: number, reason: string) => Promise<any>;

  // Auth & Security RBAC
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => void;
  currentUser: User;
  users: User[];
  setCurrentUser: (user: User) => void;
  hasPermission: (permission: Permission) => boolean;
  addUser: (user: Omit<User, 'id'>, password: string, username?: string) => Promise<void>;
  updateUserPermissions: (userId: string, permissions: Permission[]) => Promise<void> | void;
  updateUserProfile: (userId: string, data: { name?: string; username?: string; password?: string; role?: Role | 'sales_manager'; vatMode?: 'VAT' | 'NON_VAT' | 'ALL'; permissions?: Permission[] }) => Promise<void>;
  toggleUserStatus: (userId: string) => Promise<void> | void;
  nextInvoiceNumber: number;
  setNextInvoiceNumber: (num: number) => Promise<void>;
  nextCashInvoiceNumber: number;
  setNextCashInvoiceNumber: (num: number) => Promise<void>;

  // Navigation & Active View
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  viewReceipt: Transaction | null;
  openReceipt: (tx: Transaction) => void;
  closeReceipt: () => void;

  // Electron Desktop Shell Simulation
  isElectronMode: boolean;
  setIsElectronMode: (val: boolean) => void;
  windowState: 'normal' | 'maximized' | 'minimized';
  setWindowState: (state: 'normal' | 'maximized' | 'minimized') => void;

  // Sidebar Customization & Collapse State
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: (val: boolean) => void;
  toggleSidebar: () => void;
  sidebarTheme: 'navy' | 'dark' | 'indigo' | 'emerald';
  setSidebarTheme: (theme: 'navy' | 'dark' | 'indigo' | 'emerald') => void;
  badgeCounts: {
    lowStock: number;
    productionToday: number;
    cartItems: number;
    alerts: number;
    totalDebtors: number;
  };

  // Core Data Collections
  products: Product[];
  inventory: InventoryRecord[];
  sales: Transaction[];
  customers: Customer[];
  addCustomer: (data: Omit<Customer, 'id' | 'createdAt'>) => Customer;
  updateCustomer: (customerId: string, data: Partial<Customer>) => void;
  productionBatches: ProductionBatch[];
  expenses: ExpenseRecord[];
  reports: ReportEntry[];
  alerts: CriticalAlert[];

  // Customer Debt & Ledger Engine
  ledgerEntries: CustomerLedgerEntry[];
  customerPayments: CustomerPayment[];
  addPreviousDebt: (customerId: string, amount: number, notes?: string, date?: string) => void;
  recordCustomerPayment: (data: {
    customerId: string;
    customerName?: string;
    amount: number;
    paymentMethod: 'CASH' | 'BANK' | 'CHEQUE';
    bankName?: string;
    receiptNo?: string;
    referenceNo?: string;
    notes?: string;
    date?: string;
  }) => CustomerPayment;
  getCustomerDebtBalance: (customerId: string, targetVatMode?: 'VAT' | 'NON_VAT' | 'ALL') => number;
  getCustomerLedger: (customerId: string, targetVatMode?: 'VAT' | 'NON_VAT' | 'ALL') => CustomerLedgerEntry[];
  deleteLedgerEntry: (entryId: string) => void;
  deleteCustomerPayment: (paymentId: string) => void;

  // POS Sales State & Actions
  cartItems: SaleCartItem[];
  addToCart: (productId: string, qty: number, discountPercent: number, customPrice?: number, saveAsCatalogPrice?: boolean) => void;
  updateCartItemPrice: (index: number, newUnitPrice: number) => void;
  updateCartItemQty: (index: number, newQty: number) => void;
  setProductPrice: (productId: string, price: number) => Promise<void>;
  increaseProductPrices: (updates: Array<{ productId: string; price: number }>, percentage: number) => Promise<'synced' | 'queued'>;
  removeFromCart: (index: number) => void;
  clearCart: () => void;
  paymentMethod: 'CASH' | 'BANK' | 'CREDIT';
  setPaymentMethod: (method: 'CASH' | 'BANK' | 'CREDIT') => void;
  paymentChannel: 'CASH' | 'BANK';
  setPaymentChannel: (channel: 'CASH' | 'BANK') => void;
  settlementStatus: 'PAID' | 'DEBT';
  setSettlementStatus: (status: 'PAID' | 'DEBT') => void;
  processCurrentSale: (customerName?: string, vatNumber?: string, amountPaid?: number) => Promise<Transaction | null>;

  // Production Recording Actions
  recordBatch: (data: {
    productId: string;
    quantityKg: number;
    costPerUnitNaira: number;
    supervisorName: string;
    remarks: string;
    line?: string;
    date?: string;
    channel?: 'OFFICIAL' | 'CASH';
  }) => Promise<'synced' | 'queued'>;
  transferProduction: (data: {
    productId: string;
    fromChannel: 'OFFICIAL' | 'CASH';
    toChannel: 'OFFICIAL' | 'CASH';
    quantity: number;
  }) => Promise<void>;

  // Inventory Adjustment
  adjustStock: (productId: string, quantityChange: number, reason: string) => void;

  // Product Management
  addProduct: (newProduct: Omit<Product, 'id'>) => Product;
  updateProduct: (product: Product) => Promise<'synced' | 'queued'>;
  renameProduct: (productId: string, name: string) => Promise<'synced' | 'queued'>;
  updateProductCover: (productId: string, isCover: boolean, parentProductId: string | null) => Promise<void>;
  mergeProducts: (targetProductId: string, duplicateProductId: string) => Promise<void>;
  deleteProduct: (productId: string) => void;

  // Inventory Management
  deleteInventoryRecord: (inventoryId: string) => void;

  // Sales & Customers
  deleteSale: (saleId: string) => void;
  deleteCustomer: (customerId: string) => void;

  // Production & Expenses & Reports & Users
  deleteProductionBatch: (batchId: string) => void;
  deleteExpense: (expenseId: string) => void;
  deleteReport: (reportId: string) => void;
  deleteUser: (userId: string) => Promise<void> | void;
  dismissAlert: (alertId: string) => void;

  // Expenses
  addExpense: (expense: Omit<ExpenseRecord, 'id' | 'referenceNo' | 'status'>) => void;

  // JSON Database & Backup Engine
  lastBackupDate: string | null;
  weeklyBackupEnabled: boolean;
  setWeeklyBackupEnabled: (val: boolean) => void;
  backupHistory: Array<{
    id: string;
    date: string;
    timestamp: number;
    type: 'Weekly Auto' | 'Manual Export';
    recordsCount: number;
    dataJson: string;
  }>;
  triggerManualBackup: () => void;
  restoreFromJSON: (jsonString: string) => boolean;
  restoreFromHistory: (backupId: string) => void;
  resetDatabaseToDefaults: () => void;
  seedDemoData: () => void;
  deleteBackupHistoryItem: (backupId: string) => void;

  // Monthly Volume Discount / Cashback Engine
  cashbackTiers: CashbackTier[];
  setCashbackTiers: (tiers: CashbackTier[]) => void;
  updateCashbackTiers: (tiers: CashbackTier[]) => void;
  monthlyCashbacks: CustomerMonthlyCashback[];
  calculateCustomerCashback: (customerId: string, month: string) => CustomerMonthlyCashback | null;
  calculateAllMonthlyCashbacks: (month: string) => CustomerMonthlyCashback[];
  settleCustomerCashback: (data: {
    customerId: string;
    month: string;
    amount: number;
    settlementPercent?: number;
    method: 'CASH' | 'LOAN_PAYBACK';
    notes?: string;
  }) => CashbackSettlement | null;
  deleteCashbackSettlement: (customerId: string, month: string, settlementId: string) => void;

  // Sales Submission & Admin Edit Authorization
  submitSale: (saleId: string) => void;
  submitAllSales: (saleIds?: string[]) => void;
  updateSale: (saleId: string, updatedSale: Partial<Transaction>) => void;
  markSalesAsPickedUp: (saleIds: string[], manifestNo?: string) => void;
  unmarkSalesAsPickedUp: (saleIds: string[]) => void;
  adminEditPinSettings: AdminEditPinSettings;
  setAdminEditPinSettings: (settings: AdminEditPinSettings) => void;
  verifyAdminEditPin: (enteredPin: string) => Promise<boolean>;
  generateNewDynamicPin: () => string;
  adminAuthRequest: AdminAuthRequest | null;
  requestAdminAuth: (request: AdminAuthRequest) => void;
  cancelAdminAuth: () => void;

  // System Stats
  shiftTarget: { currentKg: number; targetKg: number };
  systemStatus: { isOnline: boolean; uptime: string; serverTime: string };
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  isBackendConnected: boolean;
  offlineQueueCount: number;
  offlineQueue: OfflineMutation[];
  isSyncingOfflineQueue: boolean;
  offlineSyncError: string | null;
  dismissOfflineSyncError: () => void;
  flushOfflineQueue: () => Promise<void>;
  updateOfflineMutationPayload: (clientMutationId: string, payload: Record<string, any>) => string;
  removeOfflineMutation: (clientMutationId: string) => void;
  clearOfflineQueue: () => void;

  // System Audit Logs Subsystem
  auditLogs: AuditLogEntry[];
  logAuditEvent: (event: {
    action: string;
    category: AuditCategory;
    priority: AuditPriority;
    details: string;
    metadata?: Record<string, any>;
    actorOverride?: { id: string; name: string; role: string };
  }) => void;
  fetchRemoteAuditLogs: () => Promise<void>;

  // Password Management
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  adminResetUserPassword: (userId: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
}

export interface OfflineMutation {
  client_mutation_id: string;
  entity_type: string;
  action: string;
  payload: any;
  queued_at?: string;
  last_error?: string;
}

const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

export interface CachedOfflineUser {
  username: string;
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
  user: User;
  token?: string;
  lastLoginAt: string;
}

const VAULT_STORAGE_KEY = 'nina_offline_users_vault';

// Secure SHA-256 password hash using standard WebCrypto API
async function hashCredential(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${password}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function getOfflineUsersVault(): CachedOfflineUser[] {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Exclude legacy mock pre-seeded accounts
        return parsed.filter(u => u && u.salt && !u.salt.startsWith('salt_'));
      }
    }
  } catch (e) {
    console.warn('[ERPContext] Failed to read offline users vault:', e);
  }
  return [];
}

function saveOfflineUserToVault(entry: CachedOfflineUser) {
  try {
    const vault = getOfflineUsersVault();
    const existingIndex = vault.findIndex(u => 
      u.username.toLowerCase() === entry.username.toLowerCase() ||
      (entry.email && u.email && u.email.toLowerCase() === entry.email.toLowerCase())
    );
    if (existingIndex >= 0) {
      vault[existingIndex] = { ...vault[existingIndex], ...entry };
    } else {
      vault.push(entry);
    }
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
  } catch (e) {
    console.warn('[ERPContext] Failed to save offline user to vault:', e);
  }
}

export const computeInventoryRecords = (
  prods: Product[],
  batches: ProductionBatch[],
  salesList: Transaction[],
  scope: SystemScope = 'official'
): InventoryRecord[] => {
  // Filter batches strictly by channel scope
  const scopedBatches = batches.filter(b => {
    if (scope === 'official') return (b.channel as string) === 'OFFICIAL' || !b.channel;
    if (scope === 'cash') return (b.channel as string) === 'CASH';
    return true;
  });

  // Filter sales strictly by channel scope
  const scopedSales = salesList.filter(s => {
    if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
    if (scope === 'official') {
      return s.channel === 'OFFICIAL' || s.vatMode === 'VAT' || s.isVat === true || s.paymentChannel === 'BANK';
    }
    if (scope === 'cash') {
      return s.channel === 'CASH' || s.vatMode === 'NON_VAT' || (!s.isVat && s.vatMode !== 'VAT' && s.paymentChannel !== 'BANK');
    }
    return true;
  });

  // Precompute production totals by product ID, SKU, and Name
  const prodTotals = new Map<string, number>();
  for (const b of scopedBatches) {
    const qty = Number(b.quantityKg) || 0;
    if (b.productId) {
      prodTotals.set(String(b.productId), (prodTotals.get(String(b.productId)) || 0) + qty);
    }
    if (b.productName) {
      const normName = b.productName.trim().toLowerCase();
      prodTotals.set(normName, (prodTotals.get(normName) || 0) + qty);
    }
  }

  // Precompute sold totals by product ID, SKU, and Name
  const soldTotals = new Map<string, number>();
  for (const s of scopedSales) {
    for (const item of (s.items || [])) {
      const qty = Number(item.qty) || 0;
      if (item.productId) {
        soldTotals.set(String(item.productId), (soldTotals.get(String(item.productId)) || 0) + qty);
      }
      if (item.sku) {
        soldTotals.set(item.sku.trim().toUpperCase(), (soldTotals.get(item.sku.trim().toUpperCase()) || 0) + qty);
      }
      if (item.name) {
        const normName = item.name.trim().toLowerCase();
        soldTotals.set(normName, (soldTotals.get(normName) || 0) + qty);
      }
    }
  }

  return prods.map(p => {
    const pIdStr = String(p.id);
    const pNormName = (p.name || '').trim().toLowerCase();
    const pSkuUpper = (p.sku || '').trim().toUpperCase();

    const produced = prodTotals.get(pIdStr) ?? prodTotals.get(pNormName) ?? 0;
    const sold = soldTotals.get(pIdStr) ?? soldTotals.get(pSkuUpper) ?? soldTotals.get(pNormName) ?? 0;
    
    const official_stock = Number(p.official_stock) || 0;
    const cash_stock = Number(p.cash_stock) || 0;
    const total_stock = Number(p.total_stock) || (official_stock + cash_stock);

    let available = Number(p.stockQuantity) || 0;
    if (scope === 'official') {
      available = p.official_stock !== undefined ? official_stock : (Number(p.stockQuantity) || 0);
    } else if (scope === 'cash') {
      available = p.cash_stock !== undefined ? cash_stock : 0;
    } else if (scope === 'merged') {
      available = total_stock;
    }

    const openingStock = available - produced + sold;
    const minStock = Number(p.reorderPoint) || 100;

    const status: 'NORMAL' | 'LOW STOCK' | 'OUT OF STOCK' =
      available <= 0
        ? (available === 0 ? 'OUT OF STOCK' : 'LOW STOCK')
        : (available <= minStock ? 'LOW STOCK' : 'NORMAL');

    return {
      id: `inv-${p.id}`,
      sku: p.sku,
      productName: p.name,
      category: p.category || 'General',
      location: p.location || 'Factory Store Bay A',
      openingStock,
      produced,
      sold,
      available,
      official_stock,
      cash_stock,
      total_stock,
      reserved: 0,
      minStock,
      status
    };
  });
};

export const formatRoleTitle = (role?: string, vatMode?: string, existingTitle?: string): string => {
  const r = (role || '').toLowerCase();
  const vm = (vatMode || '').toUpperCase();
  if (r === 'admin') return 'System Administrator';
  if (r === 'general_manager') return 'General Operations Manager';
  if (r === 'sales_manager') {
    return 'Sales Manager';
  }
  if (r === 'sales_cashier' || r.includes('cashier')) {
    return 'Sales Officer';
  }
  if (r === 'production_officer') return 'Production Supervisor';
  if (r === 'inventory_manager') return 'Inventory Overseer';
  if (r === 'finance_manager') return 'Finance & Accounts Manager';
  if (existingTitle && !existingTitle.toLowerCase().includes('sales officer')) {
    return existingTitle;
  }
  return existingTitle || 'Staff';
};

const ERPContext = createContext<ERPContextType | undefined>(undefined);

export interface ERPProviderProps {
  children: React.ReactNode;
  initialScope?: SystemScope;
  lockScope?: boolean;
}

/**
 * Strict Route Scope Authorization Guard:
 * Determines if a user has permission to access a given portal scope.
 */
export const isUserAuthorizedForScope = (user: User | null | undefined, scope: SystemScope): boolean => {
  if (!user || !user.id || !user.role) return false;
  if (user.role === 'admin' || user.role === 'general_manager') {
    return true; // Admin and General Manager can access official, cash, or merged
  }

  const access = (user.channelAccess || '').toUpperCase();
  const uname = (user.username || '').toLowerCase();

  if (scope === 'official') {
    return access === 'OFFICIAL' || uname === 'nina';
  }
  if (scope === 'cash') {
    return access === 'CASH' || uname === 'ninaplast';
  }
  if (scope === 'merged') {
    return false; // Non-admin / non-GM cannot access merged
  }

  return false;
};

export const ERPProvider: React.FC<ERPProviderProps> = ({ children, initialScope, lockScope = false }) => {
  // Users and Auth State
  const [users, setUsers] = useState<User[]>(() => {
    const cached = localStorage.getItem('nina_users_cache');
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.warn('[ERPContext] Failed to parse nina_users_cache:', e);
      }
    }
    return [];
  });

  const resolvedInitialScope: SystemScope = (() => {
    if (initialScope) return initialScope;
    const path = window.location.pathname;
    if (path.startsWith('/official')) return 'official';
    if (path.startsWith('/cash')) return 'cash';
    if (path.startsWith('/admin') || path.startsWith('/merged')) return 'merged';
    return ((localStorage.getItem('nina_system_scope') as SystemScope) || 'official');
  })();

  const [currentUser, setCurrentUser] = useState<User>(() => {
    const saved = localStorage.getItem('nina_current_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id && parsed.name) {
          // Strict Route Scope Guard: check if saved user is authorized for this portal route
          if (!isUserAuthorizedForScope(parsed, resolvedInitialScope)) {
            console.warn(`[ERPContext] User "${parsed.username}" is unauthorized for portal scope "${resolvedInitialScope}". Session blocked.`);
            return EMPTY_USER;
          }

          if (resolvedInitialScope === 'official') {
            parsed.vatMode = 'VAT';
            if (parsed.role === 'admin') {
              parsed.roleTitle = 'System Administrator';
            }
          } else if (resolvedInitialScope === 'cash') {
            parsed.vatMode = 'NON_VAT';
            if (parsed.role === 'admin') {
              parsed.roleTitle = 'System Administrator';
            }
          } else if (resolvedInitialScope === 'merged') {
            parsed.vatMode = 'ALL';
            if (parsed.role === 'admin') {
              parsed.roleTitle = 'System Administrator';
            }
          }
          if ((parsed.role as string) === 'sales_manager') {
            parsed.role = 'sales_manager';
            parsed.roleTitle = formatRoleTitle('sales_manager', parsed.vatMode, parsed.roleTitle);
          }
          return parsed;
        }
      } catch (e) {
        console.warn('[ERPContext] Failed to parse saved nina_current_user:', e);
      }
    }
    return EMPTY_USER;
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const token = apiClient.getToken();
    if (!token) return false;

    // Strict Route Scope Guard: verify saved user has access to this portal
    try {
      const saved = localStorage.getItem('nina_current_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!isUserAuthorizedForScope(parsed, resolvedInitialScope)) {
          return false;
        }
      } else {
        return false;
      }
    } catch {
      return false;
    }

    return true;
  });

  // Navigation
  const [activeTab, setActiveTab] = useState<ViewTab>('dashboard');
  const [viewReceipt, setViewReceipt] = useState<Transaction | null>(null);

  // Dual-System Scope state ('official' | 'cash' | 'merged')
  const [systemScope, setSystemScopeState] = useState<SystemScope>(() => {
    apiClient.setScope(resolvedInitialScope);
    return resolvedInitialScope;
  });

  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    lock_official_balance_alteration: false,
    lock_cash_balance_alteration: false,
    official_balance_locked: false,
    cash_balance_locked: false,
    official_invoice_prefix: 'INV',
    cash_invoice_prefix: 'CSH',
  });

  const refreshSystemSettings = async () => {
    try {
      const res = await apiClient.getSystemSettings();
      if (res && res.settings) {
        const s = res.settings;
        setSystemSettings({
          ...s,
          official_balance_locked: Boolean(s.lock_official_balance_alteration ?? s.official_balance_locked),
          cash_balance_locked: Boolean(s.lock_cash_balance_alteration ?? s.cash_balance_locked),
        });
        const officialNextNumber = Number(s.official_invoice_next_number);
        const cashNextNumber = Number(s.cash_invoice_next_number);
        if (Number.isInteger(officialNextNumber) && officialNextNumber > 0) {
          setNextInvoiceNumberState(officialNextNumber);
          localStorage.setItem('nina_next_invoice_number', String(officialNextNumber));
        }
        if (Number.isInteger(cashNextNumber) && cashNextNumber > 0) {
          setNextCashInvoiceNumberState(cashNextNumber);
          localStorage.setItem('nina_next_cash_invoice_number', String(cashNextNumber));
        }
      }
    } catch (e) {
      console.warn('[ERPContext] Failed to load system settings:', e);
    }
  };

  const toggleBalanceLock = async (target: 'official' | 'cash' | 'both', lock: boolean) => {
    try {
      const res = await apiClient.toggleBalanceLock(target, lock);
      if (res && res.settings) {
        setSystemSettings(res.settings);
      }
    } catch (e) {
      console.error('[ERPContext] Failed to toggle balance lock:', e);
      throw e;
    }
  };

  const alterCustomerBalance = async (customerId: string, channel: 'official' | 'cash', newOpeningDebt: number, reason: string) => {
    try {
      const res = await apiClient.alterCustomerBalance(customerId, channel, newOpeningDebt, reason);
      await syncBackendData();
      return res;
    } catch (e) {
      console.error('[ERPContext] Failed to alter customer balance:', e);
      throw e;
    }
  };

  const setSystemScope = (scope: SystemScope) => {
    if (lockScope) return; // Dedicated standalone PWA entry cannot be switched
    setSystemScopeState(scope);
    localStorage.setItem('nina_system_scope', scope);
    apiClient.setScope(scope);
    syncBackendData();
  };

  // Shell & Layout State
  const [isElectronMode, setIsElectronMode] = useState<boolean>(true);
  const [windowState, setWindowState] = useState<'normal' | 'maximized' | 'minimized'>('normal');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [sidebarTheme, setSidebarTheme] = useState<'navy' | 'dark' | 'indigo' | 'emerald'>('navy');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Domain Datasets with Strong Persistent Disk Storage (survives power off and system restarts)
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const s = localStorage.getItem('nina_products');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [inventory, setInventory] = useState<InventoryRecord[]>(() => {
    try {
      const s = localStorage.getItem('nina_inventory');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [sales, setSales] = useState<Transaction[]>(() => {
    try {
      const s = localStorage.getItem('nina_sales');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [productionBatches, setProductionBatches] = useState<ProductionBatch[]>(() => {
    try {
      const s = localStorage.getItem('nina_production_batches');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => {
    try {
      const s = localStorage.getItem('nina_expenses');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [deletedReportIds, setDeletedReportIds] = useState<Set<string>>(new Set());
  const [adminAuthRequest, setAdminAuthRequest] = useState<AdminAuthRequest | null>(null);
  const requestAdminAuth = (request: AdminAuthRequest) => {
    setAdminAuthRequest(request);
  };
  const cancelAdminAuth = () => {
    setAdminAuthRequest(null);
  };
  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const s = localStorage.getItem('nina_customers');
      const list: Customer[] = s ? JSON.parse(s) : [];
      return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    } catch { return []; }
  });
  const [ledgerEntries, setLedgerEntries] = useState<CustomerLedgerEntry[]>(() => {
    try {
      const s = localStorage.getItem('nina_ledger_entries');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>(() => {
    try {
      const s = localStorage.getItem('nina_customer_payments');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });
  const [alerts, setAlerts] = useState<CriticalAlert[]>(() => {
    try {
      const s = localStorage.getItem('nina_critical_alerts');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });

  // System Audit Logs State
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const s = localStorage.getItem('nina_system_audit_logs');
      return s ? JSON.parse(s) : [];
    } catch { return []; }
  });

  const logAuditEvent = (event: {
    action: string;
    category: AuditCategory;
    priority: AuditPriority;
    details: string;
    metadata?: Record<string, any>;
    actorOverride?: { id: string; name: string; role: string };
  }) => {
    const dev = detectDeviceInfo();
    const ip = getCachedClientIp();
    const actor = event.actorOverride || {
      id: currentUser.id || 'system',
      name: currentUser.name || 'System User',
      role: currentUser.roleTitle || currentUser.role || 'System'
    };

    const newLog: AuditLogEntry = {
      id: `LOG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: new Date().toISOString(),
      userId: actor.id,
      userName: actor.name,
      userRole: actor.role,
      action: event.action.toUpperCase(),
      category: event.category,
      priority: event.priority,
      ipAddress: ip,
      deviceType: dev.formatted,
      userAgent: dev.userAgent,
      details: event.details,
      metadata: event.metadata
    };

    setAuditLogs(prev => {
      const next = [newLog, ...prev.filter(l => l.id !== newLog.id)].slice(0, 500);
      try {
        localStorage.setItem('nina_system_audit_logs', JSON.stringify(next));
      } catch (e) {
        console.warn('[AuditLogs] Local storage write failed:', e);
      }
      return next;
    });

    // Asynchronously dispatch to backend audit_logs table
    apiClient.createAuditLog({
      log_id: newLog.id,
      action: newLog.action,
      category: newLog.category,
      priority: newLog.priority,
      details: newLog.details,
      user_name: newLog.userName,
      user_role: newLog.userRole,
      ip_address: newLog.ipAddress,
      device_type: newLog.deviceType,
      user_agent: newLog.userAgent,
      metadata: newLog.metadata,
      timestamp: newLog.timestamp
    }).catch(err => {
      console.warn('[AuditLogs] Backend sync deferred:', err?.message || err);
    });
  };

  const fetchRemoteAuditLogs = async () => {
    try {
      const res = await apiClient.getAuditLogs({ limit: 200 });
      if (Array.isArray(res) && res.length > 0) {
        const formatted: AuditLogEntry[] = res.map((r: any) => ({
          id: r.log_id || `LOG-${r.id}`,
          timestamp: r.occurred_at || r.created_at,
          userId: String(r.user_id || ''),
          userName: r.user_name || 'System',
          userRole: r.user_role || 'System',
          action: r.action,
          category: r.category as AuditCategory,
          priority: r.priority as AuditPriority,
          ipAddress: r.ip_address || '127.0.0.1',
          deviceType: r.device_type || 'Desktop',
          userAgent: r.user_agent || '',
          details: r.details,
          metadata: r.metadata
        }));

        setAuditLogs(prev => {
          const map = new Map<string, AuditLogEntry>();
          formatted.forEach(f => map.set(f.id, f));
          prev.forEach(p => { if (!map.has(p.id)) map.set(p.id, p); });
          const merged = Array.from(map.values()).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 500);
          try {
            localStorage.setItem('nina_system_audit_logs', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        });
      }
    } catch (err) {
      console.warn('[AuditLogs] Fetch remote audit logs failed:', err);
    }
  };

  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineMutation[]>(() => {
    try {
      const saved = localStorage.getItem('nina_offline_mutations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isSyncingOfflineQueue, setIsSyncingOfflineQueue] = useState(false);
  const [offlineSyncError, setOfflineSyncError] = useState<string | null>(null);
  const isSyncingOfflineQueueRef = useRef(false);

  const enqueueOfflineMutation = (mutation: OfflineMutation) => {
    setOfflineQueue(prev => {
      const queuedMutation = { ...mutation, queued_at: mutation.queued_at || new Date().toISOString() };
      const updated = [...prev, queuedMutation];
      try {
        localStorage.setItem('nina_offline_mutations', JSON.stringify(updated));
      } catch (e) {
        console.warn('[ERPContext] Failed to save offline mutation:', e);
      }
      return updated;
    });
  };

  const queueIfBackendUnavailable = (error: unknown, mutation: OfflineMutation) => {
    const message = error instanceof Error ? error.message : 'The backend could not confirm this change.';
    if (isRetryableApiFailure(error)) {
      enqueueOfflineMutation({ ...mutation, last_error: message });
      setOfflineSyncError('The backend could not be reached. This change is queued for retry.');
      return;
    }

    setOfflineSyncError(`The backend rejected this change: ${message}`);
    console.error('[ERPContext] Change was not queued because the backend returned a non-retryable error:', error);
  };

  const updateOfflineMutationPayload = (clientMutationId: string, payload: Record<string, any>): string => {
    const updatedId = generateUUID();
    setOfflineQueue(prev => {
      const updated = prev.map(item => item.client_mutation_id === clientMutationId
        ? { ...item, client_mutation_id: updatedId, payload, last_error: undefined }
        : item);
      localStorage.setItem('nina_offline_mutations', JSON.stringify(updated));
      return updated;
    });
    setOfflineSyncError(null);
    return updatedId;
  };

  const removeOfflineMutation = (clientMutationId: string) => {
    setOfflineQueue(prev => {
      const updated = prev.filter(item => item.client_mutation_id !== clientMutationId);
      localStorage.setItem('nina_offline_mutations', JSON.stringify(updated));
      return updated;
    });
  };

  const clearOfflineQueue = () => {
    localStorage.removeItem('nina_offline_mutations');
    setOfflineQueue([]);
    setOfflineSyncError(null);
  };

  const flushOfflineQueue = async () => {
    if (isSyncingOfflineQueueRef.current) return;
    if (!apiClient.getToken()) {
      setOfflineSyncError('Sign in online before syncing queued work.');
      return;
    }

    let queue: OfflineMutation[];
    try {
      queue = JSON.parse(localStorage.getItem('nina_offline_mutations') || '[]');
      if (!Array.isArray(queue)) throw new Error('Stored offline queue is not a list.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to read the offline queue.';
      setOfflineSyncError(message);
      return;
    }
    if (queue.length === 0) {
      setOfflineQueue([]);
      setOfflineSyncError(null);
      return;
    }

    isSyncingOfflineQueueRef.current = true;
    setIsSyncingOfflineQueue(true);
    setOfflineSyncError(null);
    try {
      const results: Array<{
        client_mutation_id: string;
        status: string;
        error?: unknown;
        result?: { id?: number | string; batch_no?: string; temp_batch_id?: string } | null;
      }> = [];
      for (let index = 0; index < queue.length; index += 100) {
        const res = await apiClient.syncOfflineMutations(queue.slice(index, index + 100));
        if (!res || !Array.isArray(res.results)) {
          throw new Error('The server returned an invalid sync response.');
        }
        results.push(...res.results);
      }

      const resultById = new Map(results.map(result => [result.client_mutation_id, result]));
      const confirmedSyncedIds = new Set(
        results
          .filter(result => result.status === 'PROCESSED' || result.status === 'ALREADY_PROCESSED')
          .map(result => result.client_mutation_id)
      );
      const productionBatchResults = queue
        .filter(item => item.entity_type === 'production_batch' && item.action === 'create')
        .map(item => {
          const result = resultById.get(item.client_mutation_id)?.result;
          return result?.id && result.temp_batch_id
            ? { tempId: result.temp_batch_id, id: String(result.id), batchNo: result.batch_no }
            : null;
        })
        .filter((result): result is { tempId: string; id: string; batchNo: string | undefined } => result !== null);
      if (productionBatchResults.length > 0) {
        setProductionBatches(previous => {
          const mappings = new Map(productionBatchResults.map(result => [result.tempId, result]));
          const updated = previous.map(batch => {
            const mapping = mappings.get(batch.id);
            return mapping ? {
              ...batch,
              id: mapping.id,
              batchNo: mapping.batchNo || batch.batchNo,
            } : batch;
          });
          try {
            localStorage.setItem('nina_production_batches', JSON.stringify(updated));
          } catch (error) {
            console.warn('[ERPContext] Failed to persist synced production batches:', error);
          }
          return updated;
        });
      }
      const latestQueue: OfflineMutation[] = JSON.parse(localStorage.getItem('nina_offline_mutations') || '[]');
      const remaining = latestQueue
        .filter(item => !confirmedSyncedIds.has(item.client_mutation_id))
        .map(item => {
          const result = resultById.get(item.client_mutation_id);
          if (!result) return item;
          if (result.status === 'FAILED') {
            return { ...item, last_error: typeof result.error === 'string' ? result.error : JSON.stringify(result.error) };
          }
          return item;
        });

      localStorage.setItem('nina_offline_mutations', JSON.stringify(remaining));
      setOfflineQueue(remaining);
      const failedCount = results.filter(result => result.status === 'FAILED').length;
      setOfflineSyncError(failedCount > 0
        ? `${failedCount} queued item${failedCount === 1 ? '' : 's'} failed to sync. Review the error details before retrying.`
        : null);
      console.log(`[ERPContext] Offline queue synced: ${confirmedSyncedIds.size} confirmed by API, ${remaining.length} remaining in queue.`);

      if (confirmedSyncedIds.size > 0) {
        await syncBackendData();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Offline queue sync failed.';
      setOfflineSyncError(message);
      try {
        const latestQueue: OfflineMutation[] = JSON.parse(localStorage.getItem('nina_offline_mutations') || '[]');
        if (Array.isArray(latestQueue)) {
          const annotatedQueue = latestQueue.map(item => ({ ...item, last_error: message }));
          localStorage.setItem('nina_offline_mutations', JSON.stringify(annotatedQueue));
          setOfflineQueue(annotatedQueue);
        }
      } catch (storageError) {
        console.warn('[ERPContext] Failed to save offline sync error details:', storageError);
      }
      console.warn('[ERPContext] Flushing offline queue failed (offline data preserved safely):', err);
    } finally {
      isSyncingOfflineQueueRef.current = false;
      setIsSyncingOfflineQueue(false);
    }
  };

  // Monthly Volume Discount / Cashback Engine State
  const [cashbackTiers, setCashbackTiers] = useState<CashbackTier[]>(() => {
    const saved = localStorage.getItem('nina_cashback_tiers');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.warn('[ERPContext] Failed to parse nina_cashback_tiers:', e);
      }
    }
    return DEFAULT_CASHBACK_TIERS;
  });

  const [monthlyCashbacks, setMonthlyCashbacks] = useState<CustomerMonthlyCashback[]>(() => {
    const saved = localStorage.getItem('nina_monthly_cashbacks');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.warn('[ERPContext] Failed to parse nina_monthly_cashbacks:', e);
      }
    }
    return [];
  });

  const updateCashbackTiers = (tiers: CashbackTier[]) => {
    setCashbackTiers(tiers);
    localStorage.setItem('nina_cashback_tiers', JSON.stringify(tiers));
  };

  useEffect(() => {
    localStorage.setItem('nina_monthly_cashbacks', JSON.stringify(monthlyCashbacks));
  }, [monthlyCashbacks]);

  // Backup Engine
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(new Date().toISOString().split('T')[0]);
  const [weeklyBackupEnabled, setWeeklyBackupEnabled] = useState<boolean>(true);
  const [backupHistory, setBackupHistory] = useState<any[]>([]);

  // Serial Auto-Increment VAT Invoice Number (default 7563 matching physical invoice, editable by Admin)
  const [nextInvoiceNumber, setNextInvoiceNumberState] = useState<number>(() => {
    const saved = localStorage.getItem('nina_next_invoice_number');
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return 7563;
  });

  const setNextInvoiceNumber = async (num: number): Promise<void> => {
    const safeNum = Math.max(1, Math.floor(num));
    const response = await apiClient.updateSystemSettings({ official_invoice_next_number: safeNum });
    const confirmedNumber = Number(response.settings?.official_invoice_next_number);
    if (!Number.isInteger(confirmedNumber) || confirmedNumber < 1) {
      throw new Error('The server did not confirm the next official invoice number.');
    }
    setNextInvoiceNumberState(confirmedNumber);
    localStorage.setItem('nina_next_invoice_number', String(confirmedNumber));
  };

  // Serial Auto-Increment Cash Invoice Number (default 1001, distinct sequence for Cash mode sales)
  const [nextCashInvoiceNumber, setNextCashInvoiceNumberState] = useState<number>(() => {
    const saved = localStorage.getItem('nina_next_cash_invoice_number');
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return 1001;
  });

  const setNextCashInvoiceNumber = async (num: number): Promise<void> => {
    const safeNum = Math.max(1, Math.floor(num));
    const response = await apiClient.updateSystemSettings({ cash_invoice_next_number: safeNum });
    const confirmedNumber = Number(response.settings?.cash_invoice_next_number);
    if (!Number.isInteger(confirmedNumber) || confirmedNumber < 1) {
      throw new Error('The server did not confirm the next cash invoice number.');
    }
    setNextCashInvoiceNumberState(confirmedNumber);
    localStorage.setItem('nina_next_cash_invoice_number', String(confirmedNumber));
  };

  // POS Cart State
  const [cartItems, setCartItems] = useState<SaleCartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK' | 'CREDIT'>('CASH');
  const [paymentChannel, setPaymentChannel] = useState<'CASH' | 'BANK'>('CASH');
  const [settlementStatus, setSettlementStatus] = useState<'PAID' | 'DEBT'>('DEBT');

  // Reactively recompute cart item VAT & payables when payment channel or active manager mode changes
  useEffect(() => {
    const activeChan = systemScope === 'official' ? 'BANK' : (systemScope === 'cash' ? 'CASH' : (currentUser.vatMode === 'VAT' ? 'BANK' : (currentUser.vatMode === 'NON_VAT' ? 'CASH' : paymentChannel)));
    const isVatActive = activeChan === 'BANK';
    const newVatRate = isVatActive ? 0.075 : 0;
    setCartItems(prev => prev.map(item => {
      const discAmount = item.total * (item.discountPercent / 100);
      const taxable = item.total - discAmount;
      const vatAmount = taxable * newVatRate;
      return {
        ...item,
        vatRate: newVatRate,
        payable: Math.round((taxable + vatAmount) * 100) / 100
      };
    }));
  }, [paymentChannel, currentUser.vatMode, systemScope]);

  // Inactivity Timer Reference
  const idleTimerRef = useRef<any>(null);

  // Helper to persist user state changes
  const saveCurrentUser = (user: User) => {
    const role = user.role;
    const rTitle = formatRoleTitle(role, user.vatMode, user.roleTitle);
    const cleanUser = {
      ...user,
      role,
      roleTitle: rTitle
    };
    setCurrentUser(cleanUser);
    localStorage.setItem('nina_current_user', JSON.stringify(cleanUser));
  };

  // Authentication Handlers with Dual-Mode Online / Offline Cached Login
  const login = async (usernameInput: string, passwordInput: string): Promise<boolean> => {
    const normalizedInput = usernameInput.trim().toLowerCase();

    // 1. First, attempt Online Authentication with Laravel API
    try {
      const res = await apiClient.login(usernameInput, passwordInput);
      if (res && res.token) {
        setIsAuthenticated(true);
        localStorage.setItem('nina_authenticated', 'true');
        setIsBackendConnected(true);

        if (res.user) {
          const uRole: Role = (res.user.role as Role) || 'sales_manager';
          const uname = (res.user.username || normalizedInput).toLowerCase();
          const channel = res.user.channel_access || res.user.channelAccess;
          const uVatMode: 'ALL' | 'VAT' | 'NON_VAT' = 
            systemScope === 'official' 
              ? 'VAT' 
              : systemScope === 'cash' 
              ? 'NON_VAT' 
              : (res.user.vatMode || res.user.vat_mode || (uRole === 'admin' || uRole === 'general_manager' ? 'ALL' : 'VAT'));

          const uRoleTitle = uRole === 'admin'
            ? 'System Administrator'
            : formatRoleTitle(uRole, uVatMode, res.user.roleTitle || res.user.role_title);

          const formattedUser: User = {
            id: String(res.user.id),
            name: res.user.name,
            username: res.user.username || normalizedInput,
            email: res.user.email || `${res.user.username || normalizedInput}@ninaplast.com`,
            code: res.user.code || `EMP-${res.user.id}`,
            role: uRole,
            roleTitle: uRoleTitle,
            avatarUrl: res.user.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(res.user.name)}&background=091426&color=fff`,
            permissions: Array.isArray(res.user.permissions) ? res.user.permissions : [],
            status: res.user.status || 'Active',
            vatMode: uVatMode,
            channelAccess: (channel || res.user.channel_access || res.user.channelAccess || (uRole === 'admin' ? 'ALL' : (systemScope === 'official' ? 'OFFICIAL' : 'CASH')))
          };
          saveCurrentUser(formattedUser);

          // Cache credentials securely in Offline Users Vault for future offline logins
          try {
            const salt = generateUUID();
            const passwordHash = await hashCredential(passwordInput, salt);
            saveOfflineUserToVault({
              username: (res.user.username || normalizedInput).toLowerCase(),
              email: (res.user.email || '').toLowerCase(),
              name: res.user.name,
              passwordHash,
              salt,
              user: formattedUser,
              token: res.token,
              lastLoginAt: new Date().toISOString()
            });
          } catch (cacheErr) {
            console.warn('[ERPContext] Failed to cache user credentials for offline login:', cacheErr);
          }

          logAuditEvent({
            action: 'AUTH_LOGIN',
            category: 'AUTHENTICATION',
            priority: 'LOW',
            details: `User ${formattedUser.name} (${formattedUser.roleTitle}) logged in via Online Server.`,
            actorOverride: { id: formattedUser.id, name: formattedUser.name, role: formattedUser.roleTitle }
          });
        }
        syncBackendData().catch(() => {});
        return true;
      }
      return false;
    } catch (err: any) {
      // Check if server rejected credentials (401/422) vs backend being unreachable
      const errMsg = (err?.message || '').toLowerCase();
      const isAuthRejection = errMsg.includes('401') || errMsg.includes('unauthorized') || errMsg.includes('invalid credentials');

      const isNetworkDown = !navigator.onLine || 
        errMsg.includes('fetch') || 
        errMsg.includes('network') || 
        errMsg.includes('failed') || 
        errMsg.includes('refused') ||
        errMsg.includes('offline');

      if (isAuthRejection && !isNetworkDown) {
        logAuditEvent({
          action: 'AUTH_FAILED',
          category: 'AUTHENTICATION',
          priority: 'HIGH',
          details: `Failed authentication attempt for username "${usernameInput}". Server rejected credentials.`,
          actorOverride: { id: 'unauthenticated', name: usernameInput, role: 'Visitor' }
        });
        return false;
      }

      // 2. Offline Fallback: If backend is unreachable, check Cached Offline Users Vault
      if (isNetworkDown || !isBackendConnected) {
        console.info('[ERPContext] Backend unreachable. Checking offline cached credentials for:', normalizedInput);
        const vault = getOfflineUsersVault();
        const matched = vault.find(u => 
          u.username.toLowerCase() === normalizedInput ||
          (u.email && u.email.toLowerCase() === normalizedInput)
        );

        if (!matched) {
          throw new Error('Offline login unavailable: You have never logged in on this device while connected to the server.');
        }

        // Check channel access offline
        if (
          (matched.user.channelAccess === 'OFFICIAL' && (systemScope === 'cash' || systemScope === 'merged')) ||
          (matched.user.channelAccess === 'CASH' && (systemScope === 'official' || systemScope === 'merged')) ||
          (systemScope === 'merged' && matched.user.role !== 'admin' && matched.user.role !== 'general_manager')
        ) {
          throw new Error('Access denied.');
        }

        // Verify password against cached hash
        const computedHash = await hashCredential(passwordInput, matched.salt);
        if (computedHash === matched.passwordHash) {
          console.log('[ERPContext] Offline cached authentication successful for:', matched.name);
          setIsAuthenticated(true);
          localStorage.setItem('nina_authenticated', 'true');
          const offlineUser = {
            ...matched.user,
            vatMode: systemScope === 'official' ? ('VAT' as const) : (systemScope === 'cash' ? ('NON_VAT' as const) : matched.user.vatMode),
            channelAccess: systemScope === 'official' ? ('OFFICIAL' as const) : (systemScope === 'cash' ? ('CASH' as const) : matched.user.channelAccess),
            roleTitle: matched.user.role === 'admin'
              ? 'System Administrator'
              : matched.user.roleTitle
          };
          saveCurrentUser(offlineUser);
          if (matched.token) {
            localStorage.setItem('nina_api_token', matched.token);
          }
          setIsBackendConnected(false);

          logAuditEvent({
            action: 'AUTH_LOGIN_OFFLINE',
            category: 'AUTHENTICATION',
            priority: 'LOW',
            details: `User ${matched.name} (${matched.user.roleTitle}) logged in via Cached Offline Vault.`,
            actorOverride: { id: matched.user.id, name: matched.name, role: matched.user.roleTitle }
          });

          return true;
        } else {
          logAuditEvent({
            action: 'AUTH_FAILED_OFFLINE',
            category: 'AUTHENTICATION',
            priority: 'HIGH',
            details: `Failed offline password attempt for username "${usernameInput}".`,
            actorOverride: { id: matched.user.id, name: matched.name, role: matched.user.roleTitle }
          });
          return false;
        }
      }

      console.error('[ERPContext] API login failed:', err);
      throw err;
    }
  };

  const logout = () => {
    const wasAuthed = isAuthenticated || !!localStorage.getItem('nina_api_token') || !!localStorage.getItem('nina_authenticated');
    logAuditEvent({
      action: 'AUTH_LOGOUT',
      category: 'AUTHENTICATION',
      priority: 'LOW',
      details: `User ${currentUser.name || 'Staff'} (${currentUser.roleTitle || 'Logged in'}) logged out.`,
    });
    localStorage.removeItem('nina_authenticated');
    localStorage.removeItem('nina_api_token');
    localStorage.removeItem('nina_current_user');
    clearCart();
    setPaymentChannel('CASH');
    setIsAuthenticated(false);
    setCurrentUser(EMPTY_USER);
    if (wasAuthed) {
      apiClient.logout().catch(() => {});
    }
  };

  useEffect(() => {
    apiClient.setOnUnauthorized(() => {
      console.warn('[ERPContext] 401 Session Expired. Logging out.');
      logout();
    });
  }, []);

  // Inactivity Auto-Lock Monitor (30 min idle lock)
  useEffect(() => {
    if (!isAuthenticated) return;

    const resetIdleTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        console.warn('[ERPContext] Inactivity timeout reached (30 min). Locking session for security.');
        logout();
      }, 30 * 60 * 1000); // 30 minutes
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, resetIdleTimer));
    resetIdleTimer();

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach(e => window.removeEventListener(e, resetIdleTimer));
    };
  }, [isAuthenticated]);

  function ucfirst(str: string) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
  }

  // Sync with Backend API
  const syncBackendData = async () => {
    try {
      if (!apiClient.getToken()) {
        return;
      }

      const apiProducts = await apiClient.getProducts();
      if (Array.isArray(apiProducts)) {
        const mappedProds: Product[] = apiProducts.map((p: any) => ({
          id: String(p.id),
          sku: p.sku,
          name: p.name,
          category: p.category || 'GENERAL',
          unitPrice: (p.unit_price !== null && p.unit_price !== undefined && p.unit_price !== '' && !isNaN(parseFloat(p.unit_price)) && parseFloat(p.unit_price) > 0)
            ? parseFloat(p.unit_price)
            : null,
          official_price: parseFloat(p.official_price) || 0,
          cash_price: parseFloat(p.cash_price) || 0,
          costPerUnit: parseFloat(p.cost_price) || 0,
          stockQuantity: parseFloat(p.stock_qty) || 0,
          official_stock: parseFloat(p.official_stock) || 0,
          cash_stock: parseFloat(p.cash_stock) || 0,
          total_stock: parseFloat(p.total_stock) || ((parseFloat(p.official_stock) || 0) + (parseFloat(p.cash_stock) || 0)),
          is_cover: Boolean(p.is_cover),
          parent_product_id: p.parent_product_id ? String(p.parent_product_id) : null,
          unit: p.unit || 'dz',
          reorderPoint: parseFloat(p.reorder_level) || 10,
          location: p.location || 'Factory Store Bay A'
        }));
        setProducts(mappedProds);
      }

      const apiCust = await apiClient.getCustomers();
      if (Array.isArray(apiCust)) {
        const mappedCust: Customer[] = apiCust.map((c: any) => ({
          id: String(c.id),
          name: c.name,
          company: c.company || undefined,
          tin: c.tin || undefined,
          phone: c.phone || 'N/A',
          email: c.email || undefined,
          address: c.address || undefined,
          openingDebt: parseFloat(c.opening_debt) || 0,
          official_opening_debt: parseFloat(c.official_opening_debt) || 0,
          cash_opening_debt: parseFloat(c.cash_opening_debt) || 0,
          official_balance: parseFloat(c.official_balance) || 0,
          cash_balance: parseFloat(c.cash_balance) || 0,
          merged_balance: parseFloat(c.merged_balance) || 0,
          official_purchases: parseFloat(c.official_purchases) || 0,
          cash_purchases: parseFloat(c.cash_purchases) || 0,
          total_purchases: parseFloat(c.total_purchases) || 0,
          official_paid: parseFloat(c.official_paid) || 0,
          cash_paid: parseFloat(c.cash_paid) || 0,
          total_paid: parseFloat(c.total_paid) || 0,
          createdAt: c.created_at ? c.created_at.split('T')[0] : new Date().toISOString().split('T')[0]
        }));
        setCustomers(mappedCust.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));
      }

      await refreshSystemSettings();

      const apiProd = await apiClient.getProductionBatches();
      if (Array.isArray(apiProd)) {
        const mappedBatches: ProductionBatch[] = apiProd.map((b: any) => ({
          id: String(b.id),
          batchNo: b.batch_no,
          channel: (String(b.channel || 'OFFICIAL').toUpperCase() === 'CASH' ? 'CASH' : 'OFFICIAL'),
          time: b.time || '10:00',
          date: b.date || new Date().toISOString().split('T')[0],
          productId: String(b.product_id),
          productName: (b.product && b.product.name) ? b.product.name : 'Plastic Item',
          line: 'Line 1',
          quantityKg: parseFloat(b.quantity_kg) || 0,
          costPerUnitNaira: parseFloat(b.cost_per_unit_naira) || 0,
          supervisorName: b.supervisor_name || 'Supervisor',
          remarks: b.remarks || '',
          status: 'INVENTORIED'
        }));
        setProductionBatches(prev => {
          const remoteIds = new Set(mappedBatches.map(b => b.id));
          const remoteBatchNos = new Set(mappedBatches.map(b => b.batchNo));
          // Keep all local pending batches that have not yet reached the server!
          const pendingLocalBatches = prev.filter(b => !remoteIds.has(b.id) && !remoteBatchNos.has(b.batchNo));
          const merged = [...pendingLocalBatches, ...mappedBatches];
          try {
            localStorage.setItem('nina_production_batches', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        });
      }

      const apiExp = await apiClient.getExpenses();
      if (Array.isArray(apiExp)) {
        const mappedExp: ExpenseRecord[] = apiExp.map((e: any) => ({
          id: String(e.id),
          referenceNo: e.reference_no,
          category: e.category,
          description: e.description,
          amount: parseFloat(e.amount) || 0,
          date: e.date || new Date().toISOString().split('T')[0],
          time: '12:00',
          department: 'Operations',
          paymentMethod: e.payment_method || 'CASH',
          spentBy: e.spent_by || 'Admin',
          loggedBy: e.spent_by || 'Admin',
          status: e.status || 'Approved'
        }));
        setExpenses(mappedExp);
      }

      const apiTx = await apiClient.getTransactions();
      if (Array.isArray(apiTx)) {
        const mappedSales: Transaction[] = apiTx.map((t: any) => {
          const rawRecNo = t.receipt_no ? String(t.receipt_no) : String(t.id);
          // If recNo contains an old date/timestamp hash like -20261024-, discard it
          const cleanRecNo = (/-\d{8}-/i.test(rawRecNo)) ? String(t.id) : rawRecNo;
          const displayId = cleanRecNo;

          return {
            id: displayId,
            receiptNo: cleanRecNo,
            customerName: t.customer_name || 'Walk-in Customer',
            customerId: t.customer_id ? String(t.customer_id) : undefined,
            date: t.date || (t.created_at ? t.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
            time: t.time || '12:00',
            items: Array.isArray(t.items) ? t.items.map((i: any) => ({
              productId: String(i.product_id),
              sku: i.sku || 'ITEM',
              name: i.product_name || 'Product',
              unitPrice: parseFloat(i.unit_price) || 0,
              qty: parseFloat(i.quantity) || 1,
              discountPercent: parseFloat(i.discount_percent) || 0,
              vatRate: parseFloat(i.vat_rate) || 0,
              total: parseFloat(i.total_price) || 0,
              payable: parseFloat(i.payable_price) || 0
            })) : [],
            subtotal: parseFloat(t.subtotal) || 0,
            vatTotal: parseFloat(t.vat_amount) || 0,
            discountTotal: parseFloat(t.discount_amount) || 0,
            grandTotal: parseFloat(t.payable_amount) || 0,
            amountPaid: parseFloat(t.amount_paid) || 0,
            debtAmount: Math.max(0, (parseFloat(t.payable_amount) || 0) - (parseFloat(t.amount_paid) || 0)),
            changeDue: parseFloat(t.change_due) || 0,
            paymentMethod: t.payment_method || 'CASH',
            paymentChannel: (t.payment_channel || (t.payment_method === 'BANK' ? 'BANK' : 'CASH')) as 'BANK' | 'CASH',
            settlementStatus: (t.settlement_status || (t.payment_method === 'CREDIT' || (parseFloat(t.amount_paid) < parseFloat(t.payable_amount)) ? 'DEBT' : 'PAID')) as 'PAID' | 'DEBT',
            isVat: t.is_vat ?? (parseFloat(t.vat_amount) > 0 || t.payment_channel === 'BANK' || t.payment_method === 'BANK'),
            vatMode: t.vat_mode || (t.payment_channel === 'BANK' || t.payment_method === 'BANK' ? 'VAT' : 'NON_VAT'),
            cashierName: t.cashier_name || 'System Admin',
            status: t.status === 'COMPLETED' ? 'Completed' : (t.status === 'UNPAID' ? 'Unpaid' : (t.status === 'PARTIALLY_PAID' ? 'Partially Paid' : (t.status || 'Completed'))),
            vatNumber: t.vat_number || undefined,
            submissionStatus: 'UNSUBMITTED',
            pickupStatus: 'PENDING'
          };
        });

        const pickupMeta = (() => {
          try {
            return JSON.parse(localStorage.getItem('nina_sales_pickup_meta') || '{}');
          } catch {
            return {};
          }
        })();

        const deletedSalesMeta = (() => {
          try {
            return JSON.parse(localStorage.getItem('nina_deleted_sales_meta') || '{}');
          } catch {
            return {};
          }
        })();

        const editedSalesMeta = (() => {
          try {
            return JSON.parse(localStorage.getItem('nina_edited_sales_meta') || '{}');
          } catch {
            return {};
          }
        })();

        setSales(prev => {
          const prevMap = new Map<string, Transaction>();
          for (const item of prev) {
            if (item.id) prevMap.set(String(item.id), item);
            if (item.receiptNo) prevMap.set(String(item.receiptNo), item);
          }
          return mappedSales.map(s => {
            const existing = prevMap.get(String(s.id)) || (s.receiptNo ? prevMap.get(String(s.receiptNo)) : undefined);
            const meta = pickupMeta[String(s.id)] || (s.receiptNo ? pickupMeta[String(s.receiptNo)] : undefined);
            const delMeta = deletedSalesMeta[String(s.id)] || (s.receiptNo ? deletedSalesMeta[String(s.receiptNo)] : undefined);
            const edited = editedSalesMeta[String(s.id)] || (s.receiptNo ? editedSalesMeta[String(s.receiptNo)] : undefined);

            const isDeleted = existing?.isDeleted || Boolean(delMeta) || s.status === 'Cancelled' || s.status === 'Voided';
            const status = isDeleted ? 'Cancelled' : (edited?.status || existing?.status || s.status);
            const pickupStatus = existing?.pickupStatus || meta?.pickupStatus || 'PENDING';
            const pickedUpAt = existing?.pickedUpAt || meta?.pickedUpAt;
            const pickupManifestNo = existing?.pickupManifestNo || meta?.pickupManifestNo;

            return {
              ...s,
              ...(edited || {}),
              status,
              isDeleted,
              deletedAt: existing?.deletedAt || delMeta?.deletedAt,
              deletedBy: existing?.deletedBy || delMeta?.deletedBy,
              submissionStatus: existing?.submissionStatus || 'UNSUBMITTED',
              submittedAt: existing?.submittedAt,
              submittedBy: existing?.submittedBy,
              pickupStatus,
              pickedUpAt,
              pickupManifestNo
            };
          });
        });
      }

      const apiLedger = await apiClient.getAllLedgerEntries();
      if (Array.isArray(apiLedger)) {
        const mappedLedger: CustomerLedgerEntry[] = apiLedger.map((l: any) => ({
          id: String(l.id),
          customerId: String(l.customer_id),
          customerName: l.customer_name,
          channel: l.channel,
          date: l.date || new Date().toISOString().split('T')[0],
          time: l.time || '10:00',
          type: l.type as any,
          referenceNo: l.reference_no,
          description: l.description,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
          runningBalance: parseFloat(l.running_balance) || 0,
          paymentMethod: l.payment_method || 'CASH',
          isVat: l.channel === 'official' || l.is_vat === true || l.payment_method === 'BANK' || l.vat_mode === 'VAT',
          vatMode: l.channel === 'official' ? 'VAT' : (l.channel === 'cash' ? 'NON_VAT' : (l.vat_mode || (l.payment_method === 'BANK' ? 'VAT' : 'NON_VAT'))),
          recordedBy: l.recorded_by || 'System Admin',
          notes: l.notes || undefined
        }));
        setLedgerEntries(mappedLedger);
      }

      const apiPay = await apiClient.getAllCustomerPayments();
      if (Array.isArray(apiPay)) {
        const mappedPay: CustomerPayment[] = apiPay.map((p: any) => ({
          id: String(p.id),
          paymentNo: p.payment_no,
          customerId: String(p.customer_id),
          customerName: p.customer_name,
          channel: p.channel,
          date: p.date,
          time: p.time,
          amount: parseFloat(p.amount) || 0,
          paymentMethod: p.payment_method,
          isVat: p.channel === 'official' || p.payment_method === 'BANK' || p.payment_method === 'CHEQUE',
          vatMode: p.channel === 'official' ? 'VAT' : (p.channel === 'cash' ? 'NON_VAT' : ((p.payment_method === 'BANK' || p.payment_method === 'CHEQUE') ? 'VAT' : 'NON_VAT')),
          referenceNo: p.reference_no,
          notes: p.notes || undefined,
          receivedBy: p.received_by || 'System Admin',
          balanceBefore: parseFloat(p.balance_before) || 0,
          balanceAfter: parseFloat(p.balance_after) || 0
        }));
        setCustomerPayments(mappedPay);
      }

      // Sync Users from backend API (Admin only)
      try {
        if (currentUser.role === 'admin') {
          const apiUsers = await apiClient.getUsers();
          if (Array.isArray(apiUsers) && apiUsers.length > 0) {
            const mappedUsers: User[] = apiUsers.map((u: any) => {
              const role: Role = u.role || 'sales_manager';
              const uname = (u.username || '').toLowerCase();
              const vm: 'ALL' | 'VAT' | 'NON_VAT' = u.vatMode || u.vat_mode || (uname === 'rahama' || uname.includes('cash') ? 'NON_VAT' : (uname === 'danjuma' || uname.includes('bank') ? 'VAT' : 'ALL'));
              const rTitle = formatRoleTitle(role, vm, u.roleTitle);
              return {
                id: String(u.id),
                name: u.name,
                username: u.username,
                email: u.email,
                code: u.code || `EMP-${u.id}`,
                role,
                roleTitle: rTitle,
                avatarUrl: u.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&background=091426&color=fff`,
                permissions: Array.isArray(u.permissions) ? u.permissions : [],
                status: u.status || 'Active',
                vatMode: vm
              };
            });
            setUsers(mappedUsers);
            localStorage.setItem('nina_users_cache', JSON.stringify(mappedUsers));

            // Also keep active currentUser updated with backend
            if (currentUser.id) {
              const freshCurrent = mappedUsers.find(u => u.id === currentUser.id || u.username?.toLowerCase() === currentUser.username?.toLowerCase());
              if (freshCurrent && (freshCurrent.vatMode !== currentUser.vatMode || freshCurrent.role !== currentUser.role || freshCurrent.roleTitle !== currentUser.roleTitle || freshCurrent.name !== currentUser.name)) {
                saveCurrentUser(freshCurrent);
              }
            }
          }
        }
      } catch (userErr) {
        // Non-admin or offline, keep cached/initial users
        console.debug('[ERPContext] Users fetch skipped or failed:', userErr);
      }

      setIsBackendConnected(true);
      flushOfflineQueue().catch(() => {});
    } catch (err: any) {
      console.warn('[ERPContext] API sync failed, relying on offline local state:', err?.message || err);
      setIsBackendConnected(false);
    }
  };

  // Strong Persistent Disk Mirroring (survives sudden power off, shutdown, and system restarts)
  useEffect(() => {
    if (users.length > 0) {
      localStorage.setItem('nina_users_cache', JSON.stringify(users));
    }
  }, [users]);
  useEffect(() => {
    if (products.length > 0) {
      localStorage.setItem('nina_products', JSON.stringify(products));
    }
  }, [products]);

  // Automatically synchronize inventory balance formula: Available = (Opening + Produced) - Sold
  useEffect(() => {
    if (products.length > 0) {
      const computedInv = computeInventoryRecords(products, productionBatches, sales, systemScope);
      setInventory(computedInv);
      try {
        localStorage.setItem('nina_inventory', JSON.stringify(computedInv));
      } catch (e) {
        console.warn('[ERPContext] Failed to persist computed inventory:', e);
      }
    }
  }, [products, productionBatches, sales, systemScope]);

  useEffect(() => {
    if (sales.length > 0) {
      localStorage.setItem('nina_sales', JSON.stringify(sales));
    }
  }, [sales]);

  useEffect(() => {
    if (customers.length > 0) {
      localStorage.setItem('nina_customers', JSON.stringify(customers));
    }
  }, [customers]);

  useEffect(() => {
    if (ledgerEntries.length > 0) {
      localStorage.setItem('nina_ledger_entries', JSON.stringify(ledgerEntries));
    }
  }, [ledgerEntries]);

  useEffect(() => {
    if (customerPayments.length > 0) {
      localStorage.setItem('nina_customer_payments', JSON.stringify(customerPayments));
    }
  }, [customerPayments]);

  useEffect(() => {
    if (productionBatches.length > 0) {
      localStorage.setItem('nina_production_batches', JSON.stringify(productionBatches));
    }
  }, [productionBatches]);

  useEffect(() => {
    if (expenses.length > 0) {
      localStorage.setItem('nina_expenses', JSON.stringify(expenses));
    }
  }, [expenses]);

  useEffect(() => {
    if (alerts.length > 0) {
      localStorage.setItem('nina_critical_alerts', JSON.stringify(alerts));
    }
  }, [alerts]);

  // Startup: periodic health check
  useEffect(() => {
    // Check backend health immediately and periodically
    const verifyHealth = async () => {
      const isHealthy = await apiClient.checkHealth();
      setIsBackendConnected(isHealthy);
      if (isHealthy && offlineQueue.length > 0) {
        flushOfflineQueue().catch(() => {});
      }
    };

    verifyHealth();
    const interval = setInterval(verifyHealth, 10000);
    return () => clearInterval(interval);
  }, [offlineQueue.length]);

  useEffect(() => {
    if (apiClient.getToken()) {
      syncBackendData();
    }

    const handleOnline = () => {
      console.log('[ERPContext] Online status detected. Draining offline mutation queue...');
      flushOfflineQueue().catch(() => {});
      if (apiClient.getToken()) {
        syncBackendData();
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;

    const refreshSharedCoverSettings = async () => {
      if (!apiClient.getToken()) return;

      try {
        const apiProducts = await apiClient.getProducts();
        if (!Array.isArray(apiProducts)) return;

        const settingsByProductId = new Map<string, { isCover: boolean; parentProductId: string | null }>();
        apiProducts.forEach((product: any) => {
          settingsByProductId.set(String(product.id), {
            isCover: Boolean(product.is_cover),
            parentProductId: product.parent_product_id ? String(product.parent_product_id) : null,
          });
        });

        setProducts(previous => previous.map(product => {
          const settings = settingsByProductId.get(String(product.id));
          if (!settings) return product;

          return {
            ...product,
            is_cover: settings.isCover,
            parent_product_id: settings.parentProductId,
          };
        }));
      } catch (error) {
        console.warn('[ERPContext] Failed to refresh shared cover settings:', error);
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshSharedCoverSettings();
      }
    };

    const interval = window.setInterval(refreshWhenVisible, 15000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [isAuthenticated]);

  const toggleSidebar = () => setIsSidebarCollapsed(prev => !prev);

  // Permission Verification Helper
  const hasPermission = (permission: Permission): boolean => {
    if (!isAuthenticated || !currentUser.id) return false;
    if (permission === 'view_production' || permission === 'record_production') return true;
    if (permission === 'view_inventory' || permission === 'view_products') return true;
    if (currentUser.role === 'admin') return true;
    if (currentUser.role === 'general_manager') {
      // General Manager CANNOT access user management, settings PIN, or system logs
      if (['manage_users', 'view_users', 'manage_settings', 'view_settings', 'view_system_logs'].includes(permission)) {
        return false;
      }
    }
    return Array.isArray(currentUser.permissions) && currentUser.permissions.includes(permission);
  };

  const addUser = async (userData: Omit<User, 'id'>, password: string, username?: string) => {
    if (!hasPermission('manage_users')) return;
    if (!password || password.trim().length < 6) {
      throw new Error('A secure password with at least 6 characters is required.');
    }
    const cleanPassword = password.trim();
    const uName = (username || userData.name.toLowerCase().replace(/\s+/g, '_')).trim();
    const tempId = `u-${Date.now()}`;
    const rawRole = userData.role;
    const role: Role = (rawRole as string) === 'sales_manager' ? 'sales_cashier' : (rawRole as Role);
    const roleTitle = formatRoleTitle(role, userData.vatMode, userData.roleTitle);
    const newU: User = { ...userData, id: tempId, username: uName, role, roleTitle };
    setUsers(prev => [...prev, newU]);

    // Cache to offline vault
    try {
      const salt = generateUUID();
      const passwordHash = await hashCredential(cleanPassword, salt);
      saveOfflineUserToVault({
        username: uName,
        email: userData.email.toLowerCase(),
        name: userData.name,
        passwordHash,
        salt,
        user: newU,
        lastLoginAt: new Date().toISOString()
      });
    } catch (e) {
      console.warn('[ERPContext] Failed to save offline user to vault:', e);
    }

    // Call backend API
    try {
      const resp: any = await apiClient.createUser({
        name: userData.name,
        username: uName,
        email: userData.email,
        password: cleanPassword,
        role: userData.role,
        vat_mode: userData.vatMode || 'ALL',
        permissions: userData.permissions,
      });
      if (resp && resp.user && resp.user.id) {
        setUsers(prev => prev.map(u => u.id === tempId ? { ...u, id: String(resp.user.id) } : u));
      }
    } catch (apiErr) {
      console.warn('[ERPContext] Failed to create user in backend (saved locally):', apiErr);
    }
  };

  const updateUserPermissions = async (userId: string, newPermissions: Permission[]) => {
    if (!hasPermission('manage_users')) return;
    setUsers(prev => prev.map(u => u.id === userId ? { ...u, permissions: newPermissions } : u));
    if (currentUser.id === userId) {
      setCurrentUser(prev => ({ ...prev, permissions: newPermissions }));
    }
    try {
      const numericId = parseInt(userId.replace(/^u-/, ''), 10);
      if (!isNaN(numericId)) {
        await apiClient.updateUser(numericId, { permissions: newPermissions });
      }
    } catch (err) {
      console.warn('[ERPContext] Failed to update user permissions in backend:', err);
    }
  };

  const toggleUserStatus = async (userId: string) => {
    if (!hasPermission('manage_users')) return;
    let nextStatus: 'Active' | 'Inactive' = 'Active';
    setUsers(prev => prev.map(u => {
      if (u.id === userId) {
        nextStatus = u.status === 'Active' ? 'Inactive' : 'Active';
        return { ...u, status: nextStatus };
      }
      return u;
    }));
    try {
      const numericId = parseInt(userId.replace(/^u-/, ''), 10);
      if (!isNaN(numericId)) {
        await apiClient.updateUser(numericId, { status: nextStatus });
      }
    } catch (err) {
      console.warn('[ERPContext] Failed to toggle user status in backend:', err);
    }
  };

  const updateUserProfile = async (userId: string, data: { name?: string; username?: string; password?: string; role?: Role | 'sales_manager'; vatMode?: 'VAT' | 'NON_VAT' | 'ALL'; permissions?: Permission[] }) => {
    const cleanName = data.name?.trim();
    const cleanUsername = data.username?.trim();
    const cleanPassword = data.password?.trim();

    if (cleanPassword && cleanPassword.length < 6) {
      throw new Error('A secure password with at least 6 characters is required.');
    }

    let targetUser = users.find(u => u.id === userId);
    if (!targetUser && currentUser.id === userId) {
      targetUser = currentUser;
    }
    if (!targetUser) {
      throw new Error('User not found.');
    }

    const newName = cleanName || targetUser.name;
    const newUsername = cleanUsername || targetUser.username;
    const rawRole = data.role !== undefined ? data.role : targetUser.role;
    const newRole: Role = rawRole === 'sales_manager' ? 'sales_cashier' : rawRole;
    const newVatMode = data.vatMode !== undefined ? data.vatMode : (targetUser.vatMode || 'ALL');
    const newRoleTitle = formatRoleTitle(newRole, newVatMode);
    const newPermissions = data.permissions !== undefined ? data.permissions : targetUser.permissions;

    // Check duplicate username if username is being changed
    if (cleanUsername && cleanUsername.toLowerCase() !== (targetUser.username || '').toLowerCase()) {
      const exists = users.some(u => u.id !== userId && (u.username || '').toLowerCase() === cleanUsername.toLowerCase());
      if (exists) {
        throw new Error(`Username "${cleanUsername}" is already taken. Please choose another.`);
      }
    }

    // 1. Update in-memory state for users
    setUsers(prev => prev.map(u => {
      if (u.id === userId) {
        return {
          ...u,
          name: newName,
          username: newUsername,
          role: newRole,
          roleTitle: newRoleTitle,
          vatMode: newVatMode,
          permissions: newPermissions,
          avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(newName)}&background=091426&color=fff`
        };
      }
      return u;
    }));

    // 2. If it is the currently authenticated user, update currentUser
    if (currentUser.id === userId) {
      const updatedCurrent: User = {
        ...currentUser,
        name: newName,
        username: newUsername,
        role: newRole,
        roleTitle: newRoleTitle,
        vatMode: newVatMode,
        permissions: newPermissions,
        avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(newName)}&background=091426&color=fff`
      };
      saveCurrentUser(updatedCurrent);
    }

    // 3. Update Cached Offline Users Vault
    try {
      const vault = getOfflineUsersVault();
      const vaultIdx = vault.findIndex(u => 
        (u.user && u.user.id === userId) ||
        u.username.toLowerCase() === (targetUser?.username || '').toLowerCase()
      );

      let salt = vaultIdx >= 0 ? vault[vaultIdx].salt : generateUUID();
      let passHash = vaultIdx >= 0 ? vault[vaultIdx].passwordHash : '';

      if (cleanPassword) {
        salt = generateUUID();
        passHash = await hashCredential(cleanPassword, salt);
      }

      saveOfflineUserToVault({
        username: newUsername.toLowerCase(),
        email: (targetUser.email || `${newUsername}@ninaplast.com`).toLowerCase(),
        name: newName,
        passwordHash: passHash,
        salt,
        user: {
          ...targetUser,
          name: newName,
          username: newUsername,
          role: newRole,
          roleTitle: newRoleTitle,
          vatMode: newVatMode,
          permissions: newPermissions
        },
        lastLoginAt: new Date().toISOString()
      });
    } catch (vaultErr) {
      console.warn('[ERPContext] Failed to update offline vault:', vaultErr);
    }

    // 4. Update Remote Backend if connected
    try {
      const numericId = parseInt(userId.replace(/^u-/, ''), 10);
      const apiPayload: any = {
        name: newName,
        username: newUsername,
        role: newRole,
        vat_mode: newVatMode,
        permissions: newPermissions
      };
      if (cleanPassword) {
        apiPayload.password = cleanPassword;
      }
      if (!isNaN(numericId)) {
        await apiClient.updateUser(numericId, apiPayload);
      }
    } catch (apiErr) {
      console.warn('[ERPContext] Backend user update failed (saved locally):', apiErr);
    }

    logAuditEvent({
      action: 'USER_PROFILE_UPDATED',
      category: 'AUTHENTICATION',
      priority: 'MEDIUM',
      details: `Profile updated for user "${newName}" (${newUsername}) [${newRoleTitle}]. ${cleanPassword ? 'Password was changed.' : ''}`
    });
  };

  // Navigation helpers
  const openReceipt = (tx: Transaction) => {
    setViewReceipt(tx);
    setActiveTab('receipt');
  };

  const closeReceipt = () => {
    setViewReceipt(null);
    setActiveTab('sales');
  };

  // Customer Management
  const addCustomer = (data: Omit<Customer, 'id' | 'createdAt'>): Customer => {
    const isOff = systemScope === 'official';
    const isCsh = systemScope === 'cash';
    const tempId = `cust-${Date.now()}`;
    const newCust: Customer = {
      ...data,
      id: tempId,
      official_opening_debt: isOff ? (data.openingDebt || 0) : (data.official_opening_debt || 0),
      cash_opening_debt: isCsh ? (data.openingDebt || 0) : (data.cash_opening_debt || 0),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setCustomers(prev => [...prev, newCust].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));

    const payload = {
      temp_id: tempId,
      name: data.name,
      company: data.company,
      tin: data.tin?.trim() || null,
      phone: data.phone,
      email: data.email,
      address: data.address,
      category: data.category || 'RETAIL',
      credit_limit: data.creditLimit || 0,
      opening_debt: data.openingDebt || 0,
      official_opening_debt: isOff ? (data.openingDebt || 0) : (data.official_opening_debt || 0),
      cash_opening_debt: isCsh ? (data.openingDebt || 0) : (data.cash_opening_debt || 0),
    };

    apiClient.createCustomer(payload).then(res => {
      if (res && res.id) {
        const persistedId = String(res.id);
        setCustomers(prev => prev.map(c => c.id === tempId ? { ...c, id: persistedId } : c));
        setLedgerEntries(prev => prev.map(e => e.customerId === tempId ? { ...e, customerId: persistedId } : e));
      }
    }).catch(err => {
      console.warn('[ApiClient] Failed to persist customer:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'customer',
        action: 'create',
        payload
      });
    });

    logAuditEvent({
      action: 'CREATE_CUSTOMER',
      category: 'CUSTOMERS',
      priority: 'MEDIUM',
      details: `Registered customer "${newCust.name}" (${newCust.company || 'Direct'}).`
    });

    return newCust;
  };

  const updateCustomer = (customerId: string, data: Partial<Customer>) => {
    const target = customers.find(c => c.id === customerId);
    if (!target) return;
    const updatedCustomer = { ...target, ...data };
    setCustomers(prev => {
      const updated = prev.map(c => c.id === customerId ? { ...c, ...data } : c);
      try {
        localStorage.setItem('nina_customers', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (data.openingDebt !== undefined) {
      setLedgerEntries(prev => {
        const hasOpening = prev.some(e => e.customerId === customerId && e.type === 'PREVIOUS_DEBT');
        if (data.openingDebt === 0) {
          return prev.filter(e => !(e.customerId === customerId && e.type === 'PREVIOUS_DEBT'));
        }
        const isAdvance = data.openingDebt! < 0;
        const amt = Math.abs(data.openingDebt!);
        if (hasOpening) {
          return prev.map(e => (e.customerId === customerId && e.type === 'PREVIOUS_DEBT') ? {
            ...e,
            debit: isAdvance ? 0 : amt,
            credit: isAdvance ? amt : 0,
            runningBalance: data.openingDebt!,
            description: isAdvance ? 'Opening advance deposit / credit balance brought forward' : 'Opening / Previous debt balance registered'
          } : e);
        }
        return prev;
      });
    }

    const customerData = {
      name: updatedCustomer.name,
      company: updatedCustomer.company,
      tin: updatedCustomer.tin?.trim() || null,
      phone: updatedCustomer.phone,
      address: updatedCustomer.address,
      status: updatedCustomer.status,
      ...(systemScope === 'official' && data.openingDebt !== undefined
        ? { official_opening_debt: data.openingDebt }
        : {}),
      ...(systemScope === 'cash' && data.openingDebt !== undefined
        ? { cash_opening_debt: data.openingDebt }
        : {}),
    };
    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'customer' &&
      item.action === 'create' &&
      item.payload.temp_id === customerId
    );
    if (pendingCreate) {
      updateOfflineMutationPayload(pendingCreate.client_mutation_id, {
        ...pendingCreate.payload,
        ...customerData,
      });
    } else {
      const numericId = parseInt(customerId.replace(/^cust-/, ''), 10);
      const targetId = Number.isNaN(numericId) ? customerId : numericId;
      apiClient.updateCustomer(targetId, customerData).catch(err => {
        console.warn('[ApiClient] Update customer failed; retaining it in the offline queue:', err);
        queueIfBackendUnavailable(err, {
          client_mutation_id: generateUUID(),
          entity_type: 'customer',
          action: 'update',
          payload: { id: targetId, data: customerData },
        });
      });
    }

    logAuditEvent({
      action: 'UPDATE_CUSTOMER',
      category: 'CUSTOMERS',
      priority: 'MEDIUM',
      details: `Updated profile details for customer "${data.name || customerId}".`
    });
  };

  const getCustomerDebtBalance = (customerId: string, targetVatMode?: 'VAT' | 'NON_VAT' | 'ALL'): number => {
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return 0;

    const activeMode = targetVatMode || (systemScope === 'official' ? 'VAT' : (systemScope === 'cash' ? 'NON_VAT' : (systemScope === 'merged' ? 'ALL' : currentUser.vatMode)));

    const isCust = (recCustId?: string, recCustName?: string) => {
      if (recCustId && recCustId === customerId) return true;
      if (recCustName) {
        const lower = recCustName.toLowerCase();
        if (lower === cust.name.toLowerCase()) return true;
        if (cust.company && lower.includes(cust.company.toLowerCase())) return true;
      }
      return false;
    };

    // POS Sales for this customer strictly filtered by channel scope
    let custSales = sales.filter(s => {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      return isCust(s.customerId, s.customerName);
    });

    if (activeMode === 'VAT') {
      custSales = custSales.filter(s => {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') return false;
        return s.vatMode === 'VAT' || s.isVat === true || (s.paymentChannel as string) === 'BANK';
      });
    } else if (activeMode === 'NON_VAT') {
      custSales = custSales.filter(s => {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) return false;
        return s.vatMode === 'NON_VAT' || (s.isVat === false && s.vatMode !== 'VAT' && (s.paymentChannel as string) !== 'BANK');
      });
    }

    const posInvoicedTotal = custSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const posAmountPaidTotal = custSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
    const posUnpaidDebt = posInvoicedTotal - posAmountPaidTotal;

    // Debt Recovery Receipts strictly filtered by channel scope
    let custPayments = customerPayments.filter(p => isCust(p.customerId, p.customerName));
    if (activeMode === 'VAT') {
      custPayments = custPayments.filter(p => {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT') return false;
        return p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT';
      });
    } else if (activeMode === 'NON_VAT') {
      custPayments = custPayments.filter(p => {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'official' || ref.startsWith('INV') || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE' || p.vatMode === 'VAT' || p.isVat) return false;
        return p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT';
      });
    }
    const recoveryPaymentsTotal = custPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // Filtered manual ledger entries (excluding auto-generated CREDIT_SALE/SALE_CREDIT, BALANCE_ALTERATION, and PAYMENT entries to avoid double-counting)
    let entries = ledgerEntries.filter(e => e.customerId === customerId && e.type !== 'CREDIT_SALE' && (e.type as string) !== 'SALE_CREDIT' && e.type !== 'PAYMENT' && e.type !== 'BALANCE_ALTERATION');
    if (activeMode === 'VAT') {
      entries = entries.filter(e => {
        const chan = String(e.channel || '').toLowerCase();
        const ref = String(e.referenceNo || e.receiptNo || e.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || e.paymentMethod === 'CASH' || e.vatMode === 'NON_VAT') return false;
        return e.channel === 'official' || e.vatMode === 'VAT' || e.paymentMethod === 'BANK' || e.isVat === true;
      });
    } else if (activeMode === 'NON_VAT') {
      entries = entries.filter(e => {
        const chan = String(e.channel || '').toLowerCase();
        const ref = String(e.referenceNo || e.receiptNo || e.id || '');
        if (chan === 'official' || ref.startsWith('INV') || e.vatMode === 'VAT' || e.isVat || e.paymentMethod === 'BANK' || e.paymentMethod === 'CHEQUE') return false;
        return e.channel === 'cash' || e.vatMode === 'NON_VAT' || e.paymentMethod === 'CASH';
      });
    }

    const manualDebits = entries.reduce((sum, e) => sum + (e.debit || 0), 0);
    const manualCredits = entries.reduce((sum, e) => sum + (e.credit || 0), 0);

    // If a PREVIOUS_DEBT entry exists in the ledger, it already accounts for cust.openingDebt
    const hasOpeningDebtEntry = entries.some(e => e.type === 'PREVIOUS_DEBT');
    let openingDebt = 0;
    if (!hasOpeningDebtEntry) {
      if (activeMode === 'VAT') {
        openingDebt = cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0);
      } else if (activeMode === 'NON_VAT') {
        openingDebt = cust.cash_opening_debt !== undefined ? cust.cash_opening_debt : 0;
      } else {
        openingDebt = (cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0)) + (cust.cash_opening_debt || 0);
      }
    }

    const totalDebits = openingDebt + posUnpaidDebt + manualDebits;
    const totalCredits = recoveryPaymentsTotal + manualCredits;

    return Math.round((totalDebits - totalCredits) * 100) / 100;
  };

  const getCustomerLedger = (customerId: string, targetVatMode?: 'VAT' | 'NON_VAT' | 'ALL'): CustomerLedgerEntry[] => {
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return [];

    const activeMode = targetVatMode || (systemScope === 'official' ? 'VAT' : (systemScope === 'cash' ? 'NON_VAT' : (systemScope === 'merged' ? 'ALL' : currentUser.vatMode)));

    const isCust = (recCustId?: string, recCustName?: string) => {
      if (recCustId && recCustId === customerId) return true;
      if (recCustName) {
        const lower = recCustName.toLowerCase();
        if (lower === cust.name.toLowerCase()) return true;
        if (cust.company && lower.includes(cust.company.toLowerCase())) return true;
      }
      return false;
    };

    const isChannelMatch = (item: { channel?: string; isVat?: boolean; vatMode?: string; paymentMethod?: string; paymentChannel?: string; receiptNo?: string; referenceNo?: string; invoiceNumber?: string; id?: string }) => {
      const chan = String(item.channel || '').toLowerCase();
      const ref = String(item.referenceNo || item.receiptNo || item.invoiceNumber || item.id || '');
      if (activeMode === 'VAT') {
        if (chan === 'cash' || ref.startsWith('CSH') || item.paymentChannel === 'CASH' || item.paymentMethod === 'CASH' || item.vatMode === 'NON_VAT') return false;
        return chan === 'official' || item.paymentChannel === 'BANK' || item.paymentMethod === 'BANK' || item.paymentMethod === 'CHEQUE' || item.vatMode === 'VAT' || item.isVat === true;
      } else if (activeMode === 'NON_VAT') {
        if (chan === 'official' || ref.startsWith('INV') || item.paymentChannel === 'BANK' || item.paymentMethod === 'BANK' || item.paymentMethod === 'CHEQUE' || item.vatMode === 'VAT' || item.isVat) return false;
        return chan === 'cash' || ref.startsWith('CSH') || item.paymentChannel === 'CASH' || item.paymentMethod === 'CASH' || item.vatMode === 'NON_VAT' || (!item.isVat && !item.paymentChannel && !item.paymentMethod);
      }
      return true;
    };

    // 1. Gather all existing manual or recorded ledger entries
    const existingEntries = ledgerEntries.filter(e => e.customerId === customerId && isChannelMatch(e));
    const recordedRefs = new Set(existingEntries.map(e => e.referenceNo || e.receiptNo || '').filter(Boolean));

    const combined: CustomerLedgerEntry[] = [...existingEntries];

    // 2. Synthesize Opening Balance if not already present
    const hasOpeningEntry = existingEntries.some(e => e.type === 'PREVIOUS_DEBT');
    const effectiveOpeningDebt = activeMode === 'VAT'
      ? (cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0))
      : activeMode === 'NON_VAT'
      ? (cust.cash_opening_debt !== undefined ? cust.cash_opening_debt : 0)
      : ((cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0)) + (cust.cash_opening_debt || 0));

    if (!hasOpeningEntry && effectiveOpeningDebt !== 0) {
      const isAdvance = effectiveOpeningDebt < 0;
      const amt = Math.abs(effectiveOpeningDebt);
      combined.push({
        id: `opening-${customerId}`,
        customerId,
        customerName: cust.name,
        date: '2026-01-01',
        time: '00:00',
        type: 'PREVIOUS_DEBT',
        referenceNo: 'OPENING-BAL',
        description: isAdvance ? 'Opening advance deposit / credit balance brought forward' : 'Opening / Previous debt balance registered',
        debit: isAdvance ? 0 : amt,
        credit: isAdvance ? amt : 0,
        runningBalance: effectiveOpeningDebt,
        isVat: activeMode === 'VAT',
        vatMode: activeMode === 'VAT' ? 'VAT' : 'NON_VAT',
        recordedBy: 'System'
      });
    }

    // 3. Synthesize Sales Invoices that are not yet in ledger
    const custSales = sales.filter(s => {
      if ((s.status as string) === 'Cancelled' || (s.status as string) === 'CANCELLED') return false;
      return isCust(s.customerId, s.customerName) && isChannelMatch(s);
    });

    for (const s of custSales) {
      const ref = s.receiptNo || s.id;
      if (!recordedRefs.has(ref) && !recordedRefs.has(s.id) && !recordedRefs.has(s.receiptNo)) {
        const spotPaid = s.amountPaid || 0;
        const debtPart = Math.max(0, s.grandTotal - spotPaid);
        const desc = spotPaid >= s.grandTotal 
          ? `Sales Checkout #${ref} (${s.items?.length || 0} items) - Paid in Full`
          : (spotPaid > 0
            ? `Sales Checkout #${ref} (${s.items?.length || 0} items) - Spot Paid: ₦${spotPaid.toLocaleString()}, Debt: ₦${debtPart.toLocaleString()}`
            : `Credit Sales Checkout #${ref} (${s.items?.length || 0} items) - Unpaid Debt`);

        combined.push({
          id: `sale-ledg-${s.id}`,
          customerId,
          customerName: cust.name,
          date: s.date ? s.date.substring(0, 10) : '2026-01-01',
          time: s.time || '10:00',
          type: 'CREDIT_SALE',
          referenceNo: ref,
          receiptNo: s.receiptNo,
          description: desc,
          debit: s.grandTotal,
          credit: spotPaid,
          runningBalance: 0,
          paymentMethod: s.paymentChannel || (s.paymentMethod as any) || 'CASH',
          isVat: s.isVat,
          vatMode: s.vatMode,
          recordedBy: s.cashierName || 'Cashier'
        });
      }
    }

    // 4. Synthesize Customer Payments not yet in ledger
    const custPayments = customerPayments.filter(p => isCust(p.customerId, p.customerName) && isChannelMatch(p));
    for (const p of custPayments) {
      const ref = p.receiptNo || p.paymentNo || p.referenceNo || p.id;
      if (!recordedRefs.has(ref) && !recordedRefs.has(p.paymentNo) && (!p.receiptNo || !recordedRefs.has(p.receiptNo))) {
        combined.push({
          id: `pay-ledg-${p.id}`,
          customerId,
          customerName: cust.name,
          date: p.date ? p.date.substring(0, 10) : '2026-01-01',
          time: p.time || '10:00',
          type: 'PAYMENT',
          referenceNo: ref,
          receiptNo: p.receiptNo,
          description: `Customer payment received via ${p.paymentMethod} ${p.bankName ? `(${p.bankName})` : ''}`,
          debit: 0,
          credit: p.amount,
          runningBalance: 0,
          paymentMethod: p.paymentMethod as any,
          bankName: p.bankName,
          isVat: p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE',
          vatMode: (p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE') ? 'VAT' : 'NON_VAT',
          recordedBy: p.receivedBy || 'Finance'
        });
      }
    }

    // 5. Sort chronologically from oldest to newest to compute running balance
    combined.sort((a, b) => {
      const dateA = `${a.date || ''} ${a.time || ''}`;
      const dateB = `${b.date || ''} ${b.time || ''}`;
      return dateA.localeCompare(dateB);
    });

    let currentBalance = 0;
    const computed = combined.map(entry => {
      currentBalance = currentBalance + (entry.debit || 0) - (entry.credit || 0);
      return {
        ...entry,
        runningBalance: Math.round(currentBalance * 100) / 100
      };
    });

    // 6. Return sorted newest first for display
    return computed.reverse();
  };

  const addPreviousDebt = (customerId: string, amount: number, notes?: string, date?: string) => {
    const customer = customers.find(c => c.id === customerId);
    if (!customer || amount === 0) return;

    const currentBal = getCustomerDebtBalance(customerId);
    const newBal = currentBal + amount;
    const now = new Date();
    const entryDate = date || now.toISOString().split('T')[0];
    const isVatActive = systemScope === 'official' || (systemScope !== 'cash' && currentUser.vatMode === 'VAT');

    const newEntry: CustomerLedgerEntry = {
      id: `ledg-ob-${Date.now()}`,
      customerId: customer.id,
      customerName: customer.name,
      channel: isVatActive ? 'official' : 'cash',
      date: entryDate,
      time: now.toTimeString().split(' ')[0].substring(0, 5),
      type: 'PREVIOUS_DEBT',
      referenceNo: `OB-${Math.floor(1000 + Math.random() * 9000)}`,
      description: `Manual ledger debt balance brought forward / added [${isVatActive ? 'VAT Mode' : 'Cash Mode'}]`,
      debit: amount,
      credit: 0,
      runningBalance: newBal,
      paymentMethod: isVatActive ? 'BANK' : 'CASH',
      isVat: isVatActive,
      vatMode: isVatActive ? 'VAT' : 'NON_VAT',
      recordedBy: currentUser.name,
      notes: notes || 'Previous manual debt recorded'
    };

    setLedgerEntries(prev => [newEntry, ...prev]);

    apiClient.addDebt({
      customerId: customer.id,
      amount,
      notes,
      date: entryDate
    }).catch(err => {
      console.warn('[ApiClient] Failed to persist opening debt balance:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'add_debt',
        action: 'create',
        payload: {
          customer_id: customer.id,
          amount,
          notes,
          date: entryDate
        }
      });
    });
  };

  const recordCustomerPayment = (data: {
    customerId: string;
    customerName?: string;
    amount: number;
    paymentMethod: 'CASH' | 'BANK' | 'CHEQUE';
    bankName?: string;
    receiptNo?: string;
    referenceNo?: string;
    notes?: string;
    date?: string;
  }): CustomerPayment => {
    const customer = customers.find(c => c.id === data.customerId);
    const customerName = customer ? customer.name : 'Customer';
    const currentBalance = getCustomerDebtBalance(data.customerId);
    const balanceAfter = currentBalance - data.amount;
    const now = new Date();
    const paymentDate = data.date || now.toISOString().split('T')[0];
    const paymentTime = now.toTimeString().split(' ')[0].substring(0, 5);
    const paymentNo = `PAY-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const receiptNo = data.receiptNo || data.referenceNo || `RCP-${Math.floor(10000 + Math.random() * 90000)}`;
    const isVatPayment = data.paymentMethod === 'BANK' || data.paymentMethod === 'CHEQUE' || systemScope === 'official' || (systemScope !== 'cash' && currentUser.vatMode === 'VAT');
    const vatMode: 'VAT' | 'NON_VAT' = isVatPayment ? 'VAT' : 'NON_VAT';
    const bankUsed = (data.paymentMethod === 'BANK' || data.paymentMethod === 'CHEQUE') ? (data.bankName || 'Bank Transfer') : undefined;

    const newPayment: CustomerPayment = {
      id: `pay-${Date.now()}`,
      paymentNo,
      receiptNo,
      customerId: data.customerId,
      customerName,
      channel: isVatPayment ? 'OFFICIAL' : 'CASH',
      date: paymentDate,
      time: paymentTime,
      amount: data.amount,
      paymentMethod: data.paymentMethod,
      bankName: bankUsed,
      isVat: isVatPayment,
      vatMode,
      referenceNo: data.referenceNo || receiptNo,
      notes: data.notes,
      receivedBy: currentUser.name,
      balanceBefore: currentBalance,
      balanceAfter
    };

    const bankDesc = bankUsed ? ` via ${bankUsed}` : ` via ${data.paymentMethod}`;

    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-pay-${Date.now()}`,
      customerId: data.customerId,
      customerName,
      channel: isVatPayment ? 'official' : 'cash',
      date: paymentDate,
      time: paymentTime,
      type: 'PAYMENT',
      referenceNo: receiptNo,
      receiptNo,
      description: `Debt payment received${bankDesc} [${vatMode}] - Receipt #${receiptNo}`,
      debit: 0,
      credit: data.amount,
      runningBalance: balanceAfter,
      paymentMethod: data.paymentMethod,
      bankName: bankUsed,
      isVat: isVatPayment,
      vatMode,
      recordedBy: currentUser.name,
      notes: data.notes
    };

    setCustomerPayments(prev => [newPayment, ...prev]);
    setLedgerEntries(prev => [ledgerEntry, ...prev]);

    apiClient.recordCustomerPayment({
      customerId: data.customerId,
      amount: data.amount,
      paymentMethod: data.paymentMethod,
      bankName: bankUsed,
      receiptNo,
      referenceNo: data.referenceNo || receiptNo,
      notes: data.notes,
      date: paymentDate
    }).catch(err => {
      console.warn('[ApiClient] Failed to record payment:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'customer_payment',
        action: 'create',
        payload: {
          customer_id: data.customerId,
          amount: data.amount,
          payment_method: data.paymentMethod,
          bank_name: bankUsed,
          receipt_no: receiptNo,
          reference_no: data.referenceNo || receiptNo,
          notes: data.notes,
          date: paymentDate
        }
      });
    });

    logAuditEvent({
      action: 'RECORD_PAYMENT',
      category: 'FINANCE',
      priority: 'MEDIUM',
      details: `Collected debt payment #${newPayment.paymentNo} of ₦${newPayment.amount.toLocaleString()} from ${customerName} (${data.paymentMethod}).`
    });

    return newPayment;
  };

  const deleteLedgerEntry = (entryId: string) => {
    setLedgerEntries(prev => prev.map(e => e.id === entryId ? { 
      ...e, 
      isDeleted: true, 
      status: 'CANCELLED',
      deletedAt: new Date().toISOString(),
      deletedBy: currentUser.name
    } : e));
  };

  const deleteCustomerPayment = (paymentId: string) => {
    const target = customerPayments.find(p => p.id === paymentId);
    setCustomerPayments(prev => prev.map(p => p.id === paymentId ? { 
      ...p, 
      isDeleted: true, 
      status: 'CANCELLED',
      deletedAt: new Date().toISOString(),
      deletedBy: currentUser.name
    } : p));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_deleted_payments_meta') || '{}');
      stored[paymentId] = { isDeleted: true, deletedAt: new Date().toISOString() };
      localStorage.setItem('nina_deleted_payments_meta', JSON.stringify(stored));
    } catch {}

    logAuditEvent({
      action: 'DELETE_PAYMENT',
      category: 'CUSTOMERS',
      priority: 'CRITICAL',
      details: `Deleted customer payment #${target?.receiptNo || target?.paymentNo || paymentId} for ${target?.customerName} (₦${target?.amount || 0}). Debt balance re-instated.`
    });
  };

  // POS Actions
  const addToCart = (productId: string, qty: number, discountPercent: number, customPrice?: number, saveAsCatalogPrice?: boolean) => {
    const product = products.find(p => p.id === productId);
    if (!product || qty <= 0) return;

    const isUnpriced = product.unitPrice === null || product.unitPrice === 0;
    const unitPrice = (customPrice !== undefined && customPrice >= 0) 
      ? customPrice 
      : (product.unitPrice ?? 0);

    // If product was unpriced and sales manager chose to save as master catalog price, update catalog
    if (saveAsCatalogPrice && isUnpriced && unitPrice > 0) {
      setProductPrice(productId, unitPrice).catch(err => console.warn('[ERPContext] setProductPrice error:', err));
    }

    const itemTotal = unitPrice * qty;
    const discAmount = itemTotal * (discountPercent / 100);
    const activeChan = systemScope === 'official' ? 'BANK' : (systemScope === 'cash' ? 'CASH' : (currentUser.vatMode === 'VAT' ? 'BANK' : (currentUser.vatMode === 'NON_VAT' ? 'CASH' : paymentChannel)));
    const isVatActive = activeChan === 'BANK';
    const vatRate = isVatActive ? 0.075 : 0;
    const vatAmount = (itemTotal - discAmount) * vatRate;
    const payable = (itemTotal - discAmount) + vatAmount;

    const newItem: SaleCartItem = {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      unitPrice,
      qty,
      discountPercent,
      vatRate,
      total: itemTotal,
      payable
    };

    setCartItems(prev => [...prev, newItem]);
  };

  const updateCartItemPrice = (index: number, newUnitPrice: number) => {
    setCartItems(prev => prev.map((item, i) => {
      if (i !== index) return item;
      const unitPrice = Math.max(0, newUnitPrice);
      const itemTotal = unitPrice * item.qty;
      const discAmount = itemTotal * (item.discountPercent / 100);
      const vatAmount = (itemTotal - discAmount) * item.vatRate;
      const payable = (itemTotal - discAmount) + vatAmount;
      return {
        ...item,
        unitPrice,
        total: itemTotal,
        payable
      };
    }));
  };

  const updateCartItemQty = (index: number, newQty: number) => {
    setCartItems(prev => prev.map((item, i) => {
      if (i !== index) return item;
      const qty = Math.max(1, newQty);
      const itemTotal = (item.unitPrice || 0) * qty;
      const discAmount = itemTotal * ((item.discountPercent || 0) / 100);
      const vatAmount = (itemTotal - discAmount) * (item.vatRate || 0);
      const payable = (itemTotal - discAmount) + vatAmount;
      return {
        ...item,
        qty,
        total: itemTotal,
        payable
      };
    }));
  };

  const setProductPrice = async (productId: string, newPrice: number) => {
    const target = products.find(p => p.id === productId);
    if (!target) return;
    const isUnpriced = target.unitPrice === null || target.unitPrice === 0;

    const updated = { ...target, unitPrice: newPrice };
    setProducts(prev => prev.map(p => p.id === productId ? {
      ...updated,
      official_price: newPrice,
      cash_price: newPrice,
    } : p));

    const priceField = systemScope === 'cash' ||
      (systemScope === 'merged' && currentUser.vatMode === 'NON_VAT')
      ? 'cash_price'
      : 'official_price';
    const productData = { name: target.name, [priceField]: newPrice };
    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'product' &&
      item.action === 'create' &&
      item.payload.temp_id === productId
    );
    if (pendingCreate) {
      updateOfflineMutationPayload(pendingCreate.client_mutation_id, {
        ...pendingCreate.payload,
        ...productData,
      });
    } else {
      const numericId = parseInt(productId.replace(/^p-/, ''), 10);
      const targetId = isNaN(numericId) ? productId : numericId;
      try {
        await apiClient.updateProduct(targetId, productData);
      } catch (err) {
        console.warn('[ERPContext] Failed to update product catalog price; retaining it in the offline queue:', err);
        queueIfBackendUnavailable(err, {
          client_mutation_id: generateUUID(),
          entity_type: 'product',
          action: 'update',
          payload: { id: targetId, data: productData },
        });
      }
    }

    logAuditEvent({
      action: isUnpriced ? 'INITIAL_PRODUCT_PRICE' : 'UPDATE_PRODUCT',
      category: 'PRODUCTS',
      priority: 'MEDIUM',
      details: isUnpriced
        ? `Set initial catalog price for newly added product "${target.name}" (${target.sku}) as ₦${newPrice.toLocaleString()}.`
        : `Updated product SKU "${target.sku}" (${target.name}) - Price changed to ₦${newPrice.toLocaleString()}.`
    });
  };

  const increaseProductPrices = async (
    updates: Array<{ productId: string; price: number }>,
    percentage: number
  ): Promise<'synced' | 'queued'> => {
    if (updates.length === 0) {
      throw new Error('Select at least one priced product.');
    }

    const queuedCreateUpdates = updates.filter(update => !/^\d+$/.test(update.productId));
    const persistentUpdates = updates.filter(update => /^\d+$/.test(update.productId));
    const pendingCreates = new Map(
      offlineQueue
        .filter(item => item.entity_type === 'product' && item.action === 'create' && item.payload?.temp_id)
        .map(item => [String(item.payload.temp_id), item])
    );
    if (queuedCreateUpdates.some(update => !pendingCreates.has(update.productId))) {
      throw new Error('A selected local product is still being created. Wait for it to sync, then retry.');
    }

    let result: 'synced' | 'queued' = 'synced';
    if (persistentUpdates.length > 0) {
      const mutation: OfflineMutation = {
        client_mutation_id: generateUUID(),
        entity_type: 'product_prices',
        action: 'update',
        payload: {
          updates: persistentUpdates.map(update => ({
            product_id: Number(update.productId),
            price: Number(update.price.toFixed(2)),
          })),
        },
      };

      try {
        await apiClient.updateProductPrices(mutation.payload);
      } catch (error) {
        const retryable = isRetryableApiFailure(error);
        queueIfBackendUnavailable(error, mutation);
        if (!retryable) {
          throw error;
        }
        result = 'queued';
      }
    }

    queuedCreateUpdates.forEach(update => {
      const pendingCreate = pendingCreates.get(update.productId);
      if (!pendingCreate) return;
      updateOfflineMutationPayload(pendingCreate.client_mutation_id, {
        ...pendingCreate.payload,
        official_price: Number(update.price.toFixed(2)),
        cash_price: Number(update.price.toFixed(2)),
      });
    });
    if (queuedCreateUpdates.length > 0) result = 'queued';

    const newPrices = new Map(updates.map(update => [update.productId, Number(update.price.toFixed(2))]));
    setProducts(previous => previous.map(product => {
      const price = newPrices.get(String(product.id));
      return price === undefined ? product : {
        ...product,
        unitPrice: price,
        official_price: price,
        cash_price: price,
      };
    }));

    logAuditEvent({
      action: 'BULK_PRICE_INCREASE',
      category: 'PRODUCTS',
      priority: 'HIGH',
      details: `Increased selling prices by ${percentage}% for ${updates.length} selected priced product(s).`,
    });

    return result;
  };

  const removeFromCart = (index: number) => {
    setCartItems(prev => prev.filter((_, i) => i !== index));
  };

  const clearCart = () => setCartItems([]);

  const processCurrentSale = async (customerName: string = 'Walk-in Customer', vatNumber: string = '', amountPaid?: number): Promise<Transaction | null> => {
    if (cartItems.length === 0) return null;

    const activeChannel: 'BANK' | 'CASH' = systemScope === 'official' ? 'BANK' : (systemScope === 'cash' ? 'CASH' : (currentUser.vatMode === 'VAT' ? 'BANK' : (currentUser.vatMode === 'NON_VAT' ? 'CASH' : paymentChannel)));
    const activeSettlement: 'PAID' | 'DEBT' = settlementStatus;
    const isVatActive = activeChannel === 'BANK';

    const subtotal = cartItems.reduce((acc, item) => acc + item.total, 0);
    const discountTotal = cartItems.reduce((acc, item) => acc + (item.total * (item.discountPercent / 100)), 0);
    const taxableSubtotal = subtotal - discountTotal;

    const vatTotal = isVatActive ? taxableSubtotal * 0.075 : 0;
    const grandTotal = taxableSubtotal + vatTotal;

    const now = new Date();
    const invNumber = `PENDING-${Date.now()}`;

    const isCredit = activeSettlement === 'DEBT' || paymentMethod === 'CREDIT';
    const effectiveAmountPaid = isCredit ? (amountPaid !== undefined ? amountPaid : 0) : grandTotal;
    const debtAmount = Math.max(0, grandTotal - effectiveAmountPaid);

    let status: 'Completed' | 'Unpaid' | 'Partially Paid' = 'Completed';
    if (isCredit) {
      if (debtAmount > 0 && effectiveAmountPaid > 0) status = 'Partially Paid';
      else if (debtAmount > 0) status = 'Unpaid';
    }

    const matchingCust = customers.find(c => c.name.toLowerCase() === customerName.toLowerCase() || c.id === customerName);

    const newTx: Transaction = {
      id: invNumber,
      receiptNo: invNumber,
      channel: isVatActive ? 'OFFICIAL' : 'CASH',
      date: now.toISOString().split('T')[0],
      time: now.toTimeString().split(' ')[0].substring(0, 5),
      customerName: matchingCust ? matchingCust.name : customerName,
      customerId: matchingCust?.id,
      vatNumber,
      paymentMethod: activeChannel,
      paymentChannel: activeChannel,
      settlementStatus: activeSettlement,
      isVat: isVatActive,
      vatMode: isVatActive ? 'VAT' : 'NON_VAT',
      amountPaid: effectiveAmountPaid,
      debtAmount,
      cashierName: currentUser.name,
      items: cartItems.map(item => ({
        ...item,
        vatRate: isVatActive ? 0.075 : 0,
        payable: (item.total * (1 - (item.discountPercent || 0) / 100)) * (1 + (isVatActive ? 0.075 : 0))
      })),
      subtotal,
      vatTotal,
      discountTotal,
      grandTotal,
      status,
      payableWords: `NAIRA ${Math.round(grandTotal)} ONLY.`,
      submissionStatus: 'UNSUBMITTED',
      pickupStatus: 'PENDING'
    };

    setSales(prev => [newTx, ...prev]);

    // If there is an outstanding debt balance, automatically log into Customer Debt Ledger
    if (debtAmount > 0 && matchingCust) {
      const currentBal = getCustomerDebtBalance(matchingCust.id);
      const newBal = currentBal + debtAmount;
      const ledgerEntry: CustomerLedgerEntry = {
        id: `ledg-sale-${Date.now()}`,
        customerId: matchingCust.id,
        customerName: matchingCust.name,
        date: now.toISOString().split('T')[0],
        time: now.toTimeString().split(' ')[0].substring(0, 5),
        type: 'CREDIT_SALE',
        referenceNo: invNumber,
        receiptNo: invNumber,
        description: `Credit sale (${cartItems.length} items) - [${activeChannel === 'BANK' ? 'Bank Transfer' : 'In Cash'}] ${isVatActive ? 'VAT 7.5% Included' : 'No VAT'}`,
        debit: debtAmount,
        credit: 0,
        runningBalance: newBal,
        paymentMethod: activeChannel,
        bankName: activeChannel === 'BANK' ? 'Bank Transfer' : undefined,
        isVat: isVatActive,
        vatMode: isVatActive ? 'VAT' : 'NON_VAT',
        recordedBy: currentUser.name
      };
      setLedgerEntries(prev => [ledgerEntry, ...prev]);
    }

    const stockDeductions = new Map<string, number>();
    cartItems.forEach(item => {
      const soldProduct = products.find(product => product.id === item.productId || product.sku === item.sku);
      if (!soldProduct) return;

      stockDeductions.set(
        String(soldProduct.id),
        (stockDeductions.get(String(soldProduct.id)) || 0) + item.qty
      );
      const cover = products.find(product =>
        product.is_cover && String(product.parent_product_id) === String(soldProduct.id)
      );
      if (cover) {
        stockDeductions.set(
          String(cover.id),
          (stockDeductions.get(String(cover.id)) || 0) + item.qty
        );
      }
    });

    setProducts(prev => prev.map(product => {
      const quantity = stockDeductions.get(String(product.id));
      if (!quantity) return product;

      const officialStock = Number(product.official_stock ?? (newTx.channel === 'OFFICIAL' ? product.stockQuantity : 0)) || 0;
      const cashStock = Number(product.cash_stock ?? (newTx.channel === 'CASH' ? product.stockQuantity : 0)) || 0;
      const nextOfficialStock = officialStock - (newTx.channel === 'OFFICIAL' ? quantity : 0);
      const nextCashStock = cashStock - (newTx.channel === 'CASH' ? quantity : 0);
      const totalStock = nextOfficialStock + nextCashStock;
      const nextStockQuantity = systemScope === 'official'
        ? nextOfficialStock
        : systemScope === 'cash'
          ? nextCashStock
          : totalStock;

      return {
        ...product,
        official_stock: nextOfficialStock,
        cash_stock: nextCashStock,
        total_stock: totalStock,
        stockQuantity: nextStockQuantity,
      };
    }));

    setInventory(prev => prev.map(inv => {
      const product = products.find(item =>
        String(item.id) === inv.id.replace('inv-', '') || item.sku === inv.sku
      );
      const quantity = product ? stockDeductions.get(String(product.id)) : undefined;
      if (!quantity) return inv;

      const newSold = inv.sold + quantity;
      const newAvailable = (inv.openingStock + inv.produced) - newSold;
      return {
        ...inv,
        sold: newSold,
        available: newAvailable,
        status: (newAvailable < 0 ? 'LOW STOCK' : (newAvailable === 0 ? 'OUT OF STOCK' : (newAvailable <= inv.minStock ? 'LOW STOCK' : 'NORMAL'))) as any
      };
    }));

    let receiptToShow = newTx;
    try {
      const createdTx: any = await apiClient.processSale({
        customerId: matchingCust?.id,
        customerName: matchingCust ? matchingCust.name : customerName,
        date: newTx.date,
        time: newTx.time,
        subtotal,
        discountAmount: discountTotal,
        vatAmount: vatTotal,
        payableAmount: grandTotal,
        paymentMethod: activeChannel,
        paymentChannel: activeChannel,
        settlementStatus: activeSettlement,
        vatNumber,
        amountPaid: effectiveAmountPaid,
        items: cartItems.map(item => ({
          productId: item.productId,
          unitPrice: item.unitPrice,
          qty: item.qty,
          discountPercent: item.discountPercent
        }))
      });
      const persistedTransaction = createdTx?.transaction;
      if (persistedTransaction?.receipt_no) {
        receiptToShow = {
          ...newTx,
          id: persistedTransaction.receipt_no,
          receiptNo: persistedTransaction.receipt_no
        };
        setSales(prev => prev.map(s => (s.id === newTx.id || s.receiptNo === newTx.receiptNo) ? {
          ...s,
          id: persistedTransaction.receipt_no,
          receiptNo: persistedTransaction.receipt_no
        } : s));
        setLedgerEntries(prev => prev.map(entry =>
          entry.referenceNo === newTx.receiptNo || entry.receiptNo === newTx.receiptNo
            ? {
                ...entry,
                referenceNo: persistedTransaction.receipt_no,
                receiptNo: persistedTransaction.receipt_no,
                description: entry.description.replace(newTx.receiptNo, persistedTransaction.receipt_no),
              }
            : entry
        ));
        await refreshSystemSettings();
      } else {
        setOfflineSyncError('The backend saved the sale but did not return its official invoice number. Refresh the sales list before printing.');
      }
    } catch (err) {
      console.warn('[ApiClient] Failed to process sale API:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'transaction',
        action: 'create',
        payload: {
          customer_id: matchingCust?.id,
          customer_name: matchingCust ? matchingCust.name : customerName,
          date: newTx.date,
          time: newTx.time,
          subtotal,
          discount_amount: discountTotal,
          vat_amount: vatTotal,
          payable_amount: grandTotal,
          payment_method: activeChannel,
          payment_channel: activeChannel,
          settlement_status: activeSettlement,
          vat_number: vatNumber,
          amount_paid: effectiveAmountPaid,
          items: cartItems.map(item => ({
            product_id: item.productId,
            unit_price: item.unitPrice,
            quantity: item.qty,
            discount_percent: item.discountPercent || 0
          }))
        }
      });
    }

    clearCart();
    openReceipt(receiptToShow);

    logAuditEvent({
      action: 'CREATE_SALE',
      category: 'SALES',
      priority: 'MEDIUM',
      details: `Processed sale #${receiptToShow.id} for ${receiptToShow.customerName} - Total: ₦${receiptToShow.grandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (${receiptToShow.settlementStatus || 'PAID'}).`
    });

    return receiptToShow;
  };

  // Sales Submission & Admin Edit Authorization PIN Engine
  const generateRandomPin = (): string => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let res = '';
    for (let i = 0; i < 6; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  };

  const [adminEditPinSettings, setAdminEditPinSettingsState] = useState<AdminEditPinSettings>(() => {
    try {
      const s = localStorage.getItem('nina_admin_edit_pin_settings');
      if (s) {
        const parsed = JSON.parse(s);
        if (parsed.mode === 'DYNAMIC') {
          return { mode: 'DYNAMIC', pin: generateRandomPin() };
        }
        return parsed;
      }
    } catch (err) {
      console.warn('[ERPContext] Load edit pin failed:', err);
    }
    return { mode: 'STATIC', pin: 'NINA26' };
  });

  const setAdminEditPinSettings = (settings: AdminEditPinSettings) => {
    setAdminEditPinSettingsState(settings);
    try {
      localStorage.setItem('nina_admin_edit_pin_settings', JSON.stringify(settings));
    } catch (err) {
      console.warn('[ERPContext] Save edit pin failed:', err);
    }
    logAuditEvent({
      action: 'PIN_SETTINGS_UPDATE',
      category: 'SECURITY',
      priority: 'CRITICAL',
      details: `Admin changed edit authorization PIN configuration to ${settings.mode} mode.`
    });
  };

  const generateNewDynamicPin = (): string => {
    const newPin = generateRandomPin();
    const updated: AdminEditPinSettings = { mode: 'DYNAMIC', pin: newPin };
    setAdminEditPinSettingsState(updated);
    try {
      localStorage.setItem('nina_admin_edit_pin_settings', JSON.stringify(updated));
    } catch (err) {
      console.warn('[ERPContext] Save dynamic pin failed:', err);
    }
    logAuditEvent({
      action: 'PIN_REGENERATE_DYNAMIC',
      category: 'SECURITY',
      priority: 'CRITICAL',
      details: `Admin regenerated a fresh dynamic 6-character authorization PIN.`
    });
    return newPin;
  };

  const verifyAdminEditPin = async (enteredPin: string): Promise<boolean> => {
    if (!enteredPin) return false;
    const clean = enteredPin.trim();
    const cleanUpper = clean.toUpperCase();

    // 1. Matches active configured PIN (case-insensitive)
    const matchesConfigured = cleanUpper === (adminEditPinSettings?.pin || '').trim().toUpperCase();

    // 2. Matches master default PIN
    const matchesMasterPin = cleanUpper === 'NINA26';

    // 3. Verify against actual administrator password hashed in vault (no hardcoded passwords)
    let matchesAdminPassword = false;
    try {
      const vault = getOfflineUsersVault();
      const adminUsers = vault.filter(u => u.user && u.user.role === 'admin');
      for (const admin of adminUsers) {
        if (admin.salt && admin.passwordHash) {
          const hash = await hashCredential(clean, admin.salt);
          if (hash === admin.passwordHash) {
            matchesAdminPassword = true;
            break;
          }
        }
      }
    } catch (e) {
      console.warn('[ERPContext] Admin password verify failed:', e);
    }

    const ok = matchesConfigured || matchesMasterPin || matchesAdminPassword;

    if (ok) {
      logAuditEvent({
        action: 'PIN_AUTH_SUCCESS',
        category: 'SECURITY',
        priority: 'CRITICAL',
        details: `Admin Edit Authorization PIN/Password successfully verified by ${currentUser.name || 'Staff'} (${currentUser.roleTitle || 'Authorized'}).`
      });
    } else {
      logAuditEvent({
        action: 'PIN_AUTH_FAILED',
        category: 'SECURITY',
        priority: 'CRITICAL',
        details: `Invalid Admin PIN/Password authorization attempt by ${currentUser.name || 'Staff'} (${currentUser.roleTitle || 'Unauthorized'}).`
      });
    }

    return ok;
  };

  const submitSale = (saleId: string) => {
    const now = new Date();
    setSales(prev => prev.map(s => {
      if (s.id === saleId || s.receiptNo === saleId) {
        return {
          ...s,
          submissionStatus: 'SUBMITTED',
          submittedAt: now.toISOString(),
          submittedBy: currentUser.name
        };
      }
      return s;
    }));
    logAuditEvent({
      action: 'SUBMIT_SALE',
      category: 'SALES',
      priority: 'MEDIUM',
      details: `Formally submitted and locked sale checkout #${saleId}. Subsequent modifications require Admin authorization.`
    });
  };

  const submitAllSales = (saleIds?: string[]) => {
    const now = new Date();
    let count = 0;
    setSales(prev => prev.map(s => {
      const isTarget = saleIds 
        ? (saleIds.includes(s.id) || (s.receiptNo && saleIds.includes(s.receiptNo)))
        : true;
      if (isTarget && s.submissionStatus !== 'SUBMITTED') {
        count++;
        return {
          ...s,
          submissionStatus: 'SUBMITTED',
          submittedAt: now.toISOString(),
          submittedBy: currentUser.name
        };
      }
      return s;
    }));
    logAuditEvent({
      action: 'SUBMIT_SALE',
      category: 'SALES',
      priority: 'MEDIUM',
      details: `Bulk submitted and locked ${count} sale checkout(s). Subsequent modifications require Admin authorization PIN.`
    });
  };

  const updateSale = (saleId: string, updatedSale: Partial<Transaction>) => {
    // 1. Update in-memory sales state
    setSales(prev => prev.map(s => {
      if (s.id === saleId || s.receiptNo === saleId) {
        return {
          ...s,
          ...updatedSale
        };
      }
      return s;
    }));

    // 2. Persist to local storage to prevent poll overwrites & survive reloads
    try {
      const stored = JSON.parse(localStorage.getItem('nina_edited_sales_meta') || '{}');
      stored[String(saleId)] = updatedSale;
      localStorage.setItem('nina_edited_sales_meta', JSON.stringify(stored));
    } catch (e) {
      console.warn('[ERPContext] Error saving nina_edited_sales_meta:', e);
    }

    // 3. Persist to Laravel database API
    apiClient.updateTransaction(saleId, {
      customer_name: updatedSale.customerName,
      customer_id: updatedSale.customerId,
      settlement_status: updatedSale.settlementStatus,
      amount_paid: updatedSale.amountPaid,
      items: updatedSale.items?.map(it => ({
        product_id: it.productId,
        sku: it.sku,
        name: it.name,
        unit_price: it.unitPrice,
        qty: it.qty,
        discount_percent: it.discountPercent || 0,
      })),
      subtotal: updatedSale.subtotal,
      discount_total: updatedSale.discountTotal,
      vat_total: updatedSale.vatTotal,
      grand_total: updatedSale.grandTotal,
    }).catch(err => {
      console.warn('[ERPContext] Failed to sync sale edit to server:', err);
    });

    logAuditEvent({
      action: 'UPDATE_SALE',
      category: 'SALES',
      priority: 'HIGH',
      details: `Modified sale checkout #${saleId}. Client: "${updatedSale.customerName || 'N/A'}", Settlement: "${updatedSale.settlementStatus || 'N/A'}", Grand Total: ₦${(updatedSale.grandTotal || 0).toLocaleString()}.`
    });
  };

  const markSalesAsPickedUp = (saleIds: string[], manifestNo?: string) => {
    const now = new Date();
    const manifestRef = manifestNo || `PK-${now.getFullYear()}-${now.getMonth() + 1}${now.getDate()}-${saleIds.length}`;

    const idSet = new Set(saleIds.map(String));
    const allKeysToUpdate = new Set<string>();

    for (const s of sales) {
      if (idSet.has(String(s.id)) || (s.receiptNo && idSet.has(String(s.receiptNo)))) {
        allKeysToUpdate.add(String(s.id));
        if (s.receiptNo) allKeysToUpdate.add(String(s.receiptNo));
      }
    }
    for (const id of saleIds) {
      allKeysToUpdate.add(String(id));
    }

    // 1. Update in-memory state
    setSales(prev => prev.map(s => {
      const isTarget = allKeysToUpdate.has(String(s.id)) || (s.receiptNo && allKeysToUpdate.has(String(s.receiptNo)));
      if (isTarget) {
        return {
          ...s,
          pickupStatus: 'CLEARED',
          pickedUpAt: now.toISOString(),
          pickupManifestNo: manifestRef
        };
      }
      return s;
    }));

    // 2. Persist to localStorage
    try {
      const stored = JSON.parse(localStorage.getItem('nina_sales_pickup_meta') || '{}');
      for (const key of allKeysToUpdate) {
        stored[key] = {
          pickupStatus: 'CLEARED',
          pickedUpAt: now.toISOString(),
          pickupManifestNo: manifestRef
        };
      }
      localStorage.setItem('nina_sales_pickup_meta', JSON.stringify(stored));
    } catch (e) {
      console.warn('[ERPContext] Error saving nina_sales_pickup_meta:', e);
    }

    // 3. Log audit event
    logAuditEvent({
      action: 'UPDATE_INVENTORY',
      category: 'INVENTORY',
      priority: 'MEDIUM',
      details: `Generated Warehouse Loading Manifest ${manifestRef}. Cleared and marked ${saleIds.length} invoice(s) as loaded/picked up.`
    });
  };

  const unmarkSalesAsPickedUp = (saleIds: string[]) => {
    const idSet = new Set(saleIds.map(String));
    const allKeysToUnmark = new Set<string>();

    for (const s of sales) {
      if (idSet.has(String(s.id)) || (s.receiptNo && idSet.has(String(s.receiptNo)))) {
        allKeysToUnmark.add(String(s.id));
        if (s.receiptNo) allKeysToUnmark.add(String(s.receiptNo));
      }
    }
    for (const id of saleIds) {
      allKeysToUnmark.add(String(id));
    }

    setSales(prev => prev.map(s => {
      const isTarget = allKeysToUnmark.has(String(s.id)) || (s.receiptNo && allKeysToUnmark.has(String(s.receiptNo)));
      if (isTarget) {
        return {
          ...s,
          pickupStatus: 'PENDING',
          pickedUpAt: undefined,
          pickupManifestNo: undefined
        };
      }
      return s;
    }));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_sales_pickup_meta') || '{}');
      for (const key of allKeysToUnmark) {
        delete stored[key];
      }
      localStorage.setItem('nina_sales_pickup_meta', JSON.stringify(stored));
    } catch (e) {
      console.warn('[ERPContext] Error updating nina_sales_pickup_meta:', e);
    }
  };

  // Production Recording
  const recordBatch = async (data: {
    productId: string;
    quantityKg: number;
    costPerUnitNaira: number;
    supervisorName: string;
    remarks: string;
    line?: string;
    date?: string;
    channel?: 'OFFICIAL' | 'CASH';
  }): Promise<'synced' | 'queued'> => {
    const product = products.find(p => p.id === data.productId || p.sku === data.productId);
    if (!product) {
      throw new Error('Selected product could not be found.');
    }

    if (systemScope === 'merged') {
      throw new Error('Select Official or Cash before recording a production batch.');
    }

    const batchChannel: 'OFFICIAL' | 'CASH' = systemScope === 'cash' ? 'CASH' : 'OFFICIAL';
    if (data.channel && data.channel !== batchChannel) {
      throw new Error('Production can only be recorded in the active system.');
    }
    if (!/^\d+$/.test(String(product.id))) {
      throw new Error('Wait for this product to sync to the backend before recording production.');
    }
    if (!Number.isFinite(data.quantityKg) || data.quantityKg <= 0) {
      throw new Error('Production quantity must be greater than zero.');
    }

    const now = new Date();
    const batchNo = `BT-${now.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const effectiveDate = data.date || now.toISOString().split('T')[0];

    const newBatch: ProductionBatch = {
      id: `pb-${Date.now()}`,
      batchNo,
      time: now.toTimeString().split(' ')[0].substring(0, 5),
      date: effectiveDate,
      productId: product.id,
      productName: product.name,
      line: data.line || 'Line 1 - Injection Molding Bay A',
      quantityKg: data.quantityKg,
      costPerUnitNaira: data.costPerUnitNaira,
      supervisorName: data.supervisorName || currentUser.name,
      remarks: data.remarks,
      status: 'INVENTORIED',
      channel: batchChannel
    } as any;

    const parsedProdId = Number(product.id);
    const mutationPayload = {
      product_id: parsedProdId,
      quantity: data.quantityKg,
      cost_per_unit_naira: data.costPerUnitNaira,
      supervisor_name: data.supervisorName || currentUser.name,
      remarks: data.remarks,
      date: effectiveDate
    };

    let result: 'synced' | 'queued' = 'synced';
    let persistedBatch: any;
    try {
      const res = await apiClient.recordProductionBatch({
        productId: mutationPayload.product_id,
        quantityKg: mutationPayload.quantity,
        costPerUnitNaira: mutationPayload.cost_per_unit_naira,
        supervisorName: mutationPayload.supervisor_name,
        remarks: mutationPayload.remarks,
        date: mutationPayload.date
      });

      persistedBatch = res?.batch;
      if (!persistedBatch?.id) {
        throw new Error('The backend did not confirm the production batch.');
      }
    } catch (err) {
      console.warn('[ApiClient] Direct production batch request failed:', err);
      const retryable = isRetryableApiFailure(err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'production_batch',
        action: 'create',
        payload: { ...mutationPayload, temp_batch_id: newBatch.id }
      });
      if (!retryable) {
        throw err;
      }
      result = 'queued';
    }

    const savedBatch: ProductionBatch = persistedBatch ? {
      ...newBatch,
      id: String(persistedBatch.id),
      batchNo: persistedBatch.batch_no || newBatch.batchNo,
    } : newBatch;

    setProductionBatches(prev => {
      const next = [savedBatch, ...prev.filter(batch =>
        batch.id !== savedBatch.id && batch.batchNo !== savedBatch.batchNo
      )];
      try {
        localStorage.setItem('nina_production_batches', JSON.stringify(next));
      } catch (error) {
        console.warn('[ERPContext] Failed to persist production batches:', error);
      }
      return next;
    });

    setProducts(prev => {
      const next = prev.map(item => {
        if (item.id !== product.id) return item;
        const officialStock = Number(item.official_stock ?? (batchChannel === 'OFFICIAL' ? item.stockQuantity : 0)) || 0;
        const cashStock = Number(item.cash_stock ?? (batchChannel === 'CASH' ? item.stockQuantity : 0)) || 0;
        const newOff = batchChannel === 'OFFICIAL' ? officialStock + data.quantityKg : officialStock;
        const newCsh = batchChannel === 'CASH' ? cashStock + data.quantityKg : cashStock;
        return {
          ...item,
          official_stock: newOff,
          cash_stock: newCsh,
          total_stock: newOff + newCsh,
          stockQuantity: batchChannel === 'OFFICIAL' ? newOff : newCsh,
        };
      });
      try {
        localStorage.setItem('nina_products', JSON.stringify(next));
      } catch (error) {
        console.warn('[ERPContext] Failed to persist production stock:', error);
      }
      return next;
    });

    setInventory(prev => {
      const exists = prev.some(inv => inv.id === `inv-${product.id}` || inv.sku === product.sku);
      let next: InventoryRecord[];
      if (!exists) {
        const newInv: InventoryRecord = {
          id: `inv-${product.id}`,
          sku: product.sku,
          productName: product.name,
          category: product.category,
          location: product.location || 'Finished Goods Bay A',
          openingStock: 0,
          produced: data.quantityKg,
          sold: 0,
          reserved: 0,
          available: data.quantityKg,
          minStock: product.reorderPoint || 100,
          status: 'NORMAL'
        };
        next = [newInv, ...prev];
      } else {
        next = prev.map(inv => {
          if (inv.id === `inv-${product.id}` || inv.sku === product.sku) {
            const newProduced = inv.produced + data.quantityKg;
            const newAvailable = (inv.openingStock + newProduced) - inv.sold;
            return {
              ...inv,
              produced: newProduced,
              available: newAvailable,
              status: (newAvailable < 0 ? 'LOW STOCK' : (newAvailable === 0 ? 'OUT OF STOCK' : (newAvailable <= inv.minStock ? 'LOW STOCK' : 'NORMAL'))) as any
            };
          }
          return inv;
        });
      }
      try {
        localStorage.setItem('nina_inventory', JSON.stringify(next));
      } catch (error) {
        console.warn('[ERPContext] Failed to persist production inventory:', error);
      }
      return next;
    });

    logAuditEvent({
      action: 'RECORD_BATCH',
      category: 'PRODUCTION',
      priority: 'MEDIUM',
      details: `${result === 'queued' ? 'Queued' : 'Recorded'} batch #${savedBatch.batchNo} (${savedBatch.productName}) [${batchChannel}] - Quantity: ${savedBatch.quantityKg} pcs.`
    });

    return result;
  };

  const transferProduction = async (data: {
    productId: string;
    fromChannel: 'OFFICIAL' | 'CASH';
    toChannel: 'OFFICIAL' | 'CASH';
    quantity: number;
  }) => {
    if (systemScope !== 'merged') {
      throw new Error('Production transfers are only available in merged admin mode.');
    }
    if (!isBackendConnected) {
      throw new Error('Connect to the backend before transferring production.');
    }

    await apiClient.transferProduction(data);
    await syncBackendData();
  };

  const adjustStock = (productId: string, quantityChange: number, reason: string) => {
    const rawId = String(productId).replace(/^inv-/, '');
    const isOff = systemScope === 'official';
    const isCsh = systemScope === 'cash';

    setInventory(prev => prev.map(invItem => {
      const invRaw = String(invItem.id).replace(/^inv-/, '');
      if (invRaw === rawId || invItem.sku === rawId || invItem.id === productId || invItem.id === `inv-${rawId}`) {
        const newProduced = invItem.produced + quantityChange;
        const newAvailable = (invItem.openingStock + newProduced) - invItem.sold;
        const newOff = isOff ? (invItem.official_stock || 0) + quantityChange : invItem.official_stock;
        const newCsh = isCsh ? (invItem.cash_stock || 0) + quantityChange : invItem.cash_stock;
        return {
          ...invItem,
          produced: newProduced,
          available: newAvailable,
          official_stock: newOff,
          cash_stock: newCsh,
          total_stock: ((newOff || 0) + (newCsh || 0)),
          status: (newAvailable < 0 ? 'LOW STOCK' : (newAvailable === 0 ? 'OUT OF STOCK' : (newAvailable <= invItem.minStock ? 'LOW STOCK' : 'NORMAL'))) as any
        };
      }
      return invItem;
    }));

    setProducts(prev => prev.map(p => {
      const pRaw = String(p.id).replace(/^inv-/, '');
      if (pRaw === rawId || p.sku === rawId || String(p.id) === String(productId)) {
        const newOff = isOff ? (p.official_stock ?? p.stockQuantity) + quantityChange : p.official_stock;
        const newCsh = isCsh ? (p.cash_stock ?? 0) + quantityChange : p.cash_stock;
        return {
          ...p,
          stockQuantity: p.stockQuantity + quantityChange,
          official_stock: newOff,
          cash_stock: newCsh,
          total_stock: ((newOff || 0) + (newCsh || 0))
        };
      }
      return p;
    }));

    apiClient.adjustStock(rawId, quantityChange, reason).catch(err => {
      console.warn('[ApiClient] Failed stock adjustment:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'inventory_adjustment',
        action: 'create',
        payload: {
          product_id: rawId,
          quantity_change: quantityChange,
          reason
        }
      });
    });

    const targetProduct = products.find(p => String(p.id).replace(/^inv-/, '') === rawId || p.sku === rawId);
    logAuditEvent({
      action: 'ADJUST_STOCK',
      category: 'INVENTORY',
      priority: 'MEDIUM',
      details: `Manual inventory stock adjustment on "${targetProduct?.name || productId}": ${quantityChange > 0 ? `+${quantityChange}` : quantityChange} pcs (${reason}).`
    });
  };

  const addProduct = (newP: Omit<Product, 'id'>): Product => {
    const tempId = `p-${Date.now()}`;
    const created: Product = { ...newP, id: tempId };
    setProducts(prev => [...prev, created]);

    const payload = {
      sku: created.sku,
      name: created.name,
      category: created.category,
      unit: created.unit,
      reorder_level: created.reorderPoint,
      official_price: Number(created.unitPrice ?? created.official_price ?? created.cash_price) || 0,
      cash_price: Number(created.unitPrice ?? created.cash_price ?? created.official_price) || 0,
      cost_price: Number(created.costPerUnit) || 0,
      official_stock: Number(created.official_stock ?? (systemScope === 'official' ? created.stockQuantity : 0)) || 0,
      cash_stock: Number(created.cash_stock ?? (systemScope === 'cash' ? created.stockQuantity : 0)) || 0,
      is_cover: Boolean(created.is_cover),
      parent_product_id: created.is_cover ? Number(created.parent_product_id) : null,
      temp_id: tempId,
    };

    apiClient.createProduct(payload).then(res => {
      const persistedProduct = res?.id ? res : res?.product;
      if (persistedProduct?.id) {
        const persistedId = String(persistedProduct.id);
        setProducts(prev => prev.map(p => p.id === tempId ? { ...p, id: persistedId } : p));
        setInventory(prev => prev.map(inv => inv.id === `inv-${tempId}` ? { ...inv, id: `inv-${persistedId}` } : inv));
      }
    }).catch(err => {
      console.warn('[ApiClient] Failed to create product API:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'product',
        action: 'create',
        payload,
      });
    });

    logAuditEvent({
      action: 'CREATE_PRODUCT',
      category: 'PRODUCTS',
      priority: 'MEDIUM',
      details: `Created product SKU "${created.sku}" (${created.name}) at ₦${created.unitPrice !== null && created.unitPrice !== undefined ? created.unitPrice.toLocaleString('en-NG') : '0.00'} with ${created.stockQuantity} stock.`
    });

    return created;
  };

  const updateProduct = async (updatedP: Product): Promise<'synced' | 'queued'> => {
    const originalProduct = products.find(product => product.id === updatedP.id);
    const sharedPrice = Number(updatedP.unitPrice) || 0;
    const synchronizedProduct = {
      ...updatedP,
      official_price: sharedPrice,
      cash_price: sharedPrice,
    };
    setProducts(prev => prev.map(p => p.id === updatedP.id ? synchronizedProduct : p));
    const payload = {
      name: synchronizedProduct.name,
      category: synchronizedProduct.category,
      unit: synchronizedProduct.unit,
      reorder_level: synchronizedProduct.reorderPoint,
      official_price: sharedPrice,
      cash_price: sharedPrice,
      cost_price: Number(synchronizedProduct.costPerUnit) || 0,
      is_cover: Boolean(synchronizedProduct.is_cover),
      parent_product_id: synchronizedProduct.is_cover ? Number(synchronizedProduct.parent_product_id) : null,
      ...(systemScope === 'official' ? {
        official_stock: Number(synchronizedProduct.official_stock ?? synchronizedProduct.stockQuantity) || 0,
      } : {}),
      ...(systemScope === 'cash' ? {
        cash_stock: Number(synchronizedProduct.cash_stock ?? synchronizedProduct.stockQuantity) || 0,
      } : {}),
      ...(systemScope === 'merged' ? {
        official_stock: Number(synchronizedProduct.official_stock) || 0,
        cash_stock: Number(synchronizedProduct.cash_stock) || 0,
      } : {}),
    };
    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'product' &&
      item.action === 'create' &&
      item.payload?.temp_id === updatedP.id
    );
    let result: 'synced' | 'queued' = 'synced';
    if (pendingCreate) {
      updateOfflineMutationPayload(pendingCreate.client_mutation_id, { ...pendingCreate.payload, ...payload });
      result = 'queued';
    } else {
      try {
        await apiClient.updateProduct(updatedP.id, payload);
      } catch (err) {
        console.warn('[ApiClient] Failed to update product API:', err);
        const retryable = isRetryableApiFailure(err);
        queueIfBackendUnavailable(err, {
          client_mutation_id: generateUUID(),
          entity_type: 'product',
          action: 'update',
          payload: { id: updatedP.id, data: payload, channel: systemScope },
        });
        if (!retryable) {
          if (originalProduct) {
            setProducts(prev => prev.map(product => product.id === updatedP.id ? originalProduct : product));
          }
          throw err;
        }
        result = 'queued';
      }
    }

    logAuditEvent({
      action: 'UPDATE_PRODUCT',
      category: 'PRODUCTS',
      priority: 'MEDIUM',
      details: `Updated product SKU "${updatedP.sku}" (${updatedP.name}) - Price: ₦${updatedP.unitPrice !== null && updatedP.unitPrice !== undefined ? updatedP.unitPrice.toLocaleString('en-NG') : '0.00'}, Stock: ${updatedP.stockQuantity}.`
    });

    return result;
  };

  const mergeProducts = async (targetProductId: string, duplicateProductId: string): Promise<void> => {
    await apiClient.mergeProducts(Number(targetProductId), Number(duplicateProductId));
    await syncBackendData();
  };

  const updateProductCover = async (
    productId: string,
    isCover: boolean,
    parentProductId: string | null
  ): Promise<void> => {
    const response = await apiClient.updateProductCover(
      Number(productId),
      isCover,
      parentProductId ? Number(parentProductId) : null
    );
    const updatedProduct = response.product;
    setProducts(previous => previous.map(product =>
      product.id === String(updatedProduct.id)
        ? {
            ...product,
            is_cover: Boolean(updatedProduct.is_cover),
            parent_product_id: updatedProduct.parent_product_id
              ? String(updatedProduct.parent_product_id)
              : null,
          }
        : product
    ));
  };

  const renameProduct = async (productId: string, name: string): Promise<'synced' | 'queued'> => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new Error('Product name cannot be empty.');
    }

    const originalProduct = products.find(product => product.id === productId);
    if (!originalProduct) {
      throw new Error('Product could not be found in the catalog.');
    }

    setProducts(previous => previous.map(product =>
      product.id === productId ? { ...product, name: trimmedName } : product
    ));

    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'product' &&
      item.action === 'create' &&
      item.payload?.temp_id === productId
    );
    if (pendingCreate) {
      updateOfflineMutationPayload(pendingCreate.client_mutation_id, {
        ...pendingCreate.payload,
        name: trimmedName,
      });
      logAuditEvent({
        action: 'RENAME_PRODUCT',
        category: 'PRODUCTS',
        priority: 'MEDIUM',
        details: `Renamed product SKU "${originalProduct.sku}" from "${originalProduct.name}" to "${trimmedName}" (pending product creation).`,
      });
      return 'queued';
    }

    const numericId = parseInt(productId.replace(/^p-/, ''), 10);
    const targetId = Number.isNaN(numericId) ? productId : numericId;
    try {
      await apiClient.updateProduct(targetId, { name: trimmedName });
      logAuditEvent({
        action: 'RENAME_PRODUCT',
        category: 'PRODUCTS',
        priority: 'MEDIUM',
        details: `Renamed product SKU "${originalProduct.sku}" from "${originalProduct.name}" to "${trimmedName}".`,
      });
      return 'synced';
    } catch (error) {
      const retryable = isRetryableApiFailure(error);
      queueIfBackendUnavailable(error, {
        client_mutation_id: generateUUID(),
        entity_type: 'product',
        action: 'update',
        payload: { id: targetId, data: { name: trimmedName }, channel: systemScope },
      });
      if (!retryable) {
        setProducts(previous => previous.map(product =>
          product.id === productId ? originalProduct : product
        ));
        throw error;
      }

      logAuditEvent({
        action: 'RENAME_PRODUCT',
        category: 'PRODUCTS',
        priority: 'MEDIUM',
        details: `Renamed product SKU "${originalProduct.sku}" from "${originalProduct.name}" to "${trimmedName}" (pending backend sync).`,
      });
      return 'queued';
    }
  };

  const deleteProduct = (productId: string) => {
    if (!hasPermission('manage_products')) return;
    const target = products.find(p => p.id === productId);
    setProducts(prev => prev.map(p => p.id === productId ? { 
      ...p, 
      isDeleted: true, 
      status: 'INACTIVE', 
      deletedAt: new Date().toISOString(), 
      deletedBy: currentUser.name 
    } : p));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_deleted_products_meta') || '{}');
      stored[productId] = { isDeleted: true, deletedAt: new Date().toISOString() };
      localStorage.setItem('nina_deleted_products_meta', JSON.stringify(stored));
    } catch {}

    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'product' &&
      item.action === 'create' &&
      item.payload?.temp_id === productId
    );
    if (pendingCreate) {
      removeOfflineMutation(pendingCreate.client_mutation_id);
    } else {
      apiClient.deleteProduct(productId).catch(err => {
        console.warn('[ApiClient] Delete product failed:', err);
        queueIfBackendUnavailable(err, {
          client_mutation_id: generateUUID(),
          entity_type: 'product',
          action: 'delete',
          payload: { id: productId },
        });
      });
    }

    logAuditEvent({
      action: 'DELETE_PRODUCT',
      category: 'PRODUCTS',
      priority: 'HIGH',
      details: `Deleted product SKU "${target?.sku || productId}" (${target?.name || 'Unknown Item'}).`
    });
  };

  const deleteInventoryRecord = (inventoryId: string) => {
    if (!hasPermission('adjust_inventory')) return;
    setInventory(prev => prev.map(inv => inv.id === inventoryId ? { ...inv, status: 'CANCELLED' as any } : inv));
  };

  const deleteSale = (saleId: string) => {
    const saleIdStr = String(saleId);
    const targetSale = sales.find(s => String(s.id) === saleIdStr || (s.receiptNo && String(s.receiptNo) === saleIdStr));
    
    if (!targetSale) {
      console.warn(`[ERPContext] deleteSale: Sale #${saleId} not found.`);
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const dateStr = nowIso.split('T')[0];
    const timeStr = now.toTimeString().split(' ')[0].substring(0, 5);

    // 1. Restock Sold Items to Warehouse Inventory
    if (Array.isArray(targetSale.items) && targetSale.items.length > 0) {
      setProducts(prevProducts => {
        return prevProducts.map(p => {
          const matchingItems = targetSale.items.filter(item => 
            (item.productId && String(p.id) === String(item.productId)) ||
            (item.sku && p.sku && p.sku.trim().toUpperCase() === item.sku.trim().toUpperCase()) ||
            (item.name && p.name && p.name.trim().toLowerCase() === item.name.trim().toLowerCase())
          );
          if (matchingItems.length > 0) {
            const qtyToAdd = matchingItems.reduce((acc, i) => acc + (Number(i.qty) || 0), 0);
            return {
              ...p,
              stockQuantity: (Number(p.stockQuantity) || 0) + qtyToAdd
            };
          }
          return p;
        });
      });

      // Record inventory restock movements
      const newMovements: InventoryRecord[] = targetSale.items.map(item => ({
        id: `inv-restock-${Date.now()}-${item.sku || 'item'}-${Math.floor(Math.random() * 1000)}`,
        sku: item.sku || 'N/A',
        productName: item.name,
        category: 'General',
        location: 'Factory Store Bay A',
        openingStock: 0,
        produced: 0,
        sold: 0,
        available: 0,
        reserved: 0,
        minStock: 100,
        status: 'NORMAL',
        type: 'STOCK_IN',
        quantity: Number(item.qty) || 0,
        reason: `Restock / Voided Invoice #${targetSale.receiptNo || targetSale.id}`,
        costPerUnit: item.unitPrice,
        loggedBy: currentUser.name || 'System Admin',
        date: dateStr,
        productId: item.productId
      }));
      setInventory(prev => [...newMovements, ...prev]);
    }

    // 2. Remove money from customer card & ledger
    setLedgerEntries(prev => prev.map(entry => {
      const isLinked = entry.referenceNo === targetSale.id ||
                       entry.referenceNo === targetSale.receiptNo ||
                       (entry.receiptNo && (entry.receiptNo === targetSale.receiptNo || entry.receiptNo === targetSale.id)) ||
                       (entry.description && (entry.description.includes(targetSale.id) || (targetSale.receiptNo && entry.description.includes(targetSale.receiptNo))));
      if (isLinked) {
        return {
          ...entry,
          isDeleted: true,
          status: 'CANCELLED',
          notes: `Voided along with invoice #${targetSale.receiptNo || targetSale.id}`
        };
      }
      return entry;
    }));

    if (targetSale.customerId || targetSale.customerName) {
      const custObj = customers.find(c => 
        (targetSale.customerId && c.id === targetSale.customerId) || 
        (targetSale.customerName && c.name.toLowerCase() === targetSale.customerName.toLowerCase())
      );
      if (custObj) {
        const debtToReverse = Number(targetSale.debtAmount) || 0;
        if (debtToReverse > 0) {
          const reversalLedgerEntry: CustomerLedgerEntry = {
            id: `ledg-rev-${Date.now()}`,
            customerId: custObj.id,
            customerName: custObj.name,
            date: dateStr,
            time: timeStr,
            type: 'ADJUSTMENT',
            referenceNo: `REV-${targetSale.receiptNo || targetSale.id}`,
            receiptNo: targetSale.receiptNo,
            description: `Reversal of voided credit sale invoice #${targetSale.receiptNo || targetSale.id}`,
            debit: 0,
            credit: debtToReverse,
            runningBalance: 0,
            recordedBy: currentUser.name || 'System Admin',
            notes: 'Restocked items and removed debt from customer card',
            status: 'ACTIVE'
          };
          setLedgerEntries(prev => [reversalLedgerEntry, ...prev]);
        }
      }
    }

    // 3. Mark the sale as Deleted in state and local storage
    const updatedSale: Transaction = {
      ...targetSale,
      status: 'Cancelled',
      isDeleted: true,
      deletedAt: nowIso,
      deletedBy: currentUser.name || 'System Admin',
      voidReason: 'Voided by authorized Admin PIN'
    };

    setSales(prev => prev.map(s => {
      if (String(s.id) === saleIdStr || (s.receiptNo && String(s.receiptNo) === saleIdStr)) {
        return updatedSale;
      }
      return s;
    }));

    try {
      const deletedSalesMeta = JSON.parse(localStorage.getItem('nina_deleted_sales_meta') || '{}');
      deletedSalesMeta[String(targetSale.id)] = {
        isDeleted: true,
        status: 'Cancelled',
        deletedAt: nowIso,
        deletedBy: currentUser.name
      };
      if (targetSale.receiptNo) {
        deletedSalesMeta[String(targetSale.receiptNo)] = deletedSalesMeta[String(targetSale.id)];
      }
      localStorage.setItem('nina_deleted_sales_meta', JSON.stringify(deletedSalesMeta));
    } catch (e) {
      console.warn('[ERPContext] Error saving nina_deleted_sales_meta:', e);
    }

    // Send delete to backend API
    apiClient.deleteSale(saleId).catch(err => console.warn('[ApiClient] Delete sale failed:', err));

    logAuditEvent({
      action: 'DELETE_SALE',
      category: 'SALES',
      priority: 'CRITICAL',
      details: `Voided & deleted invoice #${targetSale.receiptNo || targetSale.id}. Restocked ${targetSale.items?.length || 0} product lines to inventory and removed financial liabilities from customer card "${targetSale.customerName}".`
    });
  };

  const deleteCustomer = (customerId: string) => {
    const target = customers.find(c => c.id === customerId);
    setCustomers(prev => prev.map(c => c.id === customerId ? { 
      ...c, 
      isDeleted: true, 
      status: 'ARCHIVED', 
      deletedAt: new Date().toISOString(), 
      deletedBy: currentUser.name 
    } : c));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_deleted_customers_meta') || '{}');
      stored[customerId] = { isDeleted: true, deletedAt: new Date().toISOString() };
      localStorage.setItem('nina_deleted_customers_meta', JSON.stringify(stored));
    } catch {}

    const pendingCreate = offlineQueue.find(item =>
      item.entity_type === 'customer' &&
      item.action === 'create' &&
      item.payload.temp_id === customerId
    );
    if (pendingCreate) {
      removeOfflineMutation(pendingCreate.client_mutation_id);
    } else {
      const numericId = parseInt(customerId.replace(/^cust-/, ''), 10);
      const targetId = Number.isNaN(numericId) ? customerId : numericId;
      apiClient.deleteCustomer(targetId).catch(err => {
        console.warn('[ApiClient] Delete customer failed; retaining it in the offline queue:', err);
        queueIfBackendUnavailable(err, {
          client_mutation_id: generateUUID(),
          entity_type: 'customer',
          action: 'delete',
          payload: { id: targetId },
        });
      });
    }

    logAuditEvent({
      action: 'DELETE_CUSTOMER',
      category: 'CUSTOMERS',
      priority: 'HIGH',
      details: `Deleted customer profile "${target?.name || customerId}".`
    });
  };

  const deleteProductionBatch = (batchId: string) => {
    const target = productionBatches.find(b => b.id === batchId);
    if (target && target.productId) {
      setProducts(prev => prev.map(p => {
        if (p.id === target.productId || p.name === target.productName) {
          return {
            ...p,
            stockQuantity: Math.max(0, (Number(p.stockQuantity) || 0) - (Number(target.quantityKg) || 0))
          };
        }
        return p;
      }));
    }
    setProductionBatches(prev => prev.map(b => b.id === batchId ? { 
      ...b, 
      isDeleted: true, 
      status: 'CANCELLED', 
      deletedAt: new Date().toISOString(), 
      deletedBy: currentUser.name 
    } : b));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_deleted_batches_meta') || '{}');
      stored[batchId] = { isDeleted: true, deletedAt: new Date().toISOString() };
      localStorage.setItem('nina_deleted_batches_meta', JSON.stringify(stored));
    } catch {}

    apiClient.deleteProductionBatch(batchId).catch(err => console.warn('[ApiClient] Delete production batch failed:', err));

    logAuditEvent({
      action: 'DELETE_PRODUCTION',
      category: 'PRODUCTION',
      priority: 'HIGH',
      details: `Deleted production batch #${target?.batchNo || batchId} and adjusted warehouse inventory.`
    });
  };

  const deleteExpense = (expenseId: string) => {
    const target = expenses.find(e => e.id === expenseId);
    setExpenses(prev => prev.map(e => e.id === expenseId ? { 
      ...e, 
      isDeleted: true, 
      status: 'CANCELLED', 
      deletedAt: new Date().toISOString(), 
      deletedBy: currentUser.name 
    } : e));

    try {
      const stored = JSON.parse(localStorage.getItem('nina_deleted_expenses_meta') || '{}');
      stored[expenseId] = { isDeleted: true, deletedAt: new Date().toISOString() };
      localStorage.setItem('nina_deleted_expenses_meta', JSON.stringify(stored));
    } catch {}

    apiClient.deleteExpense(expenseId).catch(err => console.warn('[ApiClient] Delete expense failed:', err));

    logAuditEvent({
      action: 'DELETE_EXPENSE',
      category: 'FINANCE',
      priority: 'HIGH',
      details: `Deleted expense voucher #${target?.referenceNo || expenseId} (₦${target?.amount || 0}).`
    });
  };

  const reports: ReportEntry[] = useMemo(() => {
    const saleReports: ReportEntry[] = sales.map(s => ({
      id: `rep-sale-${s.id}`,
      date: s.date,
      type: 'Sales',
      referenceNo: s.receiptNo || s.id,
      clientDepartment: s.customerName,
      category: s.paymentMethod,
      status: s.status,
      netAmount: s.subtotal,
      grossTotal: s.grandTotal,
      vatMode: s.vatMode,
    }));

    const expenseReports: ReportEntry[] = expenses.map(e => ({
      id: `rep-exp-${e.id}`,
      date: e.date,
      type: 'Expense',
      referenceNo: e.referenceNo,
      clientDepartment: e.department || 'Operations',
      category: e.category,
      status: e.status || 'Approved',
      netAmount: e.amount,
      grossTotal: e.amount,
    }));

    const productionReports: ReportEntry[] = productionBatches.map(b => ({
      id: `rep-pb-${b.id}`,
      date: b.date,
      type: 'Production',
      referenceNo: b.batchNo,
      clientDepartment: b.productName,
      category: 'Manufacturing',
      status: 'Completed',
      netAmount: b.costPerUnitNaira * b.quantityKg,
      grossTotal: b.costPerUnitNaira * b.quantityKg,
    }));

    const paymentReports: ReportEntry[] = customerPayments.map(p => ({
      id: `rep-pay-${p.id}`,
      date: p.date,
      type: 'Sales',
      referenceNo: p.receiptNo || p.paymentNo,
      clientDepartment: p.customerName,
      category: p.paymentMethod,
      status: 'Completed',
      netAmount: p.amount,
      grossTotal: p.amount,
      vatMode: p.vatMode,
    }));

    return [...saleReports, ...paymentReports, ...expenseReports, ...productionReports]
      .filter(r => !deletedReportIds.has(r.id))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [sales, expenses, productionBatches, customerPayments, deletedReportIds]);

  const deleteReport = (reportId: string) => {
    setDeletedReportIds(prev => new Set(prev).add(reportId));
  };
  const deleteUser = async (userId: string) => {
    if (!hasPermission('manage_users')) return;
    setUsers(prev => prev.filter(u => u.id !== userId));
    try {
      const numericId = parseInt(userId.replace(/^u-/, ''), 10);
      if (!isNaN(numericId)) {
        await apiClient.deleteUser(numericId);
      }
    } catch (err) {
      console.warn('[ERPContext] Failed to delete user in backend:', err);
    }
  };
  const dismissAlert = (alertId: string) => setAlerts(prev => prev.filter(a => a.id !== alertId));

  const changePassword = async (currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    try {
      const res = await apiClient.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: newPassword,
      });
      logAuditEvent({
        action: 'USER_PASSWORD_CHANGE',
        category: 'SECURITY',
        priority: 'MEDIUM',
        details: `User ${currentUser.name} (${currentUser.username}) updated their password.`,
      });
      return { success: true, message: res.message || 'Password changed successfully.' };
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to change password.';
      return { success: false, message: msg };
    }
  };

  const adminResetUserPassword = async (userId: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    if (!hasPermission('manage_users') && currentUser.role !== 'admin' && currentUser.role !== 'general_manager') {
      return { success: false, message: 'Unauthorized. Administrator permission required.' };
    }
    try {
      const numericId = parseInt(userId.replace(/^u-/, ''), 10);
      const res = await apiClient.resetUserPassword(isNaN(numericId) ? userId : numericId, {
        password: newPassword,
        password_confirmation: newPassword,
      });
      const targetUser = users.find(u => u.id === userId);
      logAuditEvent({
        action: 'ADMIN_RESET_PASSWORD',
        category: 'SECURITY',
        priority: 'HIGH',
        details: `Administrator ${currentUser.name} reset password for user ${targetUser?.name || userId}.`,
      });
      return { success: true, message: res.message || 'Password reset successfully.' };
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to reset user password.';
      return { success: false, message: msg };
    }
  };

  const addExpense = (expData: Omit<ExpenseRecord, 'id' | 'referenceNo' | 'status'>) => {
    const ref = `EXP-${Math.floor(4000 + Math.random() * 999)}`;
    const newExp: ExpenseRecord = {
      ...expData,
      id: `exp-${Date.now()}`,
      referenceNo: ref,
      status: 'Approved'
    };
    setExpenses(prev => [newExp, ...prev]);

    const payload = {
      category: expData.category,
      description: expData.description,
      amount: expData.amount,
      paymentMethod: expData.paymentMethod || 'CASH',
      spentBy: expData.spentBy || expData.loggedBy || 'Admin',
      date: expData.date || new Date().toISOString().split('T')[0]
    };

    apiClient.createExpense(payload).catch(err => {
      console.warn('[ApiClient] Create expense failed:', err);
      queueIfBackendUnavailable(err, {
        client_mutation_id: generateUUID(),
        entity_type: 'expense',
        action: 'create',
        payload: {
          category: payload.category,
          description: payload.description,
          amount: payload.amount,
          payment_method: payload.paymentMethod,
          spent_by: payload.spentBy,
          date: payload.date
        }
      });
    });
  };

  const currentUserId = currentUser?.id ?? '';
  const currentUserVatMode = currentUser?.vatMode ?? 'ALL';

  useEffect(() => {
    setCartItems([]);
    if (systemScope === 'official' || currentUserVatMode === 'VAT') {
      setPaymentChannel('BANK');
      setPaymentMethod('BANK');
      setSettlementStatus('DEBT');
    } else if (systemScope === 'cash' || currentUserVatMode === 'NON_VAT') {
      setPaymentChannel('CASH');
      setPaymentMethod('CASH');
      setSettlementStatus('DEBT');
    } else {
      setPaymentChannel('CASH');
      setPaymentMethod('CASH');
      setSettlementStatus('DEBT');
    }
  }, [currentUserId, currentUserVatMode, systemScope]);

  const visibleSales = useMemo(() => {
    if (systemScope === 'official') {
      return sales.filter(s => {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT') {
          return false;
        }
        return chan === 'official' || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat;
      });
    } else if (systemScope === 'cash') {
      return sales.filter(s => {
        const chan = String(s.channel || '').toLowerCase();
        const ref = String(s.receiptNo || s.id || '');
        if (chan === 'official' || ref.startsWith('INV') || (s.paymentChannel as string) === 'BANK' || (s.paymentMethod as string) === 'BANK' || (s.paymentMethod as string) === 'CHEQUE' || s.vatMode === 'VAT' || s.isVat) {
          return false;
        }
        return chan === 'cash' || ref.startsWith('CSH') || (s.paymentChannel as string) === 'CASH' || (s.paymentMethod as string) === 'CASH' || s.vatMode === 'NON_VAT';
      });
    }
    return sales;
  }, [sales, systemScope]);

  const visibleLedgerEntries = useMemo(() => {
    if (systemScope === 'official') {
      return ledgerEntries.filter(l => {
        const chan = String(l.channel || '').toLowerCase();
        const ref = String(l.referenceNo || l.receiptNo || l.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || l.paymentMethod === 'CASH' || l.vatMode === 'NON_VAT') {
          return false;
        }
        return chan === 'official' || l.vatMode === 'VAT' || l.isVat || l.paymentMethod === 'BANK' || l.paymentMethod === 'CHEQUE';
      });
    } else if (systemScope === 'cash') {
      return ledgerEntries.filter(l => {
        const chan = String(l.channel || '').toLowerCase();
        const ref = String(l.referenceNo || l.receiptNo || l.id || '');
        if (chan === 'official' || ref.startsWith('INV') || l.vatMode === 'VAT' || l.isVat || l.paymentMethod === 'BANK' || l.paymentMethod === 'CHEQUE') {
          return false;
        }
        return chan === 'cash' || ref.startsWith('CSH') || l.vatMode === 'NON_VAT' || l.paymentMethod === 'CASH';
      });
    }
    return ledgerEntries;
  }, [ledgerEntries, systemScope]);

  const visibleCustomerPayments = useMemo(() => {
    if (systemScope === 'official') {
      return customerPayments.filter(p => {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'cash' || ref.startsWith('CSH') || p.paymentMethod === 'CASH' || p.vatMode === 'NON_VAT') {
          return false;
        }
        return chan === 'official' || p.vatMode === 'VAT' || p.isVat || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE';
      });
    } else if (systemScope === 'cash') {
      return customerPayments.filter(p => {
        const chan = String(p.channel || '').toLowerCase();
        const ref = String(p.paymentNo || p.receiptNo || p.referenceNo || p.id || '');
        if (chan === 'official' || ref.startsWith('INV') || p.vatMode === 'VAT' || p.isVat || p.paymentMethod === 'BANK' || p.paymentMethod === 'CHEQUE') {
          return false;
        }
        return chan === 'cash' || ref.startsWith('CSH') || p.vatMode === 'NON_VAT' || p.paymentMethod === 'CASH';
      });
    }
    return customerPayments;
  }, [customerPayments, systemScope]);

  const visibleExpenses = useMemo(() => {
    if (systemScope === 'official') {
      return expenses.filter(e => {
        const chan = String(e.channel || '').toLowerCase();
        if (chan === 'cash' || e.paymentMethod === 'CASH') return false;
        return chan === 'official' || !e.channel;
      });
    } else if (systemScope === 'cash') {
      return expenses.filter(e => {
        const chan = String(e.channel || '').toLowerCase();
        return chan === 'cash' || e.paymentMethod === 'CASH';
      });
    }
    return expenses;
  }, [expenses, systemScope]);

  const visibleProductionBatches = useMemo(() => {
    if (systemScope === 'official') {
      return productionBatches.filter(b => {
        const chan = String(b.channel || '').toLowerCase();
        if (chan === 'cash') return false;
        return chan === 'official' || !b.channel;
      });
    } else if (systemScope === 'cash') {
      return productionBatches.filter(b => {
        const chan = String(b.channel || '').toLowerCase();
        return chan === 'cash';
      });
    }
    return productionBatches;
  }, [productionBatches, systemScope]);

  const totalProducedToday = visibleProductionBatches.reduce((acc, b) => acc + b.quantityKg, 0);

  // Monthly Volume Discount / Cashback Engine Methods
  const calculateCustomerCashback = (customerId: string, month: string): CustomerMonthlyCashback | null => {
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return null;

    const activeMode = systemScope === 'official' ? 'VAT' : (systemScope === 'cash' ? 'NON_VAT' : (currentUser.vatMode || 'ALL'));

    const isCust = (recCustId?: string, recCustName?: string) => {
      if (recCustId && recCustId === customerId) return true;
      if (recCustName) {
        const lower = recCustName.toLowerCase();
        if (lower === cust.name.toLowerCase()) return true;
        if (cust.company && lower.includes(cust.company.toLowerCase())) return true;
      }
      return false;
    };

    const isChannelMatch = (item: { isVat?: boolean; vatMode?: string; paymentMethod?: string; paymentChannel?: string }) => {
      if (activeMode === 'VAT') {
        return item.paymentChannel === 'BANK' || item.paymentMethod === 'BANK' || item.paymentMethod === 'CHEQUE' || item.vatMode === 'VAT' || item.isVat === true;
      } else if (activeMode === 'NON_VAT') {
        return (item.paymentChannel === 'CASH' || item.paymentMethod === 'CASH' || item.vatMode === 'NON_VAT') &&
               item.paymentChannel !== 'BANK' && item.paymentMethod !== 'BANK' && item.paymentMethod !== 'CHEQUE' && !item.isVat;
      }
      return true;
    };

    const monthStart = `${month}-01`;

    // 1. PRIOR ACTIVITY (prior months before monthStart)
    const priorSales = sales.filter(s => isCust(s.customerId, s.customerName) && s.date && s.date < monthStart && isChannelMatch(s));
    const priorSalesInvoiced = priorSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const priorSalesSpotPaid = priorSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
    const priorSalesUnpaidDebt = Math.max(0, priorSalesInvoiced - priorSalesSpotPaid);

    const priorPayments = customerPayments.filter(p => isCust(p.customerId, p.customerName) && p.date && p.date < monthStart && isChannelMatch(p));
    const priorPaymentsTotal = priorPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    const priorEntries = ledgerEntries.filter(e => 
      e.customerId === customerId && 
      e.date && e.date < monthStart && 
      e.type !== 'CREDIT_SALE' && 
      (e.type as string) !== 'SALE_CREDIT' && 
      e.type !== 'PAYMENT' &&
      isChannelMatch(e)
    );
    const priorManualDebits = priorEntries.reduce((sum, e) => sum + (e.debit || 0), 0);
    const priorManualCredits = priorEntries.reduce((sum, e) => sum + (e.credit || 0), 0);

    const hasPriorOpeningDebtEntry = ledgerEntries.some(e => e.customerId === customerId && e.type === 'PREVIOUS_DEBT');
    let openingDebt = 0;
    if (!hasPriorOpeningDebtEntry) {
      if (activeMode === 'VAT') {
        openingDebt = cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0);
      } else if (activeMode === 'NON_VAT') {
        openingDebt = cust.cash_opening_debt !== undefined ? cust.cash_opening_debt : 0;
      } else {
        openingDebt = (cust.official_opening_debt !== undefined ? cust.official_opening_debt : (cust.openingDebt || 0)) + (cust.cash_opening_debt || 0);
      }
    }

    // Prior month unsettled money: positive means debt carried forward; negative means advance credit carried forward
    const previousUnsettledAmount = (openingDebt + priorSalesUnpaidDebt + priorManualDebits) - (priorPaymentsTotal + priorManualCredits);

    // 2. THIS MONTH ACTIVITY (startsWith month)
    const monthSales = sales.filter(s => isCust(s.customerId, s.customerName) && s.date && s.date.startsWith(month) && isChannelMatch(s));
    const totalOrderThisMonth = monthSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const spotPaidInMonth = monthSales.reduce((sum, s) => sum + (s.amountPaid || 0), 0);

    const monthPayments = customerPayments.filter(p => isCust(p.customerId, p.customerName) && p.date && p.date.startsWith(month) && isChannelMatch(p));
    const debtPaymentsInMonth = monthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
    const moneyPaidThisMonth = spotPaidInMonth + debtPaymentsInMonth;

    const monthEntries = ledgerEntries.filter(e => 
      e.customerId === customerId && 
      e.date && e.date.startsWith(month) && 
      e.type !== 'CREDIT_SALE' && 
      (e.type as string) !== 'SALE_CREDIT' && 
      e.type !== 'PAYMENT' &&
      isChannelMatch(e)
    );
    const monthManualDebits = monthEntries.reduce((sum, e) => sum + (e.debit || 0), 0);
    const monthManualCredits = monthEntries.reduce((sum, e) => sum + (e.credit || 0), 0);

    // 3. NET TOTAL DEBT OR REMAINING BALANCE (+ owes debt, - in credit)
    const totalDebtOrBalance = (previousUnsettledAmount + totalOrderThisMonth + monthManualDebits) - (moneyPaidThisMonth + monthManualCredits);

    // 4. DISCOUNT / REBATE CALCULATION: Strictly based on actual money paid this month (purchases without payment do not qualify)
    const calculationVolume = Math.max(0, moneyPaidThisMonth);

    let matchingTier = cashbackTiers.find(t => calculationVolume >= t.minAmount && calculationVolume <= t.maxAmount);
    if (!matchingTier && calculationVolume > 0) {
      // If customer paid more than the highest tier's minimum threshold, assign top tier
      const highestTier = cashbackTiers.reduce((prev, curr) => curr.minAmount > prev.minAmount ? curr : prev, cashbackTiers[0]);
      if (highestTier && calculationVolume >= highestTier.minAmount) {
        matchingTier = highestTier;
      }
    }

    const tierPercent = matchingTier ? matchingTier.ratePercent : 0;
    const tierName = matchingTier ? matchingTier.name : 'No Slab (0%)';
    const totalEligibleCashback = Math.round(calculationVolume * (tierPercent / 100));

    // 5. SETTLEMENTS & REMAINING
    const existing = monthlyCashbacks.find(mc => mc.customerId === customerId && mc.month === month);
    const settlements = existing ? existing.settlements : [];
    const totalSettled = settlements.reduce((sum, s) => sum + s.amount, 0);
    const remainingCashback = Math.max(0, totalEligibleCashback - totalSettled);

    let status: 'UNSETTLED' | 'PARTIALLY_SETTLED' | 'FULLY_SETTLED' = 'UNSETTLED';
    if (totalSettled >= totalEligibleCashback && totalEligibleCashback > 0) {
      status = 'FULLY_SETTLED';
    } else if (totalSettled > 0) {
      status = 'PARTIALLY_SETTLED';
    }

    return {
      id: existing ? existing.id : `cb-${customerId}-${month}`,
      customerId,
      customerName: cust.name,
      month,
      totalOrderThisMonth,
      totalPurchases: totalOrderThisMonth,
      previousUnsettledAmount,
      moneyPaidThisMonth,
      totalAmountPaid: moneyPaidThisMonth,
      totalDebtOrBalance,
      netRemainingBalance: totalDebtOrBalance,
      tierName,
      tierPercent,
      totalEligibleCashback,
      totalSettled,
      remainingCashback,
      status,
      settlements
    };
  };

  const calculateAllMonthlyCashbacks = (month: string): CustomerMonthlyCashback[] => {
    return customers.map(c => calculateCustomerCashback(c.id, month)).filter(Boolean) as CustomerMonthlyCashback[];
  };

  const settleCustomerCashback = (data: {
    customerId: string;
    month: string;
    amount: number;
    settlementPercent?: number;
    method: 'CASH' | 'LOAN_PAYBACK';
    notes?: string;
  }): CashbackSettlement | null => {
    const customer = customers.find(c => c.id === data.customerId);
    if (!customer || data.amount <= 0) return null;

    const currentBal = getCustomerDebtBalance(data.customerId);
    const now = new Date();
    const settlementId = `settle-${Date.now()}`;
    const refNo = `CB-SETTLE-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSettlement: CashbackSettlement = {
      id: settlementId,
      date: now.toISOString().split('T')[0],
      time: now.toTimeString().split(' ')[0].substring(0, 5),
      amount: data.amount,
      settlementPercent: data.settlementPercent,
      method: data.method,
      referenceNo: refNo,
      notes: data.notes,
      settledBy: currentUser.name
    };

    // If settling via LOAN_PAYBACK, credit customer debt ledger to reduce their debt balance
    if (data.method === 'LOAN_PAYBACK') {
      const balanceAfter = Math.max(0, currentBal - data.amount);
      const isVatActive = systemScope === 'official' || (systemScope !== 'cash' && currentUser.vatMode === 'VAT');
      const ledgerEntry: CustomerLedgerEntry = {
        id: `ledg-cb-${Date.now()}`,
        customerId: customer.id,
        customerName: customer.name,
        channel: isVatActive ? 'official' : 'cash',
        date: now.toISOString().split('T')[0],
        time: now.toTimeString().split(' ')[0].substring(0, 5),
        type: 'ADJUSTMENT',
        referenceNo: refNo,
        description: `Monthly volume discount/cashback rebate (${data.month}) applied to settle loan/debt`,
        debit: 0,
        credit: data.amount,
        runningBalance: balanceAfter,
        paymentMethod: isVatActive ? 'BANK' : 'CASH',
        isVat: isVatActive,
        vatMode: isVatActive ? 'VAT' : 'NON_VAT',
        recordedBy: currentUser.name,
        notes: data.notes || `Monthly cashback discount rebate credited to debt balance`
      };
      setLedgerEntries(prev => [ledgerEntry, ...prev]);
    }

    // Update monthlyCashbacks state
    setMonthlyCashbacks(prev => {
      const existingIdx = prev.findIndex(mc => mc.customerId === data.customerId && mc.month === data.month);
      const baseRecord = calculateCustomerCashback(data.customerId, data.month) || {
        id: `cb-${data.customerId}-${data.month}`,
        customerId: data.customerId,
        customerName: customer.name,
        month: data.month,
        totalOrderThisMonth: 0,
        totalPurchases: 0,
        previousUnsettledAmount: 0,
        moneyPaidThisMonth: 0,
        totalAmountPaid: 0,
        totalDebtOrBalance: 0,
        netRemainingBalance: 0,
        tierName: 'Custom',
        tierPercent: 0,
        totalEligibleCashback: data.amount,
        totalSettled: 0,
        remainingCashback: data.amount,
        status: 'UNSETTLED' as const,
        settlements: []
      };

      const updatedSettlements = [...baseRecord.settlements, newSettlement];
      const updatedTotalSettled = updatedSettlements.reduce((sum, s) => sum + s.amount, 0);
      const updatedRemaining = Math.max(0, baseRecord.totalEligibleCashback - updatedTotalSettled);
      const updatedStatus: 'UNSETTLED' | 'PARTIALLY_SETTLED' | 'FULLY_SETTLED' = 
        updatedRemaining <= 0 ? 'FULLY_SETTLED' : (updatedTotalSettled > 0 ? 'PARTIALLY_SETTLED' : 'UNSETTLED');

      const updatedRecord: CustomerMonthlyCashback = {
        ...baseRecord,
        settlements: updatedSettlements,
        totalSettled: updatedTotalSettled,
        remainingCashback: updatedRemaining,
        status: updatedStatus
      };

      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = updatedRecord;
        return next;
      } else {
        return [...prev, updatedRecord];
      }
    });

    return newSettlement;
  };

  const deleteCashbackSettlement = (customerId: string, month: string, settlementId: string) => {
    setMonthlyCashbacks(prev => prev.map(mc => {
      if (mc.customerId === customerId && mc.month === month) {
        const updatedSettlements = mc.settlements.filter(s => s.id !== settlementId);
        const updatedTotalSettled = updatedSettlements.reduce((sum, s) => sum + s.amount, 0);
        const updatedRemaining = Math.max(0, mc.totalEligibleCashback - updatedTotalSettled);
        const updatedStatus: 'UNSETTLED' | 'PARTIALLY_SETTLED' | 'FULLY_SETTLED' = 
          updatedRemaining <= 0 ? 'FULLY_SETTLED' : (updatedTotalSettled > 0 ? 'PARTIALLY_SETTLED' : 'UNSETTLED');
        return {
          ...mc,
          settlements: updatedSettlements,
          totalSettled: updatedTotalSettled,
          remainingCashback: updatedRemaining,
          status: updatedStatus
        };
      }
      return mc;
    }));
  };

  return (
    <ERPContext.Provider
      value={{
        isAuthenticated,
        login,
        logout,
        currentUser,
        users,
        setCurrentUser,
        hasPermission,
        addUser,
        updateUserPermissions,
        updateUserProfile,
        toggleUserStatus,
        systemScope,
        setSystemScope,
        systemSettings,
        refreshSystemSettings,
        toggleBalanceLock,
        alterCustomerBalance,
        nextInvoiceNumber,
        setNextInvoiceNumber,
        nextCashInvoiceNumber,
        setNextCashInvoiceNumber,
        activeTab,
        setActiveTab,
        viewReceipt,
        openReceipt,
        closeReceipt,
        isElectronMode,
        setIsElectronMode,
        windowState,
        setWindowState,
        isSidebarCollapsed,
        setIsSidebarCollapsed,
        toggleSidebar,
        sidebarTheme,
        setSidebarTheme,
        badgeCounts: {
          lowStock: inventory.filter(i => i.status === 'LOW STOCK' || i.status === 'OUT OF STOCK').length,
          productionToday: productionBatches.length,
          cartItems: cartItems.length,
          alerts: alerts.length,
          totalDebtors: customers.filter(c => getCustomerDebtBalance(c.id) > 0).length
        },
        products,
        inventory,
        sales: visibleSales,
        customers,
        addCustomer,
        updateCustomer,
        productionBatches: visibleProductionBatches,
        expenses: visibleExpenses,
        reports,
        alerts,
        ledgerEntries: visibleLedgerEntries,
        customerPayments: visibleCustomerPayments,
        addPreviousDebt,
        recordCustomerPayment,
        getCustomerDebtBalance,
        getCustomerLedger,
        deleteLedgerEntry,
        deleteCustomerPayment,
        cartItems,
        addToCart,
        updateCartItemPrice,
        updateCartItemQty,
        setProductPrice,
        increaseProductPrices,
        removeFromCart,
        clearCart,
        paymentMethod,
        setPaymentMethod,
        paymentChannel,
        setPaymentChannel,
        settlementStatus,
        setSettlementStatus,
        processCurrentSale,
        recordBatch,
        transferProduction,
        adjustStock,
        addProduct,
        updateProduct,
        renameProduct,
        updateProductCover,
        mergeProducts,
        deleteProduct,
        deleteInventoryRecord,
        deleteSale,
        deleteCustomer,
        deleteProductionBatch,
        deleteExpense,
        deleteReport,
        deleteUser,
        dismissAlert,
        addExpense,
        lastBackupDate,
        weeklyBackupEnabled,
        setWeeklyBackupEnabled,
        backupHistory,
        triggerManualBackup: () => {},
        restoreFromJSON: () => true,
        restoreFromHistory: () => {},
        resetDatabaseToDefaults: () => {},
        seedDemoData: () => {},
        deleteBackupHistoryItem: () => {},
        cashbackTiers,
        setCashbackTiers: updateCashbackTiers,
        updateCashbackTiers,
        monthlyCashbacks,
        calculateCustomerCashback,
        calculateAllMonthlyCashbacks,
        settleCustomerCashback,
        deleteCashbackSettlement,
        shiftTarget: {
          currentKg: totalProducedToday,
          targetKg: totalProducedToday > 0 ? 15000 : 0
        },
        systemStatus: {
          isOnline: true,
          uptime: '99.98% - 14d 2h 11m',
          serverTime: new Date().toLocaleTimeString('en-US', { hour12: false })
        },
        submitSale,
        submitAllSales,
        updateSale,
        markSalesAsPickedUp,
        unmarkSalesAsPickedUp,
        adminEditPinSettings,
        setAdminEditPinSettings,
        verifyAdminEditPin,
        generateNewDynamicPin,
        adminAuthRequest,
        requestAdminAuth,
        cancelAdminAuth,
        searchQuery,
        setSearchQuery,
        isBackendConnected,
        offlineQueueCount: offlineQueue.length,
        offlineQueue,
        isSyncingOfflineQueue,
        offlineSyncError,
        dismissOfflineSyncError: () => setOfflineSyncError(null),
        flushOfflineQueue,
        updateOfflineMutationPayload,
        removeOfflineMutation,
        clearOfflineQueue,
        auditLogs,
        logAuditEvent,
        fetchRemoteAuditLogs,
        changePassword,
        adminResetUserPassword
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export const useERP = () => {
  const context = useContext(ERPContext);
  if (!context) {
    throw new Error('useERP must be used within an ERPProvider');
  }
  return context;
};
