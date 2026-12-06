import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Dumbbell,
  Star,
  Users,
  Utensils,
} from 'lucide-react';
import { MemberAvatar } from '../components/MemberAvatar';
import { api } from '../services/api';
import type { NavSection, TrainerPortalData } from '../types/gym';

interface TrainerDashboardPageProps {
  isAdminPreview: boolean;
  onNavigate: (section: NavSection) => void;
  refreshTick: number;
}

export function TrainerDashboardPage({
  isAdminPreview,
  onNavigate,
  refreshTick,
}: TrainerDashboardPageProps) {
  const [selectedTrainerId, setSelectedTrainerId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<TrainerPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTrainerPortal(selectedTrainerId);
      setData(res);
      if (!selectedTrainerId && res.trainer) {
        setSelectedTrainerId(res.trainer.id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load trainer dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedTrainerId]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal, refreshTick]);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-24 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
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

  const trainer = data?.trainer;

  return (
    <div className="space-y-6">
      {/* Header + Admin Coach Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B8FF2C] uppercase tracking-wider">
            Trainer Portal
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white mt-0.5">
            {trainer ? `Coach ${trainer.fullName}` : 'Trainer Workspace'}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {trainer
              ? `${trainer.specialty} · ${trainer.certification} · ${trainer.experienceYears} years coaching`
              : 'No trainer profile is linked to this account yet.'}
          </p>
        </div>

        {isAdminPreview && data?.allTrainers && data.allTrainers.length > 0 && (
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
              Preview Coach Account
            </label>
            <select
              value={selectedTrainerId || trainer?.id || ''}
              onChange={(e) => setSelectedTrainerId(Number(e.target.value))}
              className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
            >
              {data.allTrainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} ({t.trainerCode})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider">Assigned Athletes</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#B8FF2C]">
            {data?.athletes.length || 0}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Active coaching roster</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider">Workout Schedules</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {data?.workouts.length || 0}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('workouts')}
            className="mt-1 inline-flex items-center gap-1 text-xs text-[#B8FF2C] hover:underline"
          >
            Open Planner <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider">Diet Plans</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {data?.dietPlans.length || 0}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('diet')}
            className="mt-1 inline-flex items-center gap-1 text-xs text-[#B8FF2C] hover:underline"
          >
            Manage Nutrition <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider">Coach Rating</p>
          <div className="mt-2 flex items-center gap-1.5">
            <Star className="h-5 w-5 text-[#B8FF2C] fill-[#B8FF2C]" />
            <p className="font-mono tabular-nums text-2xl font-bold text-white">
              {trainer && (trainer.reviewCount || 0) > 0
                ? (trainer.averageRating || 0).toFixed(1)
                : '—'}
            </p>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {trainer?.reviewCount || 0} athlete reviews
          </p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Assigned Athletes Roster */}
        <div className="lg:col-span-7 rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#23252C] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#B8FF2C]" />
              <h2 className="text-sm font-semibold text-white">Assigned Athletes</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              Track Progress
            </button>
          </div>

          {data && data.athletes.length > 0 ? (
            <div className="divide-y divide-[#1C1E25]">
              {data.athletes.map((athlete) => (
                <div
                  key={athlete.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#16181D]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar
                      name={athlete.fullName}
                      photoUrl={athlete.photoUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {athlete.fullName}{' '}
                        <span className="font-mono text-[11px] text-zinc-500">
                          {athlete.memberCode}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-500 truncate">
                        {athlete.planName || 'No Plan'} · Expires {athlete.planExpiryDate}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      athlete.status === 'Active' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {athlete.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-zinc-500">
              No athletes are assigned to this coach yet.
            </div>
          )}
        </div>

        {/* Recent Athlete Reviews */}
        <div className="lg:col-span-5 rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#23252C] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Recent Feedback</h2>
            <button
              type="button"
              onClick={() => onNavigate('feedback')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              View All
            </button>
          </div>
          {data && data.reviews.length > 0 ? (
            <div className="divide-y divide-[#1C1E25]">
              {data.reviews.slice(0, 4).map((rev) => (
                <div key={rev.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-200">{rev.memberName}</span>
                    <span className="font-mono text-xs text-[#B8FF2C]">{rev.rating}.0 ★</span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-zinc-500">
              No reviews submitted for this coach yet.
            </div>
          )}
        </div>
      </div>

      {/* Coached Workouts & Diet Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-[#B8FF2C]" />
              <h2 className="text-sm font-semibold text-white">Active Coached Workouts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workouts')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              Manage
            </button>
          </div>
          {data && data.workouts.length > 0 ? (
            <div className="divide-y divide-[#1C1E25]">
              {data.workouts.slice(0, 5).map((w) => (
                <div key={w.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-zinc-200 font-medium truncate">{w.title}</p>
                    <p className="text-zinc-500">
                      {w.memberName} · {w.dayOfWeek}
                    </p>
                  </div>
                  <span className="font-mono text-zinc-400 shrink-0">
                    {w.exercises.length} exercises
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">No workouts assigned yet.</p>
          )}
        </div>

        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Utensils className="h-4 w-4 text-[#B8FF2C]" />
              <h2 className="text-sm font-semibold text-white">Active Diet Protocols</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('diet')}
              className="text-xs text-[#B8FF2C] hover:underline"
            >
              Manage
            </button>
          </div>
          {data && data.dietPlans.length > 0 ? (
            <div className="divide-y divide-[#1C1E25]">
              {data.dietPlans.slice(0, 5).map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-zinc-200 font-medium truncate">{d.title}</p>
                    <p className="text-zinc-500">
                      {d.memberName} · {d.goal}
                    </p>
                  </div>
                  <span className="font-mono text-[#B8FF2C] shrink-0">
                    {d.dailyCalories} kcal
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">No nutrition plans assigned yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
