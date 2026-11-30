import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { Page, Trash, Bank, Coins, Network } from 'iconoir-react';

export const ExpensesView: React.FC = () => {
  const { expenses, addExpense, deleteExpense, currentUser, hasPermission, requestAdminAuth, systemScope } = useERP();
  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';

  const [department, setDepartment] = useState('Factory A Utilities');
  const [description, setDescription] = useState('Diesel generator fuel for Extruder Line 1');
  const [category, setCategory] = useState('Operational Exp');
  const [amount, setAmount] = useState<number>(850);
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);

  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPermission('record_expenses')) {
      alert('Access Restricted: You do not have permission to record expenses.');
      return;
    }

    addExpense({
      date,
      department,
      description,
      category,
      amount,
      loggedBy: currentUser.name,
      channel: isCash ? 'CASH' : 'OFFICIAL'
    } as any);

    alert('Expense recorded and approved in ledger!');
    setDescription('');
    setAmount(100);
  };

  const totalExpenseVal = expenses.reduce((acc, e) => acc + e.amount, 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end pb-2 border-b border-[#c5c6cd] gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#091426]">Factory & Operational Expenses</h2>
          </div>
          <p className="text-xs text-[#45474c]">Log machinery maintenance, power utilities, diesel, and logistics expenses</p>
        </div>
        <div className="bg-[#ba1a1a] text-white px-3 py-1 rounded text-xs font-mono-data font-bold">
          TOTAL LOGGED: ₦{totalExpenseVal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Form */}
        <section className="lg:col-span-5 bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-sm text-[#091426] uppercase tracking-wider border-b pb-2">
            Record Operational Expense
          </h3>

          <form onSubmit={handleCreateExpense} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Expense Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border p-2 rounded font-mono-data"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Department / Facility</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full border p-2 rounded bg-white"
              >
                <option value="Factory A Utilities">Factory A Utilities</option>
                <option value="Maintenance Dept">Maintenance Dept</option>
                <option value="Logistics & Warehouse Bay">Logistics & Warehouse Bay</option>
                <option value="Quality Control Lab">Quality Control Lab</option>
                <option value="Administration & HR">Administration & HR</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full border p-2 rounded bg-white"
              >
                <option value="Operational Exp">Operational Exp</option>
                <option value="Equipment Maintenance">Equipment Maintenance</option>
                <option value="Transportation">Transportation</option>
                <option value="Raw Material Freight">Raw Material Freight</option>
                <option value="Administrative">Administrative</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Amount ($ / ₦)</label>
              <input
                type="number"
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                className="w-full border p-2 font-mono-data text-sm font-bold rounded"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Expense Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Details of vendor, invoice number, or machinery parts replaced..."
                className="w-full border p-2 rounded"
              />
            </div>

            <button
              type="submit"
              disabled={!hasPermission('record_expenses')}
              className={`w-full py-2.5 text-xs font-bold text-white flex items-center justify-center gap-2 rounded uppercase tracking-wider ${
                hasPermission('record_expenses')
                  ? 'bg-[#091426] hover:opacity-90'
                  : 'bg-slate-400 cursor-not-allowed'
              }`}
            >
              <Page className="w-4 h-4" />
              LOG EXPENSE ENTRY
            </button>
          </form>
        </section>

        {/* Right Table */}
        <section className="lg:col-span-7 bg-white border border-[#c5c6cd] overflow-hidden shadow-xs">
          <div className="bg-[#eef4ff] px-4 py-2.5 border-b border-[#c5c6cd] flex justify-between items-center">
            <h3 className="font-bold text-xs text-[#091426] uppercase">Expense History Ledger</h3>
            <span className="font-mono-data text-xs text-[#45474c]">{expenses.length} Records</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase">
                <tr>
                  <th className="p-3">Ref No</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Description</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3">Logged By</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#c5c6cd]/40">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#eef4ff]/40">
                    <td className="p-3 font-mono-data font-bold text-[#091426]">{exp.referenceNo}</td>
                    <td className="p-3 font-mono-data text-[#45474c]">{exp.date}</td>
                    <td className="p-3 font-semibold text-[#0d1c2d]">{exp.department}</td>
                    <td className="p-3 text-[#45474c] max-w-xs truncate">{exp.description}</td>
                    <td className="p-3 font-mono-data text-right font-bold text-[#ba1a1a]">
                      ₦{exp.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-[#45474c]">{exp.loggedBy}</td>
                    <td className="p-3 text-center">
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">
                        {exp.status}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => {
                          requestAdminAuth({
                            title: 'Delete Operational Expense',
                            description: `Expense #${exp.referenceNo} - ${exp.description} (₦${exp.amount.toLocaleString()})`,
                            warning: 'This will delete the expense record and reverse its deduction from operating financials.',
                            onConfirm: () => deleteExpense(exp.id)
                          });
                        }}
                        className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                        title="Delete Expense (Admin PIN Required)"
                      >
                        <Trash className="w-3.5 h-3.5 mx-auto" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
