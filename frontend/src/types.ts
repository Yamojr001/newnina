export type SystemScope = 'official' | 'cash' | 'merged';

export interface SystemSettings {
  id?: number;
  lock_official_balance_alteration: boolean;
  lock_cash_balance_alteration: boolean;
  official_balance_locked?: boolean;
  cash_balance_locked?: boolean;
  official_invoice_prefix: string;
  cash_invoice_prefix: string;
  official_invoice_next_number?: number;
  cash_invoice_next_number?: number;
  company_name?: string;
  company_address?: string;
  company_phone?: string;
}

export type Role = 
  | 'admin' 
  | 'general_manager'
  | 'sales_manager'
  | 'production_officer' 
  | 'sales_cashier' 
  | 'inventory_manager' 
  | 'finance_manager';

export type Permission = 
  | 'view_dashboard'
  | 'view_sales'
  | 'process_sales'
  | 'cancel_sales'
  | 'view_customers'
  | 'manage_customers'
  | 'view_production'
  | 'record_production'
  | 'view_inventory'
  | 'adjust_inventory'
  | 'view_products'
  | 'manage_products'
  | 'view_expenses'
  | 'record_expenses'
  | 'approve_expenses'
  | 'view_reports'
  | 'export_reports'
  | 'view_debts'
  | 'record_customer_payment'
  | 'manage_customer_debts'
  | 'view_users'
  | 'manage_users'
  | 'view_settings'
  | 'manage_settings'
  | 'perform_backup'
  | 'view_system_logs';

export interface Customer {
  id: string;
  name: string;
  company?: string;
  tin?: string | null;
  phone: string;
  email?: string;
  address?: string;
  category?: string;
  creditLimit?: number;
  createdAt: string;
  openingDebt?: number; // Legacy or active opening debt
  official_opening_debt?: number;
  cash_opening_debt?: number;
  official_balance?: number;
  cash_balance?: number;
  merged_balance?: number;
  current_balance?: number;
  official_purchases?: number;
  cash_purchases?: number;
  total_purchases?: number;
  purchases?: number;
  official_paid?: number;
  cash_paid?: number;
  total_paid?: number;
  paid?: number;
  official_adjustments?: number;
  cash_adjustments?: number;
  total_adjustments?: number;
  adjustments?: number;
  hasBackendMetrics?: boolean;
  notes?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  status?: string;
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  channel?: 'official' | 'cash';
  date: string;
  time?: string;
  type: 'PREVIOUS_DEBT' | 'OPENING_BALANCE' | 'CREDIT_SALE' | 'SALE_CREDIT' | 'PAYMENT' | 'ADJUSTMENT' | 'BALANCE_ALTERATION' | 'BALANCE_OVERRIDE' | 'BALANCE_OVERRIDE_CLEAR';
  referenceNo: string; // e.g. "INV-1024", "PAY-5510", "OB-001"
  receiptNo?: string;
  description: string;
  debit: number; // money owed by customer (increases debt)
  credit: number; // money paid by customer (reduces debt)
  runningBalance?: number;
  paymentMethod?: 'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT' | 'OVERRIDE' | 'OTHER';
  bankName?: string;
  isVat?: boolean;
  vatMode?: 'VAT' | 'NON_VAT';
  recordedBy?: string;
  notes?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  status?: string;
}

export interface CustomerPayment {
  id: string;
  paymentNo: string; // e.g. "PAY-2026-0041"
  receiptNo?: string; // Receipt / Voucher number e.g. "RCP-2026-0091"
  customerId: string;
  customerName: string;
  channel?: 'OFFICIAL' | 'CASH' | 'official' | 'cash';
  date: string;
  time: string;
  amount: number;
  paymentMethod: 'CASH' | 'BANK' | 'CHEQUE';
  bankName?: string; // e.g. "Zenith Bank", "Access Bank", "First Bank"
  isVat?: boolean;
  vatMode?: 'VAT' | 'NON_VAT';
  referenceNo?: string;
  notes?: string;
  receivedBy: string;
  balanceBefore: number;
  balanceAfter: number;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  status?: string;
}

export interface User {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: Role | 'sales_manager';
  roleTitle: string;
  code: string;
  avatarUrl: string;
  permissions: Permission[];
  status: 'Active' | 'Inactive';
  vatMode?: 'VAT' | 'NON_VAT' | 'ALL';
  channelAccess?: 'OFFICIAL' | 'CASH' | 'ALL';
  channel_access?: 'OFFICIAL' | 'CASH' | 'ALL';
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: 'pcs' | 'doz' | 'ctn' | 'bundle' | 'unit' | 'set' | string;
  unitPrice: number | null; // in local currency (NGN) - null if unpriced
  official_price?: number;
  cash_price?: number;
  costPerUnit: number;
  stockQuantity: number;
  official_stock?: number;
  cash_stock?: number;
  total_stock?: number;
  is_cover?: boolean;
  parent_product_id?: string | number | null;
  reorderPoint: number;
  location: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  status?: string;
}

export interface SaleCartItem {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  qty: number;
  discountPercent: number;
  vatRate: number; // e.g. 0.075 or 0
  total: number;
  payable: number;
}

export interface Transaction {
  id: string; // e.g. "INV-8921" or "#SL-8921"
  sourceId?: number;
  receiptNo: string; // e.g. "#NP-2023-99421"
  channel?: 'OFFICIAL' | 'CASH' | 'official' | 'cash';
  date: string;
  time: string;
  customerName: string;
  customerId?: string;
  vatNumber?: string;
  paymentMethod: 'CASH' | 'BANK' | 'CHEQUE' | 'CREDIT';
  paymentChannel?: 'CASH' | 'BANK';
  bankName?: string;
  bankRefNo?: string;
  notes?: string;
  settlementStatus?: 'PAID' | 'DEBT';
  isVat?: boolean;
  vatMode?: 'VAT' | 'NON_VAT';
  amountPaid?: number;
  debtAmount?: number;
  changeDue?: number;
  cashierName: string;
  items: SaleCartItem[];
  subtotal: number;
  vatTotal: number;
  discountTotal: number;
  grandTotal: number;
  cardBillingBasis?: 'total' | 'unit_total';
  status: 'Completed' | 'Processing' | 'Overdue' | 'Archived' | 'Unpaid' | 'Partially Paid' | 'Cancelled' | 'Voided';
  payableWords?: string;
  submissionStatus?: 'UNSUBMITTED' | 'SUBMITTED';
  submittedAt?: string;
  submittedBy?: string;
  pickupStatus?: 'PENDING' | 'CLEARED';
  pickedUpAt?: string;
  pickupManifestNo?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  voidReason?: string;
}

export interface AdminEditPinSettings {
  mode: 'STATIC' | 'DYNAMIC';
  pin: string;
}

export interface AdminAuthRequest {
  title: string;
  description: string;
  warning?: string;
  itemType?: 'INVOICE' | 'PRODUCT' | 'EXPENSE' | 'PRODUCTION' | 'CUSTOMER' | 'PAYMENT' | 'REPORT' | 'OTHER';
  onConfirm: () => void | Promise<void>;
}

export interface ProductionBatch {
  id: string;
  batchNo: string; // e.g. "BT-2026-104"
  channel?: 'OFFICIAL' | 'CASH' | 'official' | 'cash';
  time: string;
  date: string;
  productId: string;
  productName: string;
  line: string; // e.g. "Line 1"
  quantityKg: number;
  grossQuantityKg?: number;
  costPerUnitNaira: number;
  supervisorName: string;
  remarks: string;
  status: 'INVENTORIED' | 'PENDING' | 'CANCELLED';
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface InventoryRecord {
  id: string;
  sku: string;
  productName: string;
  category: string;
  location: string;
  openingStock: number;
  produced: number;
  sold: number;
  available: number;
  official_stock?: number;
  cash_stock?: number;
  total_stock?: number;
  reserved: number;
  minStock: number;
  status: 'NORMAL' | 'LOW STOCK' | 'OUT OF STOCK';
  type?: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
  quantity?: number;
  reason?: string;
  costPerUnit?: number;
  loggedBy?: string;
  date?: string;
  productId?: string;
}

export interface ExpenseRecord {
  id: string;
  referenceNo: string;
  channel?: 'OFFICIAL' | 'CASH' | 'official' | 'cash';
  date: string;
  department: string;
  description: string;
  category: string;
  amount: number;
  paymentMethod?: string;
  spentBy?: string;
  loggedBy: string;
  status: 'Approved' | 'Pending' | 'Archived' | 'CANCELLED';
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface ReportEntry {
  id: string;
  date: string;
  referenceNo: string;
  clientDepartment: string;
  category: string;
  status: 'Completed' | 'Processing' | 'Archived' | 'Overdue' | 'Approved' | 'Pending' | 'Partially Paid' | 'Unpaid' | 'Cancelled' | 'CANCELLED' | 'Voided';
  netAmount: number;
  grossTotal: number;
  type: 'Sales' | 'Production' | 'Expense' | 'Inventory';
  isVat?: boolean;
  vatMode?: 'VAT' | 'NON_VAT';
}

export interface CriticalAlert {
  id: string;
  type: 'inventory' | 'maintenance' | 'invoice';
  title: string;
  description: string;
  actionText?: string;
  severity: 'critical' | 'warning' | 'info';
}

export interface CashbackTier {
  id: string;
  name: string;
  minAmount: number;
  maxAmount: number;
  ratePercent: number;
}

export interface CashbackSettlement {
  id: string;
  date: string;
  time: string;
  amount: number;
  settlementPercent?: number;
  method: 'CASH' | 'LOAN_PAYBACK';
  referenceNo: string;
  notes?: string;
  settledBy: string;
}

export interface CustomerMonthlyCashback {
  id: string;
  customerId: string;
  customerName: string;
  month: string; // e.g. "2026-08"
  totalOrderThisMonth: number; // Total order gross amount in this month
  totalPurchases?: number; // alias for backwards compatibility
  previousUnsettledAmount: number; // Previous month unsettled money (debt/credit brought forward)
  moneyPaidThisMonth: number; // Money paid this month (spot sales paid + debt collections)
  totalAmountPaid: number; // alias for backwards compatibility
  totalDebtOrBalance: number; // Net total debt or remaining balance (+ owes debt / - in credit)
  netRemainingBalance?: number; // alias
  tierName: string;
  tierPercent: number;
  totalEligibleCashback: number; // Calculated discount for this month
  totalSettled: number;
  remainingCashback: number;
  status: 'UNSETTLED' | 'PARTIALLY_SETTLED' | 'FULLY_SETTLED';
  settlements: CashbackSettlement[];
}

export type AuditPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type AuditCategory = 
  | 'AUTHENTICATION' 
  | 'PRODUCTS' 
  | 'SALES' 
  | 'CUSTOMERS' 
  | 'FINANCE' 
  | 'INVENTORY' 
  | 'PRODUCTION'
  | 'SECURITY' 
  | 'SYSTEM';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: string;
  action: string;
  category: AuditCategory;
  priority: AuditPriority;
  ipAddress: string;
  deviceType: string;
  userAgent: string;
  details: string;
  metadata?: Record<string, any>;
}

export interface AllTransactionItem {
  id: string;
  source_id: number;
  type: 'SALE' | 'PAYMENT' | 'BALANCE_OVERRIDE' | 'ADJUSTMENT';
  sub_type?: string;
  channel?: 'official' | 'cash';
  date: string;
  time: string;
  reference_no: string;
  customer_id: string | null;
  customer_name: string;
  payment_method: string;
  bank_name?: string | null;
  status: string;
  settlement_status: string;
  amount: number;
  paid: number;
  unpaid: number;
  debit: number;
  credit: number;
  description: string;
  notes?: string | null;
  recorded_by: string;
}

export interface AllTransactionsResponse {
  data: AllTransactionItem[];
  meta: {
    total: number;
    page: number;
    per_page: number;
    last_page: number;
  };
  summary: {
    total_count: number;
    sales_count: number;
    payments_count: number;
    overrides_count: number;
    total_sales_amount: number;
    total_collected: number;
    total_unpaid_sales: number;
    total_overrides_net: number;
    entire_net_balance?: number;
  };
}
