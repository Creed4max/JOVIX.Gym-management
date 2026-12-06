import React, { useCallback, useEffect, useState } from 'react';
import { Droplets, Flame, Plus, Trash2, Utensils, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import type { DietMeal, DietPlan, Member, Trainer } from '../types/gym';

interface DietPageProps {
  canManage: boolean;
  openCreateTrigger: number;
  defaultMemberId?: number | null;
  onDataMutated: () => void;
}

const EMPTY_MEAL: DietMeal = {
  time: '08:00 AM',
  meal: 'Breakfast',
  items: '',
  calories: 500,
  protein: 35,
};

export function DietPage({
  canManage,
  openCreateTrigger,
  defaultMemberId,
  onDataMutated,
}: DietPageProps) {
  const [plans, setPlans] = useState<DietPlan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<number>(defaultMemberId || 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DietPlan | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Create Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formState, setFormState] = useState({
    memberId: 0,
    trainerId: 0,
    title: '',
    goal: 'Lean Recomposition',
    dailyCalories: 2400,
    proteinGrams: 175,
    carbsGrams: 245,
    fatGrams: 75,
    hydrationLiters: 3.5,
    notes: '',
  });
  const [meals, setMeals] = useState<DietMeal[]>([{ ...EMPTY_MEAL }]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dietRows, memberRows, trainerRows] = await Promise.all([
        api.getDietPlans({ memberId: selectedMemberId || undefined }),
        canManage ? api.getMembers() : Promise.resolve([]),
        api.getTrainers(),
      ]);
      setPlans(dietRows);
      setMembers(memberRows);
      setTrainers(trainerRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load nutrition plans.');
    } finally {
      setLoading(false);
    }
  }, [selectedMemberId, canManage]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = useCallback(() => {
    setFormState({
      memberId: selectedMemberId || members[0]?.id || 0,
      trainerId: trainers[0]?.id || 0,
      title: '',
      goal: 'Lean Recomposition',
      dailyCalories: 2400,
      proteinGrams: 175,
      carbsGrams: 245,
      fatGrams: 75,
      hydrationLiters: 3.5,
      notes: '',
    });
    setMeals([
      {
        time: '07:30 AM',
        meal: 'Breakfast',
        items: '4 egg whites + 2 whole eggs, 70g oats, blueberries',
        calories: 540,
        protein: 42,
      },
      {
        time: '01:00 PM',
        meal: 'Lunch',
        items: '180g grilled chicken breast, 200g jasmine rice, roasted greens',
        calories: 680,
        protein: 56,
      },
      {
        time: '07:30 PM',
        meal: 'Dinner',
        items: '180g salmon fillet, sweet potato mash, avocado salad',
        calories: 720,
        protein: 48,
      },
    ]);
    setError(null);
    setModalOpen(true);
  }, [members, trainers, selectedMemberId]);

  useEffect(() => {
    if (openCreateTrigger > 0 && canManage) {
      openCreateModal();
    }
  }, [openCreateTrigger, canManage, openCreateModal]);

  const updateMealRow = (index: number, field: keyof DietMeal, value: string | number) => {
    setMeals((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const addMealRow = () => {
    setMeals((prev) => [...prev, { ...EMPTY_MEAL }]);
  };

  const removeMealRow = (index: number) => {
    setMeals((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedMeals = meals
      .map((m) => ({
        time: m.time.trim() || '12:00 PM',
        meal: m.meal.trim() || 'Meal',
        items: m.items.trim(),
        calories: Number(m.calories) || 0,
        protein: Number(m.protein) || 0,
      }))
      .filter((m) => m.items.length > 0);

    if (cleanedMeals.length === 0) {
      setError('Add at least one meal with food items.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await api.createDietPlan({
        memberId: Number(formState.memberId),
        trainerId: formState.trainerId ? Number(formState.trainerId) : null,
        title: formState.title.trim(),
        goal: formState.goal.trim(),
        dailyCalories: Number(formState.dailyCalories),
        proteinGrams: Number(formState.proteinGrams),
        carbsGrams: Number(formState.carbsGrams),
        fatGrams: Number(formState.fatGrams),
        hydrationLiters: Number(formState.hydrationLiters),
        notes: formState.notes.trim() || null,
        meals: cleanedMeals,
      });
      setModalOpen(false);
      setNotice(`Assigned diet schedule "${formState.title.trim()}".`);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save diet plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteDietPlan(deleteTarget.id);
      setNotice(`Removed diet plan "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete diet plan.');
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
            Diet & Meal Planner
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Daily nutrition schedules, macro targets, hydration goals, and timed meal plans.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {canManage && members.length > 0 && (
            <select
              aria-label="Filter diet plans by member"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(Number(e.target.value))}
              className="px-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
            >
              <option value={0}>All Members</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Assign Diet Plan</span>
            </button>
          )}
        </div>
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

      {/* Diet Plan Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-72 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse"
            />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#121316] border border-[#23252C] text-center">
          <Utensils className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-zinc-200">No diet plans assigned yet.</p>
          <p className="text-xs text-zinc-500 mt-1">
            Create structured daily meal schedules tailored to each athlete&apos;s caloric target.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-5"
            >
              {/* Top Row */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#1E2028]">
                <div>
                  <p className="text-xs font-medium text-[#B8FF2C] uppercase tracking-wider">
                    {plan.goal}
                  </p>
                  <h2 className="text-xl font-semibold text-white mt-0.5">{plan.title}</h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Athlete: <span className="text-zinc-200 font-medium">{plan.memberName}</span>
                    {plan.memberCode && (
                      <span className="font-mono text-zinc-500 ml-1">({plan.memberCode})</span>
                    )}
                    {plan.trainerName && (
                      <span className="text-zinc-500"> · Prepared by Coach {plan.trainerName}</span>
                    )}
                  </p>
                </div>

                {canManage && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(plan)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-rose-950/40 border border-[#262830] hover:border-rose-500/40 text-xs text-zinc-400 hover:text-rose-300 self-start"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>

              {/* Macro Targets Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-lg bg-[#0D0E11] border border-[#23252C]">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
                    <Flame className="h-3.5 w-3.5 text-[#B8FF2C]" />
                    <span>Calories</span>
                  </div>
                  <p className="mt-1 font-mono tabular-nums text-lg font-bold text-white">
                    {plan.dailyCalories.toLocaleString()}{' '}
                    <span className="text-xs font-normal text-zinc-500">kcal</span>
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0D0E11] border border-[#23252C]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">Protein</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-bold text-[#B8FF2C]">
                    {plan.proteinGrams}g
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0D0E11] border border-[#23252C]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">Carbs</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-bold text-white">
                    {plan.carbsGrams}g
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0D0E11] border border-[#23252C]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">Fats</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-bold text-white">
                    {plan.fatGrams}g
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0D0E11] border border-[#23252C]">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-500">
                    <Droplets className="h-3.5 w-3.5 text-sky-400" />
                    <span>Hydration</span>
                  </div>
                  <p className="mt-1 font-mono tabular-nums text-lg font-bold text-sky-300">
                    {plan.hydrationLiters}L
                  </p>
                </div>
              </div>

              {/* Timed Meal Schedule */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#23252C] text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="py-2 pr-3 font-medium">Time</th>
                      <th className="py-2 px-3 font-medium">Meal</th>
                      <th className="py-2 px-3 font-medium">Menu Items</th>
                      <th className="py-2 px-3 font-medium text-right">Calories</th>
                      <th className="py-2 pl-3 font-medium text-right">Protein</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C22] text-xs">
                    {plan.meals.map((meal, idx) => (
                      <tr key={`${plan.id}-meal-${idx}`}>
                        <td className="py-3 pr-3 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {meal.time}
                        </td>
                        <td className="py-3 px-3 font-medium text-white whitespace-nowrap">
                          {meal.meal}
                        </td>
                        <td className="py-3 px-3 text-zinc-300">{meal.items}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                          {meal.calories} kcal
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#B8FF2C] whitespace-nowrap">
                          {meal.protein}g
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

      {/* Create Diet Plan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121316] border border-[#262830] p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-[#23252C]">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                  Create Diet & Meal Plan
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure daily macros, hydration, and timed meals for an athlete.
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

            <form onSubmit={handleCreatePlan} className="space-y-4">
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
                    Coach / Nutritionist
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
                        {t.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Plan Title
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.title}
                    onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                    placeholder="e.g., High-Protein Fat Loss Protocol"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Goal</label>
                  <input
                    type="text"
                    required
                    value={formState.goal}
                    onChange={(e) => setFormState({ ...formState, goal: e.target.value })}
                    placeholder="Fat Loss, Lean Bulk, Maintenance..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              {/* Macros Row */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Calories</label>
                  <input
                    type="number"
                    min={800}
                    max={8000}
                    required
                    value={formState.dailyCalories}
                    onChange={(e) =>
                      setFormState({ ...formState, dailyCalories: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Protein (g)</label>
                  <input
                    type="number"
                    min={20}
                    max={500}
                    required
                    value={formState.proteinGrams}
                    onChange={(e) =>
                      setFormState({ ...formState, proteinGrams: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Carbs (g)</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    required
                    value={formState.carbsGrams}
                    onChange={(e) =>
                      setFormState({ ...formState, carbsGrams: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Fat (g)</label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    required
                    value={formState.fatGrams}
                    onChange={(e) =>
                      setFormState({ ...formState, fatGrams: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Water (L)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0.5}
                    max={10}
                    required
                    value={formState.hydrationLiters}
                    onChange={(e) =>
                      setFormState({ ...formState, hydrationLiters: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              {/* Meals Builder */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-300">Daily Meal Schedule</label>
                  <button
                    type="button"
                    onClick={addMealRow}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B8FF2C] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Meal
                  </button>
                </div>
                <div className="space-y-2">
                  {meals.map((meal, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-[#0B0C0E] border border-[#23252C]"
                    >
                      <input
                        type="text"
                        value={meal.time}
                        onChange={(e) => updateMealRow(idx, 'time', e.target.value)}
                        placeholder="08:00 AM"
                        className="col-span-5 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        value={meal.meal}
                        onChange={(e) => updateMealRow(idx, 'meal', e.target.value)}
                        placeholder="Breakfast"
                        className="col-span-7 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="text"
                        required
                        value={meal.items}
                        onChange={(e) => updateMealRow(idx, 'items', e.target.value)}
                        placeholder="Food items & portion sizes..."
                        className="col-span-12 sm:col-span-4 px-2.5 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={meal.calories}
                        onChange={(e) => updateMealRow(idx, 'calories', Number(e.target.value))}
                        placeholder="kcal"
                        className="col-span-5 sm:col-span-2 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={meal.protein}
                        onChange={(e) => updateMealRow(idx, 'protein', Number(e.target.value))}
                        placeholder="P (g)"
                        className="col-span-5 sm:col-span-1 px-2 py-1.5 rounded bg-[#121316] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                      />
                      <button
                        type="button"
                        onClick={() => removeMealRow(idx)}
                        className="col-span-2 sm:col-span-1 flex justify-center text-zinc-500 hover:text-rose-400"
                        aria-label="Remove meal"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Supplementation / Nutrition Notes
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  placeholder="Creatine timing, electrolyte targets, meal prep guidance..."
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
                  {submitting ? 'Saving...' : 'Save Diet Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Diet Plan"
        description="Are you sure you want to remove this nutrition and meal schedule?"
        itemLabel={deleteTarget ? `${deleteTarget.title} (${deleteTarget.memberName || 'Athlete'})` : undefined}
        confirmLabel="Remove Plan"
        isLoading={deleting}
        onConfirm={handleConfirmDeletePlan}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
