const configuredApiBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL || 'http://172.26.70.70:8081/api';
const API_BASE_URL = `${configuredApiBaseUrl.replace(/\/+$/, '').replace(/\/api$/i, '')}/api`;

export class ApiRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export const isRetryableApiFailure = (error: unknown): boolean => {
  if (error instanceof ApiRequestError) {
    return [408, 429, 502, 503, 504].includes(error.status);
  }
  return error instanceof TypeError ||
    (error instanceof Error && error.name === 'AbortError');
};

export interface ApiResponse<T = any> {
  data: T;
  status: number;
  message?: string;
}

export interface ConnectedDrive {
  name: string;
  path: string;
  type: string;
  free_space_bytes: number;
  free_space_formatted: string;
  total_space_formatted?: string;
  is_writable: boolean;
  is_connected: boolean;
}

export interface DirectoryBrowserResult {
  current_path: string;
  parent_path: string | null;
  directories: Array<{
    name: string;
    path: string;
    is_writable: boolean;
  }>;
  shortcuts?: Array<{
    name: string;
    path: string;
  }>;
  is_writable: boolean;
  free_space_formatted: string;
}

class ApiClient {
  private token: string | null = localStorage.getItem('nina_api_token');
  private onUnauthorizedCallback: (() => void) | null = null;
  private isLoggingOut = false;
  private currentScope: 'official' | 'cash' | 'merged' = (localStorage.getItem('nina_system_scope') as any) || 'official';

  public setScope(scope: 'official' | 'cash' | 'merged') {
    this.currentScope = scope;
    localStorage.setItem('nina_system_scope', scope);
  }

  public getScope(): 'official' | 'cash' | 'merged' {
    return this.currentScope;
  }

  public setOnUnauthorized(cb: () => void) {
    this.onUnauthorizedCallback = cb;
  }

  public setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('nina_api_token', token);
    } else {
      localStorage.removeItem('nina_api_token');
    }
  }

  public getToken(): string | null {
    return this.token;
  }

  private async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-System-Scope': this.currentScope,
      'X-Channel': this.currentScope,
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const controller = new AbortController();
    const timeoutId = options.signal
      ? null
      : setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
        signal: options.signal || controller.signal,
      });

      if (response.status === 401) {
        this.setToken(null);
        if (this.onUnauthorizedCallback && endpoint !== '/logout' && endpoint !== '/login') {
          this.onUnauthorizedCallback();
        }
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const validationMessage = Object.values(errorData.errors || {})
          .flat()
          .find((message): message is string => typeof message === 'string');
        throw new ApiRequestError(
          validationMessage || errorData.message || `HTTP error! status: ${response.status}`,
          response.status
        );
      }

      return await response.json();
    } catch (err: any) {
      console.warn(`[ApiClient] Network/API call failed for ${endpoint}:`, err.message);
      throw err;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  }

  public async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: (AbortSignal as any).timeout ? (AbortSignal as any).timeout(2500) : undefined,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Auth API
  public async login(email: string, password: string) {
    const res = await this.request('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  public async getMe() {
    return this.request('/me');
  }

  public async logout() {
    if (this.isLoggingOut) return;
    this.isLoggingOut = true;
    try {
      if (this.token) {
        await this.request('/logout', { method: 'POST' });
      }
    } catch {
      // Ignore network/auth errors during logout
    } finally {
      this.setToken(null);
      this.isLoggingOut = false;
    }
  }

  // Dashboard Stats
  public async getDashboardStats() {
    return this.request('/dashboard/stats');
  }

  // Products
  public async getProducts(search?: string) {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.request(`/products${query}`);
  }

  public async createProduct(data: any) {
    return this.request('/products', { method: 'POST', body: JSON.stringify(data) });
  }

  public async updateProduct(id: number | string, data: any) {
    return this.request(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  public async updateProductCover(id: number, isCover: boolean, parentProductId: number | null) {
    return this.request(`/products/${id}/cover`, {
      method: 'PUT',
      body: JSON.stringify({
        is_cover: isCover,
        parent_product_id: parentProductId,
      }),
    });
  }

  public async updateProductPrices(data: { updates: Array<{ product_id: number; price: number }> }) {
    return this.request('/products/bulk-prices', { method: 'POST', body: JSON.stringify(data) });
  }

  public async mergeProducts(targetProductId: number, duplicateProductId: number) {
    return this.request('/products/merge', {
      method: 'POST',
      body: JSON.stringify({
        target_product_id: targetProductId,
        duplicate_product_id: duplicateProductId,
      }),
    });
  }

  public async deleteProduct(id: number | string) {
    return this.request(`/products/${id}`, { method: 'DELETE' });
  }

  // Inventory
  public async getInventory() {
    return this.request('/inventory');
  }

  public async adjustStock(productId: number | string, quantityChange: number, reason: string) {
    return this.request('/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify({ 
        product_id: productId, 
        quantity_change: quantityChange,
        quantity: Math.abs(quantityChange),
        type: quantityChange >= 0 ? 'STOCK_IN' : 'STOCK_OUT',
        reason 
      }),
    });
  }

  // Production Batches
  public async getProductionBatches() {
    return this.request('/production?limit=5000');
  }

  public async transferProduction(data: {
    productId: number | string;
    fromChannel: 'OFFICIAL' | 'CASH';
    toChannel: 'OFFICIAL' | 'CASH';
    quantity: number;
  }) {
    return this.request('/merged/production/transfer', {
      method: 'POST',
      body: JSON.stringify({
        product_id: data.productId,
        from_channel: data.fromChannel.toLowerCase(),
        to_channel: data.toChannel.toLowerCase(),
        quantity: data.quantity,
      }),
    });
  }

  public async recordProductionBatch(data: {
    productId: number | string;
    quantityKg: number;
    costPerUnitNaira: number;
    supervisorName: string;
    remarks?: string;
    date?: string;
  }) {
    return this.request('/production', {
      method: 'POST',
      body: JSON.stringify({
        product_id: data.productId,
        quantity: data.quantityKg,
        cost_per_unit_naira: data.costPerUnitNaira,
        supervisor_name: data.supervisorName,
        remarks: data.remarks,
        date: data.date,
      }),
    });
  }

  public async deleteProductionBatch(id: number | string) {
    return this.request(`/production/${id}`, { method: 'DELETE' });
  }

  // Customers & Debts
  public async getCustomers(params?: { from_date?: string; to_date?: string; search?: string }) {
    const query = new URLSearchParams();
    if (params?.from_date) query.set('from_date', params.from_date);
    if (params?.to_date) query.set('to_date', params.to_date);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/customers${qs}`);
  }

  public async createCustomer(data: any) {
    return this.request('/customers', { method: 'POST', body: JSON.stringify(data) });
  }

  public async updateCustomer(id: number | string, data: any) {
    return this.request(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  public async deleteCustomer(id: number | string) {
    return this.request(`/customers/${id}`, { method: 'DELETE' });
  }

  public async mergeCustomers(
    targetCustomerId: number | string,
    duplicateCustomerId: number | string,
    adminPin?: string
  ): Promise<{ message: string; customer: any; duplicate_id: number; moved: { transactions: number; payments: number; ledger_entries: number } }> {
    return this.request('/customers/merge', {
      method: 'POST',
      body: JSON.stringify({
        target_customer_id: Number(targetCustomerId),
        duplicate_customer_id: Number(duplicateCustomerId),
        ...(adminPin ? { admin_pin: adminPin } : {}),
      }),
    });
  }

  public async getAllLedgerEntries() {
    return this.request('/ledger-entries');
  }

  public async updateLedgerEntry(id: number | string, data: any) {
    return this.request(`/ledger-entries/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  public async deleteLedgerEntry(id: number | string) {
    return this.request(`/ledger-entries/${id}`, {
      method: 'DELETE',
    });
  }

  public async getAllCustomerPayments() {
    return this.request('/customer-payments');
  }

  public async updateCustomerPayment(id: number | string, data: any) {
    return this.request(`/customer-payments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  public async deleteCustomerPayment(id: number | string) {
    return this.request(`/customer-payments/${id}`, {
      method: 'DELETE',
    });
  }

  public async recordCustomerPayment(data: {
    customerId: number | string;
    amount: number;
    paymentMethod: 'CASH' | 'BANK' | 'CHEQUE';
    bankName?: string;
    receiptNo?: string;
    referenceNo?: string;
    notes?: string;
    date?: string;
  }) {
    return this.request('/customers/payment', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: data.customerId,
        amount: data.amount,
        payment_method: data.paymentMethod,
        bank_name: data.bankName,
        receipt_no: data.receiptNo,
        reference_no: data.referenceNo,
        notes: data.notes,
        date: data.date,
      }),
    });
  }

  public async addDebt(data: {
    customerId: number | string;
    amount: number;
    notes?: string;
    date?: string;
  }) {
    return this.request('/customers/add-debt', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: data.customerId,
        amount: data.amount,
        notes: data.notes,
        date: data.date,
      }),
    });
  }

  // Transactions & POS
  public async getTransactions(limit = 1000) {
    return this.request(`/transactions?limit=${limit}`);
  }

  public async getPaginatedTransactions(params: {
    page?: number;
    per_page?: number;
    search?: string;
    customer_id?: string;
    payment_method?: string;
    settlement_status?: string;
    from_date?: string;
    to_date?: string;
    status?: string;
    channel_filter?: 'official' | 'cash';
  } = {}): Promise<{ data: any[]; meta: { total: number; page: number; per_page: number; last_page: number } }> {
    const query = new URLSearchParams();
    query.set('paginate', '1');
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
        query.set(k, String(v));
      }
    });
    return this.request(`/transactions?${query.toString()}`);
  }

  public async getTransaction(id: number | string) {
    return this.request(`/transactions/${id}`);
  }

  public async getAllTransactions(params: {
    search?: string;
    type?: string;
    customer_id?: string;
    payment_method?: string;
    status?: string;
    channel_filter?: 'official' | 'cash' | 'all';
    from_date?: string;
    to_date?: string;
    page?: number;
    per_page?: number;
  } = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') {
        query.set(k, String(v));
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/all-transactions${qs}`);
  }

  public async getCustomerLedger(
    customerId: string | number,
    channel?: 'official' | 'cash' | 'merged',
    fromDate?: string,
    toDate?: string
  ) {
    const query = new URLSearchParams();
    if (channel) query.set('channel', channel);
    if (fromDate) query.set('from_date', fromDate);
    if (toDate) query.set('to_date', toDate);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/customers/${customerId}/ledger${qs}`);
  }

  public async processSale(saleData: {
    customerId?: number | string;
    customerName?: string;
    date: string;
    time?: string;
    subtotal: number;
    discountAmount: number;
    vatAmount: number;
    payableAmount: number;
    paymentMethod?: 'CASH' | 'BANK' | 'CREDIT';
    paymentChannel?: 'CASH' | 'BANK';
    settlementStatus?: 'PAID' | 'DEBT';
    vatNumber?: string;
    amountPaid?: number;
    items: Array<{
      productId: number | string;
      unitPrice: number;
      qty: number;
      discountPercent?: number;
    }>;
  }) {
    return this.request('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: saleData.customerId,
        customer_name: saleData.customerName,
        date: saleData.date,
        time: saleData.time,
        subtotal: saleData.subtotal,
        discount_amount: saleData.discountAmount,
        vat_amount: saleData.vatAmount,
        payable_amount: saleData.payableAmount,
        payment_method: saleData.paymentMethod || saleData.paymentChannel || 'CASH',
        payment_channel: saleData.paymentChannel,
        settlement_status: saleData.settlementStatus,
        vat_number: saleData.vatNumber,
        amount_paid: saleData.amountPaid,
        items: saleData.items.map(item => ({
          product_id: item.productId,
          unit_price: item.unitPrice,
          quantity: item.qty,
          discount_percent: item.discountPercent || 0,
        })),
      }),
    });
  }

  public async deleteSale(id: number | string) {
    return this.request(`/transactions/${id}`, { method: 'DELETE' });
  }

  public async updateTransaction(id: number | string, data: any) {
    return this.request(`/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Expenses
  public async getExpenses() {
    return this.request('/expenses');
  }

  public async createExpense(data: {
    category: string;
    description: string;
    amount: number;
    paymentMethod: string;
    spentBy: string;
    date: string;
  }) {
    return this.request('/expenses', {
      method: 'POST',
      body: JSON.stringify({
        category: data.category,
        description: data.description,
        amount: data.amount,
        payment_method: data.paymentMethod,
        spent_by: data.spentBy,
        date: data.date,
      }),
    });
  }

  public async deleteExpense(id: number | string) {
    return this.request(`/expenses/${id}`, { method: 'DELETE' });
  }

  // Idempotent Sync Processing for Offline Queue Mutations
  public async syncOfflineMutations(mutations: Array<{
    client_mutation_id: string;
    entity_type: string;
    action: string;
    payload: any;
  }>) {
    return this.request('/sync/process', {
      method: 'POST',
      body: JSON.stringify({ mutations }),
    });
  }

  // System Audit Logs
  public async getAuditLogs(params?: { priority?: string; category?: string; search?: string; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.priority && params.priority !== 'ALL') q.append('priority', params.priority);
    if (params?.category && params.category !== 'ALL') q.append('category', params.category);
    if (params?.search) q.append('search', params.search);
    if (params?.limit) q.append('limit', params.limit.toString());
    const queryStr = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/audit-logs${queryStr}`);
  }

  public async createAuditLog(entry: any) {
    return this.request('/audit-logs', {
      method: 'POST',
      body: JSON.stringify(entry),
    });
  }

  // Users Management
  public async getUsers() {
    return this.request('/users');
  }

  public async createUser(data: {
    name: string;
    username: string;
    email: string;
    password?: string;
    role: string;
    vat_mode?: string;
    permissions?: string[];
  }) {
    return this.request('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateUser(id: string | number, data: any) {
    return this.request(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  public async deleteUser(id: string | number) {
    return this.request(`/users/${id}`, { method: 'DELETE' });
  }

  // Password Management
  public async changePassword(data: {
    current_password: string;
    new_password: string;
    new_password_confirmation: string;
  }) {
    return this.request('/user/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async resetUserPassword(userId: string | number, data: {
    password: string;
    password_confirmation?: string;
  }) {
    return this.request(`/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({
        password: data.password,
        password_confirmation: data.password_confirmation || data.password,
      }),
    });
  }

  // Automated Database Backups & External Drive Management
  public async getDatabaseBackups() {
    return this.request('/backups');
  }

  public async triggerDatabaseBackup() {
    return this.request('/backups/run', { method: 'POST' });
  }

  public async testExternalDrivePath(path: string) {
    return this.request('/backups/test-external', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  public async getConnectedDrives(): Promise<{ status: string; data: ConnectedDrive[] }> {
    return this.request('/backups/connected-drives');
  }

  public async browseDirectories(path?: string): Promise<{ status: string; data: DirectoryBrowserResult }> {
    const query = path ? `?path=${encodeURIComponent(path)}` : '';
    return this.request(`/backups/browse-directories${query}`);
  }

  public async updateBackupConfig(data: { external_path?: string; external_path_2?: string; retention_count_local?: number }) {
    return this.request('/backups/config', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async deleteDatabaseBackup(id: number | string) {
    return this.request(`/backups/${id}`, { method: 'DELETE' });
  }

  public async restoreDatabaseBackup(id: number | string) {
    return this.request(`/backups/${id}/restore`, { method: 'POST' });
  }

  public async uploadAndRestoreDatabaseBackup(file: File) {
    const token = this.getToken();
    const base = API_BASE_URL;
    const formData = new FormData();
    formData.append('backup_file', file);

    const res = await fetch(`${base}/backups/upload-restore`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Database restore failed');
    }
    return data;
  }

  public async downloadDatabaseBackup(id: number | string, filename: string) {
    const token = this.getToken();
    const base = API_BASE_URL;
    const res = await fetch(`${base}/backups/${id}/download`, {
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    });

    if (!res.ok) {
      throw new Error(`Failed to download backup: ${res.statusText}`);
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // --- Dual-System Engine & Balance Alteration APIs ---

  public async alterCustomerBalance(
    customerId: string,
    channel: 'official' | 'cash',
    newOpeningDebt: number,
    reason: string
  ): Promise<{ message: string; customer: any }> {
    return this.request(`/customers/${customerId}/alter-balance`, {
      method: 'POST',
      body: JSON.stringify({
        channel,
        new_opening_debt: newOpeningDebt,
        reason,
      }),
    });
  }

  public async setAbsoluteCustomerBalance(
    customerId: string,
    channel: 'official' | 'cash',
    targetNetBalance: number,
    adminPin: string,
    notes?: string
  ): Promise<{ message: string; previous_balance: number; new_balance: number; channel: string; entries: any[]; customer: any }> {
    return this.request(`/customers/${customerId}/absolute-balance`, {
      method: 'POST',
      body: JSON.stringify({
        channel,
        target_net_balance: targetNetBalance,
        admin_pin: adminPin,
        notes: notes || undefined,
      }),
    });
  }

  public async getSystemSettings(): Promise<{ settings: any }> {
    return this.request('/settings');
  }

  public async toggleBalanceLock(
    target: 'official' | 'cash' | 'both',
    lock: boolean
  ): Promise<{ message: string; settings: any }> {
    return this.request('/settings/toggle-lock', {
      method: 'POST',
      body: JSON.stringify({ target, lock }),
    });
  }

  public async updateSystemSettings(data: any): Promise<{ message: string; settings: any }> {
    return this.request('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
}

export const apiClient = new ApiClient();
