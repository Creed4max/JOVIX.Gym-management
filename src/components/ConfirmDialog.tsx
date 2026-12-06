import {useEffect} from 'react';
import {AlertTriangle, Loader2, X} from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  itemLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning';
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  itemLabel,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  const isDanger = variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onCancel();
        }
      }}>
      <div className="w-full max-w-md rounded-xl border border-[#23252C] bg-[#121316] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                isDanger
                  ? 'border-[#FF4D4F]/30 bg-[#FF4D4F]/10 text-[#FF4D4F]'
                  : 'border-[#F5A623]/30 bg-[#F5A623]/10 text-[#F5A623]'
              }`}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="confirm-dialog-title"
                className="font-display text-xl font-bold uppercase tracking-wide text-white">
                {title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#9A9FA8]">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1.5 text-[#6E737D] transition hover:bg-[#191B20] hover:text-white disabled:opacity-40">
            <X className="h-4 w-4" />
          </button>
        </div>

        {itemLabel && (
          <div className="mt-4 rounded-lg border border-[#23252C] bg-[#0B0C0E] px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6E737D]">
              Selected Record
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-white">{itemLabel}</p>
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="rounded-lg border border-[#23252C] bg-[#191B20] px-4 py-2.5 text-xs font-semibold text-[#C8CCD4] transition hover:border-[#343844] hover:text-white disabled:opacity-50">
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition disabled:opacity-60 ${
              isDanger
                ? 'bg-[#FF4D4F] text-white hover:bg-[#ff6668]'
                : 'bg-[#F5A623] text-[#09090B] hover:bg-[#f7b547]'
            }`}>
            {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
