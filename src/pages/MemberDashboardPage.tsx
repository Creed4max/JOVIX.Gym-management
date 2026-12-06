import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Dumbbell,
  FileText,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { MemberAvatar } from '../components/MemberAvatar';
import { MemberQrPass } from '../components/MemberQrPass';
import { downloadPaymentInvoicePdf } from '../lib/pdfInvoice';
import { api } from '../services/api';
import {
  classifyBmi,
  formatCurrency,
  type MemberPortalData,
  type NavSection,
} from '../types/gym';

interface MemberDashboardPageProps {
  isAdminPreview: boolean;
  currency: string;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
  onNavigate: (section: NavSection) => void;
  refreshTick: number;
}

function getDaysUntil(dateStr: string): number {
  const now = new Date();
  const target = new Date(`${dateStr}T00:00:00Z`);
  const diff = target.getTime() - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function MemberDashboardPage({
  isAdminPreview,
  currency,
  gymName,
  gymAddress,
  gymPhone,
  onNavigate,
  refreshTick,
}: MemberDashboardPageProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<MemberPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMemberPortal(selectedMemberId);
      setData(res);
      if (!selectedMemberId && res.member) {
        setSelectedMemberId(res.member.id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load member dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedMemberId]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal, refreshTick]);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-24 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-rose-950/30 border border-rose-500/30 text-sm text-rose-300">
        {error}
      </div>
    );
  }

  const member = data?.member;
  const daysRemaining = member ? getDaysUntil(member.planExpiryDate) : 0;
  const latestProgress = data?.progress?.[0] || null;
  const bmiInfo = latestProgress ? classifyBmi(latestProgress.bmi) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B8FF2C] uppercase tracking-wider">
            Athlete Portal
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white mt-0.5">
            {member ? `Welcome back, ${member.fullName}` : 'Member Workspace'}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {member
              ? `${member.planName || 'Membership'} · ID ${member.memberCode} · Expires ${member.planExpiryDate}`
              : 'No member profile is linked to this login.'}
          </p>
        </div>

        {isAdminPreview && data?.allMembers && data.allMembers.length > 0 && (
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
              Preview Member Account
            </label>
            <select
              value={selectedMemberId || member?.id || ''}
              onChange={(e) => setSelectedMemberId(Number(e.target.value))}
              className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
            >
              {data.allMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Expiry Reminder Banner if Expiring Soon or Expired */}
      {member && daysRemaining <= 14 && (
        <div
          className={`px-4 py-3.5 rounded-xl border flex items-center justify-between gap-4 text-xs ${
            daysRemaining < 0
              ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
              : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 shrink-0" />
            <span>
              {daysRemaining < 0
                ? `Your membership expired ${Math.abs(daysRemaining)} days ago (${member.planExpiryDate}). Please visit the front desk to renew.`
                : `Your ${member.planName || 'membership'} expires in ${daysRemaining} days (${member.planExpiryDate}).`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="font-semibold underline whitespace-nowrap"
          >
            View Alerts
          </button>
        </div>
      )}

      {/* Top Row: QR Pass + Membership / Trainer + Biometric Snapshot */}
      {member && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4">
            <MemberQrPass
              memberCode={member.memberCode}
              fullName={member.fullName}
              planName={member.planName}
              status={member.status}
              expiryDate={member.planExpiryDate}
            />
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Assigned Coach Card */}
            <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-wider">Assigned Coach</p>
                {data?.trainer ? (
                  <div className="mt-3 flex items-center gap-3.5">
                    <MemberAvatar
                      name={data.trainer.fullName}
                      photoUrl={data.trainer.photoUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-white truncate">
                        {data.trainer.fullName}
                      </p>
                      <p className="text-xs text-[#B8FF2C] truncate">{data.trainer.specialty}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">{data.trainer.certification}</p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-zinc-400">No personal trainer assigned yet.</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('feedback')}
                className="text-xs font-medium text-[#B8FF2C] hover:underline self-start"
              >
                Rate & Review Coach →
              </button>
            </div>

            {/* Latest Progress Snapshot */}
            <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-zinc-500 uppercase tracking-wider">Latest Biometrics</p>
                  <Activity className="h-4 w-4 text-[#B8FF2C]" />
                </div>
                {latestProgress ? (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Weight</p>
                      <p className="font-mono tabular-nums text-xl font-bold text-white">
                        {latestProgress.weightKg} kg
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">BMI</p>
                      <p className="font-mono tabular-nums text-xl font-bold text-white">
                        {latestProgress.bmi.toFixed(1)}{' '}
                        {bmiInfo && (
                          <span className={`text-xs font-sans font-medium ${bmiInfo.colorClass}`}>
                            {bmiInfo.label}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-zinc-400">No measurements recorded yet.</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('progress')}
                className="text-xs font-medium text-[#B8FF2C] hover:underline self-start"
              >
                Log New Measurement →
              </button>
            </div>

            {/* Quick AI Workout Card */}
            <div className="sm:col-span-2 p-5 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#B8FF2C] font-medium">
                  <Sparkles className="h-4 w-4" />
                  <span>AI Workout Assistant</span>
                </div>
                <p className="text-sm font-medium text-white">
                  Need a fresh split tailored to your goals and current BMI?
                </p>
                <p className="text-xs text-zinc-500">
                  Generate a custom routine in seconds using your IRONCORE profile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ai-assistant')}
                className="px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] whitespace-nowrap shrink-0"
              >
                Open AI Coach
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workouts & Diet Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-[#B8FF2C]" />
              <h2 className="text-sm font-semibold text-white">My Weekly Workouts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workouts')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              Full Schedule
            </button>
          </div>
          {data && data.workouts.length > 0 ? (
            <div className="divide-y divide-[#1C1E25]">
              {data.workouts.map((w) => (
                <div key={w.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-[#B8FF2C] uppercase">{w.dayOfWeek}</span>
                    <p className="text-sm font-medium text-white truncate mt-0.5">{w.title}</p>
                    <p className="text-zinc-500">
                      {w.exercises.length} exercises · {w.durationMinutes} min
                    </p>
                  </div>
                  <span className="text-zinc-400 shrink-0">{w.difficulty}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 py-4">No workouts assigned yet.</p>
          )}
        </div>

        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Utensils className="h-4 w-4 text-[#B8FF2C]" />
              <h2 className="text-sm font-semibold text-white">My Diet & Meal Plan</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('diet')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              View Meals
            </button>
          </div>
          {data && data.dietPlans.length > 0 ? (
            <div className="space-y-3">
              {data.dietPlans.slice(0, 1).map((d) => (
                <div key={d.id} className="space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{d.title}</p>
                    <p className="text-xs text-zinc-400 font-mono mt-0.5">
                      {d.dailyCalories} kcal · P {d.proteinGrams}g · C {d.carbsGrams}g · F {d.fatGrams}g · {d.hydrationLiters}L water
                    </p>
                  </div>
                  <div className="divide-y divide-[#1C1E25]">
                    {d.meals.map((meal, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-mono text-zinc-500 mr-2">{meal.time}</span>
                          <span className="text-zinc-200 font-medium">{meal.meal}</span>
                          <p className="text-zinc-400 truncate">{meal.items}</p>
                        </div>
                        <span className="font-mono text-[#B8FF2C] shrink-0">
                          {meal.calories} kcal
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 py-4">No diet plan assigned yet.</p>
          )}
        </div>
      </div>

      {/* Personal Payments & PDF Invoices */}
      {member && data && data.payments.length > 0 && (
        <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#23252C] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Billing & PDF Invoices</h2>
            <span className="text-xs font-mono text-zinc-500">{data.payments.length} receipts</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#23252C] text-[11px] uppercase tracking-wider text-zinc-500 bg-[#0E0F12]">
                  <th className="py-3 px-4 font-medium">Invoice</th>
                  <th className="py-3 px-3 font-medium">Date</th>
                  <th className="py-3 px-3 font-medium">Plan</th>
                  <th className="py-3 px-3 font-medium">Method</th>
                  <th className="py-3 px-3 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-right">PDF Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C1E25] text-xs">
                {data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#16181D]">
                    <td className="py-3 px-4 font-mono text-zinc-200">{p.invoiceNumber}</td>
                    <td className="py-3 px-3 font-mono text-zinc-400">{p.paymentDate}</td>
                    <td className="py-3 px-3 text-zinc-300">{p.planName || 'General Fee'}</td>
                    <td className="py-3 px-3 text-zinc-400">{p.paymentMethod}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-white">
                      {formatCurrency(p.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          downloadPaymentInvoicePdf({
                            invoiceNumber: p.invoiceNumber,
                            paymentDate: p.paymentDate,
                            memberName: member.fullName,
                            memberCode: member.memberCode,
                            planName: p.planName || 'Membership Payment',
                            amount: p.amount,
                            paymentMethod: p.paymentMethod,
                            status: p.status,
                            notes: p.notes,
                            currency,
                            gymName,
                            gymAddress,
                            gymPhone,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#18191E] hover:bg-[#23252E] border border-[#282B34] text-xs text-[#B8FF2C]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Download PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
