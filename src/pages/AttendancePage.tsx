import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  CalendarCheck,
  Camera,
  CameraOff,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MemberAvatar } from '../components/MemberAvatar';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/StateFeedback';
import { api } from '../services/api';
import { formatTime, type AttendanceRecord, type Member, type QrScanResult } from '../types/gym';

interface AttendancePageProps {
  onDataMutated: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function AttendancePage({ onDataMutated }: AttendancePageProps) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedMemberId, setSelectedMemberId] = useState<number>(0);
  const [checkInNotes, setCheckInNotes] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  // QR Scanner state
  const [qrInput, setQrInput] = useState('');
  const [qrScanning, setQrScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastScanResult, setLastScanResult] = useState<QrScanResult | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameScanRef = useRef<number>(0);
  const scanCooldownRef = useRef<number>(0);

  const [dateFilter, setDateFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'active'>('all');
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [attRows, memberRows] = await Promise.all([
        api.getAttendance({
          date: dateFilter || undefined,
          search: search.trim() || undefined,
          onlyCheckedIn: modeFilter === 'active',
        }),
        api.getMembers(),
      ]);
      setRecords(attRows);
      setMembers(memberRows);
      setSelectedMemberId((prev) => (prev === 0 && memberRows[0] ? memberRows[0].id : prev));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance records.');
    } finally {
      setLoading(false);
    }
  }, [dateFilter, search, modeFilter]);

  useEffect(() => {
    const timer = setTimeout(fetchAttendance, 150);
    return () => clearTimeout(timer);
  }, [fetchAttendance]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleQrPayloadSubmit = useCallback(
    async (payload: string) => {
      const cleaned = payload.trim();
      if (!cleaned) return;
      setQrScanning(true);
      setError(null);
      try {
        const res = await api.qrScanAttendance(cleaned);
        setLastScanResult(res);
        setQrInput('');
        setNotice(
          res.action === 'check_in'
            ? `QR Check-In: ${res.member.fullName} (${res.member.memberCode}) entered the floor.`
            : `QR Check-Out: ${res.member.fullName} (${res.member.memberCode}) completed ${res.record.durationMinutes ?? 1} min.`
        );
        await fetchAttendance();
        onDataMutated();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'QR scan failed.');
      } finally {
        setQrScanning(false);
      }
    },
    [fetchAttendance, onDataMutated]
  );

  // Bind the acquired MediaStream once React has mounted <video> and run the throttled jsQR loop.
  useEffect(() => {
    if (!cameraActive || !streamRef.current) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video) return;

    let cancelled = false;
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;

    const startDecodeLoop = () => {
      const tick = (now: number) => {
        if (cancelled || !streamRef.current) return;
        const vid = videoRef.current;
        const canvas = canvasRef.current;

        if (
          vid &&
          canvas &&
          vid.readyState >= vid.HAVE_CURRENT_DATA &&
          vid.videoWidth > 0 &&
          vid.videoHeight > 0 &&
          now - lastFrameScanRef.current >= 120
        ) {
          lastFrameScanRef.current = now;
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
          const targetW = Math.max(1, Math.round(vid.videoWidth * scale));
          const targetH = Math.max(1, Math.round(vid.videoHeight * scale));

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, 0, 0, targetW, targetH);
            const imgData = ctx.getImageData(0, 0, targetW, targetH);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (decoded?.data && Date.now() - scanCooldownRef.current > 2500) {
              scanCooldownRef.current = Date.now();
              stopCamera();
              void handleQrPayloadSubmit(decoded.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    };

    const handleLoadedMetadata = () => {
      if (cancelled) return;
      video
        .play()
        .then(() => {
          if (!cancelled) startDecodeLoop();
        })
        .catch(() => {
          if (!cancelled) {
            setCameraError('Could not start live video playback. Tap Live Camera again or use Upload QR.');
          }
        });
    };

    if (video.readyState >= video.HAVE_METADATA) {
      handleLoadedMetadata();
    } else {
      video.addEventListener('loadedmetadata', handleLoadedMetadata, { once: true });
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, handleQrPayloadSubmit, stopCamera]);

  const startCameraScanner = async (facing: 'environment' | 'user' = cameraFacingMode) => {
    setError(null);
    setCameraError(null);

    if (!window.isSecureContext) {
      setCameraError('Live camera requires a secure HTTPS connection.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera access is not supported in this browser. Upload a QR pass image or enter a member QR code below.'
      );
      return;
    }

    // Release any existing tracks before opening a new stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setCameraStarting(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (constraintErr: unknown) {
        const name = constraintErr instanceof DOMException ? constraintErr.name : '';
        if (name === 'OverconstrainedError' || name === 'NotFoundError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw constraintErr;
        }
      }

      streamRef.current = stream;
      setCameraFacingMode(facing);
      setCameraActive(false);
      // Trigger fresh mount/effect even when switching cameras while active
      setTimeout(() => {
        if (streamRef.current === stream) {
          setCameraActive(true);
          setCameraStarting(false);
        }
      }, 0);
    } catch (err: unknown) {
      const domName = err instanceof DOMException ? err.name : '';
      let message =
        'Camera permission denied or unavailable. You can upload a member QR pass PNG or enter their code directly.';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        message =
          'Camera permission was blocked. Allow camera access in your browser address bar and try again, or use Upload QR.';
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        message = 'No camera device was detected on this machine. Use Upload QR or enter the member code below.';
      } else if (domName === 'NotReadableError' || domName === 'TrackStartError') {
        message =
          'Your camera is currently in use by another application or browser tab. Close it there and retry.';
      }
      setCameraError(message);
      stopCamera();
    }
  };

  const handleSwitchCamera = () => {
    const nextFacing = cameraFacingMode === 'environment' ? 'user' : 'environment';
    void startCameraScanner(nextFacing);
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (decoded?.data) {
          void handleQrPayloadSubmit(decoded.data);
        } else {
          setError('No valid QR code detected in the uploaded image.');
        }
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setError('Could not read uploaded image file.');
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberId) return;
    setCheckingIn(true);
    setError(null);
    try {
      await api.checkIn(selectedMemberId, checkInNotes.trim() || undefined);
      const member = members.find((m) => m.id === selectedMemberId);
      setNotice(
        `Checked in ${member?.fullName || 'member'} at ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}.`
      );
      setCheckInNotes('');
      await fetchAttendance();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async (record: AttendanceRecord) => {
    setError(null);
    try {
      const updated = await api.checkOut(record.id);
      setNotice(
        `Checked out ${record.memberName || 'member'} (${updated.durationMinutes ?? 1} min session).`
      );
      await fetchAttendance();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Check-out failed.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAttendance(deleteTarget.id);
      setNotice(`Deleted attendance entry for ${deleteTarget.memberName || 'member'}.`);
      setDeleteTarget(null);
      await fetchAttendance();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete attendance log.');
    } finally {
      setDeleting(false);
    }
  };

  const today = todayIso();
  const todayRecords = records.filter((r) => r.attendanceDate === today);
  const currentlyOnFloor = records.filter((r) => !r.checkOutTime).length;
  const completedSessions = records.filter((r) => r.checkOutTime !== null);
  const avgDuration =
    completedSessions.length > 0
      ? Math.round(
          completedSessions.reduce((sum, r) => sum + (r.durationMinutes || 0), 0) /
            completedSessions.length
        )
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Attendance & QR Floor Scanner
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Scan member QR passes for instant check-in/check-out or log sessions manually at the desk.
        </p>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-zinc-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={fetchAttendance} />}

      {/* Attendance KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Today&apos;s Check-Ins</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {todayRecords.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1 font-mono">{today}</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Currently on Floor</p>
          <p className="font-mono text-2xl font-semibold text-[#B8FF2C] tabular-nums mt-2">
            {currentlyOnFloor}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Active unchecked-out sessions</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Completed Sessions</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {completedSessions.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">In current filtered view</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Avg Session Duration</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {avgDuration} min
          </p>
          <p className="text-xs text-zinc-500 mt-1">Calculated at check-out</p>
        </div>
      </section>

      {/* QR Code Scanner + Manual Check-In Two-Column Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* QR Scanner Desk */}
        <div className="lg:col-span-6 p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#B8FF2C]" />
                <span>QR Attendance Scanner</span>
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Auto-toggles check-in or check-out when a member pass is scanned.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {cameraActive ? (
                <>
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    disabled={cameraStarting}
                    title="Switch front/back camera"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#B8FF2C]" />
                    <span>Flip</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs font-medium text-rose-300"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={() => void startCameraScanner()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 disabled:opacity-60 whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5 text-[#B8FF2C]" />
                  <span>{cameraStarting ? 'Starting...' : 'Live Camera'}</span>
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap">
                <Upload className="h-3.5 w-3.5 text-[#B8FF2C]" />
                <span>Upload QR</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {cameraError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-3">
              <span>{cameraError}</span>
              <button
                type="button"
                onClick={() => setCameraError(null)}
                className="text-rose-300/70 hover:text-white shrink-0"
                aria-label="Dismiss camera error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {cameraActive && (
            <div className="relative rounded-lg overflow-hidden border border-[#B8FF2C]/40 bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-60 object-cover bg-black"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="w-40 h-40 rounded-lg border-2 border-[#B8FF2C]/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
              <p className="relative z-10 text-xs text-center py-2 text-zinc-200 bg-black/80">
                Center a member&apos;s IRONCORE QR pass inside the frame...
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleQrPayloadSubmit(qrInput);
            }}
            className="flex items-center gap-2.5"
          >
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Scan barcode or enter IRONCORE:MEMBER:IC-1001"
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
            />
            <button
              type="submit"
              disabled={qrScanning || !qrInput.trim()}
              className="px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-50 whitespace-nowrap"
            >
              {qrScanning ? 'Scanning...' : 'Verify Scan'}
            </button>
          </form>

          {lastScanResult && (
            <div className="p-3.5 rounded-lg bg-[#0D0F0C] border border-[#B8FF2C]/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar
                  name={lastScanResult.member.fullName}
                  photoUrl={lastScanResult.member.photoUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {lastScanResult.member.fullName}{' '}
                    <span className="font-mono text-zinc-400">({lastScanResult.member.memberCode})</span>
                  </p>
                  <p className="text-xs text-[#B8FF2C]">
                    {lastScanResult.action === 'check_in'
                      ? 'Checked In on Floor'
                      : `Checked Out · ${lastScanResult.record.durationMinutes ?? 1} min`}
                  </p>
                  {lastScanResult.warning && (
                    <p className="text-xs text-rose-400 mt-0.5">{lastScanResult.warning}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastScanResult(null)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Manual Front-Desk Check-In */}
        <form
          onSubmit={handleCheckIn}
          className="lg:col-span-6 p-5 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col justify-between space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-white">Manual Desk Check-In</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Select a member directly when they arrive without their QR pass.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="checkin-member" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Member
              </label>
              <select
                id="checkin-member"
                required
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode}) — {m.status}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="checkin-notes" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Session Note (Optional)
              </label>
              <input
                id="checkin-notes"
                type="text"
                value={checkInNotes}
                onChange={(e) => setCheckInNotes(e.target.value)}
                placeholder="Strength floor, PT session..."
                className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={checkingIn || !selectedMemberId}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#18191E] hover:bg-[#232630] border border-[#2C2F3A] text-xs font-semibold text-[#B8FF2C] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" />
              <span>{checkingIn ? 'Logging...' : 'Manual Check In'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member name or code..."
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C]">
            <button
              type="button"
              onClick={() => setModeFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                modeFilter === 'all' ? 'bg-[#22242C] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All Logs
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('active')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                modeFilter === 'active'
                  ? 'bg-[#22242C] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Currently on Floor
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Filter attendance by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-mono text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs text-zinc-400 hover:text-white px-2 py-1"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Attendance History List (Mobile Cards + Desktop Table) */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title="No Attendance Logs Found"
            description="No check-ins match your current date or search filter. Scan a QR pass or check a member in manually."
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-[#1E2027] md:hidden">
              {records.map((rec) => {
                const isActive = !rec.checkOutTime;
                return (
                  <div key={rec.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar
                          name={rec.memberName || 'Member'}
                          photoUrl={rec.memberPhoto}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{rec.memberName}</p>
                          <p className="text-xs font-mono text-zinc-500">
                            {rec.memberCode} · {rec.attendanceDate}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs ${
                          isActive ? 'text-[#B8FF2C] font-semibold' : 'text-zinc-400'
                        }`}
                      >
                        {isActive ? 'On Floor' : `${rec.durationMinutes ?? 0}m`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 font-mono">
                      <span>In: {formatTime(rec.checkInTime)}</span>
                      <span>Out: {isActive ? 'Active' : formatTime(rec.checkOutTime)}</span>
                    </div>
                    {rec.notes && <p className="text-xs text-zinc-500">{rec.notes}</p>}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => handleCheckOut(rec)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#232630] border border-[#2C2F3A] text-xs font-medium text-[#B8FF2C]"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Check Out</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
                        title="Delete attendance log"
                        className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-[#22242C]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#23252C] text-xs font-medium text-zinc-500">
                    <th className="py-3.5 px-5">Member</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Check-In</th>
                    <th className="py-3.5 px-4">Check-Out</th>
                    <th className="py-3.5 px-4">Duration</th>
                    <th className="py-3.5 px-4">Notes</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2027] text-sm">
                  {records.map((rec) => {
                    const isActive = !rec.checkOutTime;
                    return (
                      <tr key={rec.id} className="hover:bg-[#17181E] transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <MemberAvatar
                              name={rec.memberName || 'Member'}
                              photoUrl={rec.memberPhoto}
                              size="sm"
                            />
                            <div>
                              <p className="font-medium text-zinc-100">{rec.memberName}</p>
                              <p className="text-xs font-mono text-zinc-500">{rec.memberCode}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-300 tabular-nums">
                          {rec.attendanceDate}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-200 tabular-nums">
                          {formatTime(rec.checkInTime)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                          {isActive ? (
                            <span className="text-[#B8FF2C]">On Floor</span>
                          ) : (
                            <span className="text-zinc-400">{formatTime(rec.checkOutTime)}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-400 tabular-nums">
                          {rec.durationMinutes ? `${rec.durationMinutes} min` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-400 max-w-[200px] truncate">
                          {rec.notes || '—'}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-2">
                            {isActive && (
                              <button
                                type="button"
                                onClick={() => handleCheckOut(rec)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#232630] border border-[#2C2F3A] text-xs font-medium text-[#B8FF2C] whitespace-nowrap"
                              >
                                <LogOut className="h-3.5 w-3.5" />
                                <span>Check Out</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(rec)}
                              title="Delete attendance log"
                              className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-[#22242C]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Attendance Record"
        description="Are you sure you want to remove this check-in session from the attendance ledger? This action cannot be undone."
        itemLabel={
          deleteTarget
            ? `${deleteTarget.memberName || 'Member'} · ${deleteTarget.attendanceDate}`
            : undefined
        }
        confirmLabel="Delete Log"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
