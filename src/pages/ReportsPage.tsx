import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type { ReportResponse, ReportType } from '../types/gym';

const REPORT_TABS: Array<{ id: ReportType; label: string; description: string }> = [
  {
    id: 'members',
    label: 'Member Directory',
    description: 'Complete member roster with contact details, plan tiers, and expiry dates.',
  },
  {
    id: 'attendance',
    label: 'Attendance History',
    description: 'Daily check-in and check-out logs with calculated workout durations.',
  },
  {
    id: 'revenue',
    label: 'Revenue Ledger',
    description: 'Itemized payment history across Card, Cash, UPI, and Bank Transfers.',
  },
  {
    id: 'expiry',
    label: 'Membership Expiry',
    description: 'Expired accounts and active plans expiring within the next 30 days.',
  },
];

function formatColumnHeader(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

export function ReportsPage() {
  const [activeType, setActiveType] = useState<ReportType>('members');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (type: ReportType) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getReport(type);
      setReport(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(activeType);
  }, [activeType, loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await api.downloadReportCsv(activeType);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const activeMeta = REPORT_TABS.find((t) => t.id === activeType)!;
  const columns = report && report.rows.length > 0 ? Object.keys(report.rows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Operational Reports
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Audit live database datasets and export formatted CSV spreadsheets for presentation or accounting.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting || loading || !report || report.count === 0}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <Download className="h-4 w-4 stroke-[2.2]" />
          <span>{exporting ? 'Preparing CSV...' : 'Download CSV'}</span>
        </button>
      </div>

      {/* Report Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {REPORT_TABS.map((tab) => {
          const selected = tab.id === activeType;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveType(tab.id)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                selected
                  ? 'bg-[#171A13] border-[#B8FF2C]/50 text-white'
                  : 'bg-[#121316] border-[#23252C] text-zinc-400 hover:text-zinc-200 hover:border-[#323640]'
              }`}
            >
              <p className={`text-sm font-semibold ${selected ? 'text-[#B8FF2C]' : 'text-zinc-200'}`}>
                {tab.label}
              </p>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{tab.description}</p>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Report Data Preview Table */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">{activeMeta.label}</h2>
            <p className="text-xs font-mono text-zinc-500 mt-0.5 tabular-nums">
              {loading ? 'Loading records...' : `${report?.count ?? 0} rows ready for CSV export`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadReport(activeType)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] border border-[#262830] text-xs font-medium text-zinc-300 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#23252C] text-xs font-medium text-zinc-500">
                {columns.map((col) => (
                  <th key={col} className="py-3 px-4 whitespace-nowrap">
                    {formatColumnHeader(col)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2027] text-xs">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={Math.max(columns.length, 5)} className="py-4 px-5">
                      <div className="h-7 rounded bg-[#18191E] animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !report || report.rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(columns.length, 5)} className="py-12 text-center text-zinc-500 text-sm">
                    No rows available for this report right now.
                  </td>
                </tr>
              ) : (
                report.rows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-[#17181E] transition-colors">
                    {columns.map((col) => {
                      const val = row[col];
                      const isNumericLike =
                        typeof val === 'number' ||
                        col.toLowerCase().includes('date') ||
                        col.toLowerCase().includes('amount') ||
                        col.toLowerCase().includes('code') ||
                        col.toLowerCase().includes('invoice');
                      return (
                        <td
                          key={col}
                          className={`py-3 px-4 whitespace-nowrap ${
                            isNumericLike ? 'font-mono tabular-nums text-zinc-300' : 'text-zinc-200'
                          }`}
                        >
                          {val === null || val === undefined || val === '' ? '—' : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
