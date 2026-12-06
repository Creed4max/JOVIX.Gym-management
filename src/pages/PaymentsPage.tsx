import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, FileText, Plus, Search, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PaginationBar } from '../components/PaginationBar';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/StateFeedback';
import { downloadPaymentInvoicePdf } from '../lib/pdfInvoice';
import { api } from '../services/api';
import {
  formatCurrency,
  type Member,
  type MembershipPlan,
  type PaymentRecord,
} from '../types/gym';

interface PaymentsPageProps {
  currency: string;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
  openCreateTrigger: number;
  onDataMutated: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function PaymentsPage({
  currency,
  gymName,
  gymAddress,
  gymPhone,
  openCreateTrigger,
  onDataMutated,
}: PaymentsPageProps) {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Paid' | 'Pending' | 'Refunded'>('All');
  const [methodFilter, setMethodFilter] = useState<string>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({
    monthlyCollected: 0,
    totalCollected: 0,
    pendingAmount: 0,
    totalCount: 0,
  });

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<PaymentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Record Payment Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState({
    memberId: 0,
    planId: 0,
    amount: 1499,
    paymentMethod: 'UPI' as PaymentRecord['paymentMethod'],
    paymentDate: todayIso(),
    status: 'Paid' as PaymentRecord['status'],
    notes: '',
  });

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payPage, memberRows, planRows] = await Promise.all([
        api.getPaymentsPaginated({
          search: search.trim() || undefined,
          status: statusFilter,
          method: methodFilter,
          page,
          pageSize,
        }),
        api.getMembers(),
        api.getPlans(),
      ]);
      setPayments(payPage.items);
      setTotal(payPage.total);
      setTotalPages(payPage.totalPages);
      setSummary(payPage.summary);
      setMembers(memberRows);
      setPlans(planRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, methodFilter, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(loadPayments, 150);
    return () => clearTimeout(timer);
  }, [loadPayments]);

  const openModal = useCallback(() => {
    const firstMember = members[0];
    const matchedPlan = plans.find((p) => p.id === firstMember?.planId) || plans[0];
    setFormState({
      memberId: firstMember?.id ?? 0,
      planId: matchedPlan?.id ?? 0,
      amount: matchedPlan?.price ?? 1499,
      paymentMethod: 'UPI',
      paymentDate: todayIso(),
      status: 'Paid',
      notes: '',
    });
    setModalOpen(true);
  }, [members, plans]);

  useEffect(() => {
    if (openCreateTrigger > 0) {
      openModal();
    }
  }, [openCreateTrigger, openModal]);

  const handlePlanSelect = (planId: number) => {
    const found = plans.find((p) => p.id === planId);
    setFormState((prev) => ({
      ...prev,
      planId,
      amount: found ? found.price : prev.amount,
    }));
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.memberId) return;
    setSaving(true);
    setError(null);
    try {
      const created = await api.createPayment({
        memberId: Number(formState.memberId),
        planId: formState.planId > 0 ? Number(formState.planId) : null,
        amount: Number(formState.amount),
        paymentMethod: formState.paymentMethod,
        paymentDate: formState.paymentDate,
        status: formState.status,
        notes: formState.notes.trim() || null,
      });
      setNotice(`Recorded invoice ${created.invoiceNumber} (${formatCurrency(created.amount, currency)}).`);
      setModalOpen(false);
      await loadPayments();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: number, status: PaymentRecord['status']) => {
    setError(null);
    try {
      await api.updatePaymentStatus(id, status);
      setNotice(`Updated payment status to ${status}.`);
      await loadPayments();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update payment status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deletePayment(deleteTarget.id);
      setNotice(`Deleted invoice ${deleteTarget.invoiceNumber}.`);
      setDeleteTarget(null);
      await loadPayments();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete payment.');
    } finally {
      setDeleting(false);
    }
  };

  const currentMonth = todayIso().slice(0, 7);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Payments & Revenue Ledger
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Record member invoices, monitor payment methods, download PDF receipts, and reconcile revenue.
          </p>
        </div>
        <button
          type="button"
          onClick={openModal}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Record Payment</span>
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

      {error && <ErrorBanner message={error} onRetry={loadPayments} />}

      {/* Financial Summary Strip (DB-wide filtered totals) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">This Month ({currentMonth})</p>
          <p className="font-mono text-2xl font-semibold text-[#B8FF2C] tabular-nums mt-2">
            {formatCurrency(summary.monthlyCollected, currency)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Paid invoices this month</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Total Collected</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {formatCurrency(summary.totalCollected, currency)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">All filtered paid invoices</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Pending Invoices</p>
          <p className="font-mono text-2xl font-semibold text-amber-400 tabular-nums mt-2">
            {formatCurrency(summary.pendingAmount, currency)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Awaiting settlement</p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Transactions</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {summary.totalCount.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Matching invoice records</p>
        </div>
      </section>

      {/* Filter Bar */}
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
            placeholder="Search invoice #, member name, or code..."
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C] overflow-x-auto max-w-full">
            {(['All', 'Paid', 'Pending', 'Refunded'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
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
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 rounded-lg bg-[#121316] border border-[#23252C] text-xs font-medium text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
          >
            <option value="All">All Methods</option>
            <option value="Card">Card</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Bank Transfer">Bank Transfer</option>
          </select>
        </div>
      </div>

      {/* Ledger List (Mobile Cards + Desktop Table + Pagination) */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : payments.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No Payment Records Found"
            description="No invoices match your active filters. Try clearing filters or record a new payment."
            action={
              <button
                type="button"
                onClick={openModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Record Payment</span>
              </button>
            }
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-[#1E2027] md:hidden">
              {payments.map((payment) => (
                <div key={payment.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{payment.memberName}</p>
                      <p className="text-xs font-mono text-zinc-500">
                        {payment.invoiceNumber} · {payment.paymentDate}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-semibold text-[#B8FF2C] tabular-nums shrink-0">
                      {formatCurrency(payment.amount, currency)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>
                      {payment.planName || 'Custom'} · {payment.paymentMethod}
                    </span>
                    <select
                      aria-label={`Payment status for ${payment.invoiceNumber}`}
                      value={payment.status}
                      onChange={(e) =>
                        handleStatusChange(payment.id, e.target.value as PaymentRecord['status'])
                      }
                      className={`bg-transparent text-xs font-medium focus:outline-none cursor-pointer ${
                        payment.status === 'Paid'
                          ? 'text-emerald-400'
                          : payment.status === 'Pending'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      <option value="Paid" className="bg-[#121316] text-emerald-400">
                        Paid
                      </option>
                      <option value="Pending" className="bg-[#121316] text-amber-400">
                        Pending
                      </option>
                      <option value="Refunded" className="bg-[#121316] text-rose-400">
                        Refunded
                      </option>
                    </select>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#1C1E24]">
                    <button
                      type="button"
                      onClick={() =>
                        downloadPaymentInvoicePdf({
                          invoiceNumber: payment.invoiceNumber,
                          paymentDate: payment.paymentDate,
                          memberName: payment.memberName || 'Member',
                          memberCode: payment.memberCode || 'IC',
                          planName: payment.planName || 'Membership',
                          amount: payment.amount,
                          paymentMethod: payment.paymentMethod,
                          status: payment.status,
                          notes: payment.notes,
                          currency,
                          gymName,
                          gymAddress,
                          gymPhone,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-[#B8FF2C] hover:bg-[#22242C]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>PDF Invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(payment)}
                      title="Delete payment record"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-[#22242C]"
                    >
                      <Trash2 className="h-4 w-4" />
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
                    <th className="py-3.5 px-5">Invoice</th>
                    <th className="py-3.5 px-4">Member</th>
                    <th className="py-3.5 px-4">Plan</th>
                    <th className="py-3.5 px-4">Method</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2027] text-sm">
                  {payments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-[#17181E] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs text-zinc-200">
                        {payment.invoiceNumber}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-sm font-medium text-zinc-100">{payment.memberName}</p>
                        <p className="text-xs font-mono text-zinc-500">{payment.memberCode}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-300">
                        {payment.planName || 'Custom'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-400">{payment.paymentMethod}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-zinc-400 tabular-nums">
                        {payment.paymentDate}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-sm font-medium text-zinc-100 text-right tabular-nums">
                        {formatCurrency(payment.amount, currency)}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Payment status for ${payment.invoiceNumber}`}
                          value={payment.status}
                          onChange={(e) =>
                            handleStatusChange(payment.id, e.target.value as PaymentRecord['status'])
                          }
                          className={`bg-transparent text-xs font-medium focus:outline-none cursor-pointer ${
                            payment.status === 'Paid'
                              ? 'text-emerald-400'
                              : payment.status === 'Pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        >
                          <option value="Paid" className="bg-[#121316] text-emerald-400">
                            Paid
                          </option>
                          <option value="Pending" className="bg-[#121316] text-amber-400">
                            Pending
                          </option>
                          <option value="Refunded" className="bg-[#121316] text-rose-400">
                            Refunded
                          </option>
                        </select>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              downloadPaymentInvoicePdf({
                                invoiceNumber: payment.invoiceNumber,
                                paymentDate: payment.paymentDate,
                                memberName: payment.memberName || 'Member',
                                memberCode: payment.memberCode || 'IC',
                                planName: payment.planName || 'Membership',
                                amount: payment.amount,
                                paymentMethod: payment.paymentMethod,
                                status: payment.status,
                                notes: payment.notes,
                                currency,
                                gymName,
                                gymAddress,
                                gymPhone,
                              })
                            }
                            title="Download PDF Invoice"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-[#B8FF2C] hover:bg-[#22242C] transition-colors whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(payment)}
                            title="Delete payment record"
                            className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-[#22242C]"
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
          itemLabel="invoices"
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Record Payment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl bg-[#121316] border border-[#2A2D37] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                Record Payment
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Member</label>
                <select
                  required
                  value={formState.memberId}
                  onChange={(e) => setFormState({ ...formState, memberId: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.memberCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Associated Plan
                  </label>
                  <select
                    value={formState.planId}
                    onChange={(e) => handlePlanSelect(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value={0}>Custom / One-Off Charge</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatCurrency(p.price, currency)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={formState.amount}
                    onChange={(e) => setFormState({ ...formState, amount: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Method</label>
                  <select
                    value={formState.paymentMethod}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        paymentMethod: e.target.value as PaymentRecord['paymentMethod'],
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={formState.paymentDate}
                    onChange={(e) => setFormState({ ...formState, paymentDate: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Status</label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        status: e.target.value as PaymentRecord['status'],
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                    <option value="Refunded">Refunded</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Notes</label>
                <input
                  type="text"
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  placeholder="Optional reference or receipt note"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div className="pt-3 border-t border-[#23252C] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] border border-[#262830]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {saving ? 'Recording...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Payment Invoice"
        description="Are you sure you want to permanently delete this invoice from the revenue ledger? Dashboard totals will be recalculated."
        itemLabel={
          deleteTarget
            ? `${deleteTarget.invoiceNumber} · ${deleteTarget.memberName || 'Member'} (${formatCurrency(deleteTarget.amount, currency)})`
            : undefined
        }
        confirmLabel="Delete Invoice"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
