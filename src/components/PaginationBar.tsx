import {ChevronLeft, ChevronRight} from 'lucide-react';

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  itemLabel?: string;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

export function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  itemLabel = 'records',
  pageSizeOptions = [10, 20, 50],
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  // Build compact page button list (up to 5 visible numbers)
  const pages: number[] = [];
  const half = 2;
  let from = Math.max(1, page - half);
  let to = Math.min(safeTotalPages, from + 4);
  if (to - from < 4) {
    from = Math.max(1, to - 4);
  }
  for (let p = from; p <= to; p++) {
    pages.push(p);
  }

  return (
    <div className="flex flex-col gap-3 border-t border-[#23252C] bg-[#0F1013] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#9A9FA8]">
        <span className="font-mono tabular-nums">
          {total === 0
            ? `0 ${itemLabel}`
            : `Showing ${start}–${end} of ${total.toLocaleString('en-IN')} ${itemLabel}`}
        </span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6E737D]">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-md border border-[#23252C] bg-[#14161B] px-2 py-1 font-mono text-xs text-white focus:border-[#B8FF2C] focus:outline-none">
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center justify-between gap-1.5 sm:justify-end">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#23252C] bg-[#14161B] px-2.5 py-1.5 text-xs font-medium text-[#C8CCD4] transition hover:border-[#343844] hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        <div className="flex items-center gap-1">
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={p === page ? 'page' : undefined}
              className={`min-w-[30px] rounded-lg px-2 py-1.5 font-mono text-xs tabular-nums transition ${
                p === page
                  ? 'bg-[#B8FF2C] font-bold text-[#09090B]'
                  : 'border border-[#23252C] bg-[#14161B] text-[#9A9FA8] hover:border-[#343844] hover:text-white'
              }`}>
              {p}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#23252C] bg-[#14161B] px-2.5 py-1.5 text-xs font-medium text-[#C8CCD4] transition hover:border-[#343844] hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
