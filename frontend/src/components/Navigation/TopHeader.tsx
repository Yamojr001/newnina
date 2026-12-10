import React, { useState, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { 
  Bell, 
  Search, 
  SidebarCollapse, 
  SidebarExpand, 
  Wifi, 
  WifiOff, 
  LogOut,
  Download,
  Bank,
  Coins,
  Network,
  Key
} from 'iconoir-react';
import { ChangePasswordModal } from '../Auth/ChangePasswordModal';
import { OfflineQueueModal } from './OfflineQueueModal';

export const TopHeader: React.FC = () => {
  const { 
    currentUser, 
    searchQuery, 
    setSearchQuery, 
    alerts, 
    dismissAlert, 
    isSidebarCollapsed, 
    toggleSidebar, 
    logout, 
    isBackendConnected,
    offlineQueueCount,
    offlineSyncError,
    systemScope,
    setSystemScope
  } = useERP();

  const [showNotifications, setShowNotifications] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showOfflineQueue, setShowOfflineQueue] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Check if deferredPrompt was already captured globally
    if ((window as any).deferredInstallPrompt) {
      setDeferredPrompt((window as any).deferredInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).deferredInstallPrompt = e;
      setDeferredPrompt(e);
    };

    const handleCustomInstallable = () => {
      if ((window as any).deferredInstallPrompt) {
        setDeferredPrompt((window as any).deferredInstallPrompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      (window as any).deferredInstallPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('pwa-installable', handleCustomInstallable);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('pwa-installed', handleAppInstalled);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('pwa-installable', handleCustomInstallable);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('pwa-installed', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    const promptEvent: any = deferredPrompt || (window as any).deferredInstallPrompt;
    if (promptEvent && typeof promptEvent.prompt === 'function') {
      promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      (window as any).deferredInstallPrompt = null;
    } else {
      alert('To install Nina Plast, look for the Install icon (computer with down arrow) in your browser address bar, or click Browser Menu > "Install Nina Plast" / "Save and Share > Install".');
    }
  };

  return (
    <header className={`fixed top-0 right-0 ${
      isSidebarCollapsed ? 'w-full md:w-[calc(100%-72px)]' : 'w-full md:w-[calc(100%-240px)]'
    } h-[52px] bg-white border-b border-slate-200 flex justify-between items-center px-4 md:px-6 z-40 select-none transition-all duration-200 text-slate-800`}>
      {/* Sidebar Toggle & Global Search Bar */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          onClick={toggleSidebar}
          className="p-1 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded transition-colors shrink-0"
          title={isSidebarCollapsed ? "Expand Navigation" : "Collapse Navigation"}
        >
          {isSidebarCollapsed ? (
            <SidebarExpand className="w-4 h-4" />
          ) : (
            <SidebarCollapse className="w-4 h-4" />
          )}
        </button>

        <div className="relative w-full max-w-xs sm:max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products, orders, customers..."
            className="w-full bg-slate-50 border border-slate-200 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder-slate-400 rounded focus:outline-none focus:border-slate-400 transition-colors"
          />
        </div>

        {/* Quick Portal Switcher for System Administrator */}
        {currentUser.role === 'admin' && (
          <div className="hidden sm:flex items-center gap-2">
            {systemScope !== 'merged' ? (
              <a
                href="/admin/"
                className="px-2.5 py-1 text-xs font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                title="Open Executive Console"
              >
                <Network className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Executive Console →</span>
              </a>
            ) : (
              <div className="flex items-center gap-1.5 text-xs">
                <a
                  href="/official/"
                  className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-colors cursor-pointer"
                  title="Open Terminal 1"
                >
                  <span>Terminal 1</span>
                </a>
                <a
                  href="/cash/"
                  className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-colors cursor-pointer"
                  title="Open Terminal 2"
                >
                  <span>Terminal 2</span>
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Controls & Status */}
      <div className="flex items-center gap-3">
        {/* Offline / Online Status Indicator */}
        <button
          type="button"
          className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border ${
            offlineSyncError
              ? 'bg-rose-50 text-rose-700 border-rose-200 cursor-pointer'
              : isOnline && isBackendConnected
              ? (offlineQueueCount > 0 ? 'bg-sky-50 text-sky-700 border-sky-200 cursor-pointer' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
          onClick={() => setShowOfflineQueue(true)}
          title="View, edit, sync, or clear offline work"
        >
          {offlineSyncError ? (
            <>
              <WifiOff className="w-3.5 h-3.5 text-rose-600" />
              <span>API error{offlineQueueCount > 0 ? ` (${offlineQueueCount} pending)` : ''}</span>
            </>
          ) : isOnline && isBackendConnected ? (
            <>
              <Wifi className={`w-3.5 h-3.5 ${offlineQueueCount > 0 ? 'text-sky-600 animate-pulse' : 'text-emerald-600'}`} />
              <span className="hidden sm:inline">
                {offlineQueueCount > 0 ? `Pending (${offlineQueueCount})` : 'Online'}
              </span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-600" />
              <span>Offline Queue{offlineQueueCount > 0 ? ` (${offlineQueueCount})` : ''}</span>
            </>
          )}
        </button>

        {/* PWA Install Button */}
        {!isInstalled && (
          <button
            onClick={handleInstallClick}
            className="hidden sm:flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium px-2.5 py-1 rounded border border-slate-200 transition-colors"
            title="Install Application"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        )}

        {/* System Alerts */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-1.5 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900 transition-colors relative"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {alerts.length > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-rose-500 rounded-full" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-lg shadow-lg z-50 p-3 space-y-2 text-slate-900">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                <span className="font-semibold text-xs text-slate-900">Notifications ({alerts.length})</span>
                <button onClick={() => setShowNotifications(false)} className="text-xs text-slate-400 hover:text-slate-700">✕</button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {alerts.length === 0 ? (
                  <p className="text-slate-500 text-xs text-center py-2">No active notifications</p>
                ) : (
                  alerts.map(alt => (
                    <div key={alt.id} className="p-2 bg-slate-50 border border-slate-100 rounded text-xs flex justify-between items-start gap-2">
                      <div>
                        <p className="font-medium text-rose-700">{alt.title}</p>
                        <p className="text-slate-600 text-[11px]">{alt.description}</p>
                      </div>
                      <button
                        onClick={() => dismissAlert(alt.id)}
                        className="text-slate-400 hover:text-slate-700 text-xs"
                        title="Dismiss"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="h-4 w-[1px] bg-slate-200" />

        {/* User Profile Pill & Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPasswordModalOpen(true)}
            className="text-right hidden sm:block hover:opacity-80 cursor-pointer text-left focus:outline-none"
            title="Click to change account password"
          >
            <span className="font-semibold text-xs text-slate-900 block leading-tight">{currentUser.name}</span>
            <span className="text-[10px] text-slate-500 block font-mono">
              {currentUser.roleTitle}
            </span>
          </button>

          <button
            onClick={() => setIsPasswordModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 border border-slate-300 rounded transition-colors cursor-pointer shadow-2xs"
            title="Change your account password"
          >
            <Key className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">Change Password</span>
          </button>

          <button
            onClick={logout}
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded transition-colors cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />
      {showOfflineQueue && <OfflineQueueModal onClose={() => setShowOfflineQueue(false)} />}
    </header>
  );
};
