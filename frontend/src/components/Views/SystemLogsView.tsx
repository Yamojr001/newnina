import React, { useState, useMemo, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import { AuditPriority, AuditCategory, AuditLogEntry } from '../../types';
import { 
  ShieldCheck, 
  Search, 
  Refresh, 
  Download, 
  Computer, 
  Phone, 
  Clock, 
  Lock, 
  Filter,
  CheckCircle,
  WarningTriangle,
  Trash
} from 'iconoir-react';

export const SystemLogsView: React.FC = () => {
  const { auditLogs, fetchRemoteAuditLogs, currentUser, setActiveTab } = useERP();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedLogForDetails, setSelectedLogForDetails] = useState<AuditLogEntry | null>(null);

  useEffect(() => {
    fetchRemoteAuditLogs().catch(() => {});
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchRemoteAuditLogs();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Filtered Audit Logs
  const filteredLogs = useMemo(() => {
    return auditLogs.filter(log => {
      // Priority filter
      if (selectedPriority !== 'ALL' && log.priority !== selectedPriority) {
        return false;
      }
      // Category filter
      if (selectedCategory !== 'ALL' && log.category !== selectedCategory) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesText = 
          (log.action && log.action.toLowerCase().includes(q)) ||
          (log.details && log.details.toLowerCase().includes(q)) ||
          (log.userName && log.userName.toLowerCase().includes(q)) ||
          (log.userRole && log.userRole.toLowerCase().includes(q)) ||
          (log.ipAddress && log.ipAddress.toLowerCase().includes(q)) ||
          (log.deviceType && log.deviceType.toLowerCase().includes(q));
        if (!matchesText) return false;
      }
      return true;
    });
  }, [auditLogs, selectedPriority, selectedCategory, searchQuery]);

  // Statistics Summary
  const stats = useMemo(() => {
    const total = auditLogs.length;
    const critical = auditLogs.filter(l => l.priority === 'CRITICAL').length;
    const high = auditLogs.filter(l => l.priority === 'HIGH').length;
    const medium = auditLogs.filter(l => l.priority === 'MEDIUM').length;
    const low = auditLogs.filter(l => l.priority === 'LOW').length;
    const uniqueActors = new Set(auditLogs.map(l => l.userName)).size;

    return { total, critical, high, medium, low, uniqueActors };
  }, [auditLogs]);

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredLogs.length === 0) {
      alert('No logs available to export for the selected filter.');
      return;
    }

    const headers = ['Log ID', 'Timestamp', 'Priority', 'Category', 'Action', 'Actor Name', 'Actor Role', 'Client IP', 'Device Type', 'Details'];
    const rows = filteredLogs.map(l => [
      l.id,
      new Date(l.timestamp).toLocaleString('en-NG'),
      l.priority,
      l.category,
      l.action,
      l.userName,
      l.userRole,
      l.ipAddress,
      l.deviceType,
      `"${(l.details || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `NinaPlast_Audit_Logs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getPriorityBadgeClass = (priority: AuditPriority) => {
    switch (priority) {
      case 'CRITICAL':
        return 'bg-rose-100 text-rose-900 border-rose-300 font-extrabold';
      case 'HIGH':
        return 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
      case 'MEDIUM':
        return 'bg-sky-100 text-sky-900 border-sky-300 font-semibold';
      case 'LOW':
      default:
        return 'bg-slate-100 text-slate-700 border-slate-300 font-medium';
    }
  };

  const getCategoryBadgeClass = (category: AuditCategory) => {
    switch (category) {
      case 'SECURITY':
        return 'bg-purple-100 text-purple-900 border-purple-200';
      case 'AUTHENTICATION':
        return 'bg-indigo-100 text-indigo-900 border-indigo-200';
      case 'PRODUCTS':
        return 'bg-blue-100 text-blue-900 border-blue-200';
      case 'SALES':
        return 'bg-emerald-100 text-emerald-900 border-emerald-200';
      case 'CUSTOMERS':
        return 'bg-teal-100 text-teal-900 border-teal-200';
      case 'FINANCE':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      case 'PRODUCTION':
      case 'INVENTORY':
        return 'bg-cyan-100 text-cyan-900 border-cyan-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-2 border-b border-slate-200 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">System Audit Logs & Security Trail</h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 text-white font-mono uppercase">
              Admin Restricted
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable chronological audit log capturing authentication, additions, updates, deletions, client IP addresses, and device form factors.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('edited_deleted')}
            className="px-3 py-1.5 bg-rose-50 border border-rose-300 hover:bg-rose-100 text-rose-800 text-xs font-bold rounded-md flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            title="View dedicated ledger of all edited and deleted items"
          >
            <Trash className="w-3.5 h-3.5 text-rose-700" />
            <span>Edited & Deleted Items</span>
          </button>

          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <Refresh className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : 'text-slate-500'}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Sync Logs'}</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 p-3 rounded-lg shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono">
            Total Audit Events
          </span>
          <div className="text-xl font-mono font-bold text-slate-900 mt-1">
            {stats.total.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            Across all modules & users
          </span>
        </div>

        <div className="bg-white border border-rose-200 p-3 rounded-lg shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 font-mono flex items-center gap-1">
            <WarningTriangle className="w-3 h-3 text-rose-600" />
            Critical Security
          </span>
          <div className="text-xl font-mono font-bold text-rose-700 mt-1">
            {stats.critical.toLocaleString()}
          </div>
          <span className="text-[10px] text-rose-600/70 mt-0.5 block">
            PIN changes, auth & security
          </span>
        </div>

        <div className="bg-white border border-amber-200 p-3 rounded-lg shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 font-mono">
            High Priority Events
          </span>
          <div className="text-xl font-mono font-bold text-amber-800 mt-1">
            {stats.high.toLocaleString()}
          </div>
          <span className="text-[10px] text-amber-700/70 mt-0.5 block">
            Product/sale/customer deletions
          </span>
        </div>

        <div className="bg-white border border-slate-200 p-3 rounded-lg shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono">
            Active System Actors
          </span>
          <div className="text-xl font-mono font-bold text-indigo-900 mt-1">
            {stats.uniqueActors}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            Recorded operator accounts
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3 shadow-2xs">
        <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by action, details, actor, IP address, or device..."
              className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-600"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            )}
          </div>

          {/* Category Filter */}
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-bold text-slate-600 uppercase font-mono flex items-center gap-1">
              <Filter className="w-3 h-3 text-slate-500" />
              Category:
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="border border-slate-300 rounded px-2.5 py-1 text-xs text-slate-800 bg-white focus:outline-none font-medium"
            >
              <option value="ALL">All Categories</option>
              <option value="AUTHENTICATION">Authentication / Login</option>
              <option value="PRODUCTS">Products & SKUs</option>
              <option value="SALES">Sales Checkouts</option>
              <option value="CUSTOMERS">Customers</option>
              <option value="FINANCE">Finance & Debt Payments</option>
              <option value="PRODUCTION">Production Batches</option>
              <option value="SECURITY">Security & PINs</option>
              <option value="SYSTEM">System</option>
            </select>
          </div>
        </div>

        {/* Priority Tabs */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 overflow-x-auto text-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase font-mono mr-1">
            Priority:
          </span>
          {[
            { id: 'ALL', label: 'All Events', count: stats.total },
            { id: 'CRITICAL', label: 'Critical', count: stats.critical, color: 'text-rose-700' },
            { id: 'HIGH', label: 'High', count: stats.high, color: 'text-amber-700' },
            { id: 'MEDIUM', label: 'Medium', count: stats.medium, color: 'text-sky-700' },
            { id: 'LOW', label: 'Low / Info', count: stats.low, color: 'text-slate-600' },
          ].map(p => (
            <button
              key={p.id}
              onClick={() => setSelectedPriority(p.id)}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectedPriority === p.id
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>{p.label}</span>
              <span className={`text-[10px] font-mono px-1 py-0.2 rounded ${
                selectedPriority === p.id ? 'bg-slate-800 text-slate-200' : 'bg-white text-slate-600'
              }`}>
                {p.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs">
          <span className="font-bold text-slate-700 font-mono">
            Showing {filteredLogs.length} of {auditLogs.length} audit records
          </span>
          <span className="text-[11px] text-slate-500">
            Recorded in local & remote persistent storage
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-700 font-mono uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200">Timestamp</th>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200 text-center">Priority</th>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200">Category & Action</th>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200">Actor & Role</th>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200">Client IP Address</th>
                <th className="px-3 py-2 font-extrabold border-r border-slate-200">Device Type</th>
                <th className="px-3 py-2 font-extrabold">Audit Details / Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 font-sans italic">
                    No system audit logs match your search or filter criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map(log => {
                  const dateObj = new Date(log.timestamp);
                  const formattedDate = dateObj.toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: '2-digit' });
                  const formattedTime = dateObj.toLocaleTimeString('en-NG', { hour12: false });
                  const isMobile = (log.deviceType || '').toLowerCase().includes('mobile');

                  return (
                    <tr 
                      key={log.id} 
                      onClick={() => setSelectedLogForDetails(log)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer bg-white"
                    >
                      {/* Timestamp */}
                      <td className="px-3 py-2.5 whitespace-nowrap border-r border-slate-100 text-slate-600 font-mono text-[11px]">
                        <div className="font-semibold text-slate-800">{formattedDate}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {formattedTime}
                        </div>
                      </td>

                      {/* Priority */}
                      <td className="px-3 py-2.5 border-r border-slate-100 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] border font-mono ${getPriorityBadgeClass(log.priority)}`}>
                          {log.priority}
                        </span>
                      </td>

                      {/* Category & Action */}
                      <td className="px-3 py-2.5 border-r border-slate-100 whitespace-nowrap">
                        <div className="font-bold text-slate-900 text-[11px] font-sans">
                          {log.action}
                        </div>
                        <span className={`inline-block px-1.5 py-0.2 rounded text-[9px] border font-mono mt-0.5 ${getCategoryBadgeClass(log.category)}`}>
                          {log.category}
                        </span>
                      </td>

                      {/* Actor & Role */}
                      <td className="px-3 py-2.5 border-r border-slate-100 whitespace-nowrap">
                        <div className="font-bold text-slate-900 text-xs font-sans">
                          {log.userName || 'System'}
                        </div>
                        <div className="text-[10px] text-slate-500 font-sans">
                          {log.userRole || 'Automated'}
                        </div>
                      </td>

                      {/* IP Address */}
                      <td className="px-3 py-2.5 border-r border-slate-100 whitespace-nowrap text-slate-700 font-mono text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                          {log.ipAddress || '127.0.0.1'}
                        </span>
                      </td>

                      {/* Device Type */}
                      <td className="px-3 py-2.5 border-r border-slate-100 whitespace-nowrap text-slate-600 text-[11px] font-sans">
                        <div className="flex items-center gap-1.5">
                          {isMobile ? (
                            <Phone className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                          ) : (
                            <Computer className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                          )}
                          <span className="truncate max-w-[150px]" title={log.deviceType}>
                            {log.deviceType || 'Desktop (macOS)'}
                          </span>
                        </div>
                      </td>

                      {/* Details */}
                      <td className="px-3 py-2.5 font-sans text-xs text-slate-700 max-w-md">
                        <p className="line-clamp-2 leading-relaxed">
                          {log.details}
                        </p>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Detail Modal */}
      {selectedLogForDetails && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
                  <ShieldCheck className="w-4 h-4 text-sky-700" />
                </div>
                <div>
                  <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider font-mono">
                    Audit Event #{selectedLogForDetails.id}
                  </h3>
                  <span className="text-[10px] text-slate-500">
                    Recorded {new Date(selectedLogForDetails.timestamp).toLocaleString('en-NG')}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedLogForDetails(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xs"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded border border-slate-200 font-mono text-[11px]">
                <div>
                  <span className="text-slate-400 block text-[10px]">PRIORITY</span>
                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] border font-bold mt-0.5 ${getPriorityBadgeClass(selectedLogForDetails.priority)}`}>
                    {selectedLogForDetails.priority}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">CATEGORY</span>
                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] border font-bold mt-0.5 ${getCategoryBadgeClass(selectedLogForDetails.category)}`}>
                    {selectedLogForDetails.category}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">ACTION</span>
                  <span className="font-bold text-slate-900">{selectedLogForDetails.action}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">CLIENT IP</span>
                  <span className="font-bold text-slate-900">{selectedLogForDetails.ipAddress || '127.0.0.1'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">ACTOR NAME</span>
                  <span className="font-bold text-slate-900">{selectedLogForDetails.userName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">ACTOR ROLE</span>
                  <span className="font-bold text-slate-900">{selectedLogForDetails.userRole}</span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1 uppercase font-mono text-[11px]">
                  Device & Client Platform
                </span>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-800 text-[11px] font-sans">
                  {selectedLogForDetails.deviceType}
                </div>
                {selectedLogForDetails.userAgent && (
                  <div className="mt-1 p-2 bg-slate-100 rounded text-[10px] font-mono text-slate-500 break-all">
                    {selectedLogForDetails.userAgent}
                  </div>
                )}
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1 uppercase font-mono text-[11px]">
                  Event Details Narrative
                </span>
                <div className="p-3 bg-white border border-slate-200 rounded text-slate-900 leading-relaxed font-sans text-xs">
                  {selectedLogForDetails.details}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setSelectedLogForDetails(null)}
                className="px-4 py-1.5 bg-[#091426] text-white text-xs font-bold rounded-md hover:bg-[#122442]"
              >
                Close Audit Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
