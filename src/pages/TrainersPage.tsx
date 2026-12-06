import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Edit2,
  Mail,
  Phone,
  Plus,
  Search,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MemberAvatar } from '../components/MemberAvatar';
import { ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import {
  formatCurrency,
  STUDIO_AVATARS,
  type Member,
  type Trainer,
} from '../types/gym';

interface TrainersPageProps {
  currency: string;
  canManage: boolean;
  openCreateTrigger: number;
  onDataMutated: () => void;
}

const INITIAL_TRAINER_FORM = {
  fullName: '',
  email: '',
  phone: '',
  specialty: 'Strength & Hypertrophy',
  certification: 'NSCA-CSCS',
  experienceYears: 4,
  hourlyRate: 1000,
  status: 'Active' as Trainer['status'],
  photoUrl: '' as string,
  bio: '',
};

export function TrainersPage({
  currency,
  canManage,
  openCreateTrigger,
  onDataMutated,
}: TrainersPageProps) {
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Edit Trainer Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<Trainer | null>(null);
  const [formState, setFormState] = useState(INITIAL_TRAINER_FORM);
  const [submitting, setSubmitting] = useState(false);

  // Member Assignment Modal
  const [assignModalTrainer, setAssignModalTrainer] = useState<Trainer | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<number>(0);
  const [assigning, setAssigning] = useState(false);

  // Confirmation dialogs
  const [deleteTarget, setDeleteTarget] = useState<Trainer | null>(null);
  const [unassignTarget, setUnassignTarget] = useState<{ memberId: number; memberName: string } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [trainerList, memberList] = await Promise.all([
        api.getTrainers(search.trim() || undefined),
        canManage ? api.getMembers() : Promise.resolve([]),
      ]);
      setTrainers(trainerList);
      setMembers(memberList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load trainer roster.');
    } finally {
      setLoading(false);
    }
  }, [search, canManage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    if (openCreateTrigger > 0 && canManage) {
      setEditingTrainer(null);
      setFormState(INITIAL_TRAINER_FORM);
      setModalOpen(true);
    }
  }, [openCreateTrigger, canManage]);

  const openCreateModal = () => {
    setEditingTrainer(null);
    setFormState(INITIAL_TRAINER_FORM);
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (trainer: Trainer) => {
    setEditingTrainer(trainer);
    setFormState({
      fullName: trainer.fullName,
      email: trainer.email,
      phone: trainer.phone,
      specialty: trainer.specialty,
      certification: trainer.certification,
      experienceYears: trainer.experienceYears,
      hourlyRate: trainer.hourlyRate,
      status: trainer.status,
      photoUrl: trainer.photoUrl || '',
      bio: trainer.bio || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSaveTrainer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        fullName: formState.fullName.trim(),
        email: formState.email.trim(),
        phone: formState.phone.trim(),
        specialty: formState.specialty.trim(),
        certification: formState.certification.trim(),
        experienceYears: Number(formState.experienceYears),
        hourlyRate: Number(formState.hourlyRate),
        status: formState.status,
        photoUrl: formState.photoUrl.trim() || null,
        bio: formState.bio.trim() || null,
      };

      if (editingTrainer) {
        await api.updateTrainer(editingTrainer.id, payload);
        setNotice(`Updated trainer profile for ${payload.fullName}.`);
      } else {
        await api.createTrainer(payload);
        setNotice(`Added trainer ${payload.fullName} to the coaching roster.`);
      }
      setModalOpen(false);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save trainer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteTrainer = async () => {
    if (!deleteTarget) return;
    setConfirmBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteTrainer(deleteTarget.id);
      setNotice(`Removed ${deleteTarget.fullName} from the coaching roster.`);
      setDeleteTarget(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete trainer.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalTrainer || !selectedMemberId) return;
    setAssigning(true);
    setError(null);
    setNotice(null);
    try {
      await api.assignMemberTrainer(selectedMemberId, assignModalTrainer.id);
      const member = members.find((m) => m.id === selectedMemberId);
      setNotice(
        `Assigned ${member?.fullName || 'member'} to Coach ${assignModalTrainer.fullName}.`
      );
      setAssignModalTrainer(null);
      setSelectedMemberId(0);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to assign member.');
    } finally {
      setAssigning(false);
    }
  };

  const handleConfirmUnassignMember = async () => {
    if (!unassignTarget) return;
    setConfirmBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.assignMemberTrainer(unassignTarget.memberId, null);
      setNotice(`Unassigned ${unassignTarget.memberName} from their coach.`);
      setUnassignTarget(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to unassign member.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const totalTrainers = trainers.length;
  const activeTrainers = trainers.filter((t) => t.status === 'Active').length;
  const totalCoachedMembers = trainers.reduce(
    (sum, t) => sum + (t.assignedMembersCount || 0),
    0
  );
  const ratedTrainers = trainers.filter((t) => (t.reviewCount || 0) > 0);
  const avgRosterRating =
    ratedTrainers.length > 0
      ? ratedTrainers.reduce((sum, t) => sum + (t.averageRating || 0), 0) /
        ratedTrainers.length
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Trainers & Coaching Roster
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage certified strength coaches, athlete assignments, hourly rates, and member ratings.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Add Trainer</span>
          </button>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Total Coaches</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">{totalTrainers}</p>
          <p className="text-xs text-zinc-500 mt-1">{activeTrainers} currently active</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Coached Athletes</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#B8FF2C]">
            {totalCoachedMembers}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Assigned to personal trainers</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Roster Rating</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono tabular-nums text-2xl font-bold text-white">
              {avgRosterRating > 0 ? avgRosterRating.toFixed(1) : '—'}
            </p>
            <span className="text-xs text-zinc-500">/ 5.0</span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">Across verified reviews</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-500 uppercase tracking-wider font-medium">Avg Hourly Rate</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-white">
            {totalTrainers > 0
              ? formatCurrency(
                  trainers.reduce((sum, t) => sum + t.hourlyRate, 0) / totalTrainers,
                  currency
                )
              : '—'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">1-on-1 training sessions</p>
        </div>
      </div>

      {/* Feedback banners */}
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

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search coaches by name, specialty, or certification..."
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#121316] border border-[#23252C] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
        />
      </div>

      {/* Trainer Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-64 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse"
            />
          ))}
        </div>
      ) : trainers.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#121316] border border-[#23252C] text-center">
          <Users className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-zinc-200">No trainers matched your filter.</p>
          <p className="text-xs text-zinc-500 mt-1">
            Add your coaching staff to assign athletes, workout splits, and meal plans.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {trainers.map((trainer) => (
            <div
              key={trainer.id}
              className="p-6 rounded-xl bg-[#121316] border border-[#23252C] hover:border-[#323640] transition-colors flex flex-col justify-between gap-5"
            >
              <div className="space-y-4">
                {/* Top row: Avatar, Name, Rating & Actions */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <MemberAvatar name={trainer.fullName} photoUrl={trainer.photoUrl} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg font-semibold text-white truncate">
                          {trainer.fullName}
                        </h2>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {trainer.trainerCode}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#B8FF2C] mt-0.5">
                        {trainer.specialty}
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 text-xs text-zinc-400 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Award className="h-3.5 w-3.5 text-zinc-500" />
                          {trainer.certification}
                        </span>
                        <span className="font-mono tabular-nums">
                          {trainer.experienceYears} yrs exp
                        </span>
                        <span
                          className={
                            trainer.status === 'Active'
                              ? 'text-emerald-400 font-medium'
                              : trainer.status === 'On Leave'
                                ? 'text-amber-400 font-medium'
                                : 'text-zinc-500 font-medium'
                          }
                        >
                          {trainer.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 text-sm font-mono tabular-nums font-semibold text-white">
                      <Star className="h-4 w-4 text-[#B8FF2C] fill-[#B8FF2C]" />
                      <span>
                        {(trainer.reviewCount || 0) > 0
                          ? (trainer.averageRating || 0).toFixed(1)
                          : 'New'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5 font-mono tabular-nums">
                      {trainer.reviewCount || 0} reviews
                    </p>
                    <p className="text-xs font-mono tabular-nums text-zinc-300 mt-1">
                      {formatCurrency(trainer.hourlyRate, currency)}/hr
                    </p>
                  </div>
                </div>

                {trainer.bio && (
                  <p className="text-xs text-zinc-400 leading-relaxed">{trainer.bio}</p>
                )}

                {/* Contact Row */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-zinc-400 pt-2 border-t border-[#1D1F25]">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-zinc-500" />
                    {trainer.email}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Phone className="h-3.5 w-3.5 text-zinc-500" />
                    {trainer.phone}
                  </span>
                </div>

                {/* Assigned Members Roster */}
                <div className="pt-3 border-t border-[#1D1F25]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
                      Assigned Athletes ({trainer.assignedMembersCount || 0})
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignModalTrainer(trainer);
                          setSelectedMemberId(members[0]?.id || 0);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-[#B8FF2C] hover:underline font-medium"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Assign Member
                      </button>
                    )}
                  </div>
                  {trainer.assignedMembers && trainer.assignedMembers.length > 0 ? (
                    <div className="divide-y divide-[#1C1E24] rounded-lg border border-[#23252C] bg-[#0D0E11]">
                      {trainer.assignedMembers.map((m) => (
                        <div
                          key={m.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-zinc-200 font-medium truncate">{m.fullName}</span>
                            <span className="font-mono text-[11px] text-zinc-500">
                              {m.memberCode}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className={
                                m.status === 'Active'
                                  ? 'text-emerald-400 text-[11px]'
                                  : 'text-rose-400 text-[11px]'
                              }
                            >
                              {m.status}
                            </span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() =>
                                  setUnassignTarget({ memberId: m.id, memberName: m.fullName })
                                }
                                className="text-zinc-500 hover:text-rose-400 text-[11px]"
                                title="Remove coach assignment"
                              >
                                Unassign
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 italic">No athletes assigned yet.</p>
                  )}
                </div>
              </div>

              {/* Action Footer */}
              {canManage && (
                <div className="pt-3 border-t border-[#1D1F25] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(trainer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#22242C] border border-[#262830] text-xs text-zinc-200"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(trainer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-rose-950/50 border border-[#262830] hover:border-rose-500/40 text-xs text-zinc-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Trainer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121316] border border-[#262830] p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-[#23252C]">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                  {editingTrainer ? 'Edit Trainer Profile' : 'Add New Trainer'}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure credentials, specialty, session rate, and studio portrait.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1B1D24]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTrainer} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.fullName}
                    onChange={(e) => setFormState({ ...formState, fullName: e.target.value })}
                    placeholder="e.g., Vikram Rathore"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email</label>
                  <input
                    type="email"
                    required
                    value={formState.email}
                    onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                    placeholder="coach@ironcore.gym"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Phone</label>
                  <input
                    type="text"
                    required
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    placeholder="+91 98201 10101"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Primary Specialty
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.specialty}
                    onChange={(e) => setFormState({ ...formState, specialty: e.target.value })}
                    placeholder="Strength, HIIT, Fat Loss..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Certification
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.certification}
                    onChange={(e) => setFormState({ ...formState, certification: e.target.value })}
                    placeholder="NSCA-CSCS, ACE, NASM-CPT"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Exp (Years)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      required
                      value={formState.experienceYears}
                      onChange={(e) =>
                        setFormState({ ...formState, experienceYears: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Hourly Rate
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      required
                      value={formState.hourlyRate}
                      onChange={(e) =>
                        setFormState({ ...formState, hourlyRate: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Status</label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        status: e.target.value as Trainer['status'],
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Portrait URL (or select preset below)
                  </label>
                  <input
                    type="text"
                    value={formState.photoUrl}
                    onChange={(e) => setFormState({ ...formState, photoUrl: e.target.value })}
                    placeholder="/src/assets/images/..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              {/* Studio Portrait Presets */}
              <div>
                <p className="text-xs text-zinc-500 mb-2">Studio Portrait Presets</p>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {STUDIO_AVATARS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setFormState({ ...formState, photoUrl: preset.url })}
                      className={`p-1 rounded-lg border transition-colors ${
                        formState.photoUrl === preset.url
                          ? 'border-[#B8FF2C] bg-[#1A1E15]'
                          : 'border-[#262830] bg-[#0B0C0E] hover:border-zinc-500'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-10 w-10 rounded-md object-cover"
                      />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFormState({ ...formState, photoUrl: '' })}
                    className="px-3 py-2 rounded-lg border border-[#262830] text-xs text-zinc-400 hover:text-white"
                  >
                    Initials Only
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Coaching Bio
                </label>
                <textarea
                  rows={3}
                  value={formState.bio}
                  onChange={(e) => setFormState({ ...formState, bio: e.target.value })}
                  placeholder="Coaching philosophy, athletic background, and areas of specialization..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#18191E] text-xs font-medium text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving...'
                    : editingTrainer
                      ? 'Save Changes'
                      : 'Create Trainer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Member Modal */}
      {assignModalTrainer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#121316] border border-[#262830] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#23252C]">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-white">
                  Assign Athlete
                </h2>
                <p className="text-xs text-zinc-500">Coach: {assignModalTrainer.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalTrainer(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                aria-label="Close assignment modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAssignMember} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Select Member
                </label>
                <select
                  required
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value={0} disabled>
                    Choose an athlete...
                  </option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.memberCode})
                      {m.trainerName ? ` — Currently: ${m.trainerName}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalTrainer(null)}
                  className="px-4 py-2 rounded-lg bg-[#18191E] text-xs text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigning || !selectedMemberId}
                  className="px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-50"
                >
                  {assigning ? 'Assigning...' : 'Assign Coach'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove Trainer Profile"
        description="Are you sure you want to remove this coach from the roster? Assigned athletes will become unassigned."
        itemLabel={deleteTarget ? `${deleteTarget.fullName} (${deleteTarget.trainerCode})` : undefined}
        confirmLabel="Remove Coach"
        isLoading={confirmBusy}
        onConfirm={handleConfirmDeleteTrainer}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={unassignTarget !== null}
        title="Unassign Athlete"
        description="Remove this member's personal trainer assignment? You can reassign them to another coach at any time."
        itemLabel={unassignTarget?.memberName}
        confirmLabel="Unassign"
        variant="warning"
        isLoading={confirmBusy}
        onConfirm={handleConfirmUnassignMember}
        onCancel={() => setUnassignTarget(null)}
      />
    </div>
  );
}
