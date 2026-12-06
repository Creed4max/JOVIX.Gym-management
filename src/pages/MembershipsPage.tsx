import React, { useCallback, useEffect, useState } from 'react';
import { Check, CreditCard, Edit2, Plus, RefreshCw, X } from 'lucide-react';
import { MemberAvatar } from '../components/MemberAvatar';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/StateFeedback';
import { api } from '../services/api';
import {
  calculateClientExpiry,
  formatCurrency,
  type Member,
  type MembershipPlan,
} from '../types/gym';

interface MembershipsPageProps {
  currency: string;
  openCreatePlanTrigger: number;
  onDataMutated: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function MembershipsPage({
  currency,
  openCreatePlanTrigger,
  onDataMutated,
}: MembershipsPageProps) {
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'expired'>('all');

  // Plan Modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    durationMonths: 1,
    price: 1499,
    description: '',
    features: '',
  });
  const [savingPlan, setSavingPlan] = useState(false);

  // Renew Modal
  const [renewMember, setRenewMember] = useState<Member | null>(null);
  const [renewForm, setRenewForm] = useState({
    planId: 0,
    startDate: todayIso(),
    paymentMethod: 'Card' as 'Card' | 'Cash' | 'UPI' | 'Bank Transfer',
    notes: '',
  });
  const [renewing, setRenewing] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRows, memberRows] = await Promise.all([api.getPlans(), api.getMembers()]);
      setPlans(planRows);
      setMembers(memberRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load membership plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewPlanModal = useCallback(() => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      durationMonths: 3,
      price: 3999,
      description: '',
      features: 'Unlimited gym floor access\nLocker & shower access',
    });
    setPlanModalOpen(true);
  }, []);

  useEffect(() => {
    if (openCreatePlanTrigger > 0) {
      openNewPlanModal();
    }
  }, [openCreatePlanTrigger, openNewPlanModal]);

  const openEditPlanModal = (plan: MembershipPlan) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      durationMonths: plan.durationMonths,
      price: plan.price,
      description: plan.description,
      features: plan.features.split('|').join('\n'),
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    setError(null);
    const normalizedFeatures = planForm.features
      .split('\n')
      .map((f) => f.trim())
      .filter(Boolean)
      .join('|');
    try {
      if (editingPlan) {
        await api.updatePlan(editingPlan.id, {
          name: planForm.name.trim(),
          durationMonths: Number(planForm.durationMonths),
          price: Number(planForm.price),
          description: planForm.description.trim(),
          features: normalizedFeatures,
        });
        setNotice(`Updated ${planForm.name.trim()} plan pricing and benefits.`);
      } else {
        await api.createPlan({
          name: planForm.name.trim(),
          durationMonths: Number(planForm.durationMonths),
          price: Number(planForm.price),
          description: planForm.description.trim(),
          features: normalizedFeatures,
        });
        setNotice(`Created new ${planForm.name.trim()} plan.`);
      }
      setPlanModalOpen(false);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  const openRenewModal = (member: Member) => {
    setRenewMember(member);
    setRenewForm({
      planId: member.planId || plans[0]?.id || 0,
      startDate: todayIso(),
      paymentMethod: 'Card',
      notes: '',
    });
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewMember) return;
    setRenewing(true);
    setError(null);
    try {
      await api.renewMembership({
        memberId: renewMember.id,
        planId: Number(renewForm.planId),
        startDate: renewForm.startDate,
        paymentMethod: renewForm.paymentMethod,
        notes: renewForm.notes.trim() || undefined,
      });
      setNotice(`Renewed ${renewMember.fullName}'s membership and recorded payment.`);
      setRenewMember(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to renew membership.');
    } finally {
      setRenewing(false);
    }
  };

  const filteredMembers = members.filter((m) => {
    if (filterTab === 'active') return m.status === 'Active';
    if (filterTab === 'expired') return m.status === 'Expired';
    return true;
  });

  const selectedRenewPlan = plans.find((p) => p.id === Number(renewForm.planId));
  const renewExpiryPreview = selectedRenewPlan
    ? calculateClientExpiry(renewForm.startDate, selectedRenewPlan.durationMonths)
    : '—';

  const daysRemaining = (expiryIso: string) => {
    const diff = Math.ceil(
      (new Date(expiryIso).getTime() - new Date(todayIso()).getTime()) / (1000 * 60 * 60 * 24)
    );
    return diff;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Membership Plans & Validity
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Configure Monthly, Quarterly, Half-Yearly, and Yearly tiers with automated expiry calculation.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewPlanModal}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Create Plan</span>
        </button>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-zinc-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* Plan Tier Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-72 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse" />
            ))
          : plans.map((plan) => {
              const isFeatured = plan.durationMonths === 12;
              const featureList = plan.features.split('|').filter(Boolean);
              return (
                <div
                  key={plan.id}
                  className={`p-6 rounded-xl bg-[#121316] border flex flex-col justify-between transition-colors ${
                    isFeatured ? 'border-[#B8FF2C]/45' : 'border-[#23252C]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                          {plan.name}
                        </h2>
                        <p className="text-xs font-mono text-zinc-500 mt-0.5 tabular-nums">
                          {plan.durationMonths} {plan.durationMonths === 1 ? 'month' : 'months'} ·{' '}
                          {plan.activeMembers ?? 0} active
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditPlanModal(plan)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-[#B8FF2C] hover:bg-[#1C1E26] transition-colors"
                        title={`Edit ${plan.name} plan`}
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-5 pb-5 border-b border-[#23252C]">
                      <p className="font-mono text-3xl font-semibold text-white tabular-nums">
                        {formatCurrency(plan.price, currency)}
                      </p>
                      <p className="text-xs text-zinc-400 mt-2 leading-relaxed">{plan.description}</p>
                    </div>

                    <ul className="mt-5 space-y-2.5">
                      {featureList.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 text-xs text-zinc-300">
                          <Check className="h-3.5 w-3.5 text-[#B8FF2C] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#23252C] flex items-center justify-between text-xs text-zinc-500 font-mono tabular-nums">
                    <span>Avg/mo</span>
                    <span className="text-zinc-300">
                      {formatCurrency(plan.price / plan.durationMonths, currency)}
                    </span>
                  </div>
                </div>
              );
            })}
      </section>

      {/* Member Subscription Status & Renewals */}
      <section className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#23252C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Subscription Validity & Renewals</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Automatic expiry monitoring across all active and expired members
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0C0E] border border-[#23252C] self-start sm:self-auto">
            {(['all', 'active', 'expired'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterTab(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  filterTab === tab ? 'bg-[#22242C] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : filteredMembers.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No Subscriptions Match"
            description="No members match the selected subscription status tab."
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-[#1E2027] md:hidden">
              {filteredMembers.map((member) => {
                const days = daysRemaining(member.planExpiryDate);
                return (
                  <div key={member.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{member.fullName}</p>
                          <p className="text-xs font-mono text-zinc-500">
                            {member.memberCode} · {member.planName || 'Unassigned'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-medium ${
                          member.status === 'Active'
                            ? 'text-emerald-400'
                            : member.status === 'Expired'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {member.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-zinc-400">Exp {member.planExpiryDate}</span>
                      <span
                        className={
                          days < 0 ? 'text-rose-400' : days <= 30 ? 'text-amber-400' : 'text-zinc-400'
                        }
                      >
                        {days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`}
                      </span>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => openRenewModal(member)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#242731] border border-[#2A2D37] text-xs font-medium text-[#B8FF2C]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Renew Plan</span>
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
                    <th className="py-3.5 px-6">Member</th>
                    <th className="py-3.5 px-4">Plan</th>
                    <th className="py-3.5 px-4">Start Date</th>
                    <th className="py-3.5 px-4">Expiry Date</th>
                    <th className="py-3.5 px-4">Remaining</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2027] text-sm">
                  {filteredMembers.map((member) => {
                    const days = daysRemaining(member.planExpiryDate);
                    return (
                      <tr key={member.id} className="hover:bg-[#17181E] transition-colors">
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="sm" />
                            <div>
                              <p className="font-medium text-zinc-100">{member.fullName}</p>
                              <p className="text-xs font-mono text-zinc-500">{member.memberCode}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-200">
                          {member.planName || 'Unassigned'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-400 tabular-nums">
                          {member.planStartDate}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-300 tabular-nums">
                          {member.planExpiryDate}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                          <span
                            className={
                              days < 0
                                ? 'text-rose-400'
                                : days <= 30
                                  ? 'text-amber-400'
                                  : 'text-zinc-400'
                            }
                          >
                            {days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-xs font-medium ${
                              member.status === 'Active'
                                ? 'text-emerald-400'
                                : member.status === 'Expired'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {member.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => openRenewModal(member)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#242731] border border-[#2A2D37] text-xs font-medium text-[#B8FF2C] transition-colors whitespace-nowrap"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Renew Plan</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Edit / Create Plan Modal */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl bg-[#121316] border border-[#2A2D37] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                {editingPlan ? `Edit ${editingPlan.name} Plan` : 'Create Membership Plan'}
              </h2>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Plan Name</label>
                  <input
                    type="text"
                    required
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                    placeholder="Quarterly"
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Duration (Months)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={36}
                    value={planForm.durationMonths}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, durationMonths: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Price ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={planForm.price}
                    onChange={(e) => setPlanForm({ ...planForm, price: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Description</label>
                <input
                  type="text"
                  required
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Included Benefits (one per line)
                </label>
                <textarea
                  rows={4}
                  required
                  value={planForm.features}
                  onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] border border-[#262830]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {savingPlan ? 'Saving...' : 'Save Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Renew Membership Modal */}
      {renewMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl bg-[#121316] border border-[#2A2D37] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                Renew Membership
              </h2>
              <button
                type="button"
                onClick={() => setRenewMember(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleRenewSubmit} className="p-6 space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-[#23252C]">
                <MemberAvatar name={renewMember.fullName} photoUrl={renewMember.photoUrl} size="md" />
                <div>
                  <p className="text-sm font-medium text-white">{renewMember.fullName}</p>
                  <p className="text-xs font-mono text-zinc-500">
                    {renewMember.memberCode} · Current Exp {renewMember.planExpiryDate}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Select Plan</label>
                <select
                  required
                  value={renewForm.planId}
                  onChange={(e) => setRenewForm({ ...renewForm, planId: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrency(p.price, currency)} ({p.durationMonths} mo)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Start Date</label>
                  <input
                    type="date"
                    required
                    value={renewForm.startDate}
                    onChange={(e) => setRenewForm({ ...renewForm, startDate: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">New Expiry</label>
                  <div className="px-3 py-2.5 rounded-lg bg-[#16181F] border border-[#262830] text-sm font-mono text-[#B8FF2C] tabular-nums">
                    {renewExpiryPreview}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Payment Method
                </label>
                <select
                  value={renewForm.paymentMethod}
                  onChange={(e) =>
                    setRenewForm({
                      ...renewForm,
                      paymentMethod: e.target.value as typeof renewForm.paymentMethod,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value="Card">Card</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Notes</label>
                <input
                  type="text"
                  value={renewForm.notes}
                  onChange={(e) => setRenewForm({ ...renewForm, notes: e.target.value })}
                  placeholder="Optional renewal receipt note"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setRenewMember(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] border border-[#262830]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewing}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {renewing ? 'Processing...' : 'Confirm Renewal & Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
