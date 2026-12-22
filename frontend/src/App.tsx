import React from 'react';
import { ERPProvider, useERP, ViewTab, isUserAuthorizedForScope } from './context/ERPContext';
import { Permission, SystemScope } from './types';
import { ElectronTitleBar } from './components/DesktopFrame/ElectronTitleBar';
import { Sidebar } from './components/Navigation/Sidebar';
import { TopHeader } from './components/Navigation/TopHeader';
import { LoginView } from './components/Auth/LoginView';
import { DashboardView } from './components/Views/DashboardView';
import { SalesPOSView } from './components/Views/SalesPOSView';
import { TransactionsView } from './components/Views/TransactionsView';
import { PickupManifestView } from './components/Views/PickupManifestView';
import { ProductionView } from './components/Views/ProductionView';
import { InventoryView } from './components/Views/InventoryView';
import { ProductsView } from './components/Views/ProductsView';
import { PriceListView } from './components/Views/PriceListView';
import { BulkPriceIncreaseView } from './components/Views/BulkPriceIncreaseView';
import { ExpensesView } from './components/Views/ExpensesView';
import { ReportsView } from './components/Views/ReportsView';
import { CustomersView } from './components/Views/CustomersView';
import { MonthlyDiscountsView } from './components/Views/MonthlyDiscountsView';
import { CustomerDebtsView } from './components/Views/CustomerDebtsView';
import { ReceiptModal } from './components/Views/ReceiptModal';
import { AdminAuthModal } from './components/Common/AdminAuthModal';
import { UsersRBACView } from './components/Views/UsersRBACView';
import { SettingsView } from './components/Views/SettingsView';
import { SystemLogsView } from './components/Views/SystemLogsView';
import { EditedDeletedLogsView } from './components/Views/EditedDeletedLogsView';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import { WarningTriangle, ArrowLeft } from 'iconoir-react';

const TAB_PERMISSIONS: Record<ViewTab, Permission> = {
  dashboard: 'view_dashboard',
  dashboard_details: 'view_dashboard',
  sales: 'view_sales',
  transactions: 'view_sales',
  pickup: 'view_sales',
  customers: 'view_customers',
  discounts: 'view_customers',
  debts: 'view_debts',
  production: 'view_production',
  inventory: 'view_inventory',
  products: 'view_products',
  price_list: 'view_products',
  price_increase: 'view_products',
  expenses: 'view_expenses',
  reports: 'view_reports',
  users: 'manage_users',
  settings: 'manage_settings',
  logs: 'view_system_logs',
  edited_deleted: 'view_system_logs',
  receipt: 'view_sales',
};

const AccessDeniedGuard: React.FC<{ requiredPermission: Permission }> = ({ requiredPermission }) => {
  const { currentUser, setActiveTab } = useERP();

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-sm w-full text-center space-y-4 shadow-xs">
        <div className="w-12 h-12 bg-rose-50 border border-rose-200 rounded-full flex items-center justify-center mx-auto text-rose-600">
          <WarningTriangle className="w-6 h-6" />
        </div>

        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Your role (<span className="font-medium text-slate-700">{currentUser.roleTitle}</span>) does not have permission to view this module.
          </p>
        </div>

        <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-left text-xs font-mono space-y-1">
          <div className="flex justify-between text-slate-500">
            <span>Required:</span>
            <span className="font-semibold text-rose-600">{requiredPermission}</span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>User:</span>
            <span className="text-slate-700 font-medium">{currentUser.name}</span>
          </div>
        </div>

        <button
          onClick={() => setActiveTab('dashboard')}
          className="w-full flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 rounded text-xs font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Dashboard</span>
        </button>
      </div>
    </div>
  );
};

const MainAppContent: React.FC = () => {
  const { isAuthenticated, activeTab, isSidebarCollapsed, hasPermission, currentUser, systemScope } = useERP();

  if (!isAuthenticated || !isUserAuthorizedForScope(currentUser, systemScope)) {
    return <LoginView />;
  }

  const requiredPermission = TAB_PERMISSIONS[activeTab];
  const isAllowed = hasPermission(requiredPermission);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased text-slate-900 font-sans">
      <ElectronTitleBar />

      <div className="flex flex-1 relative">
        <Sidebar />
        <TopHeader />

        <main className={`flex-1 transition-all duration-200 ${
          isSidebarCollapsed ? 'ml-0 md:ml-[72px]' : 'ml-0 md:ml-[240px]'
        } mt-[52px] p-4 md:p-6 max-w-[1600px] overflow-x-hidden`}>
          <ErrorBoundary>
            {!isAllowed ? (
              <AccessDeniedGuard requiredPermission={requiredPermission} />
            ) : (
              <>
                {(activeTab === 'dashboard' || activeTab === 'dashboard_details') && <DashboardView />}
                {activeTab === 'sales' && <SalesPOSView />}
                {activeTab === 'transactions' && <TransactionsView />}
                {activeTab === 'pickup' && <PickupManifestView />}
                {activeTab === 'customers' && <CustomersView />}
                {activeTab === 'discounts' && <MonthlyDiscountsView />}
                {activeTab === 'debts' && <CustomerDebtsView />}
                {activeTab === 'production' && <ProductionView />}
                {activeTab === 'inventory' && <InventoryView />}
                {activeTab === 'products' && <ProductsView />}
                {activeTab === 'price_list' && <PriceListView />}
                {activeTab === 'price_increase' && <BulkPriceIncreaseView />}
                {activeTab === 'expenses' && <ExpensesView />}
                {activeTab === 'reports' && <ReportsView />}
                {activeTab === 'users' && <UsersRBACView />}
                {activeTab === 'settings' && <SettingsView />}
                {activeTab === 'logs' && <SystemLogsView />}
                {activeTab === 'edited_deleted' && <EditedDeletedLogsView />}
                {activeTab === 'receipt' && <ReceiptModal />}
                <AdminAuthModal />
              </>
            )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export default function App({ initialScope }: { initialScope?: SystemScope } = {}) {
  return (
    <ERPProvider initialScope={initialScope} lockScope={Boolean(initialScope)}>
      <MainAppContent />
    </ERPProvider>
  );
}
