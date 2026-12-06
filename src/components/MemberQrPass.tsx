import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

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
  const qrPayload = `IRONCORE:MEMBER:${memberCode}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: compact ? 180 : 240,
      margin: 2,
      color: {
        dark: '#09090B',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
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
  }, [qrPayload, compact]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `ironcore-qr-${memberCode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="p-4 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col sm:flex-row items-center gap-5">
      <div className="p-2.5 rounded-lg bg-white shrink-0">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Attendance QR code for ${fullName}`}
            className={compact ? 'h-28 w-28' : 'h-36 w-36'}
          />
        ) : (
          <div className={`${compact ? 'h-28 w-28' : 'h-36 w-36'} bg-zinc-200 animate-pulse`} />
        )}
      </div>

      <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
        <div>
          <p className="text-xs font-mono text-[#B8FF2C]">{qrPayload}</p>
          <p className="text-base font-semibold text-white truncate mt-0.5">{fullName}</p>
          <p className="text-xs text-zinc-400">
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
        <button
          type="button"
          onClick={handleDownload}
          disabled={!dataUrl}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-[#B8FF2C]" />
          <span>Download QR Pass</span>
        </button>
      </div>
    </div>
  );
}
