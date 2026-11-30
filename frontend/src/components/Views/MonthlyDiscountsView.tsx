import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { CashbackTier, CustomerMonthlyCashback, CashbackSettlement } from '../../types';
import { 
  Search, 
  ControlSlider, 
  Printer, 
  Calendar,
  Bank,
  Coins,
  Network
} from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';

export const MonthlyDiscountsView: React.FC = () => {
  const { 
    customers, 
    sales, 
    cashbackTiers, 
    setCashbackTiers, 
    monthlyCashbacks, 
    calculateAllMonthlyCashbacks,
    settleCustomerCashback, 
    getCustomerDebtBalance, 
    currentUser,
    systemScope
  } = useERP();

  // Current Month State (e.g., "2026-08")
  const currentMonthStr = new Date().toISOString().substring(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'QUALIFIED' | 'UNSETTLED' | 'PARTIALLY_SETTLED' | 'FULLY_SETTLED'>('ALL');

  // Modal 1: Settle Cashback State
  const [showSettleModal, setShowSettleModal] = useState<boolean>(false);
  const [selectedCustCashback, setSelectedCustCashback] = useState<CustomerMonthlyCashback | null>(null);
  const [settleAmountType, setSettleAmountType] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT');
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [settlePercent, setSettlePercent] = useState<number>(100);
  const [settleMethod, setSettleMethod] = useState<'CASH' | 'LOAN_PAYBACK'>('CASH');
  const [settleNotes, setSettleNotes] = useState<string>('');

  // Modal 2: Settlement History State
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [historyCashback, setHistoryCashback] = useState<CustomerMonthlyCashback | null>(null);

  // Modal 3: Configure Tiers State
  const [showTierConfigModal, setShowTierConfigModal] = useState<boolean>(false);
  const [tempTiers, setTempTiers] = useState<CashbackTier[]>(cashbackTiers);

  // Modal 4: Print Statement Modal
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  // Calculate monthly cashbacks for all customers
  const allCalculations: CustomerMonthlyCashback[] = useMemo(() => {
    return calculateAllMonthlyCashbacks(selectedMonth);
  }, [customers, sales, cashbackTiers, monthlyCashbacks, selectedMonth, calculateAllMonthlyCashbacks]);

  // Aggregate KPI Metrics
  const kpiMetrics = useMemo(() => {
    const totalPurchases = allCalculations.reduce((sum, c) => sum + (c.totalOrderThisMonth || c.totalPurchases || 0), 0);
    const totalPriorUnsettled = allCalculations.reduce((sum, c) => sum + (c.previousUnsettledAmount || 0), 0);
    const totalAmountPaid = allCalculations.reduce((sum, c) => sum + (c.moneyPaidThisMonth || c.totalAmountPaid || 0), 0);
    const totalDebtBalance = allCalculations.reduce((sum, c) => sum + (c.totalDebtOrBalance || 0), 0);
    const totalCalculatedDiscounts = allCalculations.reduce((sum, c) => sum + (c.totalEligibleCashback || 0), 0);
    const totalSettled = allCalculations.reduce((sum, c) => sum + (c.totalSettled || 0), 0);
    const totalPending = allCalculations.reduce((sum, c) => sum + (c.remainingCashback || 0), 0);
    const qualifiedCount = allCalculations.filter(c => c.totalEligibleCashback > 0).length;
    const fullySettledCount = allCalculations.filter(c => c.status === 'FULLY_SETTLED' && c.totalEligibleCashback > 0).length;

    return {
      totalPurchases,
      totalPriorUnsettled,
      totalAmountPaid,
      totalDebtBalance,
      totalCalculatedDiscounts,
      totalSettled,
      totalPending,
      qualifiedCount,
      fullySettledCount
    };
  }, [allCalculations]);

  // Filtered List
  const filteredList = useMemo(() => {
    return allCalculations.filter(c => {
      const matchSearch = c.customerName.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchSearch) return false;

      if (statusFilter === 'QUALIFIED') return c.totalEligibleCashback > 0;
      if (statusFilter === 'UNSETTLED') return c.status === 'UNSETTLED' && c.totalEligibleCashback > 0;
      if (statusFilter === 'PARTIALLY_SETTLED') return c.status === 'PARTIALLY_SETTLED';
      if (statusFilter === 'FULLY_SETTLED') return c.status === 'FULLY_SETTLED' && c.totalEligibleCashback > 0;
      return true;
    });
  }, [allCalculations, searchTerm, statusFilter]);

  // Quick Month Navigation Helpers
  const handleSetMonth = (offset: number) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1 + offset, 1);
    const newYear = date.getFullYear();
    const newMonth = String(date.getMonth() + 1).padStart(2, '0');
    setSelectedMonth(`${newYear}-${newMonth}`);
  };

  const handleOpenSettleModal = (cb: CustomerMonthlyCashback) => {
    setSelectedCustCashback(cb);
    setSettleAmountType('AMOUNT');
    setSettleAmount(cb.remainingCashback);
    setSettlePercent(100);
    
    // Check if customer has outstanding debt
    const debtBal = getCustomerDebtBalance(cb.customerId);
    if (debtBal > 0) {
      setSettleMethod('LOAN_PAYBACK');
    } else {
      setSettleMethod('CASH');
    }
    setSettleNotes(`End-of-month volume discount settlement for ${selectedMonth}`);
    setShowSettleModal(true);
  };

  const handlePercentChange = (pct: number) => {
    setSettlePercent(pct);
    if (selectedCustCashback) {
      const computed = Math.round((selectedCustCashback.totalEligibleCashback * pct) / 100);
      const capped = Math.min(computed, selectedCustCashback.remainingCashback);
      setSettleAmount(capped);
    }
  };

  const handleAmountChange = (amt: number) => {
    setSettleAmount(amt);
    if (selectedCustCashback && selectedCustCashback.totalEligibleCashback > 0) {
      const pct = Math.round((amt / selectedCustCashback.totalEligibleCashback) * 100);
      setSettlePercent(pct);
    }
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustCashback) return;
    if (settleAmount <= 0) {
      alert('Please enter a valid settlement amount greater than 0.');
      return;
    }
    if (settleAmount > selectedCustCashback.remainingCashback) {
      alert(`Settlement amount cannot exceed remaining eligible discount of ₦${selectedCustCashback.remainingCashback.toLocaleString()}.`);
      return;
    }

    settleCustomerCashback({
      customerId: selectedCustCashback.customerId,
      month: selectedMonth,
      amount: settleAmount,
      settlementPercent: settlePercent,
      method: settleMethod,
      notes: settleNotes
    });

    alert(`Discount settlement of ₦${settleAmount.toLocaleString()} recorded successfully via ${settleMethod === 'CASH' ? 'Cash Payout' : 'Loan Payback'}!`);
    setShowSettleModal(false);
  };

  const handleSaveTiers = (e: React.FormEvent) => {
    e.preventDefault();
    setCashbackTiers(tempTiers);
    alert('Volume discount tiers updated successfully!');
    setShowTierConfigModal(false);
  };

  const handleAddTierRow = () => {
    const newId = `tier-${Date.now()}`;
    const lastTier = tempTiers[tempTiers.length - 1];
    const newMin = lastTier ? lastTier.maxAmount + 1 : 0;
    const newTier: CashbackTier = {
      id: newId,
      name: `Tier ${tempTiers.length + 1}`,
      minAmount: newMin,
      maxAmount: newMin + 2000000,
      ratePercent: (lastTier ? lastTier.ratePercent : 2) + 1
    };
    setTempTiers([...tempTiers, newTier]);
  };

  const handleRemoveTierRow = (id: string) => {
    if (tempTiers.length <= 1) {
      alert('At least one discount tier slab must remain active.');
      return;
    }
    setTempTiers(tempTiers.filter(t => t.id !== id));
  };

  return (
    <div className="space-y-5">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">
              Customer Cashback & Rebates
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Calculate end-of-month volume rebates (strictly based on actual money paid this month), issue cash rewards, or credit customer accounts
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setTempTiers(cashbackTiers);
              setShowTierConfigModal(true);
            }}
            className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded shadow-2xs transition-colors flex items-center gap-1.5"
          >
            <ControlSlider className="w-3.5 h-3.5" />
            Configure Tiers
          </button>

          <button
            onClick={() => setShowPrintModal(true)}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Statement
          </button>
        </div>
      </div>

      {/* Month Selector & Quick Navigation Bar */}
      <div className="bg-white border border-slate-200 p-3.5 rounded shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-xs text-slate-700">Month:</span>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="border border-slate-300 px-3 py-1 text-xs rounded font-mono bg-white text-slate-900 font-bold focus:outline-none focus:border-slate-800"
          />

          <div className="flex items-center gap-1">
            <button
              onClick={() => handleSetMonth(-1)}
              className="px-2 py-1 text-xs border border-slate-200 rounded hover:bg-slate-50 font-medium text-slate-700"
            >
              Prev
            </button>
            <button
              onClick={() => setSelectedMonth(currentMonthStr)}
              className={`px-2.5 py-1 text-xs border rounded font-semibold ${
                selectedMonth === currentMonthStr
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'border-slate-200 hover:bg-slate-50 text-slate-700'
              }`}
            >
              Current ({currentMonthStr})
            </button>
            <button
              onClick={() => handleSetMonth(1)}
              className="px-2 py-1 text-xs border border-slate-200 rounded hover:bg-slate-50 font-medium text-slate-700"
            >
              Next
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="flex items-center gap-2 w-full sm:w-72 border border-slate-300 px-3 py-1 rounded bg-slate-50">
          <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <input
            type="text"
            placeholder="Search customer name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full text-xs bg-transparent focus:outline-none text-slate-900 font-medium"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="text-slate-400 hover:text-slate-600 text-xs">
              ✕
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white border border-slate-200 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Orders in Month
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-slate-900">
            ₦{kpiMetrics.totalPurchases.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Invoiced in {selectedMonth}</span>
        </div>

        <div className="bg-white border border-slate-200 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Prev Unsettled
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-rose-700">
            {kpiMetrics.totalPriorUnsettled > 0
              ? `-₦${kpiMetrics.totalPriorUnsettled.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
              : kpiMetrics.totalPriorUnsettled < 0
              ? `+₦${Math.abs(kpiMetrics.totalPriorUnsettled).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
              : '₦0.00'}
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Prior debt carried fwd</span>
        </div>

        <div className="bg-white border border-slate-200 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Paid This Month
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-emerald-800">
            ₦{kpiMetrics.totalAmountPaid.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Spot + debt collections</span>
        </div>

        <div className="bg-white border border-slate-200 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total Net Debt
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-rose-700">
            {kpiMetrics.totalDebtBalance > 0
              ? `-₦${kpiMetrics.totalDebtBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
              : kpiMetrics.totalDebtBalance < 0
              ? `+₦${Math.abs(kpiMetrics.totalDebtBalance).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
              : '₦0.00'}
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Net customer balance</span>
        </div>

        <div className="bg-white border border-indigo-200 bg-indigo-50/30 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-indigo-950 uppercase tracking-wider block">
            Rebates Earned
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-indigo-900">
            ₦{kpiMetrics.totalCalculatedDiscounts.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-indigo-700 font-semibold">{kpiMetrics.qualifiedCount} Qualified Clients</span>
        </div>

        <div className="bg-white border border-amber-200 bg-amber-50/30 p-3 rounded shadow-2xs space-y-1">
          <span className="text-[11px] font-semibold text-amber-950 uppercase tracking-wider block">
            Pending Rebates
          </span>
          <div className="text-base sm:text-lg font-mono font-bold text-amber-900">
            ₦{kpiMetrics.totalPending.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-amber-700 font-semibold">₦{kpiMetrics.totalSettled.toLocaleString()} cleared</span>
        </div>
      </div>

      {/* Active Discount Tier Slabs Strip */}
      <div className="bg-slate-900 p-4 rounded text-white shadow-xs space-y-2.5">
        <div className="flex justify-between items-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Active Volume Rebate Tiers ({selectedMonth})
          </span>
          <button
            onClick={() => {
              setTempTiers(cashbackTiers);
              setShowTierConfigModal(true);
            }}
            className="text-[11px] text-sky-400 hover:text-sky-300 underline font-semibold"
          >
            Edit Slabs & %
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {cashbackTiers.map((tier) => (
            <div key={tier.id} className="bg-white/5 border border-white/10 rounded p-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-100">{tier.name}</div>
                <div className="text-[11px] font-mono text-slate-400">
                  ₦{tier.minAmount.toLocaleString()} - {tier.maxAmount > 900000000 ? 'Above' : `₦${tier.maxAmount.toLocaleString()}`}
                </div>
              </div>
              <div className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono font-bold text-xs border border-emerald-500/30">
                {tier.ratePercent}%
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
        <button
          onClick={() => setStatusFilter('ALL')}
          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
            statusFilter === 'ALL'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          All ({allCalculations.length})
        </button>

        <button
          onClick={() => setStatusFilter('QUALIFIED')}
          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
            statusFilter === 'QUALIFIED'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Qualified ({kpiMetrics.qualifiedCount})
        </button>

        <button
          onClick={() => setStatusFilter('UNSETTLED')}
          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
            statusFilter === 'UNSETTLED'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Unsettled ({allCalculations.filter(c => c.status === 'UNSETTLED' && c.totalEligibleCashback > 0).length})
        </button>

        <button
          onClick={() => setStatusFilter('PARTIALLY_SETTLED')}
          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
            statusFilter === 'PARTIALLY_SETTLED'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Partially Paid ({allCalculations.filter(c => c.status === 'PARTIALLY_SETTLED').length})
        </button>

        <button
          onClick={() => setStatusFilter('FULLY_SETTLED')}
          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
            statusFilter === 'FULLY_SETTLED'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Fully Settled ({kpiMetrics.fullySettledCount})
        </button>
      </div>

      {/* Main Customers Discount Calculation Table */}
      <div className="bg-white border border-slate-200 rounded overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="p-3">Customer Account</th>
                <th className="p-3 text-right">Total Order (₦)</th>
                <th className="p-3 text-right">Prev Unsettled (₦)</th>
                <th className="p-3 text-right">Paid in Month (₦)</th>
                <th className="p-3 text-right">Net Debt / Balance</th>
                <th className="p-3 text-center">Tier & Rate</th>
                <th className="p-3 text-right">Rebate (₦)</th>
                <th className="p-3 text-right">Settled (₦)</th>
                <th className="p-3 text-right">Remaining (₦)</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400 italic">
                    No customer records match the selected month ({selectedMonth}).
                  </td>
                </tr>
              ) : (
                filteredList.map((cb) => {
                  const custBal = getCustomerDebtBalance(cb.customerId);
                  const isQualified = cb.totalEligibleCashback > 0;
                  const isFullySettled = cb.status === 'FULLY_SETTLED';

                  return (
                    <tr key={cb.id} className="hover:bg-slate-50 transition-colors">
                      {/* Customer Name & Account Balance */}
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{cb.customerName}</div>
                        <div className="text-[11px] mt-0.5">
                          {custBal > 0 ? (
                            <span className="text-rose-700 font-semibold font-mono">
                              Owes Debt: -₦{custBal.toLocaleString()}
                            </span>
                          ) : custBal < 0 ? (
                            <span className="text-emerald-700 font-semibold font-mono">
                              In Credit: +₦{Math.abs(custBal).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-mono">Balance: ₦0.00</span>
                          )}
                        </div>
                      </td>

                      {/* 1. Total Order This Month */}
                      <td className="p-3 text-right font-mono font-medium text-slate-900">
                        ₦{(cb.totalOrderThisMonth || cb.totalPurchases || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>

                      {/* 2. Previous Month Unsettled Money */}
                      <td className="p-3 text-right font-mono">
                        {cb.previousUnsettledAmount > 0 ? (
                          <span className="text-rose-700 font-semibold font-mono">
                            -₦{cb.previousUnsettledAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </span>
                        ) : cb.previousUnsettledAmount < 0 ? (
                          <span className="text-emerald-700 font-semibold font-mono">
                            +₦{Math.abs(cb.previousUnsettledAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-mono">₦0.00</span>
                        )}
                      </td>

                      {/* 3. Money Paid This Month */}
                      <td className="p-3 text-right font-mono font-semibold text-emerald-800">
                        ₦{(cb.moneyPaidThisMonth || cb.totalAmountPaid || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>

                      {/* 4. Total Debt or Remaining Balance (+ or -) */}
                      <td className="p-3 text-right">
                        {cb.totalDebtOrBalance > 0 ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            -₦{cb.totalDebtOrBalance.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Debt)
                          </span>
                        ) : cb.totalDebtOrBalance < 0 ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            +₦{Math.abs(cb.totalDebtOrBalance).toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Credit)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200">
                            ₦0.00 (Cleared)
                          </span>
                        )}
                      </td>

                      {/* Qualified Tier */}
                      <td className="p-3 text-center">
                        {isQualified ? (
                          <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded text-[11px] font-semibold border border-slate-200">
                            {cb.tierName} ({cb.tierPercent}%)
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">0%</span>
                        )}
                      </td>

                      {/* 5. Discount Earned */}
                      <td className="p-3 text-right font-mono font-bold text-indigo-900">
                        ₦{cb.totalEligibleCashback.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Settled */}
                      <td className="p-3 text-right font-mono text-slate-700 font-medium">
                        ₦{cb.totalSettled.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Remaining */}
                      <td className="p-3 text-right font-mono font-bold text-amber-900">
                        ₦{cb.remainingCashback.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Status */}
                      <td className="p-3 text-center">
                        {!isQualified ? (
                          <span className="bg-slate-100 text-slate-400 text-[10px] font-medium px-2 py-0.5 rounded">
                            N/A
                          </span>
                        ) : isFullySettled ? (
                          <span className="bg-emerald-50 text-emerald-800 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-200">
                            Cleared
                          </span>
                        ) : cb.status === 'PARTIALLY_SETTLED' ? (
                          <span className="bg-sky-50 text-sky-800 text-[10px] font-semibold px-2 py-0.5 rounded border border-sky-200">
                            Partial
                          </span>
                        ) : (
                          <span className="bg-amber-50 text-amber-800 text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-200">
                            Unsettled
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {isQualified && cb.remainingCashback > 0 ? (
                            <button
                              onClick={() => handleOpenSettleModal(cb)}
                              className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-medium"
                            >
                              Settle
                            </button>
                          ) : isFullySettled ? (
                            <span className="text-[11px] text-emerald-700 font-semibold px-2 py-0.5 bg-emerald-50 rounded">
                              ✓ Paid
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-300">-</span>
                          )}

                          {cb.settlements && cb.settlements.length > 0 && (
                            <button
                              onClick={() => {
                                setHistoryCashback(cb);
                                setShowHistoryModal(true);
                              }}
                              className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium border border-slate-200"
                            >
                              History ({cb.settlements.length})
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Settle Customer Volume Discount */}
      {showSettleModal && selectedCustCashback && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-lg w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                Settle Cashback & Rebate ({selectedMonth})
              </h3>
              <button onClick={() => setShowSettleModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            {/* Calculation Summary */}
            <div className="bg-slate-50 border border-slate-200 p-3.5 rounded space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <span className="font-bold text-slate-900">{selectedCustCashback.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Orders This Month:</span>
                <span className="font-mono font-semibold text-slate-900">
                  ₦{(selectedCustCashback.totalOrderThisMonth || selectedCustCashback.totalPurchases || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Previous Month Unsettled:</span>
                <span className="font-mono font-semibold">
                  {selectedCustCashback.previousUnsettledAmount > 0 ? (
                    <span className="text-rose-700">-₦{selectedCustCashback.previousUnsettledAmount.toLocaleString()} (Debt)</span>
                  ) : selectedCustCashback.previousUnsettledAmount < 0 ? (
                    <span className="text-emerald-700">+₦{Math.abs(selectedCustCashback.previousUnsettledAmount).toLocaleString()} (Credit)</span>
                  ) : (
                    <span className="text-slate-400">₦0.00</span>
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Money Paid This Month:</span>
                <span className="font-mono font-semibold text-emerald-800">
                  ₦{(selectedCustCashback.moneyPaidThisMonth || selectedCustCashback.totalAmountPaid || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Debt / Balance:</span>
                <span className="font-mono font-bold">
                  {selectedCustCashback.totalDebtOrBalance > 0 ? (
                    <span className="text-rose-700">-₦{selectedCustCashback.totalDebtOrBalance.toLocaleString()} (Debt)</span>
                  ) : selectedCustCashback.totalDebtOrBalance < 0 ? (
                    <span className="text-emerald-700">+₦{Math.abs(selectedCustCashback.totalDebtOrBalance).toLocaleString()} (Credit)</span>
                  ) : (
                    <span className="text-slate-500">₦0.00</span>
                  )}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-500">Rebate Tier (Based on Money Paid):</span>
                <span className="font-semibold text-slate-800">{selectedCustCashback.tierName} ({selectedCustCashback.tierPercent}%)</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="font-bold text-slate-900">Calculated Rebate:</span>
                <span className="font-mono font-bold text-indigo-900 text-sm">₦{selectedCustCashback.totalEligibleCashback.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Previously Settled:</span>
                <span className="font-mono text-slate-700">-₦{selectedCustCashback.totalSettled.toLocaleString()}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-dashed border-slate-200">
                <span className="font-bold text-amber-900">Remaining Rebate to Settle:</span>
                <span className="font-mono font-bold text-amber-900 text-sm">₦{selectedCustCashback.remainingCashback.toLocaleString()}</span>
              </div>

              {/* Debt Account Callout */}
              {(() => {
                const debt = getCustomerDebtBalance(selectedCustCashback.customerId);
                return debt > 0 ? (
                  <div className="p-2 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-900 flex justify-between">
                    <span>Outstanding Debt on Account:</span>
                    <span className="font-mono font-bold text-rose-700">-₦{debt.toLocaleString()} (Debt)</span>
                  </div>
                ) : debt < 0 ? (
                  <div className="p-2 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-900 flex justify-between">
                    <span>Advance Credit Deposit:</span>
                    <span className="font-mono font-bold text-emerald-700">+₦{Math.abs(debt).toLocaleString()} (Credit)</span>
                  </div>
                ) : null;
              })()}
            </div>

            <form onSubmit={handleSettleSubmit} className="space-y-3 text-xs">
              {/* Settle Amount Mode */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="font-semibold text-slate-700">Settlement Amount *</label>
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded">
                    <button
                      type="button"
                      onClick={() => setSettleAmountType('AMOUNT')}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        settleAmountType === 'AMOUNT' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      In Naira (₦)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettleAmountType('PERCENT')}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        settleAmountType === 'PERCENT' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      In Percent (%)
                    </button>
                  </div>
                </div>

                {settleAmountType === 'AMOUNT' ? (
                  <div className="space-y-1.5">
                    <input
                      type="number"
                      min="1"
                      max={selectedCustCashback.remainingCashback}
                      step="any"
                      required
                      value={settleAmount || ''}
                      onChange={(e) => handleAmountChange(parseFloat(e.target.value) || 0)}
                      placeholder="e.g. 50000"
                      className="w-full border border-slate-300 p-2 font-mono text-xs rounded bg-white text-slate-900 font-bold focus:outline-none focus:border-slate-800"
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-400">Quick:</span>
                      {[25, 50, 75, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handlePercentChange(pct)}
                          className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold rounded border border-slate-200"
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={settlePercent || ''}
                      onChange={(e) => handlePercentChange(parseFloat(e.target.value) || 0)}
                      placeholder="50"
                      className="w-20 border border-slate-300 p-2 font-mono text-xs rounded bg-white text-slate-900 font-bold"
                    />
                    <span className="text-xs text-slate-600 font-medium">% of rebate =</span>
                    <span className="font-mono font-bold text-slate-900">₦{settleAmount.toLocaleString()}</span>
                  </div>
                )}
              </div>

              {/* Settlement Channel */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Settlement Method *</label>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    onClick={() => setSettleMethod('CASH')}
                    className={`p-2.5 border rounded cursor-pointer transition-colors ${
                      settleMethod === 'CASH'
                        ? 'border-slate-900 bg-slate-50 text-slate-900 font-bold'
                        : 'border-slate-300 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="settleMethod"
                      checked={settleMethod === 'CASH'}
                      onChange={() => setSettleMethod('CASH')}
                      className="mr-2"
                    />
                    Cash / Transfer Payout
                  </label>

                  <label
                    onClick={() => setSettleMethod('LOAN_PAYBACK')}
                    className={`p-2.5 border rounded cursor-pointer transition-colors ${
                      settleMethod === 'LOAN_PAYBACK'
                        ? 'border-slate-900 bg-slate-50 text-slate-900 font-bold'
                        : 'border-slate-300 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="settleMethod"
                      checked={settleMethod === 'LOAN_PAYBACK'}
                      onChange={() => setSettleMethod('LOAN_PAYBACK')}
                      className="mr-2"
                    />
                    Credit Customer Account
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  placeholder="e.g. End-of-month volume discount authorization"
                  className="w-full border border-slate-300 p-2 text-xs rounded bg-white text-slate-900"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowSettleModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded"
                >
                  Post Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: History Modal */}
      {showHistoryModal && historyCashback && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-xl w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                Rebate History: {historyCashback.customerName} ({selectedMonth})
              </h3>
              <button onClick={() => setShowHistoryModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b font-semibold text-slate-600 text-[11px] uppercase">
                  <tr>
                    <th className="p-2.5">Date & Time</th>
                    <th className="p-2.5">Ref #</th>
                    <th className="p-2.5 text-right">Amount (₦)</th>
                    <th className="p-2.5">Method</th>
                    <th className="p-2.5">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y font-mono text-xs">
                  {historyCashback.settlements.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="p-2.5 text-slate-600">{s.date} {s.time}</td>
                      <td className="p-2.5 font-bold text-slate-900">{s.referenceNo}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-800">
                        ₦{s.amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-2.5 font-sans text-slate-700">
                        {s.method === 'CASH' ? 'Cash Payout' : 'Account Credit'}
                      </td>
                      <td className="p-2.5 font-sans text-slate-600">{s.settledBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end border-t border-slate-200">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Configure Tiers */}
      {showTierConfigModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-xl w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                Configure Monthly Volume Rebate Tiers
              </h3>
              <button onClick={() => setShowTierConfigModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTiers} className="space-y-4 text-xs">
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {tempTiers.map((tier, idx) => (
                  <div key={tier.id} className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-800">Tier Slab #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTierRow(tier.id)}
                        className="text-rose-600 hover:text-rose-800 text-xs font-semibold"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      <div className="col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Label</label>
                        <input
                          type="text"
                          value={tier.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTempTiers(tempTiers.map(t => t.id === tier.id ? { ...t, name: val } : t));
                          }}
                          className="w-full border border-slate-300 p-1.5 text-xs rounded bg-white text-slate-900 font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Min Volume (₦)</label>
                        <input
                          type="number"
                          value={tier.minAmount}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setTempTiers(tempTiers.map(t => t.id === tier.id ? { ...t, minAmount: val } : t));
                          }}
                          className="w-full border border-slate-300 p-1.5 text-xs font-mono rounded bg-white text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Rate (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={tier.ratePercent}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setTempTiers(tempTiers.map(t => t.id === tier.id ? { ...t, ratePercent: val } : t));
                          }}
                          className="w-full border border-slate-300 p-1.5 text-xs font-mono rounded bg-white text-slate-900 font-bold text-indigo-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleAddTierRow}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded"
                >
                  + Add Slab
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTierConfigModal(false)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Print Statement Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-300 rounded-lg shadow-xl max-w-3xl w-full p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 print:hidden">
              <h3 className="font-bold text-sm text-slate-900">
                Print Monthly Customer Cashback & Rebate Statement
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded"
                >
                  Print Now
                </button>
                <button onClick={() => setShowPrintModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                  ✕
                </button>
              </div>
            </div>

            <div className="space-y-4 text-slate-800">
              <div className="flex justify-between items-start border-b pb-3">
                <div>
                  <NinaBrandLogo variant="dark" className="h-7 w-auto object-contain mb-1" />
                  <p className="text-xs text-slate-600">No. 50, Kirimbo Challawa Industrial Estate, P.O. Box 4324, Kano - Nigeria</p>
                  <p className="text-xs text-slate-900 font-bold mt-1">MONTHLY CUSTOMER CASHBACK & REBATE AUDIT</p>
                </div>
                <div className="text-right text-xs font-mono">
                  <div className="font-bold text-slate-900">Month: {selectedMonth}</div>
                  <div className="text-slate-500">Date: {new Date().toLocaleDateString()}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 border-b font-bold text-slate-700 uppercase text-[10px]">
                    <tr>
                      <th className="p-2">Customer</th>
                      <th className="p-2 text-right">Orders (₦)</th>
                      <th className="p-2 text-right">Prev Unsettled (₦)</th>
                      <th className="p-2 text-right">Paid in Month (₦)</th>
                      <th className="p-2 text-right">Debt / Balance</th>
                      <th className="p-2 text-center">Tier</th>
                      <th className="p-2 text-right">Rebate (₦)</th>
                      <th className="p-2 text-right">Settled (₦)</th>
                      <th className="p-2 text-right">Remaining (₦)</th>
                      <th className="p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-xs font-mono">
                    {allCalculations.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2 font-sans font-bold">{c.customerName}</td>
                        <td className="p-2 text-right">₦{(c.totalOrderThisMonth || c.totalPurchases || 0).toLocaleString()}</td>
                        <td className="p-2 text-right">
                          {c.previousUnsettledAmount > 0
                            ? `-₦${c.previousUnsettledAmount.toLocaleString()}`
                            : c.previousUnsettledAmount < 0
                            ? `+₦${Math.abs(c.previousUnsettledAmount).toLocaleString()}`
                            : '₦0.00'}
                        </td>
                        <td className="p-2 text-right">₦{(c.moneyPaidThisMonth || c.totalAmountPaid || 0).toLocaleString()}</td>
                        <td className="p-2 text-right">
                          {c.totalDebtOrBalance > 0
                            ? `-₦${c.totalDebtOrBalance.toLocaleString()}`
                            : c.totalDebtOrBalance < 0
                            ? `+₦${Math.abs(c.totalDebtOrBalance).toLocaleString()}`
                            : '₦0.00'}
                        </td>
                        <td className="p-2 text-center font-sans text-[10px] font-semibold">{c.tierName}</td>
                        <td className="p-2 text-right font-bold text-indigo-900">₦{c.totalEligibleCashback.toLocaleString()}</td>
                        <td className="p-2 text-right text-slate-700">₦{c.totalSettled.toLocaleString()}</td>
                        <td className="p-2 text-right text-amber-800">₦{c.remainingCashback.toLocaleString()}</td>
                        <td className="p-2 text-center font-sans text-[10px] font-semibold">{c.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
