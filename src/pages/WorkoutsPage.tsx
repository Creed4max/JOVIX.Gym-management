import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Dumbbell, Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import type {
  Member,
  Trainer,
  WorkoutExercise,
  WorkoutPlan,
} from '../types/gym';

interface WorkoutsPageProps {
  canManage: boolean;
  openCreateTrigger: number;
  defaultMemberId?: number | null;
  onDataMutated: () => void;
}

const DAYS_OF_WEEK = [
  'All',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const EMPTY_EXERCISE: WorkoutExercise = {
  name: '',
  sets: '4',
  reps: '8-10',
  rest: '90s',
  notes: '',
};

export function WorkoutsPage({
  canManage,
  openCreateTrigger,
  defaultMemberId,
  onDataMutated,
}: WorkoutsPageProps) {
  const [workouts, setWorkouts] = useState<WorkoutPlan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<number>(defaultMemberId || 0);
  const [selectedDay, setSelectedDay] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutPlan | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Create Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formState, setFormState] = useState({
    memberId: 0,
    trainerId: 0,
    title: '',
    goal: 'Hypertrophy',
    difficulty: 'Intermediate' as WorkoutPlan['difficulty'],
    dayOfWeek: 'Monday',
    durationMinutes: 60,
    notes: '',
  });
  const [exercises, setExercises] = useState<WorkoutExercise[]>([{ ...EMPTY_EXERCISE }]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [workoutRows, memberRows, trainerRows] = await Promise.all([
        api.getWorkouts({
          memberId: selectedMemberId || undefined,
          dayOfWeek: selectedDay,
        }),
        canManage ? api.getMembers() : Promise.resolve([]),
        api.getTrainers(),
      ]);
      setWorkouts(workoutRows);
      setMembers(memberRows);
      setTrainers(trainerRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load workout schedules.');
    } finally {
      setLoading(false);
    }
  }, [selectedMemberId, selectedDay, canManage]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = useCallback(() => {
    setFormState({
      memberId: selectedMemberId || members[0]?.id || 0,
      trainerId: trainers[0]?.id || 0,
      title: '',
      goal: 'Hypertrophy',
      difficulty: 'Intermediate',
      dayOfWeek: selectedDay !== 'All' ? selectedDay : 'Monday',
      durationMinutes: 60,
      notes: '',
    });
    setExercises([
      { name: 'Barbell Back Squat', sets: '4', reps: '6-8', rest: '120s', notes: 'Controlled tempo' },
      { name: 'Romanian Deadlift', sets: '3', reps: '10', rest: '90s', notes: 'Brace core' },
    ]);
    setError(null);
    setModalOpen(true);
  }, [members, trainers, selectedMemberId, selectedDay]);

  useEffect(() => {
    if (openCreateTrigger > 0 && canManage) {
      openCreateModal();
    }
  }, [openCreateTrigger, canManage, openCreateModal]);

  const updateExerciseRow = (index: number, field: keyof WorkoutExercise, value: string) => {
    setExercises((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const addExerciseRow = () => {
    setExercises((prev) => [...prev, { ...EMPTY_EXERCISE }]);
  };

  const removeExerciseRow = (index: number) => {
    setExercises((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleCreateWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedExercises = exercises
      .map((ex) => ({
        name: ex.name.trim(),
        sets: ex.sets.trim() || '3',
        reps: ex.reps.trim() || '10',
        rest: ex.rest.trim() || '60s',
        notes: ex.notes?.trim() || '',
      }))
      .filter((ex) => ex.name.length > 0);

    if (cleanedExercises.length === 0) {
      setError('Add at least one exercise to the workout schedule.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await api.createWorkout({
        memberId: Number(formState.memberId),
        trainerId: formState.trainerId ? Number(formState.trainerId) : null,
        title: formState.title.trim(),
        goal: formState.goal.trim(),
        difficulty: formState.difficulty,
        dayOfWeek: formState.dayOfWeek,
        durationMinutes: Number(formState.durationMinutes),
        notes: formState.notes.trim() || null,
        exercises: cleanedExercises,
      });
      setModalOpen(false);
      setNotice(`Scheduled "${formState.title.trim()}" for ${formState.dayOfWeek}.`);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save workout plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteWorkout = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteWorkout(deleteTarget.id);
      setNotice(`Removed workout "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete workout.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Workout Planner
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Structured weekly exercise splits, set-and-rep prescriptions, and rest intervals.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Assign Workout</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-zinc-400 hover:text-white"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Day of Week Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {DAYS_OF_WEEK.map((day) => {
            const active = selectedDay === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                  active
                    ? 'bg-[#181B14] text-[#B8FF2C] border-[#B8FF2C]/30'
                    : 'bg-[#121316] text-zinc-400 border-[#23252C] hover:text-zinc-200'
                }`}
              >
                {day === 'All' ? 'All Days' : day.slice(0, 3)}
              </button>
            );
          })}
        </div>

        {canManage && members.length > 0 && (
          <select
            aria-label="Filter workouts by member"
            value={selectedMemberId}
            onChange={(e) => setSelectedMemberId(Number(e.target.value))}
            className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C] min-w-[220px]"
          >
            <option value={0}>All Members</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName} ({m.memberCode})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Workout Cards */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-72 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse"
            />
          ))}
        </div>
      ) : workouts.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#121316] border border-[#23252C] text-center">
          <Dumbbell className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-zinc-200">No workouts scheduled for this filter.</p>
          <p className="text-xs text-zinc-500 mt-1">
            Assign a custom exercise split or generate one using the AI Fitness Coach.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {workouts.map((plan) => (
            <div
              key={plan.id}
              className="p-6 rounded-xl bg-[#121316] border border-[#23252C] flex flex-col gap-4"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#1E2028]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#B8FF2C] uppercase tracking-wider">
                      {plan.dayOfWeek}
                    </span>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-400">{plan.goal}</span>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-400">{plan.difficulty}</span>
                  </div>
                  <h2 className="text-lg font-semibold text-white mt-1 truncate">{plan.title}</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Athlete: <span className="text-zinc-200 font-medium">{plan.memberName}</span>
                    {plan.memberCode && (
                      <span className="font-mono text-zinc-500 ml-1">({plan.memberCode})</span>
                    )}
                    {plan.trainerName && (
                      <span className="text-zinc-500"> · Coach {plan.trainerName}</span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-zinc-300">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {plan.durationMinutes}m
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(plan)}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-950/30"
                      aria-label={`Delete workout ${plan.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Exercise Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#23252C] text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2 pr-3 font-medium">Exercise</th>
                      <th className="py-2 px-2 font-medium text-center">Sets</th>
                      <th className="py-2 px-2 font-medium text-center">Reps</th>
                      <th className="py-2 pl-2 font-medium text-right">Rest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C22] text-xs">
                    {plan.exercises.map((ex, idx) => (
                      <tr key={`${plan.id}-ex-${idx}`}>
                        <td className="py-2.5 pr-3">
                          <p className="text-zinc-100 font-medium">{ex.name}</p>
                          {ex.notes && <p className="text-[11px] text-zinc-500">{ex.notes}</p>}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-200">
                          {ex.sets}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono tabular-nums text-[#B8FF2C]">
                          {ex.reps}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-400">
                          {ex.rest}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {plan.notes && (
                <p className="text-xs text-zinc-400 pt-2 border-t border-[#1E2028]">{plan.notes}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Workout Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121316] border border-[#262830] p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-[#23252C]">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                  Assign Exercise Schedule
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Build a structured day plan with sets, reps, rest intervals, and coaching cues.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-zinc-400 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWorkout} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Athlete</label>
                  <select
                    required
                    value={formState.memberId}
                    onChange={(e) =>
                      setFormState({ ...formState, memberId: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value={0} disabled>
                      Select member...
                    </option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.memberCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Assigned Coach (Optional)
                  </label>
                  <select
                    value={formState.trainerId}
                    onChange={(e) =>
                      setFormState({ ...formState, trainerId: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value={0}>Unassigned</option>
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName} — {t.specialty}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Session Title
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.title}
                    onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                    placeholder="e.g., Upper Body Push & Hypertrophy"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Training Goal
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.goal}
                    onChange={(e) => setFormState({ ...formState, goal: e.target.value })}
                    placeholder="Hypertrophy, Fat Loss, Strength..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Day</label>
                    <select
                      value={formState.dayOfWeek}
                      onChange={(e) => setFormState({ ...formState, dayOfWeek: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                    >
                      {DAYS_OF_WEEK.filter((d) => d !== 'All').map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Difficulty
                    </label>
                    <select
                      value={formState.difficulty}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          difficulty: e.target.value as WorkoutPlan['difficulty'],
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Duration (min)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={240}
                      required
                      value={formState.durationMinutes}
                      onChange={(e) =>
                        setFormState({ ...formState, durationMinutes: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Exercises Builder */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-300">Exercise Prescription</label>
                  <button
                    type="button"
                    onClick={addExerciseRow}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B8FF2C] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Exercise
                  </button>
                </div>
                <div className="space-y-2">
                  {exercises.map((ex, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-[#0B0C0E] border border-[#23252C]"
                    >
                      <input
                        type="text"
                        required
                        value={ex.name}
                        onChange={(e) => updateExerciseRow(idx, 'name', e.target.value)}
                        placeholder="Exercise name"
                        className="col-span-12 sm:col-span-4 px-2.5 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        value={ex.sets}
                        onChange={(e) => updateExerciseRow(idx, 'sets', e.target.value)}
                        placeholder="Sets"
                        className="col-span-4 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        value={ex.reps}
                        onChange={(e) => updateExerciseRow(idx, 'reps', e.target.value)}
                        placeholder="Reps"
                        className="col-span-4 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        value={ex.rest}
                        onChange={(e) => updateExerciseRow(idx, 'rest', e.target.value)}
                        placeholder="Rest"
                        className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        value={ex.notes || ''}
                        onChange={(e) => updateExerciseRow(idx, 'notes', e.target.value)}
                        placeholder="Cue"
                        className="col-span-11 sm:col-span-1 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <button
                        type="button"
                        onClick={() => removeExerciseRow(idx)}
                        className="col-span-1 flex justify-center text-zinc-500 hover:text-rose-400"
                        aria-label="Remove exercise"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Session Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  placeholder="Warmup protocol, progressive overload target..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#18191E] text-xs font-medium text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !formState.memberId}
                  className="px-5 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Workout Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Workout Schedule"
        description="Are you sure you want to remove this workout plan from the member's weekly schedule?"
        itemLabel={deleteTarget ? `${deleteTarget.title} (${deleteTarget.dayOfWeek})` : undefined}
        confirmLabel="Delete Workout"
        isLoading={deleting}
        onConfirm={handleConfirmDeleteWorkout}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
