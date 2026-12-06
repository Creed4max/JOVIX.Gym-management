import { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, Search, Shield } from 'lucide-react';
import { PaginationBar } from '../components/PaginationBar';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/StateFeedback';
import { api } from '../services/api';
import type { ActivityLogItem } from '../types/gym';

const ENTITY_FILTERS = [
  'All',
  'Member',
  'Payment',
  'Plan',
  'Trainer',
  'Attendance',
  'Workout',
  'Diet',
  'Notification',
  'User',
  'Settings',
] as const;

const ACTION_FILTERS = [
  'All',
  'CREATE',
  'UPDATE',
  'DELETE',
  'RENEW',
  'CHECK_IN',
  'CHECK_OUT',
  'ASSIGN',
  'REMIND',
] as const;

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

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ActivityLogPage() {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState<string>('All');
  const [actionFilter, setActionFilter] = useState<string>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getActivityLogs({
        search: search.trim() || undefined,
        entityType: entityType !== 'All' ? entityType : undefined,
        action: actionFilter !== 'All' ? actionFilter : undefined,
        page,
        pageSize,
      });
      setLogs(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load activity log.');
    } finally {
      setLoading(false);
    }
  }, [search, entityType, actionFilter, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Activity & Audit Log
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Chronological record of who created, edited, renewed, or deleted critical gym records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-300 hover:text-white hover:border-[#343742] transition-colors whitespace-nowrap disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Log</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadLogs} />}

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor name, email, record label, or summary..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#121316] border border-[#23252C] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by entity type"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
          >
            {ENTITY_FILTERS.map((ent) => (
              <option key={ent} value={ent}>
                {ent === 'All' ? 'All Records' : ent}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
          >
            {ACTION_FILTERS.map((act) => (
              <option key={act} value={act}>
                {act === 'All' ? 'All Actions' : act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Container */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={History}
            title="No Audit Events Found"
            description="No activity records match your active search or filters. Changes to members, plans, payments, trainers, and settings are logged automatically."
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-[#1E2027] md:hidden">
              {logs.map((log) => (
                <div key={log.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`font-mono font-semibold ${actionColorClass(log.action)}`}>
                        {log.action}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-200 font-medium truncate">{log.entityType}</span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-white">{log.entityLabel}</p>
                  <p className="text-xs text-zinc-400 leading-relaxed">{log.summary}</p>
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 pt-1">
                    <Shield className="h-3 w-3 text-zinc-600" />
                    <span className="text-zinc-300">{log.actorName}</span>
                    <span>({log.actorRole})</span>
                    <span className="truncate">· {log.actorEmail}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#23252C] text-xs font-medium text-zinc-500">
                    <th className="py-3.5 px-5">Timestamp</th>
                    <th className="py-3.5 px-4">Changed By</th>
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Record</th>
                    <th className="py-3.5 px-5">Change Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2027] text-sm">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#17181E] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs text-zinc-400 whitespace-nowrap tabular-nums">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-medium text-zinc-100">
                          {log.actorName}{' '}
                          <span className="font-mono uppercase text-[10px] text-zinc-500">
                            ({log.actorRole})
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate max-w-[200px]">
                          {log.actorEmail}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono text-xs font-semibold ${actionColorClass(log.action)}`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-medium text-zinc-200">{log.entityType}</p>
                        <p className="text-[11px] font-mono text-zinc-500 truncate max-w-[180px]">
                          {log.entityLabel}
                        </p>
                      </td>
                      <td className="py-3.5 px-5 text-xs text-zinc-300 leading-relaxed max-w-md">
                        {log.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          itemLabel="events"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}
