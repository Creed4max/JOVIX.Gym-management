import {AlertCircle, RefreshCw, type LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorBanner({message, onRetry, className = ''}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex flex-col gap-3 rounded-xl border border-[#FF4D4F]/35 bg-[#FF4D4F]/10 px-4 py-3.5 text-sm text-[#FF9B9C] sm:flex-row sm:items-center sm:justify-between ${className}`}>
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D4F]" />
        <span className="leading-snug">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#FF4D4F]/40 bg-[#191B20] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#FF4D4F] hover:bg-[#FF4D4F]/20">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'px-4 py-8' : 'px-6 py-14'
      }`}>
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#23252C] bg-[#14161B] text-[#6E737D]">
        <Icon className="h-5 w-5" />
      </div>
      <h4 className="mt-3.5 font-display text-lg font-bold uppercase tracking-wide text-white">
        {title}
      </h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#8E94A0]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
}

export function TableSkeleton({rows = 5, cols = 5}: TableSkeletonProps) {
  return (
    <div className="divide-y divide-[#1D1F25]" aria-busy="true" aria-label="Loading records">
      {Array.from({length: rows}).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 px-5 py-4">
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-lg bg-[#1D1F26]" />
          <div className="grid flex-1 gap-3" style={{gridTemplateColumns: `repeat(${Math.max(1, cols - 1)}, minmax(0, 1fr))`}}>
            {Array.from({length: Math.max(1, cols - 1)}).map((__, cIdx) => (
              <div key={cIdx} className="space-y-1.5">
                <div className="h-3 w-3/4 animate-pulse rounded bg-[#1D1F26]" />
                {cIdx === 0 && <div className="h-2.5 w-1/2 animate-pulse rounded bg-[#171920]" />}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface CardGridSkeletonProps {
  count?: number;
  columnsClassName?: string;
  heightClassName?: string;
}

export function CardGridSkeleton({
  count = 4,
  columnsClassName = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  heightClassName = 'h-32',
}: CardGridSkeletonProps) {
  return (
    <div className={`grid gap-4 ${columnsClassName}`} aria-busy="true" aria-label="Loading cards">
      {Array.from({length: count}).map((_, idx) => (
        <div
          key={idx}
          className={`${heightClassName} animate-pulse rounded-xl border border-[#23252C] bg-[#121316] p-5`}>
          <div className="h-3 w-24 rounded bg-[#1D1F26]" />
          <div className="mt-4 h-7 w-28 rounded bg-[#232630]" />
          <div className="mt-3 h-2.5 w-36 rounded bg-[#181A20]" />
        </div>
      ))}
    </div>
  );
}
