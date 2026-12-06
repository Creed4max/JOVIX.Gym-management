import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Calendar, Plus, Scale, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import {
  classifyBmi,
  type FitnessProgressRecord,
  type Member,
} from '../types/gym';

interface ProgressPageProps {
  canSelectAnyMember: boolean;
  defaultMemberId?: number | null;
  openCreateTrigger: number;
  onDataMutated: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function ProgressPage({
  canSelectAnyMember,
  defaultMemberId,
  openCreateTrigger,
  onDataMutated,
}: ProgressPageProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<number>(defaultMemberId || 0);
  const [records, setRecords] = useState<FitnessProgressRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dateRangePreset, setDateRangePreset] = useState<'30d' | '90d' | '6m' | 'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FitnessProgressRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Log Measurement Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formState, setFormState] = useState({
    memberId: defaultMemberId || 0,
    recordedDate: todayIso(),
    weightKg: 76,
    heightCm: 176,
    bodyFatPct: '',
    chestCm: '',
    waistCm: '',
    armsCm: '',
    thighsCm: '',
    notes: '',
  });

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      if (!canSelectAnyMember) return;
      try {
        const list = await api.getMembers();
        if (!active) return;
        setMembers(list);
        if (!selectedMemberId && list.length > 0) {
          setSelectedMemberId(list[0].id);
        }
      } catch {
        // handled by progress fetch
      }
    };
    void loadMembers();
    return () => {
      active = false;
    };
  }, [canSelectAnyMember, selectedMemberId]);

  const loadProgress = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getProgress(selectedMemberId || undefined);
      setRecords(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load fitness progress logs.');
    } finally {
      setLoading(false);
    }
  }, [selectedMemberId]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  const openCreateModal = useCallback(() => {
    const latest = records[0];
    setFormState({
      memberId: selectedMemberId || defaultMemberId || members[0]?.id || 0,
      recordedDate: todayIso(),
      weightKg: latest?.weightKg || 76,
      heightCm: latest?.heightCm || 176,
      bodyFatPct: latest?.bodyFatPct != null ? String(latest.bodyFatPct) : '',
      chestCm: latest?.chestCm != null ? String(latest.chestCm) : '',
      waistCm: latest?.waistCm != null ? String(latest.waistCm) : '',
      armsCm: latest?.armsCm != null ? String(latest.armsCm) : '',
      thighsCm: latest?.thighsCm != null ? String(latest.thighsCm) : '',
      notes: '',
    });
    setError(null);
    setModalOpen(true);
  }, [records, selectedMemberId, defaultMemberId, members]);

  useEffect(() => {
    if (openCreateTrigger > 0) {
      openCreateModal();
    }
  }, [openCreateTrigger, openCreateModal]);

  const liveBmiPreview = useMemo(() => {
    const hMeters = Number(formState.heightCm) / 100;
    const weight = Number(formState.weightKg);
    if (!hMeters || hMeters <= 0 || !weight || weight <= 0) return null;
    const bmi = Number((weight / (hMeters * hMeters)).toFixed(1));
    return { bmi, ...classifyBmi(bmi) };
  }, [formState.heightCm, formState.weightKg]);

  const applyDatePreset = (next: '30d' | '90d' | '6m' | 'all') => {
    setDateRangePreset(next);
    if (next === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    if (next === '30d') start.setDate(end.getDate() - 29);
    else if (next === '90d') start.setDate(end.getDate() - 89);
    else if (next === '6m') start.setMonth(end.getMonth() - 6);
    setStartDate(start.toISOString().slice(0, 10));
    setEndDate(end.toISOString().slice(0, 10));
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (startDate && r.recordedDate < startDate) return false;
      if (endDate && r.recordedDate > endDate) return false;
      return true;
    });
  }, [records, startDate, endDate]);

  // Records come newest-first from API; reverse for chronological charts
  const chartData = useMemo(() => {
    return [...filteredRecords]
      .sort((a, b) => a.recordedDate.localeCompare(b.recordedDate))
      .map((r) => ({
        date: r.recordedDate,
        weightKg: r.weightKg,
        bmi: r.bmi,
        bodyFatPct: r.bodyFatPct,
        waistCm: r.waistCm,
      }));
  }, [filteredRecords]);

  const latestRecord = filteredRecords[0] || records[0] || null;
  const previousRecord = filteredRecords[1] || records[1] || null;
  const weightDelta =
    latestRecord && previousRecord
      ? Number((latestRecord.weightKg - previousRecord.weightKg).toFixed(1))
      : null;

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await api.createProgress({
        memberId: Number(formState.memberId || defaultMemberId),
        recordedDate: formState.recordedDate,
        weightKg: Number(formState.weightKg),
        heightCm: Number(formState.heightCm),
        bodyFatPct: formState.bodyFatPct !== '' ? Number(formState.bodyFatPct) : null,
        chestCm: formState.chestCm !== '' ? Number(formState.chestCm) : null,
        waistCm: formState.waistCm !== '' ? Number(formState.waistCm) : null,
        armsCm: formState.armsCm !== '' ? Number(formState.armsCm) : null,
        thighsCm: formState.thighsCm !== '' ? Number(formState.thighsCm) : null,
        notes: formState.notes.trim() || null,
      });
      setModalOpen(false);
      setNotice('Body measurement logged and BMI recalculated.');
      await loadProgress();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save progress entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteProgress(deleteTarget.id);
      setNotice(`Removed measurement entry from ${deleteTarget.recordedDate}.`);
      setDeleteTarget(null);
      await loadProgress();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete entry.');
    } finally {
      setDeleting(false);
    }
  };

  const latestBmiClass = latestRecord ? classifyBmi(latestRecord.bmi) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Fitness Progress & Biometrics
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Track body weight, automated BMI classification, body fat percentage, and girth measurements.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {canSelectAnyMember && members.length > 0 && (
            <select
              aria-label="Select member for progress tracking"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(Number(e.target.value))}
              className="px-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Log Measurement</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-zinc-400 hover:text-white"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && <ErrorBanner message={error} onRetry={loadProgress} />}

      {/* Date Range Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-[#23252C] bg-[#121316] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 mr-1">
            <Calendar className="h-3.5 w-3.5 text-[#B8FF2C]" />
            <span>Range</span>
          </span>
          {(
            [
              { id: '30d', label: '30D' },
              { id: '90d', label: '90D' },
              { id: '6m', label: '6M' },
              { id: 'all', label: 'All Time' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => applyDatePreset(opt.id)}
              className={`px-2.5 py-1 rounded-md font-mono text-xs transition-colors ${
                dateRangePreset === opt.id
                  ? 'bg-[#B8FF2C] font-bold text-[#09090B]'
                  : 'bg-[#191B20] text-zinc-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setDateRangePreset('custom');
                setStartDate(e.target.value);
              }}
              className="rounded-lg border border-[#23252C] bg-[#0B0C0E] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#B8FF2C] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setDateRangePreset('custom');
                setEndDate(e.target.value);
              }}
              className="rounded-lg border border-[#23252C] bg-[#0B0C0E] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#B8FF2C] focus:outline-none"
            />
          </label>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Current Weight</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono tabular-nums text-2xl font-bold text-white">
              {latestRecord ? `${latestRecord.weightKg} kg` : '—'}
            </p>
            {weightDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-mono tabular-nums ${
                  weightDelta <= 0 ? 'text-[#B8FF2C]' : 'text-amber-400'
                }`}
              >
                {weightDelta <= 0 ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5" />
                )}
                {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {latestRecord ? `Logged ${latestRecord.recordedDate}` : 'No entries recorded'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Body Mass Index</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono tabular-nums text-2xl font-bold text-white">
              {latestRecord ? latestRecord.bmi.toFixed(1) : '—'}
            </p>
            {latestBmiClass && (
              <span className={`text-xs font-medium ${latestBmiClass.colorClass}`}>
                {latestBmiClass.label}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {latestRecord ? `Height: ${latestRecord.heightCm} cm` : 'Auto-calculated'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Body Fat %</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#B8FF2C]">
            {latestRecord?.bodyFatPct != null ? `${latestRecord.bodyFatPct}%` : '—'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Caliper / BIA scan</p>
        </div>

        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">
            Chest / Waist / Arms
          </p>
          <p className="mt-2 font-mono tabular-nums text-lg font-bold text-white">
            {latestRecord
              ? `${latestRecord.chestCm ?? '—'} / ${latestRecord.waistCm ?? '—'} / ${latestRecord.armsCm ?? '—'}`
              : '—'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Measurements in cm</p>
        </div>
      </div>

      {/* Charts */}
      {chartData.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-white">Weight Trajectory (kg)</h2>
              <p className="text-xs text-zinc-500">Chronological weight logs</p>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#B8FF2C" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#B8FF2C" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2028" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717A" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#71717A"
                    fontSize={11}
                    tickLine={false}
                    domain={['dataMin - 2', 'dataMax + 2']}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0D0E11',
                      border: '1px solid #262830',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(value) => [`${Number(value ?? 0).toFixed(1)} kg`, 'Weight']}
                  />
                  <Area
                    type="monotone"
                    dataKey="weightKg"
                    stroke="#B8FF2C"
                    strokeWidth={2}
                    fill="url(#weightFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-white">BMI & Waist Progression</h2>
              <p className="text-xs text-zinc-500">Body mass index trend over time</p>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2028" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717A" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#71717A"
                    fontSize={11}
                    tickLine={false}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0D0E11',
                      border: '1px solid #262830',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(value, name) => [
                      Number(value ?? 0).toFixed(1),
                      name === 'bmi' ? 'BMI' : 'Body Fat %',
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="bmi"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#38BDF8' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="bodyFatPct"
                    stroke="#B8FF2C"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#B8FF2C' }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : !loading ? (
        <div className="rounded-xl bg-[#121316] border border-[#23252C]">
          <EmptyState
            icon={Scale}
            title="No Measurements In Selected Range"
            description="Log a weigh-in or expand the date range filter to view weight and BMI trend charts."
          />
        </div>
      ) : null}

      {/* History List (Mobile Cards + Desktop Table) */}
      {filteredRecords.length > 0 && (
        <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#23252C] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Measurement History</h2>
            <span className="text-xs font-mono text-zinc-500">{filteredRecords.length} entries</span>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-[#1C1E25] md:hidden">
            {filteredRecords.map((r) => {
              const cls = classifyBmi(r.bmi);
              return (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-zinc-300">{r.recordedDate}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="p-1.5 rounded text-zinc-500 hover:text-rose-400"
                      aria-label={`Delete entry from ${r.recordedDate}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                    <div>
                      <p className="text-[10px] text-zinc-500">Weight</p>
                      <p className="text-white font-semibold">{r.weightKg} kg</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">BMI</p>
                      <p className="text-white">
                        {r.bmi.toFixed(1)} <span className={cls.colorClass}>({cls.label})</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-zinc-500">Body Fat</p>
                      <p className="text-[#B8FF2C]">
                        {r.bodyFatPct != null ? `${r.bodyFatPct}%` : '—'}
                      </p>
                    </div>
                  </div>
                  {r.notes && <p className="text-xs text-zinc-400">{r.notes}</p>}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23252C] text-[11px] uppercase tracking-wider text-zinc-500 bg-[#0E0F12]">
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-3 font-medium">Weight</th>
                  <th className="py-3 px-3 font-medium">BMI</th>
                  <th className="py-3 px-3 font-medium">Body Fat</th>
                  <th className="py-3 px-3 font-medium">Chest</th>
                  <th className="py-3 px-3 font-medium">Waist</th>
                  <th className="py-3 px-3 font-medium">Arms</th>
                  <th className="py-3 px-3 font-medium">Thighs</th>
                  <th className="py-3 px-3 font-medium">Notes</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C1E25] text-xs">
                {filteredRecords.map((r) => {
                  const cls = classifyBmi(r.bmi);
                  return (
                    <tr key={r.id} className="hover:bg-[#16181D]">
                      <td className="py-3 px-4 font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        {r.recordedDate}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums font-medium text-white">
                        {r.weightKg} kg
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        <span className="text-white">{r.bmi.toFixed(1)}</span>{' '}
                        <span className={`text-[11px] ${cls.colorClass}`}>({cls.label})</span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-300">
                        {r.bodyFatPct != null ? `${r.bodyFatPct}%` : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-400">
                        {r.chestCm != null ? `${r.chestCm} cm` : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-400">
                        {r.waistCm != null ? `${r.waistCm} cm` : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-400">
                        {r.armsCm != null ? `${r.armsCm} cm` : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-400">
                        {r.thighsCm != null ? `${r.thighsCm} cm` : '—'}
                      </td>
                      <td className="py-3 px-3 text-zinc-400 max-w-[200px] truncate">
                        {r.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="p-1.5 rounded text-zinc-500 hover:text-rose-400"
                          aria-label={`Delete entry from ${r.recordedDate}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Log Measurement Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121316] border border-[#262830] p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-[#23252C]">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                  Log Body Measurement
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  BMI is automatically computed from weight and height.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-zinc-400 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMeasurement} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {canSelectAnyMember && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Athlete
                    </label>
                    <select
                      required
                      value={formState.memberId}
                      onChange={(e) =>
                        setFormState({ ...formState, memberId: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} ({m.memberCode})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={formState.recordedDate}
                    onChange={(e) => setFormState({ ...formState, recordedDate: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Body Fat % (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={3}
                    max={65}
                    value={formState.bodyFatPct}
                    onChange={(e) => setFormState({ ...formState, bodyFatPct: e.target.value })}
                    placeholder="e.g., 16.5"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={20}
                    max={350}
                    required
                    value={formState.weightKg}
                    onChange={(e) =>
                      setFormState({ ...formState, weightKg: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Height (cm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={90}
                    max={250}
                    required
                    value={formState.heightCm}
                    onChange={(e) =>
                      setFormState({ ...formState, heightCm: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              {/* Live BMI Preview */}
              {liveBmiPreview && (
                <div className="px-4 py-3 rounded-lg bg-[#0D0E11] border border-[#23252C] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Activity className="h-4 w-4 text-[#B8FF2C]" />
                    <span>Calculated BMI Preview</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <span className="text-base font-bold text-white">
                      {liveBmiPreview.bmi.toFixed(1)}
                    </span>
                    <span className={`text-xs font-sans font-medium ${liveBmiPreview.colorClass}`}>
                      {liveBmiPreview.label}
                    </span>
                  </div>
                </div>
              )}

              {/* Girth Measurements */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Chest (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={formState.chestCm}
                    onChange={(e) => setFormState({ ...formState, chestCm: e.target.value })}
                    placeholder="102"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Waist (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={formState.waistCm}
                    onChange={(e) => setFormState({ ...formState, waistCm: e.target.value })}
                    placeholder="81"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Arms (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={formState.armsCm}
                    onChange={(e) => setFormState({ ...formState, armsCm: e.target.value })}
                    placeholder="38"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Thighs (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={formState.thighsCm}
                    onChange={(e) => setFormState({ ...formState, thighsCm: e.target.value })}
                    placeholder="59"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Progress Notes
                </label>
                <input
                  type="text"
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  placeholder="Energy levels, PRs, recovery notes..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#18191E] text-xs font-medium text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Measurement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Body Measurement"
        description="Are you sure you want to delete this biometric check-in? Your progress charts will update immediately."
        itemLabel={
          deleteTarget
            ? `${deleteTarget.recordedDate} · ${deleteTarget.weightKg} kg (BMI ${deleteTarget.bmi.toFixed(1)})`
            : undefined
        }
        confirmLabel="Delete Entry"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
