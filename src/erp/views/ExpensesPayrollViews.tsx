import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Layers,
  Lock,
  Pencil,
  Plus,
  PlusCircle,
  Receipt,
  Scale,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { EmptySetupBanner, ExportButtons, FilterBar, NumericInput } from '../components/SharedUI';
import {
  approveCollectivePendingPayroll,
  deleteConsumableAllocation,
  deleteExpenseEntry,
  dismissCollectivePendingPayroll,
  dismissPendingPayroll,
  postConsumableAllocation,
  postExpenseEntry,
  postManualPayroll,
  updateConsumableAllocation,
  updateExpenseEntry,
  updatePayrollEntry
} from '../actions';
import {
  computeExpenseAllocations,
  computeFinancials,
  getPoolSuggestedPeriodStart,
  groupPendingPayrollsByOperator,
  isConsumablePool,
  previewConsumableAllocation,
  type PendingPayrollOperatorGroup
} from '../engine';
import type {
  ConfigSubTab,
  ConsumableAllocationBasis,
  ConsumableAllocationRecord,
  ERPState,
  ExpenseRecord,
  PayrollRecord,
  RouteId,
  ToastType
} from '../types';
import { computePrevMonthSameDay, downloadSpreadsheet, fmtCurr, fmtNum, fmtRate, matchesDateRange, matchesSearch } from '../utils';

interface ExpensesViewProps {
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNavigate: (route: RouteId, subTab?: ConfigSubTab) => void;
  onNotify: (msg: string, type?: ToastType) => void;
  initialSubTab?: 'general' | 'consumables';
  preselectedConsumablePoolId?: string;
  onConsumeNavigationHandled?: () => void;
  onConfirmAction?: (opts: { title: string; message: string; okLabel?: string; onConfirm: () => void }) => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  state,
  setState,
  onNavigate,
  onNotify,
  initialSubTab,
  preselectedConsumablePoolId,
  onConsumeNavigationHandled,
  onConfirmAction
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const expenseCategories = state.expenseCategories || [];
  const firstExpCat = expenseCategories[0];
  const [subTab, setSubTab] = useState<'general' | 'consumables'>(initialSubTab || 'general');
  const [showExpenseForm, setShowExpenseForm] = useState(true);
  const [showAllocForm, setShowAllocForm] = useState(true);

  const [date, setDate] = useState(today);
  const [autoCycle, setAutoCycle] = useState(true);
  const [periodFrom, setPeriodFrom] = useState(() => computePrevMonthSameDay(today));
  const [periodTo, setPeriodTo] = useState(today);
  const [category, setCategory] = useState(firstExpCat?.name || 'Electricity / Power');
  const [allocationType, setAllocationType] = useState(
    firstExpCat?.defaultAllocationType || 'Factory Overhead (Allocatable)'
  );
  const [allocationBasis, setAllocationBasis] = useState('By Finished Weight (kg)');
  const [machineSection, setMachineSection] = useState(firstExpCat?.defaultCostCenter || 'Melting & Die-Casting');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id || '');
  const [amount, setAmount] = useState(25000);
  const [description, setDescription] = useState('');
  const [editExpenseDraft, setEditExpenseDraft] = useState<{
    id: string;
    date: string;
    periodFrom: string;
    periodTo: string;
    category: string;
    allocationType: string;
    allocationBasis: string;
    machineSection: string;
    amount: number;
    accountId: string;
    description: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    allocationType: 'All',
    category: 'All',
    search: ''
  });

  // Consumable Consumption & Weight Allocation Form state
  const consumablePools = useMemo(
    () => (state.rawMaterials || []).filter(r => isConsumablePool(state, r)),
    [state]
  );
  const firstPoolId = consumablePools[0]?.id || '';
  const [allocPoolId, setAllocPoolId] = useState(firstPoolId);
  const [allocQty, setAllocQty] = useState(0);
  const [allocEntryDate, setAllocEntryDate] = useState(today);
  const [allocPeriodFrom, setAllocPeriodFrom] = useState(() =>
    firstPoolId ? getPoolSuggestedPeriodStart(state, firstPoolId) || today : today
  );
  const [allocPeriodTo, setAllocPeriodTo] = useState(today);
  const [allocStdFilter, setAllocStdFilter] = useState('All');
  const [allocBasis, setAllocBasis] = useState<ConsumableAllocationBasis>('Finished Weight (kg)');
  const [allocNotes, setAllocNotes] = useState('');
  const [expandedAllocId, setExpandedAllocId] = useState<string | null>(null);
  const [allocFilters, setAllocFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    poolId: 'All',
    basis: 'All',
    search: ''
  });
  const [editAllocDraft, setEditAllocDraft] = useState<{
    id: string;
    entryDate: string;
    periodFrom: string;
    periodTo: string;
    poolId: string;
    qtyConsumed: number;
    standardIdFilter: string;
    allocationBasis: ConsumableAllocationBasis;
    notes: string;
    oldPoolId: string;
    oldQtyConsumed: number;
  } | null>(null);

  useEffect(() => {
    if (!accountId && state.accounts[0]) setAccountId(state.accounts[0].id);
  }, [state.accounts, accountId]);

  useEffect(() => {
    if (!allocPoolId && consumablePools[0]?.id) {
      const pid = consumablePools[0].id;
      setAllocPoolId(pid);
      const suggestedFrom = getPoolSuggestedPeriodStart(state, pid);
      if (suggestedFrom) setAllocPeriodFrom(suggestedFrom);
    }
  }, [consumablePools.length]);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
    if (preselectedConsumablePoolId) {
      setSubTab('consumables');
      setAllocPoolId(preselectedConsumablePoolId);
      const suggestedFrom = getPoolSuggestedPeriodStart(state, preselectedConsumablePoolId);
      if (suggestedFrom) setAllocPeriodFrom(suggestedFrom);
      onConsumeNavigationHandled?.();
    } else if (initialSubTab) {
      onConsumeNavigationHandled?.();
    }
  }, [initialSubTab, preselectedConsumablePoolId]);

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    if (autoCycle && newDate) {
      setPeriodFrom(computePrevMonthSameDay(newDate));
      setPeriodTo(newDate);
    }
  };

  const handleToggleAutoCycle = (checked: boolean) => {
    setAutoCycle(checked);
    if (checked && date) {
      setPeriodFrom(computePrevMonthSameDay(date));
      setPeriodTo(date);
    }
  };

  const handleAllocPoolChange = (nextPoolId: string) => {
    setAllocPoolId(nextPoolId);
    const suggestedFrom = getPoolSuggestedPeriodStart(state, nextPoolId);
    if (suggestedFrom) {
      setAllocPeriodFrom(suggestedFrom);
    }
  };

  const fin = useMemo(() => computeFinancials(state), [state]);
  const allocations = useMemo(() => computeExpenseAllocations(state), [state]);

  const previewBatches = useMemo(() => {
    if (allocationType !== 'Factory Overhead (Allocatable)') return [];
    return state.productions.filter(p => matchesDateRange(p.date, periodFrom, periodTo));
  }, [state.productions, allocationType, periodFrom, periodTo]);

  const previewWtKg = previewBatches.reduce((s, p) => s + (Number(p.finishedWeightKg) || 0), 0);
  const previewPcs = previewBatches.reduce((s, p) => s + (Number(p.qtyProduced) || 0), 0);

  const totalAllocatedConsumableCost = useMemo(
    () => (state.consumableAllocations || []).reduce((s, a) => s + (Number(a.totalCost) || 0), 0),
    [state.consumableAllocations]
  );
  const totalAllocatedWeightKg = useMemo(
    () => (state.consumableAllocations || []).reduce((s, a) => s + (Number(a.totalBasisWeightKg) || 0), 0),
    [state.consumableAllocations]
  );

  const liveAllocPreview = useMemo(
    () =>
      previewConsumableAllocation(state, {
        poolId: allocPoolId,
        qtyConsumed: allocQty,
        periodFrom: allocPeriodFrom,
        periodTo: allocPeriodTo,
        standardIdFilter: allocStdFilter,
        allocationBasis: allocBasis
      }),
    [state, allocPoolId, allocQty, allocPeriodFrom, allocPeriodTo, allocStdFilter, allocBasis]
  );

  const selectedAllocPool = consumablePools.find(p => p.id === allocPoolId) || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let createdExpId = '';
    setState(prev => {
      const res = postExpenseEntry(prev, {
        date,
        periodFrom,
        periodTo,
        category,
        description,
        allocationType,
        allocationBasis,
        machineSection,
        amount,
        accountId
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdExpId = res.expId;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(`Expense ${createdExpId} recorded (${fmtCurr(amount)}).`, 'success');
    setDescription('');
  };

  const handlePostAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    let errMsg = '';
    let allocId = '';
    let batchCount = 0;
    let totalCost = 0;

    setState(prev => {
      const res = postConsumableAllocation(prev, {
        entryDate: allocEntryDate,
        periodFrom: allocPeriodFrom,
        periodTo: allocPeriodTo,
        poolId: allocPoolId,
        qtyConsumed: allocQty,
        standardIdFilter: allocStdFilter,
        allocationBasis: allocBasis,
        notes: allocNotes
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      allocId = res.allocId;
      batchCount = res.batchCount;
      totalCost = res.totalCost;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    const poolObj = state.rawMaterials.find(r => r.id === allocPoolId);
    setAllocQty(0);
    setAllocNotes('');
    onNotify(
      `Posted ${allocId}: ${fmtNum(allocQty, 2)} ${poolObj?.unit || ''} ${poolObj?.name || ''} allocated across ${batchCount} batch(es) (${fmtCurr(totalCost)}).`,
      'success'
    );
  };

  const handleDeleteAllocation = (rec: ConsumableAllocationRecord) => {
    const runDelete = () => {
      let errMsg = '';
      let msg = '';
      setState(prev => {
        const res = deleteConsumableAllocation(prev, rec.id);
        if (!res.ok) {
          errMsg = res.error;
          return prev;
        }
        msg = `Reversed ${res.allocId}: restored +${fmtNum(res.restoredQty, 2)} ${res.unit} to ${res.poolName}.`;
        return res.state;
      });
      if (errMsg) {
        onNotify(errMsg, 'error');
      } else if (msg) {
        onNotify(msg, 'info');
      }
    };

    if (onConfirmAction) {
      onConfirmAction({
        title: `Reverse Allocation ${rec.id}?`,
        message: `Reverse ${rec.id} (${fmtNum(rec.qtyConsumed, 2)} ${rec.unit} ${rec.poolName})? This will restore +${fmtNum(rec.qtyConsumed, 2)} ${rec.unit} back into ${rec.poolName} stock and remove the batch allocations.`,
        okLabel: 'Reverse & Restore Stock',
        onConfirm: runDelete
      });
    } else {
      runDelete();
    }
  };

  const filteredExpenses = useMemo(() => {
    return state.expenses.filter(
      ex =>
        matchesDateRange(ex.date, filters.dateFrom, filters.dateTo) &&
        (filters.allocationType === 'All' || ex.allocationType === filters.allocationType) &&
        (filters.category === 'All' || ex.category === filters.category) &&
        matchesSearch(filters.search, [ex.id, ex.category, ex.description, ex.machineSection])
    );
  }, [state.expenses, filters]);

  const filteredAllocations = useMemo(() => {
    return (state.consumableAllocations || []).filter(a => {
      if (!matchesDateRange(a.entryDate || a.periodTo, allocFilters.dateFrom, allocFilters.dateTo)) return false;
      if (allocFilters.poolId !== 'All' && a.poolId !== allocFilters.poolId) return false;
      if (allocFilters.basis !== 'All' && a.allocationBasis !== allocFilters.basis) return false;
      return matchesSearch(allocFilters.search, [
        a.id,
        a.entryDate,
        a.periodFrom,
        a.periodTo,
        a.poolId,
        a.poolName,
        a.standardIdFilter,
        a.notes,
        ...(a.batchAllocations || []).map(b => `${b.batchId} ${b.itemName}`)
      ]);
    });
  }, [state.consumableAllocations, allocFilters]);

  const overheadBills = useMemo(
    () => state.expenses.filter(ex => ex.allocationType === 'Factory Overhead (Allocatable)'),
    [state.expenses]
  );

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Expenses_Overhead',
      'Expenses & Overheads',
      ['Voucher ID', 'Date', 'Period From', 'Period To', 'Category', 'Allocation Type', 'Basis', 'Section', 'Amount', 'Description'],
      filteredExpenses.map(ex => [
        ex.id,
        ex.date,
        ex.periodFrom || ex.date,
        ex.periodTo || ex.date,
        ex.category,
        ex.allocationType,
        ex.allocationBasis || '',
        ex.machineSection,
        ex.amount,
        ex.description
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  const handleExportAllocations = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'Consumable_Allocations',
      'Consumable Allocations',
      [
        'Alloc ID',
        'Date',
        'Consumable Pool',
        'Period From',
        'Period To',
        'Qty Consumed',
        'Unit',
        'Total Cost',
        'Batches Covered',
        'Total Basis Weight kg',
        'Actual Rate / kg',
        'Std Target / kg',
        'Variance %',
        'Basis',
        'Standard Filter',
        'Notes'
      ],
      filteredAllocations.map(a => [
        a.id,
        a.entryDate,
        a.poolName,
        a.periodFrom,
        a.periodTo,
        a.qtyConsumed,
        a.unit,
        a.totalCost,
        (a.batchAllocations || []).length,
        a.totalBasisWeightKg,
        a.actualRatePerKg,
        a.stdTargetPerKg || '',
        a.efficiencyVariancePct !== undefined ? `${a.efficiencyVariancePct.toFixed(1)}%` : '',
        a.allocationBasis,
        a.standardIdFilter,
        a.notes || ''
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  return (
    <div className="space-y-6">
      {/* Executive Summary Card & Sub-Tab Switch */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Expenses &amp; Cost Allocations</h2>
            <p className="text-xs text-slate-500">
              {subTab === 'general'
                ? 'Factory overhead bills, administrative costs, and batch-wise period allocations.'
                : 'Physical consumable consumption accounting (furnace oil, lube oil, crucibles) and proportional weight distribution.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Segmented Sub-Tab Switch */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSubTab('general')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition ${
                  subTab === 'general'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Receipt className="w-3.5 h-3.5 text-slatebrand-700" />
                <span>General &amp; Overheads ({state.expenses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('consumables')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition ${
                  subTab === 'consumables'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Droplets className="w-3.5 h-3.5 text-amber-700" />
                <span>Consumables Allocation ({(state.consumableAllocations || []).length})</span>
              </button>
            </div>

            {/* Quick Action Toggle Button */}
            {subTab === 'general' ? (
              <button
                type="button"
                onClick={() => setShowExpenseForm(prev => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showExpenseForm ? 'Hide Form' : 'New Expense Voucher'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAllocForm(prev => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shadow-xs transition shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAllocForm ? 'Hide Form' : 'New Consumable Entry'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tabular KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 text-xs">
          {subTab === 'general' ? (
            <>
              <div>
                <div className="text-slate-500 font-medium">Factory Overhead</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {fmtCurr(fin.factoryOverheadTotal)}
                </div>
                <div className="text-[11px] text-slate-400">Allocatable to Production</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Direct Selling</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {fmtCurr(fin.sellingExpenseTotal)}
                </div>
                <div className="text-[11px] text-slate-400">Dispatch &amp; Freight</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">General Admin</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {fmtCurr(fin.adminExpenseTotal)}
                </div>
                <div className="text-[11px] text-slate-400">Non-Production Floor</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Total Operating Exp</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slatebrand-700">
                  {fmtCurr(fin.factoryOverheadTotal + fin.sellingExpenseTotal + fin.adminExpenseTotal)}
                </div>
                <div className="text-[11px] text-slate-400">{filteredExpenses.length} vouchers filtered</div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-slate-500 font-medium">Allocated Cost</div>
                <div className="font-mono tabular-nums text-lg font-bold text-amber-800">
                  {fmtCurr(totalAllocatedConsumableCost)}
                </div>
                <div className="text-[11px] text-slate-400">Distributed to Batches</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Basis Weight Covered</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {fmtNum(totalAllocatedWeightKg, 1)} kg
                </div>
                <div className="text-[11px] text-slate-400">Production Basis</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Consumable Pools</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {consumablePools.length} Active
                </div>
                <div className="text-[11px] text-slate-400">Oil, Crucibles, Flux</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Allocation Vouchers</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slatebrand-700">
                  {(state.consumableAllocations || []).length} Records
                </div>
                <div className="text-[11px] text-slate-400">{filteredAllocations.length} vouchers filtered</div>
              </div>
            </>
          )}
        </div>
      </div>

      {subTab === 'general' ? (
        <div className="space-y-6">
          {state.accounts.length === 0 && (
            <EmptySetupBanner
              title="Add a Cash or Bank Account First"
              description="Configure at least one Cash Till or Bank Account so expense payments update your balances."
              buttonLabel="Configure Accounts"
              onNavigate={onNavigate}
              targetRoute="configurations"
              targetSubTab="accounts"
            />
          )}

          {/* Collapsible Record Expense Form */}
          {showExpenseForm && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-slatebrand-700 text-white">
                    <Receipt className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Record Expense &amp; Period Overhead Allocation</h3>
                    <p className="text-xs text-slate-500">
                      Factory Overheads automatically allocate across all production batches falling within the selected billing window.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExpenseForm(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition"
                  title="Minimize Form"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher Date *</label>
                    <input
                      type="date"
                      value={date}
                      onChange={e => handleDateChange(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Category *</label>
                      <button
                        type="button"
                        onClick={() => onNavigate('configurations', 'expenses')}
                        className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                      >
                        Configure →
                      </button>
                    </div>
                    <select
                      value={category}
                      onChange={e => {
                        const nextCat = e.target.value;
                        setCategory(nextCat);
                        const matched = expenseCategories.find(c => c.name === nextCat);
                        if (matched) {
                          setAllocationType(matched.defaultAllocationType);
                          setMachineSection(matched.defaultCostCenter);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {Array.from(new Set([...expenseCategories.map(c => c.name), category].filter(Boolean))).map(catName => (
                        <option key={catName} value={catName}>
                          {catName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Classification</label>
                    <select
                      value={allocationType}
                      onChange={e => setAllocationType(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="Factory Overhead (Allocatable)">Factory Overhead (Allocatable)</option>
                      <option value="Direct Selling / Dispatch">Direct Selling / Dispatch</option>
                      <option value="General Admin (Non-Production)">General Admin (Non-Production)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Rs.) *</label>
                    <NumericInput
                      min={1}
                      step="0.01"
                      value={amount}
                      onValueChange={setAmount}
                      required
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account *</label>
                    <select
                      value={accountId}
                      onChange={e => setAccountId(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {state.accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Cost Center</label>
                    <input
                      type="text"
                      value={machineSection}
                      onChange={e => setMachineSection(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  {allocationType === 'Factory Overhead (Allocatable)' && (
                    <>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700">Billing Period Start</label>
                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoCycle}
                              onChange={e => handleToggleAutoCycle(e.target.checked)}
                              className="rounded border-slate-300 text-slatebrand-700"
                            />
                            <span>Auto 1-Mo</span>
                          </label>
                        </div>
                        <input
                          type="date"
                          value={periodFrom}
                          onChange={e => setPeriodFrom(e.target.value)}
                          required
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Period End</label>
                        <input
                          type="date"
                          value={periodTo}
                          onChange={e => setPeriodTo(e.target.value)}
                          required
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </>
                  )}
                </div>

                {allocationType === 'Factory Overhead (Allocatable)' && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-4 sm:gap-6 font-mono tabular-nums">
                      <span>
                        Matching Batches: <strong className="text-slate-900">{previewBatches.length}</strong>
                      </span>
                      <span>
                        Finished Weight: <strong className="text-emerald-700">{fmtNum(previewWtKg, 1)} kg</strong>
                      </span>
                      <span>
                        Quantity Produced: <strong className="text-slate-900">{fmtNum(previewPcs)} pcs</strong>
                      </span>
                      {previewWtKg > 0 && (
                        <span>
                          Overhead Rate:{' '}
                          <strong className="text-slatebrand-700">{fmtCurr(amount / previewWtKg)}/kg</strong>
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-emerald-700">Period Active</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <input
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Expense description, bill/invoice ref, vendor or payment details..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Post Expense Voucher</span>
                  </button>
                </div>
              </form>
            </div>
          )}


      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">Factory Overhead Allocation to Production (Start Date → End Date)</h3>
          <p className="text-xs text-slate-500">Live allocation status of each Factory Overhead bill across matching production batches.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Voucher</th>
                <th className="px-4 py-3 font-semibold">Billing Window</th>
                <th className="px-4 py-3 font-semibold">Basis</th>
                <th className="px-4 py-3 font-semibold text-right">Batches</th>
                <th className="px-4 py-3 font-semibold text-right">Bill Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Rate / KG</th>
                <th className="px-4 py-3 font-semibold text-right">Rate / Pc</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overheadBills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                    No allocatable factory overhead bills recorded.
                  </td>
                </tr>
              ) : (
                overheadBills.map(ex => {
                  const info = allocations.byExpenseId[ex.id];
                  return (
                    <tr key={ex.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slatebrand-700">{ex.id}</div>
                        <div className="text-[11px] text-slate-600">{ex.description}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                        {info?.periodFrom} → {info?.periodTo}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{info?.basis}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{info?.batchCount || 0}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">{fmtCurr(ex.amount)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {info?.allocatedTotal ? `${fmtCurr(info.ratePerKg)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {info?.allocatedTotal ? `Rs. ${fmtNum(info.ratePerPc, 2)}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            info?.status === 'Allocated' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {info?.status || 'Pending'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Expense Voucher Register</h3>
          <ExportButtons onExport={handleExport} />
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setFilters({ dateFrom: '', dateTo: '', allocationType: 'All', category: 'All', search: '' })}
          selects={[
            {
              field: 'allocationType',
              label: 'Classification',
              options: ['All', 'Factory Overhead (Allocatable)', 'Direct Selling / Dispatch', 'General Admin (Non-Production)']
            },
            {
              field: 'category',
              label: 'Category',
              options: [
                'All',
                ...Array.from(new Set([...expenseCategories.map(c => c.name), ...state.expenses.map(e => e.category)]))
              ]
            }
          ]}
          searchPlaceholder="Search voucher ID, description, section..."
          totalCount={state.expenses.length}
          filteredCount={filteredExpenses.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Voucher / Date</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Description &amp; Section</th>
                <th className="px-4 py-3 font-semibold">Classification</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No expense vouchers match your filters.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(ex => (
                  <tr key={ex.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{ex.id}</div>
                      <div className="text-[11px] text-slate-500">{ex.date}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{ex.category}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{ex.description}</div>
                      <div className="text-[11px] text-slate-500">{ex.machineSection}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{ex.allocationType}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {fmtCurr(ex.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditExpenseDraft({
                            id: ex.id,
                            date: ex.date,
                            periodFrom: ex.periodFrom || computePrevMonthSameDay(ex.date),
                            periodTo: ex.periodTo || ex.date,
                            category: ex.category,
                            allocationType: ex.allocationType,
                            allocationBasis: ex.allocationBasis || 'By Finished Weight (kg)',
                            machineSection: ex.machineSection || 'Factory Floor',
                            amount: Number(ex.amount) || 0,
                            accountId: ex.accountId || state.accounts[0]?.id || '',
                            description: ex.description || ''
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      ) : (
        <div className="space-y-6">
          {consumablePools.length === 0 ? (
            <EmptySetupBanner
              title="Add a Consumable Raw Material Pool First"
              description="Configure at least one raw material marked as a consumable pool (e.g. furnace oil, crucible, core sand) to record consumption and allocate costs."
              buttonLabel="Configure Raw Materials"
              onNavigate={onNavigate}
              targetRoute="configurations"
              targetSubTab="materials"
            />
          ) : (
            showAllocForm && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg bg-amber-700 text-white">
                      <Droplets className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Record Consumable Consumption &amp; Proportional Allocation</h3>
                      <p className="text-xs text-slate-500">
                        Distributes physical consumable consumption (oil, crucibles) proportionally across production batches within the period.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllocForm(false)}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handlePostAllocation} className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Consumable Pool *</label>
                      <select
                        value={allocPoolId}
                        onChange={e => handleAllocPoolChange(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {consumablePools.map(pool => (
                          <option key={pool.id} value={pool.id}>
                            {pool.name} (Stock: {fmtNum(pool.qty, 2)} {pool.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Quantity Consumed ({selectedAllocPool?.unit || 'Units'}) *
                      </label>
                      <NumericInput
                        min={0.01}
                        max={selectedAllocPool?.qty || undefined}
                        step="any"
                        value={allocQty}
                        onValueChange={setAllocQty}
                        required
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                      />
                      {selectedAllocPool && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Available: <strong className="font-mono">{fmtNum(selectedAllocPool.qty, 2)} {selectedAllocPool.unit}</strong> (Cost: {fmtCurr(selectedAllocPool.avgRate)}/{selectedAllocPool.unit})
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Entry Date *</label>
                      <input
                        type="date"
                        value={allocEntryDate}
                        onChange={e => setAllocEntryDate(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Basis</label>
                      <select
                        value={allocBasis}
                        onChange={e => setAllocBasis(e.target.value as ConsumableAllocationBasis)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="Finished Weight (kg)">By Finished Weight (kg)</option>
                        <option value="Piece Count (pcs)">By Piece Count (pcs)</option>
                        <option value="Equal Per Batch">Equal Per Batch</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Period From *</label>
                      <input
                        type="date"
                        value={allocPeriodFrom}
                        onChange={e => setAllocPeriodFrom(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Period To *</label>
                      <input
                        type="date"
                        value={allocPeriodTo}
                        onChange={e => setAllocPeriodTo(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Standard Item Filter</label>
                      <select
                        value={allocStdFilter}
                        onChange={e => setAllocStdFilter(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="All">All Production Batches</option>
                        {state.items.filter(i => i.category !== 'Trading Item').map(item => (
                          <option key={item.code} value={item.code}>
                            {item.name} ({item.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Remarks</label>
                      <input
                        type="text"
                        value={allocNotes}
                        onChange={e => setAllocNotes(e.target.value)}
                        placeholder="Optional remarks or meter reading..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* Live Allocation Preview Card */}
                  <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-4 sm:gap-6 font-mono tabular-nums text-amber-950">
                      <span>
                        Matching Batches: <strong className="text-slate-900">{liveAllocPreview.matchingBatches.length}</strong>
                      </span>
                      <span>
                        Total Cost: <strong className="text-amber-900">{fmtCurr(liveAllocPreview.totalCost)}</strong>
                      </span>
                      <span>
                        Actual Rate: <strong className="text-amber-900">{fmtCurr(liveAllocPreview.actualRatePerKg)} / kg</strong>
                      </span>
                      {liveAllocPreview.stdTargetPerKg > 0 && (
                        <span>
                          Std Target: <strong className="text-slate-700">{fmtCurr(liveAllocPreview.stdTargetPerKg)} / kg</strong>
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-emerald-700">Ready to Post</span>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={allocQty <= 0 || liveAllocPreview.matchingBatches.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:bg-slate-300 rounded-lg shadow-xs transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Post Consumable Allocation ({liveAllocPreview.matchingBatches.length} Batches)</span>
                    </button>
                  </div>
                </form>
              </div>
            )
          )}

          {/* Consumable Allocation Register Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Consumable Consumption &amp; Allocation Register</h3>
              <ExportButtons onExport={handleExportAllocations} />
            </div>

            <FilterBar
              filterState={allocFilters}
              onChange={(f, v) => setAllocFilters(prev => ({ ...prev, [f]: v }))}
              onReset={() => setAllocFilters({ dateFrom: '', dateTo: '', poolId: 'All', basis: 'All', search: '' })}
              selects={[
                {
                  field: 'poolId',
                  label: 'Consumable Pool',
                  options: ['All', ...consumablePools.map(p => ({ label: p.name, value: p.id }))]
                },
                {
                  field: 'basis',
                  label: 'Allocation Basis',
                  options: ['All', 'Finished Weight (kg)', 'Piece Count (pcs)', 'Equal Per Batch']
                }
              ]}
              searchPlaceholder="Search alloc ID, pool name, notes..."
              totalCount={(state.consumableAllocations || []).length}
              filteredCount={filteredAllocations.length}
            />

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Alloc ID / Date</th>
                    <th className="px-4 py-3 font-semibold">Consumable Pool</th>
                    <th className="px-4 py-3 font-semibold">Period Window</th>
                    <th className="px-4 py-3 font-semibold text-right">Qty Consumed</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Cost</th>
                    <th className="px-4 py-3 font-semibold text-right">Rate / KG</th>
                    <th className="px-4 py-3 font-semibold text-right">Batches</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        No consumable allocation records match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAllocations.map(a => {
                      const isExp = expandedAllocId === a.id;
                      return (
                        <React.Fragment key={a.id}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-mono font-bold text-amber-900">{a.id}</div>
                              <div className="text-[11px] text-slate-500">{a.entryDate}</div>
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-900">{a.poolName}</td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                              {a.periodFrom} → {a.periodTo}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                              {fmtNum(a.qtyConsumed, 2)} {a.unit}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                              {fmtCurr(a.totalCost)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-900 font-semibold">
                              {fmtCurr(a.actualRatePerKg)} / kg
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              <button
                                type="button"
                                onClick={() => setExpandedAllocId(isExp ? null : a.id)}
                                className="text-slatebrand-700 font-semibold hover:underline"
                              >
                                {(a.batchAllocations || []).length} batch(es) {isExp ? '▲' : '▼'}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleDeleteAllocation(a)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md"
                                title="Reverse allocation and restore stock"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Reverse</span>
                              </button>
                            </td>
                          </tr>

                          {isExp && (
                            <tr className="bg-slate-50/80">
                              <td colSpan={8} className="px-6 py-3">
                                <div className="space-y-2 text-xs">
                                  <div className="font-semibold text-slate-800">Batch Allocation Breakdown ({a.allocationBasis})</div>
                                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                    <table className="w-full text-xs text-left">
                                      <thead className="bg-slate-100 text-slate-600 border-b border-slate-200">
                                        <tr>
                                          <th className="px-3 py-2 font-semibold">Batch Ref</th>
                                          <th className="px-3 py-2 font-semibold">Date</th>
                                          <th className="px-3 py-2 font-semibold">Item</th>
                                          <th className="px-3 py-2 font-semibold text-right">Basis Weight (kg)</th>
                                          <th className="px-3 py-2 font-semibold text-right">Allocated Qty</th>
                                          <th className="px-3 py-2 font-semibold text-right">Allocated Cost (Rs.)</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {(a.batchAllocations || []).map(b => (
                                          <tr key={b.batchId} className="hover:bg-slate-50">
                                            <td className="px-3 py-2 font-mono font-bold text-slatebrand-700">{b.batchId}</td>
                                            <td className="px-3 py-2 font-mono tabular-nums text-slate-600">{b.date}</td>
                                            <td className="px-3 py-2 text-slate-800">{b.itemName}</td>
                                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtNum(b.basisWeightKg, 1)} kg</td>
                                            <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                                              {fmtNum(b.allocatedQty, 3)} {a.unit}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-amber-900">
                                              {fmtCurr(b.allocatedCost)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {editExpenseDraft && (() => {
        const d = editExpenseDraft;
        const handleSaveExpenseEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          setState(prev => {
            const res = updateExpenseEntry(prev, {
              id: d.id,
              date: d.date,
              periodFrom: d.periodFrom,
              periodTo: d.periodTo,
              category: d.category,
              description: d.description,
              allocationType: d.allocationType,
              allocationBasis: d.allocationBasis,
              machineSection: d.machineSection,
              amount: d.amount,
              accountId: d.accountId
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          onNotify(`Updated expense voucher ${d.id} (${d.date} · ${fmtCurr(d.amount)}).`, 'success');
          setEditExpenseDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Expense Voucher — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditExpenseDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveExpenseEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditExpenseDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                    <select
                      value={d.category}
                      onChange={e => setEditExpenseDraft(prev => (prev ? { ...prev, category: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {Array.from(new Set([...expenseCategories.map(c => c.name), d.category].filter(Boolean))).map(catName => (
                        <option key={catName} value={catName}>
                          {catName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Classification</label>
                    <select
                      value={d.allocationType}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, allocationType: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Factory Overhead (Allocatable)">Factory Overhead (Allocatable)</option>
                      <option value="Direct Selling / Dispatch">Direct Selling / Dispatch</option>
                      <option value="General Admin (Non-Production)">General Admin (Non-Production)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Rs.)</label>
                    <NumericInput
                      min={1}
                      step="0.01"
                      value={d.amount}
                      onValueChange={val => setEditExpenseDraft(prev => (prev ? { ...prev, amount: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                    <select
                      value={d.accountId}
                      onChange={e => setEditExpenseDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {state.accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Cost Center</label>
                    <input
                      type="text"
                      value={d.machineSection}
                      onChange={e =>
                        setEditExpenseDraft(prev => (prev ? { ...prev, machineSection: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                    <input
                      type="text"
                      value={d.description}
                      onChange={e => setEditExpenseDraft(prev => (prev ? { ...prev, description: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                {d.allocationType === 'Factory Overhead (Allocatable)' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Period Start</label>
                      <input
                        type="date"
                        value={d.periodFrom}
                        onChange={e =>
                          setEditExpenseDraft(prev => (prev ? { ...prev, periodFrom: e.target.value } : prev))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Period End</label>
                      <input
                        type="date"
                        value={d.periodTo}
                        onChange={e =>
                          setEditExpenseDraft(prev => (prev ? { ...prev, periodTo: e.target.value } : prev))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Allocation Basis</label>
                      <select
                        value={d.allocationBasis}
                        onChange={e =>
                          setEditExpenseDraft(prev => (prev ? { ...prev, allocationBasis: e.target.value } : prev))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="By Finished Weight (kg)">By Finished Weight (kg)</option>
                        <option value="By Piece Count (pcs)">By Piece Count (pcs)</option>
                        <option value="Equal Per Batch">Equal Per Batch</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditExpenseDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export const PayrollView: React.FC<{
  state: ERPState;
  setState: React.Dispatch<React.SetStateAction<ERPState>>;
  onNotify: (msg: string, type?: ToastType) => void;
}> = ({ state, setState, onNotify }) => {
  const today = new Date().toISOString().slice(0, 10);

  const [showPayrollForm, setShowPayrollForm] = useState(false);
  const [date, setDate] = useState(today);
  const [employeeId, setEmployeeId] = useState('');
  const [batchRef, setBatchRef] = useState('');
  const [qtyOrDays, setQtyOrDays] = useState('');
  const [rate, setRate] = useState('');
  const [advanceDeduction, setAdvanceDeduction] = useState('');
  const [accountId, setAccountId] = useState('');

  // Draft overrides for Collective Pending Operator Payables
  const [groupDrafts, setGroupDrafts] = useState<
    Record<
      string,
      {
        paymentDate: string;
        assignEmployeeId: string;
        advanceDeduction: number;
        accountId: string;
        batchRates: Record<string, number>;
      }
    >
  >({});
  const [expandedPendingGroups, setExpandedPendingGroups] = useState<Record<string, boolean>>({});
  const [editPayrollDraft, setEditPayrollDraft] = useState<{
    id: string;
    date: string;
    employeeId: string;
    employeeName: string;
    isProductionDerived: boolean;
    batchRef: string;
    qtyOrDays: number;
    rate: number;
    advanceDeduction: number;
    accountId: string;
  } | null>(null);

  const [filters, setFilters] = useState<Record<string, string>>({
    dateFrom: '',
    dateTo: '',
    wageType: 'All',
    employee: 'All',
    search: ''
  });

  const selectedEmp = state.employees.find(e => e.id === employeeId);
  const pendingApprovals = useMemo(
    () => state.payrolls.filter(p => p.paymentStatus === 'Pending Approval'),
    [state.payrolls]
  );
  const pendingGroups = useMemo(() => groupPendingPayrollsByOperator(state), [state]);
  const postedPayrolls = useMemo(() => state.payrolls.filter(p => p.paymentStatus === 'Paid'), [state.payrolls]);

  const [pieceItemCode, setPieceItemCode] = useState('');

  const handleEmpChange = (id: string) => {
    setEmployeeId(id);
    const emp = state.employees.find(e => e.id === id);
    if (!emp) {
      setRate('');
      return;
    }
    if (emp.wageType === 'Piece-Rate') {
      const mfgItems = state.items.filter(i => i.category !== 'Trading Item');
      const assignedItem =
        mfgItems.find(i => i.assignedEmployeeId === emp.id || i.assignedEmployeeName === emp.name) ||
        mfgItems[0];
      if (assignedItem) {
        setPieceItemCode(assignedItem.code);
        setRate(Number(assignedItem.pieceRate) > 0 ? String(assignedItem.pieceRate) : '');
      } else {
        setPieceItemCode('');
        setRate(emp.defaultRate > 0 ? String(emp.defaultRate) : '');
      }
    } else {
      setPieceItemCode('');
      setRate(emp.defaultRate > 0 ? String(emp.defaultRate) : '');
    }
  };

  const qtyNum = Number(qtyOrDays) || 0;
  const rateNum = Number(rate) || 0;
  const advInputNum = Number(advanceDeduction) || 0;
  const grossWages = qtyNum * rateNum;
  const netPayable = Math.max(0, grossWages - advInputNum);

  const handlePostManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (rate === '' || rateNum < 0) {
      onNotify('Please enter a valid wage rate.', 'error');
      return;
    }
    let errMsg = '';
    let createdPayId = '';
    let finalNet = 0;

    setState(prev => {
      const res = postManualPayroll(prev, {
        date,
        employeeId,
        batchRef,
        qtyOrDays: qtyNum,
        rate: rateNum,
        advanceDeduction: advInputNum,
        accountId
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      createdPayId = res.payId;
      finalNet = res.netPayable;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    onNotify(`Payroll ${createdPayId} paid to ${selectedEmp?.name || 'Employee'} (${fmtCurr(finalNet)}).`, 'success');
    setEmployeeId('');
    setQtyOrDays('');
    setRate('');
    setAdvanceDeduction('');
    setBatchRef('');
    setAccountId('');
    setShowPayrollForm(false);
  };

  const getGroupDraft = (grp: PendingPayrollOperatorGroup) => {
    const existing = groupDrafts[grp.groupKey];
    const defaultAccount = state.accounts[0]?.id || '';
    if (existing) {
      return {
        ...existing,
        accountId: existing.accountId || defaultAccount
      };
    }
    const batchRates: Record<string, number> = {};
    grp.items.forEach(item => {
      batchRates[item.payroll.id] = item.resolvedRate;
    });
    return {
      paymentDate: grp.dateTo || today,
      assignEmployeeId: grp.employeeId || '',
      advanceDeduction: 0,
      accountId: grp.items[0]?.payroll.accountId || defaultAccount,
      batchRates
    };
  };

  const handleApproveCollectiveGroup = (grp: PendingPayrollOperatorGroup) => {
    const d = getGroupDraft(grp);
    const targetEmpId = grp.isOperatorRecorded ? grp.employeeId : d.assignEmployeeId;
    let errMsg = '';
    let empName = grp.employeeName;
    let finalNet = 0;
    let batchCount = grp.items.length;

    setState(prev => {
      const res = approveCollectivePendingPayroll(prev, {
        payIds: grp.payIds,
        paymentDate: d.paymentDate || grp.dateTo || today,
        employeeId: targetEmpId,
        batchRates: d.batchRates,
        advanceDeduction: Number(d.advanceDeduction) || 0,
        accountId: d.accountId
      });
      if (!res.ok) {
        errMsg = res.error;
        return prev;
      }
      empName = res.employeeName;
      finalNet = res.netPayable;
      batchCount = res.batchCount;
      return res.state;
    });

    if (errMsg) {
      onNotify(errMsg, 'error');
      return;
    }

    setGroupDrafts(prev => {
      const copy = { ...prev };
      delete copy[grp.groupKey];
      return copy;
    });
    onNotify(
      `Collective wage payment posted for ${empName} (${batchCount} batch${batchCount === 1 ? '' : 'es'}, Net Paid: ${fmtCurr(finalNet)}).`,
      'success'
    );
  };

  const handleDismissPendingLine = (payId: string) => {
    setState(prev => dismissPendingPayroll(prev, payId));
    onNotify(`Dismissed pending wage referral ${payId}.`, 'info');
  };

  const handleDismissPendingGroup = (grp: PendingPayrollOperatorGroup) => {
    setState(prev => dismissCollectivePendingPayroll(prev, grp.payIds));
    onNotify(`Dismissed ${grp.payIds.length} pending batch referral(s) for ${grp.employeeName}.`, 'info');
  };

  const filteredPayrolls = useMemo(() => {
    return postedPayrolls.filter(
      p =>
        matchesDateRange(p.date, filters.dateFrom, filters.dateTo) &&
        (filters.wageType === 'All' || p.wageType === filters.wageType) &&
        (filters.employee === 'All' || p.employeeName === filters.employee) &&
        matchesSearch(filters.search, [p.id, p.employeeName, p.machine, p.batchRef])
    );
  }, [postedPayrolls, filters]);

  const handleExport = (format: 'xls' | 'csv') => {
    downloadSpreadsheet(
      'FoundryCast_Payroll_Register',
      'Payroll Register',
      ['Pay ID', 'Date', 'Employee', 'Machine', 'Wage Type', 'Batch Ref', 'Qty/Days', 'Rate', 'Gross', 'Adv Ded', 'Net Paid'],
      filteredPayrolls.map(p => [
        p.id,
        p.date,
        p.employeeName,
        p.machine,
        p.wageType,
        p.batchRef || '',
        p.qtyOrDays,
        p.rate,
        p.grossWages,
        p.advanceDeduction,
        p.netPayable
      ]),
      format,
      msg => onNotify(msg, 'success')
    );
  };

  return (
    <div className="space-y-6">
      {pendingGroups.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Pending Operator Payables ({pendingGroups.length} Operator{pendingGroups.length === 1 ? '' : 's'} · {pendingApprovals.length} Production Batch{pendingApprovals.length === 1 ? '' : 'es'})
                </h3>
                <p className="text-xs text-amber-900">
                  Production batches for each operator are combined into one collective payable. Review loan balance, deduct loan if needed, and post.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-amber-200 bg-white">
            {pendingGroups.map(grp => {
              const d = getGroupDraft(grp);
              const effectiveEmp = grp.isOperatorRecorded
                ? grp.employee
                : state.employees.find(e => e.id === d.assignEmployeeId) || null;
              const liveLoanBalance = effectiveEmp ? Number(effectiveEmp.loanBalance) || 0 : 0;

              const collectiveGross = Number(
                grp.items
                  .reduce((sum, item) => {
                    const r =
                      d.batchRates[item.payroll.id] !== undefined
                        ? Number(d.batchRates[item.payroll.id]) || 0
                        : item.resolvedRate;
                    return sum + (Number(item.payroll.qtyOrDays) || 0) * r;
                  }, 0)
                  .toFixed(2)
              );

              const maxDeductible = Number(Math.min(liveLoanBalance, collectiveGross).toFixed(2));
              const enteredAdvDed = Math.max(0, Number(d.advanceDeduction) || 0);
              const clampedAdvDed = Number(Math.min(enteredAdvDed, maxDeductible).toFixed(2));
              const netPayablePreview = Number(Math.max(0, collectiveGross - clampedAdvDed).toFixed(2));
              const remainingLoanAfter = Number(Math.max(0, liveLoanBalance - clampedAdvDed).toFixed(2));
              const isExpanded = Boolean(expandedPendingGroups[grp.groupKey]);

              return (
                <div key={grp.groupKey} className="p-4 sm:p-5 space-y-4 text-xs">
                  {/* Collective Operator Header & Summary */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          {grp.employeeName}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">
                          {effectiveEmp?.wageType || grp.wageType}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-600">{grp.machine}</span>
                        {grp.isOperatorRecorded && (
                          <>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                              <Lock className="w-3 h-3" />
                              <span>Recorded in Production</span>
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-slate-600 tabular-nums">
                        <span>
                          Batches: <strong className="text-slate-900">{grp.items.length}</strong> (
                          <span className="font-mono text-slatebrand-700">
                            {grp.batchRefs.slice(0, 5).join(', ')}
                            {grp.batchRefs.length > 5 ? ` +${grp.batchRefs.length - 5} more` : ''}
                          </span>
                          )
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Dates:{' '}
                          <span className="font-mono">
                            {grp.dateFrom === grp.dateTo ? grp.dateFrom : `${grp.dateFrom} → ${grp.dateTo}`}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Total Qty:{' '}
                          <strong className="font-mono text-slate-900">
                            {fmtNum(grp.totalQtyOrDays)} {effectiveEmp?.wageType === 'Piece-Rate' ? 'pcs' : 'units'}
                          </strong>
                        </span>
                      </div>

                      {grp.uniqueItemNames.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Items: {grp.uniqueItemNames.join(', ')}
                        </div>
                      )}
                    </div>

                    {/* Loan & Collective Gross Summary */}
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div
                        className={`px-3 py-2 rounded-lg border tabular-nums ${
                          liveLoanBalance > 0
                            ? 'bg-amber-50 border-amber-200 text-amber-950'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="text-[11px] text-slate-500">Operator Loan Balance</div>
                        <div className="text-sm font-mono font-bold">
                          {fmtCurr(liveLoanBalance)}
                        </div>
                      </div>

                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 tabular-nums">
                        <div className="text-[11px] text-slate-500">Collective Gross ({grp.items.length} batches)</div>
                        <div className="text-sm font-mono font-bold text-slate-900">
                          {fmtCurr(collectiveGross)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPendingGroups(prev => ({ ...prev, [grp.groupKey]: !isExpanded }))
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>{isExpanded ? 'Hide Batches' : `View ${grp.items.length} Batches`}</span>
                      </button>
                    </div>
                  </div>

                  {/* Settlement Action Row */}
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-wrap items-end gap-3">
                      {!grp.isOperatorRecorded && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Assign Operator
                          </label>
                          <select
                            value={d.assignEmployeeId}
                            onChange={e =>
                              setGroupDrafts(prev => ({
                                ...prev,
                                [grp.groupKey]: { ...d, assignEmployeeId: e.target.value, advanceDeduction: 0 }
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="">-- Assign Operator --</option>
                            {state.employees.map(emp => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name} (Loan: {fmtCurr(emp.loanBalance)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Payment Date</label>
                        <input
                          type="date"
                          value={d.paymentDate}
                          onChange={e =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, paymentDate: e.target.value }
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Loan Deduction (Rs.)
                          </label>
                          {liveLoanBalance > 0 && maxDeductible > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setGroupDrafts(prev => ({
                                  ...prev,
                                  [grp.groupKey]: {
                                    ...d,
                                    advanceDeduction: clampedAdvDed > 0 && clampedAdvDed === maxDeductible ? 0 : maxDeductible
                                  }
                                }))
                              }
                              className="text-[11px] font-semibold text-slatebrand-700 hover:underline"
                            >
                              {clampedAdvDed > 0 && clampedAdvDed === maxDeductible
                                ? 'Clear'
                                : `Deduct Max (${fmtCurr(maxDeductible)})`}
                            </button>
                          )}
                        </div>
                        <NumericInput
                          min={0}
                          max={maxDeductible}
                          step="50"
                          disabled={liveLoanBalance <= 0}
                          value={d.advanceDeduction}
                          onValueChange={v =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, advanceDeduction: Math.min(Math.max(0, v), maxDeductible) }
                            }))
                          }
                          placeholder={liveLoanBalance > 0 ? '0' : 'No Loan'}
                          className="w-36 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        {liveLoanBalance > 0 && (
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            Remaining Loan: <strong className="font-mono text-slate-800">{fmtCurr(remainingLoanAfter)}</strong>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">Pay From Account</label>
                        <select
                          value={d.accountId}
                          onChange={e =>
                            setGroupDrafts(prev => ({
                              ...prev,
                              [grp.groupKey]: { ...d, accountId: e.target.value }
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {state.accounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="px-3 py-1.5 bg-white rounded-lg border border-slate-200 font-mono tabular-nums">
                        <span className="text-slate-500 mr-1.5 font-sans">Collective Net:</span>
                        <strong className="text-sm text-emerald-700">{fmtCurr(netPayablePreview)}</strong>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleApproveCollectiveGroup(grp)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {grp.items.length > 1
                            ? `Post Collective Wages (${grp.items.length} Batches)`
                            : 'Post Wages'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDismissPendingGroup(grp)}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 bg-white"
                        title={`Dismiss ${grp.items.length} pending referral(s)`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expandable Batch Breakdown */}
                  {isExpanded && (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Batch Ref</th>
                            <th className="px-3 py-2 font-semibold">Date</th>
                            <th className="px-3 py-2 font-semibold">Item</th>
                            <th className="px-3 py-2 font-semibold text-right">Qty / Days</th>
                            <th className="px-3 py-2 font-semibold text-right">Rate (Rs.)</th>
                            <th className="px-3 py-2 font-semibold text-right">Batch Gross</th>
                            <th className="px-3 py-2 font-semibold text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {grp.items.map(item => {
                            const p = item.payroll;
                            const lineRate =
                              d.batchRates[p.id] !== undefined ? Number(d.batchRates[p.id]) || 0 : item.resolvedRate;
                            const lineGross = Number(((Number(p.qtyOrDays) || 0) * lineRate).toFixed(2));
                            return (
                              <tr key={p.id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 font-mono font-bold text-slatebrand-700">
                                  {p.batchRef || p.id}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">{p.date}</td>
                                <td className="px-3 py-2 text-slate-800">{p.itemName || p.machine}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {fmtNum(p.qtyOrDays)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <NumericInput
                                    min={0}
                                    step="any"
                                    value={lineRate}
                                    onValueChange={v =>
                                      setGroupDrafts(prev => ({
                                        ...prev,
                                        [grp.groupKey]: {
                                          ...d,
                                          batchRates: { ...d.batchRates, [p.id]: v }
                                        }
                                      }))
                                    }
                                    className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded-md bg-white"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {fmtCurr(lineGross)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDismissPendingLine(p.id)}
                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                    title={`Remove batch ${p.batchRef || p.id} from pending queue`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showPayrollForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-slatebrand-700 text-white">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Record Worker Wages &amp; Salary Payment</h3>
                <p className="text-xs text-slate-500">Supports Piece-Rate, Daily Wage, and Monthly Salary with automatic advance recovery.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPayrollForm(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition"
              aria-label="Close payroll form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handlePostManual} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Employee / Operator</label>
                <select
                  value={employeeId}
                  onChange={e => handleEmpChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Employee --</option>
                  {state.employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.wageType})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {selectedEmp?.wageType === 'Piece-Rate' ? 'Pieces Produced' : selectedEmp?.wageType === 'Monthly Salary' ? 'Months' : 'Days Worked'}
                </label>
                <NumericInput
                  min={0.5}
                  step="0.5"
                  value={qtyOrDays}
                  onValueChange={v => setQtyOrDays(v > 0 ? String(v) : '')}
                  placeholder="Enter qty / days"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              {selectedEmp?.wageType === 'Piece-Rate' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Item (For Piece Rate)</label>
                  <select
                    value={pieceItemCode}
                    onChange={e => {
                      const code = e.target.value;
                      setPieceItemCode(code);
                      const it = state.items.find(i => i.code === code);
                      if (it && Number(it.pieceRate) > 0) setRate(String(it.pieceRate));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Item Piece Rate --</option>
                    {state.items
                      .filter(i => i.category !== 'Trading Item')
                      .map(it => (
                        <option key={it.code} value={it.code}>
                          {it.name} ({fmtRate(it.pieceRate || 0)}/pc)
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                <NumericInput
                  min={0}
                  step="any"
                  value={rate}
                  onValueChange={v => setRate(v > 0 ? String(v) : '')}
                  placeholder="Enter rate"
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Advance Recovery (Loan Bal: {fmtCurr(selectedEmp?.loanBalance || 0)})
                </label>
                <NumericInput
                  min={0}
                  max={selectedEmp?.loanBalance || undefined}
                  step="50"
                  value={advanceDeduction}
                  onValueChange={v => setAdvanceDeduction(v > 0 ? String(v) : '')}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Ref (Optional)</label>
                <input
                  type="text"
                  value={batchRef}
                  onChange={e => setBatchRef(e.target.value)}
                  placeholder="e.g. PRD-002"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                <select
                  value={accountId}
                  onChange={e => setAccountId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Select Account --</option>
                  {state.accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <div className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between items-center">
                  <span className="text-slate-500">Net Payable:</span>
                  <strong className="font-mono tabular-nums text-sm text-emerald-700">{fmtCurr(netPayable)}</strong>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPayrollForm(false)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Post &amp; Pay Wages</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Posted Payroll &amp; Operator Wages Register</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPayrollForm(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg shadow-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Payroll &amp; Wages</span>
            </button>
            <ExportButtons onExport={handleExport} />
          </div>
        </div>

        <FilterBar
          filterState={filters}
          onChange={(f, v) => setFilters(prev => ({ ...prev, [f]: v }))}
          onReset={() => setFilters({ dateFrom: '', dateTo: '', wageType: 'All', employee: 'All', search: '' })}
          selects={[
            { field: 'wageType', label: 'Wage Type', options: ['All', 'Piece-Rate', 'Daily Wage', 'Monthly Salary'] },
            { field: 'employee', label: 'Employee', options: ['All', ...state.employees.map(e => e.name)] }
          ]}
          searchPlaceholder="Search Pay ID, employee, batch ref..."
          totalCount={postedPayrolls.length}
          filteredCount={filteredPayrolls.length}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Pay ID / Date</th>
                <th className="px-4 py-3 font-semibold">Employee &amp; Machine</th>
                <th className="px-4 py-3 font-semibold">Wage Basis</th>
                <th className="px-4 py-3 font-semibold text-right">Qty / Days</th>
                <th className="px-4 py-3 font-semibold text-right">Rate</th>
                <th className="px-4 py-3 font-semibold text-right">Gross</th>
                <th className="px-4 py-3 font-semibold text-right">Adv. Ded</th>
                <th className="px-4 py-3 font-semibold text-right">Net Paid</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayrolls.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No posted payroll entries match your filters.
                  </td>
                </tr>
              ) : (
                filteredPayrolls.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slatebrand-700">{p.id}</div>
                      <div className="text-[11px] text-slate-500">{p.date}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.employeeName}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.machine} {p.batchRef ? `· ${p.batchRef}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.wageType}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{fmtNum(p.qtyOrDays)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{fmtRate(p.rate)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{fmtCurr(p.grossWages)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                      {p.advanceDeduction > 0 ? `-${fmtCurr(p.advanceDeduction)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {fmtCurr(p.netPayable)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setEditPayrollDraft({
                            id: p.id,
                            date: p.date,
                            employeeId:
                              p.employeeId ||
                              state.employees.find(em => em.name === p.employeeName)?.id ||
                              state.employees[0]?.id ||
                              '',
                            employeeName: p.employeeName,
                            isProductionDerived: Boolean(p.sourceModule === 'Production' || p.batchRef),
                            batchRef: p.batchRef || '',
                            qtyOrDays: Number(p.qtyOrDays) || 0,
                            rate: Number(p.rate) || 0,
                            advanceDeduction: Number(p.advanceDeduction) || 0,
                            accountId: p.accountId || state.accounts[0]?.id || ''
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slatebrand-700 bg-slatebrand-50 hover:bg-slatebrand-100 border border-slatebrand-200 rounded-md"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editPayrollDraft && (() => {
        const d = editPayrollDraft;
        const editEmp = state.employees.find(e => e.id === d.employeeId);
        const editGross = (Number(d.qtyOrDays) || 0) * (Number(d.rate) || 0);
        const editNet = Math.max(0, editGross - (Number(d.advanceDeduction) || 0));

        const handleSavePayrollEdit = (e: React.FormEvent) => {
          e.preventDefault();
          let errMsg = '';
          let finalNet = editNet;
          setState(prev => {
            const res = updatePayrollEntry(prev, {
              id: d.id,
              date: d.date,
              employeeId: d.employeeId,
              batchRef: d.batchRef,
              qtyOrDays: d.qtyOrDays,
              rate: d.rate,
              advanceDeduction: d.advanceDeduction,
              accountId: d.accountId
            });
            if (!res.ok) {
              errMsg = res.error;
              return prev;
            }
            finalNet = res.netPayable;
            return res.state;
          });
          if (errMsg) {
            onNotify(errMsg, 'error');
            return;
          }
          onNotify(`Updated payroll ${d.id} (${d.date} · ${fmtCurr(finalNet)}).`, 'success');
          setEditPayrollDraft(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden my-auto">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Edit Payroll Entry — {d.id}</h4>
                <button
                  type="button"
                  onClick={() => setEditPayrollDraft(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSavePayrollEdit} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={d.date}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, date: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Employee / Operator</label>
                    {d.isProductionDerived && d.employeeId ? (
                      <div className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                        <span>{editEmp?.name || d.employeeName}</span>
                        <span className="text-[11px] font-normal text-slate-500">Recorded in Production</span>
                      </div>
                    ) : (
                      <select
                        value={d.employeeId}
                        onChange={e =>
                          setEditPayrollDraft(prev => (prev ? { ...prev, employeeId: e.target.value } : prev))
                        }
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {state.employees.map(emp => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.wageType})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {editEmp?.wageType === 'Piece-Rate'
                        ? 'Pieces Produced'
                        : editEmp?.wageType === 'Monthly Salary'
                          ? 'Months'
                          : 'Days Worked'}
                    </label>
                    <NumericInput
                      min={0.5}
                      step="0.5"
                      value={d.qtyOrDays}
                      onValueChange={val => setEditPayrollDraft(prev => (prev ? { ...prev, qtyOrDays: val } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rate (Rs.)</label>
                    <NumericInput
                      min={0}
                      step="any"
                      value={d.rate}
                      onValueChange={val => setEditPayrollDraft(prev => (prev ? { ...prev, rate: val } : prev))}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Advance Deduction (Rs.)</label>
                    <NumericInput
                      min={0}
                      step="50"
                      value={d.advanceDeduction}
                      onValueChange={val =>
                        setEditPayrollDraft(prev => (prev ? { ...prev, advanceDeduction: val } : prev))
                      }
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Paid From Account</label>
                    <select
                      value={d.accountId}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, accountId: e.target.value } : prev))}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {state.accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Ref (Optional)</label>
                    <input
                      type="text"
                      value={d.batchRef}
                      onChange={e => setEditPayrollDraft(prev => (prev ? { ...prev, batchRef: e.target.value } : prev))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span>Gross: <strong className="font-mono">{fmtCurr(editGross)}</strong></span>
                  <span>Net Payable: <strong className="font-mono text-emerald-700">{fmtCurr(editNet)}</strong></span>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditPayrollDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slatebrand-700 hover:bg-slatebrand-800 rounded-lg"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
