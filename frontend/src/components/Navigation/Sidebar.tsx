import React, { useState } from 'react';
import { useERP, ViewTab } from '../../context/ERPContext';
import { Permission } from '../../types';
import { 
  ViewGrid, 
  Cart, 
  Industry, 
  Box, 
  Package, 
  Page, 
  GraphUp, 
  Group, 
  Settings, 
  Lock, 
  LogOut, 
  Percentage,
  CreditCard,
  SidebarCollapse,
  SidebarExpand,
  Search,
  ShieldCheck,
  Truck,
  Trash,
  Bank,
  Coins,
  Network,
  Key,
  List
} from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';
import { ChangePasswordModal } from '../Auth/ChangePasswordModal';

interface NavItem {
  id: ViewTab;
  label: string;
  icon: React.ElementType;
  permission: Permission;
  category: 'OPERATIONS' | 'MANAGEMENT' | 'ADMINISTRATION';
  badgeKey?: 'lowStock' | 'productionToday' | 'cartItems';
  allowedRoles?: string[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: ViewGrid, permission: 'view_dashboard', category: 'OPERATIONS' },
  { id: 'sales', label: 'Invoice', icon: Cart, permission: 'view_sales', category: 'OPERATIONS', badgeKey: 'cartItems' },
  { id: 'transactions', label: 'All Transactions', icon: List, permission: 'view_sales', category: 'OPERATIONS' },
  { id: 'pickup', label: 'Pick-Up Manifest', icon: Truck, permission: 'view_sales', category: 'OPERATIONS' },
  { id: 'production', label: 'Production Batching', icon: Industry, permission: 'view_production', category: 'OPERATIONS', badgeKey: 'productionToday' },
  { id: 'inventory', label: 'Stock Inventory', icon: Box, permission: 'view_inventory', category: 'OPERATIONS', badgeKey: 'lowStock' },

  { id: 'customers', label: 'Customers', icon: Group, permission: 'view_customers', category: 'MANAGEMENT' },
  { id: 'debts', label: 'Debt Ledger', icon: CreditCard, permission: 'view_debts', category: 'MANAGEMENT' },
  { id: 'discounts', label: 'Cashback & Rebates', icon: Percentage, permission: 'view_customers', category: 'MANAGEMENT' },
  { id: 'products', label: 'Product Catalog', icon: Package, permission: 'view_products', category: 'MANAGEMENT' },
  { id: 'price_list', label: 'Price List', icon: Page, permission: 'view_products', category: 'MANAGEMENT' },
  { id: 'price_increase', label: 'Bulk Price Increase', icon: Percentage, permission: 'view_products', category: 'MANAGEMENT' },
  { id: 'expenses', label: 'Expenses', icon: Page, permission: 'view_expenses', category: 'MANAGEMENT' },
  { id: 'reports', label: 'Audits & Reports', icon: GraphUp, permission: 'view_reports', category: 'MANAGEMENT' },

  { id: 'users', label: 'Users & Roles', icon: Group, permission: 'manage_users', category: 'ADMINISTRATION' },
  { id: 'edited_deleted', label: 'Edited & Deleted Items', icon: Trash, permission: 'view_system_logs', category: 'ADMINISTRATION', allowedRoles: ['admin', 'general_manager'] },
  { id: 'logs', label: 'System Audit Logs', icon: ShieldCheck, permission: 'view_system_logs', category: 'ADMINISTRATION' },
  { id: 'settings', label: 'System Settings', icon: Settings, permission: 'manage_settings', category: 'ADMINISTRATION' },
];

export const Sidebar: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    currentUser, 
    hasPermission,
    isSidebarCollapsed,
    toggleSidebar,
    badgeCounts,
    logout,
    systemScope
  } = useERP();

  const [filterQuery, setFilterQuery] = useState('');
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

  const handleNavClick = (item: NavItem) => {
    if (!hasPermission(item.permission)) {
      return;
    }
    setActiveTab(item.id);
    if (window.innerWidth < 768 && !isSidebarCollapsed) {
      toggleSidebar();
    }
  };

  const filteredNavItems = NAV_ITEMS.filter(item => {
    if (item.allowedRoles && !item.allowedRoles.includes(currentUser.role)) {
      return false;
    }
    return item.label.toLowerCase().includes(filterQuery.toLowerCase());
  });

  const categories: ('OPERATIONS' | 'MANAGEMENT' | 'ADMINISTRATION')[] = ['OPERATIONS', 'MANAGEMENT', 'ADMINISTRATION'];

  return (
    <>
      {/* Mobile Backdrop */}
      {!isSidebarCollapsed && (
        <div 
          onClick={toggleSidebar}
          className="fixed inset-0 bg-slate-950/60 z-40 md:hidden transition-opacity"
        />
      )}

      <aside 
        className={`fixed top-0 left-0 h-screen bg-slate-900 border-r border-slate-800 text-slate-300 flex flex-col justify-between z-50 transition-all duration-200 select-none ${
          isSidebarCollapsed ? 'w-18' : 'w-60'
        }`}
      >
        {/* Brand Header */}
        <div className="h-[52px] border-b border-slate-800 flex items-center justify-between px-3.5">
          {!isSidebarCollapsed ? (
            <div className="flex items-center gap-2 overflow-hidden">
              <NinaBrandLogo variant="white" className="h-6 w-auto object-contain max-w-[130px]" />
              <span className="text-[10px] text-slate-400 font-mono self-end pb-0.5">
                v3.2
              </span>
            </div>
          ) : (
            <div className="w-full flex justify-center">
              {systemScope === 'cash' ? (
                <div className="w-7 h-7 rounded bg-amber-950 border border-amber-700 flex items-center justify-center text-amber-400 shadow-2xs">
                  <Coins className="w-4 h-4" />
                </div>
              ) : systemScope === 'merged' ? (
                <div className="w-7 h-7 rounded bg-indigo-950 border border-indigo-700 flex items-center justify-center text-indigo-300 shadow-2xs">
                  <Network className="w-4 h-4" />
                </div>
              ) : (
                <div className="w-7 h-7 rounded bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-white">
                  N
                </div>
              )}
            </div>
          )}

          {!isSidebarCollapsed && (
            <button
              onClick={toggleSidebar}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded transition-colors"
              title="Collapse Navigation"
            >
              <SidebarCollapse className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Quick Search */}
        {!isSidebarCollapsed && (
          <div className="px-3 pt-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Jump to..."
                className="w-full bg-slate-950/60 border border-slate-800 py-1 pl-7 pr-2 text-xs text-slate-200 placeholder-slate-500 rounded focus:outline-none focus:border-slate-600 transition-colors"
              />
            </div>
          </div>
        )}

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
          {categories.map((category) => {
            const items = filteredNavItems.filter(item => item.category === category);
            if (items.length === 0) return null;

            return (
              <div key={category} className="space-y-1">
                {!isSidebarCollapsed && (
                  <p className="px-2 text-[10px] font-semibold text-slate-500 uppercase tracking-wider font-mono">
                    {category}
                  </p>
                )}

                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const isActive = activeTab === item.id || (item.id === 'dashboard' && activeTab === 'dashboard_details');
                    const isAllowed = hasPermission(item.permission);
                    if (!isAllowed) return null;

                    const IconComponent = item.icon;

                    let badgeCount = 0;
                    if (item.badgeKey === 'lowStock') badgeCount = badgeCounts.lowStock;
                    else if (item.badgeKey === 'productionToday') badgeCount = badgeCounts.productionToday;
                    else if (item.badgeKey === 'cartItems') badgeCount = badgeCounts.cartItems;

                    let activeStyles = 'bg-slate-800 text-white font-medium';
                    let activeIconColor = 'text-slate-100';
                    if (isActive) {
                      if (systemScope === 'cash') {
                        activeStyles = 'bg-amber-950/60 text-amber-50 font-medium border-l-2 border-amber-500 shadow-2xs';
                        activeIconColor = 'text-amber-400';
                      } else if (systemScope === 'merged') {
                        activeStyles = 'bg-indigo-950/60 text-indigo-50 font-medium border-l-2 border-indigo-500 shadow-2xs';
                        activeIconColor = 'text-indigo-400';
                      } else {
                        activeStyles = 'bg-slate-800 text-white font-medium';
                        activeIconColor = 'text-slate-100';
                      }
                    }

                    return (
                      <li key={item.id}>
                        <button
                          onClick={() => handleNavClick(item)}
                          disabled={!isAllowed}
                          title={isSidebarCollapsed ? item.label : undefined}
                          className={`w-full flex items-center transition-colors text-left rounded ${
                            isSidebarCollapsed ? 'justify-center py-2 px-0' : 'justify-between px-2.5 py-1.5'
                          } ${
                            isActive
                              ? activeStyles
                              : isAllowed
                              ? 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                              : 'text-slate-600 opacity-40 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <IconComponent 
                              className={`w-4 h-4 flex-shrink-0 ${
                                isActive ? activeIconColor : 'text-slate-400'
                              }`} 
                            />
                            {!isSidebarCollapsed && (
                              <span className="text-xs truncate">{item.label}</span>
                            )}
                          </div>

                          {!isSidebarCollapsed && (
                            <div className="flex items-center gap-1">
                              {badgeCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-medium bg-slate-800 text-slate-300 border border-slate-700">
                                  {badgeCount}
                                </span>
                              )}
                              {!isAllowed && (
                                <Lock className="w-3 h-3 text-slate-500" />
                              )}
                            </div>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Footer: Active Profile & Sign Out */}
        <div className="p-3 border-t border-slate-800 bg-slate-900/80">
          {!isSidebarCollapsed ? (
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => setIsPasswordModalOpen(true)}
                className="overflow-hidden min-w-0 flex-1 text-left hover:opacity-80 cursor-pointer focus:outline-none"
                title="Click to change account password"
              >
                <p className="text-white font-medium text-xs truncate leading-tight">{currentUser.name}</p>
                <p className="text-slate-400 text-[10px] font-mono truncate">{currentUser.roleTitle}</p>
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setIsPasswordModalOpen(true)}
                  className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                  title="Change Password"
                >
                  <Key className="w-4 h-4" />
                </button>

                <button
                  onClick={logout}
                  className="p-1.5 text-slate-400 hover:text-rose-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <button
                onClick={() => setIsPasswordModalOpen(true)}
                className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Change Password"
              >
                <Key className="w-4 h-4" />
              </button>
              <button
                onClick={logout}
                className="p-1.5 text-slate-400 hover:text-rose-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
              <button
                onClick={toggleSidebar}
                className="p-1.5 text-slate-400 hover:text-white rounded transition-colors cursor-pointer"
                title="Expand Navigation"
              >
                <SidebarExpand className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />
    </>
  );
};
