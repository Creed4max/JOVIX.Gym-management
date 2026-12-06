import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Loader2, Mail, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorBanner } from '../components/StateFeedback';
import { useAuth } from '../context/AuthContext';
import { GmailAuthRequiredError, sendMemberReminderEmail } from '../lib/gmail';
import { api } from '../services/api';
import type { Member, NotificationItem } from '../types/gym';

interface NotificationsPageProps {
  onNotificationsChanged: () => void;
  canManage: boolean;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
}

interface DispatchDraft {
  notificationId?: number;
  memberId: number;
  memberName: string;
  memberCode: string;
  memberEmail: string;
  dueDate?: string;
  subject: string;
  message: string;
  channel: 'In-App & Email' | 'SMS & In-App' | 'Email';
  isNewManual?: boolean;
}

function GoogleSignInButton({
  onClick,
  disabled,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-lg bg-white text-[#1F1F1F] hover:bg-zinc-100 border border-[#747775]/40 text-xs font-medium shadow-xs disabled:opacity-60 transition-colors cursor-pointer"
    >
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function NotificationsPage({
  onNotificationsChanged,
  canManage,
  gymName,
  gymAddress,
  gymPhone,
}: NotificationsPageProps) {
  const { gmailConnected, gmailEmail, connectGmail, clearGmailConnection } = useAuth();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Unread' | 'Sent' | 'Read'>('All');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Gmail Dispatch Confirmation Modal (Required before sending emails via Gmail API)
  const [dispatchDraft, setDispatchDraft] = useState<DispatchDraft | null>(null);
  const [dispatchingEmail, setDispatchingEmail] = useState(false);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  // Send Manual Reminder Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [formState, setFormState] = useState({
    memberId: 0,
    title: 'Membership Renewal Reminder',
    message: '',
    channel: 'In-App & Email' as 'In-App & Email' | 'SMS & In-App' | 'Email',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [notifRows, memberRows] = await Promise.all([
        api.getNotifications({ status: statusFilter }),
        canManage ? api.getMembers() : Promise.resolve([]),
      ]);
      setItems(notifRows);
      setMembers(memberRows);
      if (memberRows[0]) {
        setFormState((prev) => (prev.memberId === 0 ? { ...prev, memberId: memberRows[0].id } : prev));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load expiry notifications.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, canManage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAutoSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await api.syncNotifications();
      setNotice(
        res.createdCount > 0
          ? `Generated ${res.createdCount} new automatic expiry reminders.`
          : 'All expiring and expired memberships already have up-to-date reminders.'
      );
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Auto-sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleMarkRead = async (id: number) => {
    setError(null);
    try {
      await api.updateNotificationStatus(id, 'Read');
      setNotice('Marked as read.');
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const openDispatchEmailDialog = (item: NotificationItem) => {
    setDispatchError(null);
    setDispatchDraft({
      notificationId: item.id,
      memberId: item.memberId,
      memberName: item.memberName,
      memberCode: item.memberCode,
      memberEmail: item.memberEmail,
      dueDate: item.dueDate,
      subject: item.title,
      message: item.message,
      channel: 'In-App & Email',
      isNewManual: false,
    });
  };

  const handleConnectGmail = async () => {
    setConnectingGmail(true);
    setDispatchError(null);
    setError(null);
    try {
      const email = await connectGmail();
      setNotice(
        email
          ? `Connected Gmail (${email}) for sending member reminders.`
          : 'Connected Gmail for sending member reminders.'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed. Please try again.';
      if (dispatchDraft) {
        setDispatchError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleConfirmSendEmail = async () => {
    if (!dispatchDraft) return;
    setDispatchingEmail(true);
    setDispatchError(null);
    setError(null);

    try {
      const result = await sendMemberReminderEmail({
        toEmail: dispatchDraft.memberEmail,
        toName: dispatchDraft.memberName,
        subject: dispatchDraft.subject.trim(),
        bodyText: dispatchDraft.message.trim(),
        memberCode: dispatchDraft.memberCode,
        dueDate: dispatchDraft.dueDate,
        gymName,
        gymAddress,
        gymPhone,
      });

      if (dispatchDraft.isNewManual) {
        await api.sendManualReminder({
          memberId: dispatchDraft.memberId,
          title: dispatchDraft.subject.trim(),
          message: dispatchDraft.message.trim(),
          channel: dispatchDraft.channel,
        });
      } else if (dispatchDraft.notificationId) {
        await api.updateNotificationStatus(dispatchDraft.notificationId, 'Sent');
      }

      const recipientSummary = `${dispatchDraft.memberName} (${dispatchDraft.memberEmail})`;
      setDispatchDraft(null);
      setNotice(
        result.senderEmail
          ? `Reminder email sent to ${recipientSummary} from ${result.senderEmail}.`
          : `Reminder email sent to ${recipientSummary}.`
      );
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      if (err instanceof GmailAuthRequiredError) {
        clearGmailConnection();
        setDispatchError(err.message);
      } else {
        setDispatchError(err instanceof Error ? err.message : 'Failed to send reminder email.');
      }
    } finally {
      setDispatchingEmail(false);
    }
  };

  const handleMarkSentWithoutEmail = async () => {
    if (!dispatchDraft) return;
    setDispatchingEmail(true);
    setDispatchError(null);
    try {
      if (dispatchDraft.isNewManual) {
        await api.sendManualReminder({
          memberId: dispatchDraft.memberId,
          title: dispatchDraft.subject.trim(),
          message: dispatchDraft.message.trim(),
          channel: dispatchDraft.channel,
        });
      } else if (dispatchDraft.notificationId) {
        await api.updateNotificationStatus(dispatchDraft.notificationId, 'Sent');
      }
      setDispatchDraft(null);
      setNotice('Reminder marked as dispatched in log (no email sent).');
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to update reminder.');
    } finally {
      setDispatchingEmail(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotice('All unread notifications marked as read.');
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to mark all read.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteNotification(deleteTarget.id);
      setNotice('Notification removed.');
      setDeleteTarget(null);
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSendManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.memberId) return;

    const targetMember = members.find((m) => m.id === Number(formState.memberId));
    const includesEmail =
      formState.channel === 'In-App & Email' || formState.channel === 'Email';

    if (includesEmail && targetMember) {
      setModalOpen(false);
      setDispatchError(null);
      setDispatchDraft({
        memberId: targetMember.id,
        memberName: targetMember.fullName,
        memberCode: targetMember.memberCode,
        memberEmail: targetMember.email,
        dueDate: targetMember.planExpiryDate,
        subject: formState.title.trim(),
        message: formState.message.trim(),
        channel: formState.channel,
        isNewManual: true,
      });
      setFormState((prev) => ({ ...prev, message: '' }));
      return;
    }

    setSending(true);
    setError(null);
    try {
      await api.sendManualReminder({
        memberId: Number(formState.memberId),
        title: formState.title.trim(),
        message: formState.message.trim(),
        channel: formState.channel,
      });
      setModalOpen(false);
      setFormState((prev) => ({ ...prev, message: '' }));
      setNotice('Custom renewal reminder sent and logged.');
      await loadData();
      onNotificationsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send reminder.');
    } finally {
      setSending(false);
    }
  };

  const unreadCount = items.filter((n) => n.status === 'Unread').length;
  const expiredAlerts = items.filter((n) => n.type === 'expired_alert').length;
  const upcomingAlerts = items.filter((n) => n.type === 'expiry_reminder').length;
  const sentCount = items.filter((n) => n.status === 'Sent').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Expiry Notifications & Reminders
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Automatic 30-day renewal reminders, overdue alerts, and direct Gmail outreach to members.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManage && (
            <>
              {!gmailConnected && (
                <GoogleSignInButton
                  onClick={() => void handleConnectGmail()}
                  disabled={connectingGmail}
                  label={connectingGmail ? 'Connecting...' : 'Sign in with Google'}
                />
              )}
              <button
                type="button"
                onClick={handleAutoSync}
                disabled={syncing}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#121316] border border-[#262830] text-xs font-medium text-zinc-200 hover:border-[#3A3E4A] whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Scan Expiries</span>
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Reminder</span>
              </button>
            </>
          )}
        </div>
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

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Unread Alerts</p>
          <p className="font-mono text-2xl font-semibold text-[#B8FF2C] tabular-nums mt-2">
            {unreadCount}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Expired Plans</p>
          <p className="font-mono text-2xl font-semibold text-rose-400 tabular-nums mt-2">
            {expiredAlerts}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Expiring Within 30d</p>
          <p className="font-mono text-2xl font-semibold text-amber-400 tabular-nums mt-2">
            {upcomingAlerts}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C]">
          <p className="text-xs text-zinc-400">Dispatched Reminders</p>
          <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-2">
            {sentCount}
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C]">
          {(['All', 'Unread', 'Sent', 'Read'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                statusFilter === st ? 'bg-[#22242C] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4">
          {canManage && gmailConnected && gmailEmail && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Mail className="h-3.5 w-3.5 text-[#B8FF2C]" />
              <span>Sending via {gmailEmail}</span>
            </span>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-[#B8FF2C]"
            >
              <CheckCheck className="h-4 w-4" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
      </div>

      {/* Notification Feed */}
      <div className="rounded-xl bg-[#121316] border border-[#23252C] divide-y divide-[#1E2027]">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 rounded-lg bg-[#18191E] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No Notifications In This View"
            description="Automatic reminders are generated whenever a membership expires or approaches 30 days remaining."
          />
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#16171C] transition-colors"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-medium ${
                      item.type === 'expired_alert'
                        ? 'text-rose-400'
                        : item.type === 'expiry_reminder'
                          ? 'text-amber-400'
                          : 'text-[#B8FF2C]'
                    }`}
                  >
                    {item.type === 'expired_alert'
                      ? 'Expired Plan'
                      : item.type === 'expiry_reminder'
                        ? 'Upcoming Renewal'
                        : 'Direct Reminder'}
                  </span>
                  <span className="text-zinc-600">·</span>
                  <span className="font-mono text-zinc-400 tabular-nums">Due {item.dueDate}</span>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-500">{item.channel}</span>
                  <span className="text-zinc-600">·</span>
                  <span
                    className={
                      item.status === 'Unread'
                        ? 'text-[#B8FF2C] font-medium'
                        : item.status === 'Sent'
                          ? 'text-emerald-400'
                          : 'text-zinc-500'
                    }
                  >
                    {item.status}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="text-xs text-zinc-400 leading-relaxed">{item.message}</p>
                <p className="text-xs font-mono text-zinc-500 break-all">
                  {item.memberName} ({item.memberCode}) · {item.memberEmail} · {item.memberPhone}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canManage && item.status !== 'Sent' && (
                  <button
                    type="button"
                    onClick={() => openDispatchEmailDialog(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#232630] border border-[#2C2F3A] text-xs font-medium text-[#B8FF2C] whitespace-nowrap"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Dispatch Reminder</span>
                  </button>
                )}
                {item.status === 'Unread' && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#232630] border border-[#2C2F3A] text-xs text-zinc-300 whitespace-nowrap"
                  >
                    Mark Read
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    title="Delete notification"
                    className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-[#22242C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Confirm & Send Gmail Reminder Modal */}
      {dispatchDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispatch-email-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#121316] border border-[#2A2D37] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Mail className="h-5 w-5 text-[#B8FF2C] shrink-0" />
                <h2
                  id="dispatch-email-title"
                  className="font-[family-name:var(--font-display)] text-2xl font-bold text-white"
                >
                  Confirm & Send Email Reminder
                </h2>
              </div>
              <button
                type="button"
                disabled={dispatchingEmail}
                onClick={() => setDispatchDraft(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white disabled:opacity-50"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-lg bg-[#0B0C0E] border border-[#23252C] space-y-1 text-xs">
                <p className="text-zinc-400">
                  Recipient:{' '}
                  <span className="text-white font-medium">{dispatchDraft.memberName}</span>{' '}
                  <span className="font-mono text-[#B8FF2C]">&lt;{dispatchDraft.memberEmail}&gt;</span>
                </p>
                {gmailConnected && gmailEmail && (
                  <p className="text-zinc-500">
                    From: <span className="font-mono text-zinc-300">{gmailEmail}</span> (Gmail)
                  </p>
                )}
              </div>

              {dispatchError && (
                <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">
                  {dispatchError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={dispatchDraft.subject}
                  onChange={(e) =>
                    setDispatchDraft({ ...dispatchDraft, subject: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Message Body
                </label>
                <textarea
                  rows={4}
                  value={dispatchDraft.message}
                  onChange={(e) =>
                    setDispatchDraft({ ...dispatchDraft, message: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  Includes {gymName} contact details ({gymPhone}) and membership renewal info automatically.
                </p>
              </div>

              {!gmailConnected && (
                <div className="p-4 rounded-lg bg-[#16181F] border border-[#2A2D37] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-white">Connect Gmail to send</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Sign in with Google once for this session to deliver this reminder directly to {dispatchDraft.memberEmail}.
                    </p>
                  </div>
                  <GoogleSignInButton
                    onClick={() => void handleConnectGmail()}
                    disabled={connectingGmail}
                    label={connectingGmail ? 'Connecting...' : 'Sign in with Google'}
                  />
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 border-t border-[#23252C]">
                <button
                  type="button"
                  disabled={dispatchingEmail}
                  onClick={() => void handleMarkSentWithoutEmail()}
                  className="text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-2 text-left sm:text-center disabled:opacity-50"
                >
                  Mark sent without emailing
                </button>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={dispatchingEmail}
                    onClick={() => setDispatchDraft(null)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] border border-[#262830] hover:bg-[#22242C] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      dispatchingEmail ||
                      !gmailConnected ||
                      !dispatchDraft.subject.trim() ||
                      !dispatchDraft.message.trim()
                    }
                    onClick={() => void handleConfirmSendEmail()}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-50"
                  >
                    {dispatchingEmail ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Sending Email...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>Send Email & Mark Sent</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Reminder Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl bg-[#121316] border border-[#2A2D37] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#23252C] flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                Send Member Reminder
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSendManual} className="p-6 space-y-4">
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
                      {m.fullName} ({m.memberCode}) — Exp {m.planExpiryDate}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Channel</label>
                <select
                  value={formState.channel}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      channel: e.target.value as typeof formState.channel,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value="In-App & Email">In-App & Email</option>
                  <option value="SMS & In-App">SMS & In-App</option>
                  <option value="Email">Email</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Subject</label>
                <input
                  type="text"
                  required
                  value={formState.title}
                  onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Message</label>
                <textarea
                  rows={3}
                  required
                  value={formState.message}
                  onChange={(e) => setFormState({ ...formState, message: e.target.value })}
                  placeholder="Your IRONCORE membership is due for renewal..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#18191E] border border-[#262830]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#B8FF2C] text-[#09090B] hover:bg-[#c8ff57] disabled:opacity-60"
                >
                  {sending
                    ? 'Sending...'
                    : formState.channel === 'SMS & In-App'
                      ? 'Send Reminder'
                      : 'Review & Send Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Notification"
        description="Remove this expiry alert or reminder from the notification log?"
        itemLabel={deleteTarget ? `${deleteTarget.title} · ${deleteTarget.memberName}` : undefined}
        confirmLabel="Delete Alert"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
