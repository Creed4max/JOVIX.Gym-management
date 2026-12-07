import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Maximize2, QrCode, X } from 'lucide-react';

interface MemberQrPassProps {
  memberCode: string;
  fullName: string;
  planName?: string | null;
  status: string;
  expiryDate: string;
  compact?: boolean;
}

export function MemberQrPass({
  memberCode,
  fullName,
  planName,
  status,
  expiryDate,
  compact = false,
}: MemberQrPassProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const qrPayload = `IRONCORE:MEMBER:${memberCode}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 360,
      margin: 2,
      color: {
        dark: '#09090B',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'H',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `ironcore-qr-${memberCode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(qrPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <>
      <div className="p-4 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col sm:flex-row items-center gap-5">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          title="Enlarge QR pass for reception scanner"
          className="group relative p-2.5 rounded-lg bg-white shrink-0 focus:outline-none focus:ring-2 focus:ring-[#B8FF2C]"
        >
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`Attendance QR code for ${fullName}`}
              className={compact ? 'h-28 w-28' : 'h-36 w-36'}
            />
          ) : (
            <div className={`${compact ? 'h-28 w-28' : 'h-36 w-36'} bg-zinc-200 animate-pulse`} />
          )}
          <span className="absolute bottom-1.5 right-1.5 p-1 rounded bg-black/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
            <Maximize2 className="h-3 w-3" />
          </span>
        </button>

        <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500 flex items-center justify-center sm:justify-start gap-1.5">
              <QrCode className="h-3.5 w-3.5 text-[#B8FF2C]" />
              <span>Touchless Reception Pass</span>
            </p>
            <p className="text-base font-semibold text-white truncate mt-0.5">{fullName}</p>
            <p className="text-xs font-mono text-[#B8FF2C] truncate">{qrPayload}</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              {planName || 'Membership'} ·{' '}
              <span
                className={
                  status === 'Active'
                    ? 'text-emerald-400'
                    : status === 'Expired'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }
              >
                {status}
              </span>{' '}
              · Exp <span className="font-mono tabular-nums">{expiryDate}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Scan Pass</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#B8FF2C]" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyPayload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#B8FF2C]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-zinc-400" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* High-Contrast Full-Size Reception Scan Pass Modal */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Reception QR Pass"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#121316] border border-[#2A2D37] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#23252C] flex items-center justify-between">
              <div>
                <p className="font-[family-name:var(--font-display)] text-xl font-bold tracking-wider text-[#B8FF2C]">
                  IRONCORE PASS
                </p>
                <p className="text-[11px] text-zinc-400">Show at reception scanner for check-in / check-out</p>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1E2028]"
                aria-label="Close pass"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center text-center space-y-4">
              <div className="p-4 rounded-xl bg-white shadow-inner">
                {dataUrl && (
                  <img
                    src={dataUrl}
                    alt={`Full-size QR pass for ${fullName}`}
                    className="h-60 w-60"
                  />
                )}
              </div>

              <div className="space-y-1">
                <p className="text-lg font-semibold text-white">{fullName}</p>
                <p className="text-xs font-mono text-[#B8FF2C]">{qrPayload}</p>
                <p className="text-xs text-zinc-400">
                  {planName || 'Membership'} ·{' '}
                  <span
                    className={
                      status === 'Active'
                        ? 'text-emerald-400 font-medium'
                        : status === 'Expired'
                          ? 'text-rose-400 font-medium'
                          : 'text-amber-400 font-medium'
                    }
                  >
                    {status}
                  </span>{' '}
                  · Exp <span className="font-mono">{expiryDate}</span>
                </p>
              </div>

              <div className="w-full flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download QR Pass</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
