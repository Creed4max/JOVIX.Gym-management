import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  History,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { MemberAvatar } from '../components/MemberAvatar';
import { CardGridSkeleton, EmptyState, ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import {
  formatCurrency,
  type ActivityLogItem,
  type DashboardSummary,
  type NavSection,
} from '../types/gym';

interface DashboardPageProps {
  currency: string;
  onNavigate: (section: NavSection) => void;
  onInspectMember: (memberId: number) => void;
  refreshTick: number;
}

type DatePreset = '7d' | '30d' | '90d' | '6m' | '1y' | 'custom';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetDates(preset: Exclude<DatePreset, 'custom'>): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date();
  if (preset === '7d') start.setDate(end.getDate() - 6);
  else if (preset === '30d') start.setDate(end.getDate() - 29);
  else if (preset === '90d') start.setDate(end.getDate() - 89);
  else if (preset === '6m') start.setMonth(end.getMonth() - 5, 1);
  else if (preset === '1y') start.setMonth(end.getMonth() - 11, 1);
  return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
}

function formatCompactAxis(value: number, currency: string): string {
  const symbol = currency === 'INR' ? '₹' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  if (currency === 'INR') {
    if (value >= 100000) return `${symbol}${(value / 100000).toFixed(1)}L`;
    if (value >= 1000) return `${symbol}${(value / 1000).toFixed(0)}k`;
    return `${symbol}${value}`;
  }
  if (value >= 1000) return `${symbol}${(value / 1000).toFixed(0)}k`;
  return `${symbol}${value}`;
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function actionColorClass(action: ActivityLogItem['action']): string {
  switch (action) {
    case 'CREATE':
    case 'CHECK_IN':
      return 'text-[#B8FF2C]';
    case 'DELETE':
      return 'text-rose-400';
    case 'RENEW':
    case 'ASSIGN':
      return 'text-emerald-400';
    case 'REMIND':
      return 'text-amber-400';
    default:
      return 'text-sky-400';
  }
}

export function DashboardPage({
  currency,
  onNavigate,
  onInspectMember,
  refreshTick,
}: DashboardPageProps) {
  const initialRange = getPresetDates('6m');
  const [preset, setPreset] = useState<DatePreset>('6m');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);

  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summary = await api.getDashboard({ startDate, endDate });
      setData(summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshTick]);

  const handlePresetClick = (next: Exclude<DatePreset, 'custom'>) => {
    const range = getPresetDates(next);
    setPreset(next);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-72 animate-pulse rounded-xl bg-[#121316]" />
        <CardGridSkeleton count={5} columnsClassName="grid-cols-1 sm:grid-cols-2 xl:grid-cols-5" heightClassName="h-28" />
        <CardGridSkeleton count={3} columnsClassName="grid-cols-1 sm:grid-cols-3" heightClassName="h-24" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-80 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
          <div className="lg:col-span-4 h-80 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-white">
          Operations Overview
        </h1>
        <ErrorBanner message={error} onRetry={loadDashboard} />
      </div>
    );
  }

  if (!data) return null;

  const {
    kpis,
    dateRange,
    revenueChart,
    planAnalytics,
    attendanceTrend,
    recentRegistrations,
    recentActivity,
  } = data;

  const hasRevenueInPeriod = revenueChart.some((pt) => pt.revenue > 0);
  const hasAttendanceInPeriod = attendanceTrend.some((pt) => pt.checkIns > 0);

  const kpiCards = [
    {
      label: 'Total Members',
      value: kpis.totalMembers.toLocaleString('en-IN'),
      detail: `${kpis.activeMembers} active · ${kpis.expiredMembers} expired`,
      accent: false,
      alert: false,
      target: 'members' as NavSection,
    },
    {
      label: 'Active Memberships',
      value: kpis.activeMembers.toLocaleString('en-IN'),
      detail:
        kpis.expiringSoonCount > 0
          ? `${kpis.expiringSoonCount} renewing within 30d`
          : 'All renewals up to date',
      accent: false,
      alert: false,
      target: 'memberships' as NavSection,
    },
    {
      label: 'Expired Plans',
      value: kpis.expiredMembers.toLocaleString('en-IN'),
      detail: kpis.expiredMembers > 0 ? 'Follow-up recommended' : 'Zero overdue accounts',
      accent: false,
      alert: kpis.expiredMembers > 0,
      target: 'memberships' as NavSection,
    },
    {
      label: "Today's Attendance",
      value: kpis.todayAttendance.toLocaleString('en-IN'),
      detail: `${kpis.currentlyCheckedIn} on floor · ${kpis.avgSessionDuration}m avg`,
      accent: false,
      alert: false,
      target: 'attendance' as NavSection,
    },
    {
      label: 'Monthly Revenue',
      value: formatCurrency(kpis.monthlyRevenue, currency),
      detail: `${formatCurrency(kpis.pendingRevenue, currency)} pending invoices`,
      accent: true,
      alert: false,
      target: 'payments' as NavSection,
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Page Heading + Date Range Controls */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Operations Overview
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Live database metrics across memberships, floor attendance, coaching staff, and revenue.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-300 hover:text-white hover:border-[#343742] transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>

        {/* Chart Date-Range Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-[#23252C] bg-[#121316] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 mr-1">
              <Calendar className="h-3.5 w-3.5 text-[#B8FF2C]" />
              <span>Chart Range</span>
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: '7d', label: '7D' },
                  { id: '30d', label: '30D' },
                  { id: '90d', label: '90D' },
                  { id: '6m', label: '6M' },
                  { id: '1y', label: '1Y' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePresetClick(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-mono text-xs transition-colors ${
                    preset === opt.id
                      ? 'bg-[#B8FF2C] font-bold text-[#09090B]'
                      : 'bg-[#191B20] text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-zinc-400">
              <span>From</span>
              <input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setPreset('custom');
                    setStartDate(e.target.value);
                  }
                }}
                className="rounded-lg border border-[#23252C] bg-[#0B0C0E] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#B8FF2C] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-zinc-400">
              <span>To</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setPreset('custom');
                    setEndDate(e.target.value);
                  }
                }}
                className="rounded-lg border border-[#23252C] bg-[#0B0C0E] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#B8FF2C] focus:outline-none"
              />
            </label>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      {/* 5-Column Primary Live KPI Strip */}
      <section aria-label="Key metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.target)}
            className="text-left p-5 rounded-xl bg-[#121316] border border-[#23252C] hover:border-[#343844] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C]"
          >
            <p className="text-xs font-medium text-zinc-400">{card.label}</p>
            <p
              className={`font-mono text-2xl sm:text-[26px] font-semibold tabular-nums mt-2.5 tracking-tight ${
                card.accent
                  ? 'text-[#B8FF2C]'
                  : card.alert
                    ? 'text-rose-400'
                    : 'text-white'
              }`}
            >
              {card.value}
            </p>
            <p className="text-xs text-zinc-500 mt-2 truncate">{card.detail}</p>
          </button>
        ))}
      </section>

      {/* Secondary Live Operations Strip */}
      <section aria-label="Period and facility metrics" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="flex items-center justify-between gap-4 rounded-xl border border-[#23252C] bg-[#121316] px-5 py-4 text-left transition-colors hover:border-[#343844]"
        >
          <div className="min-w-0">
            <p className="text-xs text-zinc-400">Selected Period Revenue</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
              {formatCurrency(kpis.periodRevenue, currency)}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">
              {dateRange.startDate} → {dateRange.endDate}
            </p>
          </div>
          <TrendingUp className="h-5 w-5 shrink-0 text-[#B8FF2C]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('trainers')}
          className="flex items-center justify-between gap-4 rounded-xl border border-[#23252C] bg-[#121316] px-5 py-4 text-left transition-colors hover:border-[#343844]"
        >
          <div className="min-w-0">
            <p className="text-xs text-zinc-400">Coaching Roster</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
              {kpis.activeTrainers} / {kpis.totalTrainers}
            </p>
            <p className="mt-0.5 truncate text-xs text-zinc-500">Active certified trainers</p>
          </div>
          <UserCheck className="h-5 w-5 shrink-0 text-sky-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="flex items-center justify-between gap-4 rounded-xl border border-[#23252C] bg-[#121316] px-5 py-4 text-left transition-colors hover:border-[#343844]"
        >
          <div className="min-w-0">
            <p className="text-xs text-zinc-400">Unread Expiry Alerts</p>
            <p
              className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                kpis.unreadNotifications > 0 ? 'text-amber-400' : 'text-white'
              }`}
            >
              {kpis.unreadNotifications}
            </p>
            <p className="mt-0.5 truncate text-xs text-zinc-500">
              {kpis.unreadNotifications > 0 ? 'Action needed on renewals' : 'All alerts reviewed'}
            </p>
          </div>
          <Bell className="h-5 w-5 shrink-0 text-amber-400" />
        </button>
      </section>

      {/* Primary Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Revenue Area Chart */}
        <div className="lg:col-span-8 p-5 sm:p-6 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-white">
                Revenue Trajectory ({dateRange.granularity === 'day' ? 'Daily' : 'Monthly'})
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Paid invoices from <span className="font-mono text-zinc-400">{dateRange.startDate}</span> to{' '}
                <span className="font-mono text-zinc-400">{dateRange.endDate}</span> · All-time collected{' '}
                <span className="font-mono text-zinc-300 tabular-nums">
                  {formatCurrency(kpis.totalRevenue, currency)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B8FF2C] hover:underline whitespace-nowrap"
            >
              <span>View Ledger</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!hasRevenueInPeriod ? (
            <div className="flex-1 flex items-center justify-center min-h-[260px]">
              <EmptyState
                compact
                icon={BarChart3}
                title="No Paid Invoices In Range"
                description="Try expanding the date range preset or record a payment to populate the revenue chart."
              />
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChart} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ironRevenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#B8FF2C" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#B8FF2C" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#23252C" vertical={false} />
                  <XAxis
                    dataKey="month"
                    stroke="#71717A"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={18}
                  />
                  <YAxis
                    stroke="#71717A"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tickFormatter={(v) => formatCompactAxis(Number(v), currency)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18191E',
                      border: '1px solid #2A2D37',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F4F4F5',
                    }}
                    formatter={(value) => [formatCurrency(Number(value ?? 0), currency), 'Revenue']}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#B8FF2C"
                    strokeWidth={2.2}
                    fill="url(#ironRevenueFill)"
                    activeDot={{ r: 5, fill: '#B8FF2C', stroke: '#09090B', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Membership Plan Distribution + Period Check-In Trend */}
        <div className="lg:col-span-4 p-5 sm:p-6 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col justify-between">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-white">Membership Breakdown</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Live roster and revenue per plan tier</p>
          </div>

          <div className="space-y-4 flex-1">
            {planAnalytics.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">No plans configured yet.</p>
            ) : (
              planAnalytics.map((plan) => {
                const pct =
                  kpis.totalMembers > 0 ? Math.round((plan.members / kpis.totalMembers) * 100) : 0;
                return (
                  <div key={plan.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-200 truncate">{plan.name}</span>
                      <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                        {plan.members} · {formatCurrency(plan.revenue, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#1C1E24] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#B8FF2C] transition-all duration-300"
                        style={{ width: `${Math.max(pct, plan.members > 0 ? 8 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Check-In Volume Bar Chart (Filtered by Date Range) */}
          <div className="mt-6 pt-5 border-t border-[#23252C]">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <p className="text-xs font-medium text-zinc-300">Check-In Volume</p>
                <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  {kpis.periodCheckIns.toLocaleString('en-IN')} check-ins in range
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs text-[#B8FF2C] hover:underline whitespace-nowrap"
              >
                Attendance
              </button>
            </div>
            {!hasAttendanceInPeriod ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                No check-ins recorded in the selected range.
              </p>
            ) : (
              <div className="h-28 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendanceTrend} margin={{ top: 4, right: 0, left: -24, bottom: 0 }}>
                    <XAxis
                      dataKey="label"
                      stroke="#71717A"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={14}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#71717A"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#1C1E24' }}
                      contentStyle={{
                        backgroundColor: '#18191E',
                        border: '1px solid #2A2D37',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="checkIns" name="Check-ins" fill="#B8FF2C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Split: Recent Member Registrations + Recent Activity Log */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Recent Member Registrations */}
        <div className="xl:col-span-7 rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden flex flex-col">
          <div className="px-5 sm:px-6 py-4 border-b border-[#23252C] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Recent Registrations</h2>
              <p className="text-xs text-zinc-500 mt-0.5">Latest athletes enrolled in the facility</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B8FF2C] hover:underline whitespace-nowrap"
            >
              <span>All Members</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentRegistrations.length === 0 ? (
            <EmptyState
              compact
              icon={Users}
              title="No Members Yet"
              description="Enroll your first gym member to see live registrations and membership expiries here."
            />
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="divide-y divide-[#1E2027] md:hidden">
                {recentRegistrations.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => onInspectMember(member.id)}
                    className="w-full p-4 text-left flex items-center justify-between gap-3 hover:bg-[#17181E] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{member.fullName}</p>
                        <p className="text-xs text-zinc-500 font-mono truncate">
                          {member.planName || 'Unassigned'} · Exp {member.planExpiryDate}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-medium ${
                        member.status === 'Active'
                          ? 'text-emerald-400'
                          : member.status === 'Expired'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {member.status}
                    </span>
                  </button>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#23252C] text-xs font-medium text-zinc-500">
                      <th className="py-3 px-6">Member</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4">Expires</th>
                      <th className="py-3 px-6 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2027] text-sm">
                    {recentRegistrations.map((member) => (
                      <tr
                        key={member.id}
                        onClick={() => onInspectMember(member.id)}
                        className="hover:bg-[#17181E] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="sm" />
                            <div className="min-w-0">
                              <p className="font-medium text-zinc-100 truncate">{member.fullName}</p>
                              <p className="text-xs text-zinc-500 font-mono truncate">
                                {member.memberCode} · {member.joiningDate}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-300">
                          {member.planName || 'Unassigned'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-400 tabular-nums">
                          {member.planExpiryDate}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <span
                            className={`text-xs font-medium ${
                              member.status === 'Active'
                                ? 'text-emerald-400'
                                : member.status === 'Expired'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {member.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Live Audit Activity Feed */}
        <div className="xl:col-span-5 rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden flex flex-col">
          <div className="px-5 sm:px-6 py-4 border-b border-[#23252C] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Recent Activity Log</h2>
              <p className="text-xs text-zinc-500 mt-0.5">Who modified important gym records</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('activity-log')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B8FF2C] hover:underline whitespace-nowrap"
            >
              <span>Full Log</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <EmptyState
              compact
              icon={History}
              title="No Recorded Changes"
              description="Creates, edits, payments, renewals, and deletions will appear here automatically."
            />
          ) : (
            <div className="divide-y divide-[#1E2027] flex-1">
              {recentActivity.map((log) => (
                <div key={log.id} className="px-5 py-3.5 hover:bg-[#16181D] transition-colors">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`font-mono font-semibold text-[11px] ${actionColorClass(log.action)}`}>
                        {log.action}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="font-medium text-zinc-200 truncate">{log.entityType}</span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">
                      {formatRelativeTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-300 leading-relaxed line-clamp-2">
                    {log.summary}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 truncate">
                    By <span className="text-zinc-300">{log.actorName}</span> ({log.actorRole})
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
