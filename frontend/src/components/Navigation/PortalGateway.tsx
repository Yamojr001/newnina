import React from 'react';
import { Box, CheckCircle, Shield, Key, Bank, Coins, Network, ArrowRight } from 'iconoir-react';

export const PortalGateway: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6 sm:p-12 text-slate-900 font-sans selection:bg-slate-200">
      <div className="max-w-5xl mx-auto w-full space-y-8 my-auto">
        {/* Header */}
        <div className="text-center space-y-2 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 uppercase tracking-wider">
            <span>Nina Plast Enterprise Architecture</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Select Standalone System Portal
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xl mx-auto">
            Each portal operates as an independent standalone application with distinct inventory, separate financial ledgers, sequential numbering, and dedicated PWA installation.
          </p>
        </div>

        {/* 3 Standalone Portal Entry Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* 1. Terminal 1 */}
          <div className="bg-white border border-slate-200 hover:border-slate-400 rounded-lg p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-md bg-slate-900 border border-slate-800 text-white flex items-center justify-center font-bold text-sm">
                  N
                </span>
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 uppercase tracking-tight">
                  Series INV
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-1.5">
                  <span>Terminal 1</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Dedicated portal for sales invoices, manufacturing runs, stock inventory, and customer account ledgers.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600 font-mono">
                <div className="flex justify-between">
                  <span>Reference Prefix:</span>
                  <strong className="text-slate-900 font-bold">INV-XXXX</strong>
                </div>
                <div className="flex justify-between">
                  <span>Inventory Book:</span>
                  <span className="text-slate-800">Primary Stock</span>
                </div>
                <div className="flex justify-between">
                  <span>App Launcher:</span>
                  <span className="text-slate-800 font-semibold">Nina Plast</span>
                </div>
              </div>
            </div>

            <a
              href="/official/"
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded text-center transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <span>Launch Terminal 1</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* 2. Terminal 2 */}
          <div className="bg-white border border-slate-200 hover:border-amber-300 rounded-lg p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-6 border-t-4 border-t-amber-600">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-md bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center font-bold">
                  <Coins className="w-5 h-5 text-amber-700 shrink-0" />
                </span>
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-tight">
                  Series CSH
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-1.5">
                  <span>Terminal 2</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Dedicated counter POS terminal for sales receipts, direct transactions, and warehouse stock inventory.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600 font-mono">
                <div className="flex justify-between">
                  <span>Reference Prefix:</span>
                  <strong className="text-amber-900 font-bold">CSH-XXXX</strong>
                </div>
                <div className="flex justify-between">
                  <span>Inventory Book:</span>
                  <span className="text-slate-800">Secondary Stock</span>
                </div>
                <div className="flex justify-between">
                  <span>App Launcher:</span>
                  <span className="text-amber-700 font-semibold">Nina Cash</span>
                </div>
              </div>
            </div>

            <a
              href="/cash/"
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs rounded text-center transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <span>Launch Terminal 2</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* 3. Executive Manager Portal */}
          <div className="bg-white border border-slate-200 hover:border-indigo-300 rounded-lg p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-6 border-t-4 border-t-indigo-600">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center font-bold">
                  <Network className="w-5 h-5 text-indigo-700 shrink-0" />
                </span>
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 uppercase tracking-tight">
                  Executive Consolidated
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-1.5">
                  <span>Executive Manager</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Consolidated executive console for General Manager and Owner to monitor both channels, view merged totals, and manage security locks.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600 font-mono">
                <div className="flex justify-between">
                  <span>Ledger View:</span>
                  <span className="text-indigo-900 font-semibold">Consolidated (All Channels)</span>
                </div>
                <div className="flex justify-between">
                  <span>Inventory Stock:</span>
                  <span className="text-slate-800 font-medium">Total Physical Balance</span>
                </div>
                <div className="flex justify-between">
                  <span>Security Control:</span>
                  <strong className="text-rose-700 font-bold">Balance Lock Toggles</strong>
                </div>
                <div className="flex justify-between">
                  <span>App Launcher:</span>
                  <span className="text-indigo-700 font-semibold">Nina Executive</span>
                </div>
              </div>
            </div>

            <a
              href="/admin/"
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-indigo-950 text-white font-semibold text-xs rounded text-center transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <span>Launch Executive Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Informational Installation Banner */}
        <div className="p-4 bg-white border border-slate-200 rounded-lg flex items-start gap-3 text-xs text-slate-600">
          <Shield className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <strong className="text-slate-900 font-semibold block">Independent Standalone PWA Architecture:</strong>
            <p>
              Each entry point has its own web app manifest (<code className="bg-slate-100 px-1 py-0.5 rounded text-[11px]">/manifest-official.json</code>, <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px]">/manifest-cash.json</code>, <code className="bg-slate-100 px-1 py-0.5 rounded text-[11px]">/manifest-admin.json</code>). When installed on workstations or tablets, each creates a standalone launcher window without cross-system switching.
            </p>
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-slate-400 font-mono">
        Nina Plast Domestic Household Goods Ltd • Challawa Industrial Estate, Kano
      </div>
    </div>
  );
};
