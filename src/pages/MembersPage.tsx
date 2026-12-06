import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Edit2,
  Eye,
  FileText,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MemberAvatar } from '../components/MemberAvatar';
import { MemberQrPass } from '../components/MemberQrPass';
import { PaginationBar } from '../components/PaginationBar';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/StateFeedback';
import { downloadPaymentInvoicePdf } from '../lib/pdfInvoice';
import { api } from '../services/api';
import {
  calculateClientExpiry,
  formatCurrency,
  formatTime,
  STUDIO_AVATARS,
  type Member,
  type MemberDetail,
  type MembershipPlan,
  type Trainer,
} from '../types/gym';

interface MembersPageProps {
  currency: string;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
  openCreateTrigger: number;
  inspectMemberId: number | null;
  onClearInspect: () => void;
  onDataMutated: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function MembersPage({
  currency,
  gymName,
  gymAddress,
  gymPhone,
  openCreateTrigger,
  inspectMemberId,
  onClearInspect,
  onDataMutated,
}: MembersPageProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Expired' | 'Suspended'>('All');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Create / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formState, setFormState] = useState({
    fullName: '',
    email: '',
    phone: '',
    gender: 'Male' as Member['gender'],
    age: 25,
    photoUrl: '',
    emergencyContact: '',
    notes: '',
    joiningDate: todayIso(),
    planId: 0,
    trainerId: 0,
    planStartDate: todayIso(),
    status: 'Active' as Member['status'],
    recordInitialPayment: true,
    paymentMethod: 'UPI' as 'Card' | 'Cash' | 'UPI' | 'Bank Transfer',
  });

  // Detail Drawer state
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchMembersAndPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [memberPage, planList, trainerList] = await Promise.all([
        api.getMembersPaginated({
          search: search.trim() || undefined,
          status: statusFilter,
          planId: planFilter !== 'all' ? Number(planFilter) : undefined,
          page,
          pageSize,
        }),
        api.getPlans(),
        api.getTrainers(),
      ]);
      setMembers(memberPage.items);
      setTotal(memberPage.total);
      setTotalPages(memberPage.totalPages);
      setPlans(planList);
      setTrainers(trainerList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, planFilter, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(fetchMembersAndPlans, 150);
    return () => clearTimeout(timer);
  }, [fetchMembersAndPlans]);

  const openCreateModal = useCallback(() => {
    setEditingMember(null);
    setFormError(null);
    const defaultPlanId = plans[0]?.id ?? 0;
    setFormState({
      fullName: '',
      email: '',
      phone: '',
      gender: 'Male',
      age: 26,
      photoUrl: '',
      emergencyContact: '',
      notes: '',
      joiningDate: todayIso(),
      planId: defaultPlanId,
      trainerId: 0,
      planStartDate: todayIso(),
      status: 'Active',
      recordInitialPayment: true,
      paymentMethod: 'Card',
    });
    setModalOpen(true);
  }, [plans]);

  useEffect(() => {
    if (openCreateTrigger > 0) {
      openCreateModal();
    }
  }, [openCreateTrigger, openCreateModal]);

  const openDetailDrawer = useCallback(async (id: number) => {
    setDetailLoading(true);
    try {
      const data = await api.getMemberDetail(id);
      setDetail(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load member details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (inspectMemberId) {
      openDetailDrawer(inspectMemberId);
      onClearInspect();
    }
  }, [inspectMemberId, openDetailDrawer, onClearInspect]);

  const openEditModal = (member: Member) => {
    setEditingMember(member);
    setFormError(null);
    setFormState({
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      gender: member.gender,
      age: member.age,
      photoUrl: member.photoUrl || '',
      emergencyContact: member.emergencyContact || '',
      notes: member.notes || '',
      joiningDate: member.joiningDate,
      planId: member.planId || plans[0]?.id || 0,
      trainerId: member.trainerId || 0,
      planStartDate: member.planStartDate,
      status: member.status,
      recordInitialPayment: false,
      paymentMethod: 'Card',
    });
    setModalOpen(true);
  };

  const selectedPlan = plans.find((p) => p.id === Number(formState.planId));
  const calculatedExpiryPreview = selectedPlan
    ? calculateClientExpiry(formState.planStartDate, selectedPlan.durationMonths)
    : '—';

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formState.planId) {
      setFormError('Please select a membership plan.');
      return;
    }
    setSaving(true);
    try {
      if (editingMember) {
        await api.updateMember(editingMember.id, {
          fullName: formState.fullName.trim(),
          email: formState.email.trim(),
          phone: formState.phone.trim(),
          gender: formState.gender,
          age: Number(formState.age),
          photoUrl: formState.photoUrl.trim() || null,
          emergencyContact: formState.emergencyContact.trim() || null,
          notes: formState.notes.trim() || null,
          joiningDate: formState.joiningDate,
          planId: Number(formState.planId),
          trainerId: formState.trainerId > 0 ? Number(formState.trainerId) : null,
          planStartDate: formState.planStartDate,
          status: formState.status,
        });
        setNotice(`Updated ${formState.fullName.trim()} successfully.`);
      } else {
        await api.createMember({
          fullName: formState.fullName.trim(),
          email: formState.email.trim(),
          phone: formState.phone.trim(),
          gender: formState.gender,
          age: Number(formState.age),
          photoUrl: formState.photoUrl.trim() || null,
          emergencyContact: formState.emergencyContact.trim() || null,
          notes: formState.notes.trim() || null,
          joiningDate: formState.joiningDate,
          planId: Number(formState.planId),
          trainerId: formState.trainerId > 0 ? Number(formState.trainerId) : null,
          planStartDate: formState.planStartDate,
          recordInitialPayment: formState.recordInitialPayment,
          paymentMethod: formState.paymentMethod,
        });
        setNotice(`Added ${formState.fullName.trim()} to IRONCORE.`);
      }
      setModalOpen(false);
      await fetchMembersAndPlans();
      onDataMutated();
      if (detail && editingMember && detail.id === editingMember.id) {
        openDetailDrawer(editingMember.id);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save member.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteMember(deleteTarget.id);
      setNotice(`Removed ${deleteTarget.fullName} (${deleteTarget.memberCode}).`);
      if (detail?.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      await fetchMembersAndPlans();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete member.');
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickCheckIn = async (memberId: number, memberName: string) => {
    try {
      await api.checkIn(memberId, 'Checked in from member profile');
      setNotice(`${memberName} checked in on the floor.`);
      openDetailDrawer(memberId);
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Member Directory
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Add, edit, search, and audit member profiles, plans, and automatic expiry dates.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Add Member</span>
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

      {error && <ErrorBanner message={error} onRetry={fetchMembersAndPlans} />}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, code, email, or phone..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#121316] border border-[#23252C] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C] overflow-x-auto max-w-full">
            {(['All', 'Active', 'Expired', 'Suspended'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-[#22242C] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by membership plan"
            value={planFilter}
            onChange={(e) => {
              setPlanFilter(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
          >
            <option value="all">All Plans</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Members List (Mobile Cards + Desktop Table + Pagination) */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : members.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No Matching Members"
            description="Adjust your search query or status filters, or enroll a new member to build your roster."
            action={
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Add Member</span>
              </button>
            }
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-[#1E2027] md:hidden">
              {members.map((member) => (
                <div key={member.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="md" />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openDetailDrawer(member.id)}
                          className="font-medium text-white hover:text-[#B8FF2C] text-left truncate block"
                        >
                          {member.fullName}
                        </button>
                        <p className="text-xs font-mono text-zinc-500 truncate">
                          {member.memberCode} · {member.phone}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>{member.planName || 'Unassigned'}</span>
                    <span className="font-mono text-zinc-500">Exp {member.planExpiryDate}</span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[#1C1E24]">
                    <button
                      type="button"
                      onClick={() => openDetailDrawer(member.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:bg-[#22242C]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(member)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-[#B8FF2C] hover:bg-[#22242C]"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(member)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-[#22242C]"
                      title="Delete Member"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#23252C] text-xs font-medium text-zinc-500">
                    <th className="py-3.5 px-5">Member</th>
                    <th className="py-3.5 px-4">Contact</th>
                    <th className="py-3.5 px-4">Demographics</th>
                    <th className="py-3.5 px-4">Plan & Validity</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2027] text-sm">
                  {members.map((member) => (
                    <tr key={member.id} className="hover:bg-[#17181E] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <MemberAvatar name={member.fullName} photoUrl={member.photoUrl} size="md" />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openDetailDrawer(member.id)}
                              className="font-medium text-zinc-100 hover:text-[#B8FF2C] text-left truncate block transition-colors"
                            >
                              {member.fullName}
                            </button>
                            <p className="text-xs font-mono text-zinc-500 tabular-nums">
                              {member.memberCode} · Joined {member.joiningDate}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs text-zinc-200">{member.phone}</p>
                        <p className="text-xs text-zinc-500 truncate max-w-[200px]">{member.email}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-400">
                        {member.gender} · <span className="font-mono tabular-nums">{member.age} yrs</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-medium text-zinc-200">
                          {member.planName || 'Unassigned'}
                        </p>
                        <p className="text-xs font-mono text-zinc-500 tabular-nums">
                          Exp {member.planExpiryDate}
                        </p>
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
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailDrawer(member.id)}
                            title="View Details"
                            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-[#22242C] transition-colors"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(member)}
                            title="Edit Member"
                            className="p-2 rounded-lg text-zinc-400 hover:text-[#B8FF2C] hover:bg-[#22242C] transition-colors"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(member)}
                            title="Delete Member"
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-[#22242C] transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          itemLabel="members"
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Add / Edit Member Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121316] border border-[#2A2D37]">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between sticky top-0 bg-[#121316] z-10">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                {editingMember ? `Edit ${editingMember.fullName}` : 'Enroll New Member'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1D1F26]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="p-6 space-y-5">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={formState.fullName}
                    onChange={(e) => setFormState({ ...formState, fullName: e.target.value })}
                    placeholder="Rohan Sharma"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={formState.email}
                    onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                    placeholder="rohan.sharma@example.com"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Phone Number</label>
                  <input
                    type="tel"
                    required
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    placeholder="+91 98201 44810"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Gender</label>
                    <select
                      value={formState.gender}
                      onChange={(e) =>
                        setFormState({ ...formState, gender: e.target.value as Member['gender'] })
                      }
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Non-Binary">Non-Binary</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Age</label>
                    <input
                      type="number"
                      required
                      min={14}
                      max={100}
                      value={formState.age}
                      onChange={(e) => setFormState({ ...formState, age: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                </div>
              </div>

              {/* Membership Plan & Auto-Expiry */}
              <div className="pt-4 border-t border-[#23252C] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Membership Plan
                    </label>
                    <select
                      required
                      value={formState.planId}
                      onChange={(e) => setFormState({ ...formState, planId: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrency(p.price, currency)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Plan Start Date
                    </label>
                    <input
                      type="date"
                      required
                      value={formState.planStartDate}
                      onChange={(e) => setFormState({ ...formState, planStartDate: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Auto-Calculated Expiry
                    </label>
                    <div className="px-3.5 py-2.5 rounded-lg bg-[#16181F] border border-[#262830] text-sm font-mono tabular-nums text-[#B8FF2C]">
                      {calculatedExpiryPreview}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Joining Date
                    </label>
                    <input
                      type="date"
                      required
                      value={formState.joiningDate}
                      onChange={(e) => setFormState({ ...formState, joiningDate: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                    />
                  </div>
                  {editingMember ? (
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Account Status
                      </label>
                      <select
                        value={formState.status}
                        onChange={(e) =>
                          setFormState({ ...formState, status: e.target.value as Member['status'] })
                        }
                        className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                      >
                        <option value="Active">Active</option>
                        <option value="Expired">Expired</option>
                        <option value="Suspended">Suspended</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Initial Payment Method
                      </label>
                      <div className="flex items-center gap-3">
                        <select
                          value={formState.paymentMethod}
                          disabled={!formState.recordInitialPayment}
                          onChange={(e) =>
                            setFormState({
                              ...formState,
                              paymentMethod: e.target.value as typeof formState.paymentMethod,
                            })
                          }
                          className="flex-1 px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white disabled:opacity-50 focus:outline-none focus:border-[#B8FF2C]"
                        >
                          <option value="Card">Card</option>
                          <option value="Cash">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                        <label className="flex items-center gap-2 text-xs text-zinc-300 whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={formState.recordInitialPayment}
                            onChange={(e) =>
                              setFormState({ ...formState, recordInitialPayment: e.target.checked })
                            }
                            className="accent-[#B8FF2C]"
                          />
                          <span>Log Paid</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Profile Photo Picker */}
              <div className="pt-4 border-t border-[#23252C] space-y-3">
                <label className="block text-xs font-medium text-zinc-300">
                  Member Profile Photo (Optional Studio Preset or HTTPS URL)
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormState({ ...formState, photoUrl: '' })}
                    className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                      formState.photoUrl === ''
                        ? 'border-[#B8FF2C] text-[#B8FF2C] bg-[#181B14]'
                        : 'border-[#262830] text-zinc-400 hover:text-white'
                    }`}
                  >
                    Initials Only
                  </button>
                  {STUDIO_AVATARS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setFormState({ ...formState, photoUrl: preset.url })}
                      className={`p-1 rounded-lg border transition-colors ${
                        formState.photoUrl === preset.url
                          ? 'border-[#B8FF2C] bg-[#181B14]'
                          : 'border-[#262830] hover:border-zinc-500'
                      }`}
                      title={preset.label}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-md object-cover"
                      />
                    </button>
                  ))}
                  <input
                    type="url"
                    value={formState.photoUrl.startsWith('http') ? formState.photoUrl : ''}
                    onChange={(e) => setFormState({ ...formState, photoUrl: e.target.value })}
                    placeholder="Or paste https:// image URL"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Assigned Trainer
                  </label>
                  <select
                    value={formState.trainerId}
                    onChange={(e) => setFormState({ ...formState, trainerId: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value={0}>Unassigned</option>
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName} ({t.specialty})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Emergency Contact
                  </label>
                  <input
                    type="text"
                    value={formState.emergencyContact}
                    onChange={(e) => setFormState({ ...formState, emergencyContact: e.target.value })}
                    placeholder="Name & phone number"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Training Notes
                  </label>
                  <input
                    type="text"
                    value={formState.notes}
                    onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                    placeholder="Goals, preferences, or medical notes"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#23252C] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] hover:bg-[#22242C] border border-[#262830]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingMember ? 'Save Changes' : 'Enroll Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member Detail Slide-Over Drawer */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-[#0E0F12] border-l border-[#23252C] h-full overflow-y-auto p-6 space-y-6">
            {detailLoading || !detail ? (
              <div className="space-y-4">
                <div className="h-16 rounded-lg bg-[#18191E] animate-pulse" />
                <div className="h-40 rounded-lg bg-[#18191E] animate-pulse" />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <MemberAvatar name={detail.fullName} photoUrl={detail.photoUrl} size="lg" />
                    <div>
                      <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                        {detail.fullName}
                      </h2>
                      <p className="text-xs font-mono text-zinc-400">
                        {detail.memberCode} ·{' '}
                        <span
                          className={
                            detail.status === 'Active'
                              ? 'text-emerald-400'
                              : detail.status === 'Expired'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }
                        >
                          {detail.status}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetail(null)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1B1D24]"
                    aria-label="Close member details"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleQuickCheckIn(detail.id, detail.fullName)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57]"
                  >
                    <CalendarCheck className="h-4 w-4" />
                    <span>Check In Today</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(detail)}
                    className="px-4 py-2.5 rounded-lg bg-[#18191E] border border-[#262830] text-xs font-medium text-white hover:bg-[#22242C]"
                  >
                    Edit Profile
                  </button>
                </div>

                {/* Member QR Attendance Pass */}
                <MemberQrPass
                  memberCode={detail.memberCode}
                  fullName={detail.fullName}
                  planName={detail.planName}
                  status={detail.status}
                  expiryDate={detail.planExpiryDate}
                  compact
                />

                {/* Member Information Grid */}
                <div className="grid grid-cols-2 gap-4 py-4 border-y border-[#23252C] text-xs">
                  <div>
                    <p className="text-zinc-500">Email</p>
                    <p className="text-zinc-200 mt-0.5 break-all">{detail.email}</p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Phone</p>
                    <p className="text-zinc-200 mt-0.5 font-mono">{detail.phone}</p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Demographics</p>
                    <p className="text-zinc-200 mt-0.5">
                      {detail.gender} · {detail.age} years
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Assigned Trainer</p>
                    <p className="text-zinc-200 mt-0.5">{detail.trainerName || 'Unassigned'}</p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Current Plan</p>
                    <p className="text-[#B8FF2C] font-medium mt-0.5">
                      {detail.planName || 'Unassigned'}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Validity Window</p>
                    <p className="text-zinc-200 mt-0.5 font-mono tabular-nums">
                      {detail.planStartDate} → {detail.planExpiryDate}
                    </p>
                  </div>
                  {detail.emergencyContact && (
                    <div className="col-span-2">
                      <p className="text-zinc-500">Emergency Contact</p>
                      <p className="text-zinc-200 mt-0.5">{detail.emergencyContact}</p>
                    </div>
                  )}
                  {detail.notes && (
                    <div className="col-span-2">
                      <p className="text-zinc-500">Notes</p>
                      <p className="text-zinc-300 mt-0.5 leading-relaxed">{detail.notes}</p>
                    </div>
                  )}
                </div>

                {/* Recent Attendance */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-300">
                    Recent Attendance ({detail.attendance.length})
                  </h3>
                  {detail.attendance.length === 0 ? (
                    <p className="text-xs text-zinc-500">No check-in history recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[#1E2027] border border-[#23252C] rounded-lg bg-[#121316]">
                      {detail.attendance.slice(0, 6).map((a) => (
                        <div key={a.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-mono text-zinc-300 tabular-nums">{a.attendanceDate}</span>
                          <span className="font-mono text-zinc-400 tabular-nums">
                            {formatTime(a.checkInTime)} — {a.checkOutTime ? formatTime(a.checkOutTime) : 'On floor'}
                          </span>
                          <span className="font-mono text-zinc-500 tabular-nums">
                            {a.durationMinutes ? `${a.durationMinutes}m` : 'Active'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Payment History */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-300">
                    Payment History ({detail.payments.length})
                  </h3>
                  {detail.payments.length === 0 ? (
                    <p className="text-xs text-zinc-500">No invoices logged for this member.</p>
                  ) : (
                    <div className="divide-y divide-[#1E2027] border border-[#23252C] rounded-lg bg-[#121316]">
                      {detail.payments.slice(0, 6).map((p) => (
                        <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-mono text-zinc-200">{p.invoiceNumber}</p>
                            <p className="text-zinc-500">
                              {p.paymentDate} · {p.paymentMethod}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="font-mono text-zinc-100 tabular-nums">
                                {formatCurrency(p.amount, currency)}
                              </p>
                              <p
                                className={
                                  p.status === 'Paid'
                                    ? 'text-emerald-400'
                                    : p.status === 'Pending'
                                      ? 'text-amber-400'
                                      : 'text-rose-400'
                                }
                              >
                                {p.status}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                downloadPaymentInvoicePdf({
                                  invoiceNumber: p.invoiceNumber,
                                  paymentDate: p.paymentDate,
                                  memberName: detail.fullName,
                                  memberCode: detail.memberCode,
                                  planName: p.planName || detail.planName || 'Membership',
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
                              title="Download PDF Invoice"
                              className="p-1.5 rounded-md text-zinc-400 hover:text-[#B8FF2C] hover:bg-[#1E2028]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Member Record"
        description="Permanently remove this member along with their attendance, workouts, progress, and payment history? This cannot be undone."
        itemLabel={deleteTarget ? `${deleteTarget.fullName} (${deleteTarget.memberCode})` : undefined}
        confirmLabel="Delete Member"
        isLoading={deleting}
        onConfirm={handleDeleteMember}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
