import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lock, Save, Shield, Trash2, UserPlus } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorBanner } from '../components/StateFeedback';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { GymSettings, Member, Trainer, UserAccount, UserRole } from '../types/gym';

export function SettingsPage() {
  const { user, settings, refreshSettings } = useAuth();

  const [formState, setFormState] = useState({
    name: settings?.name || user?.name || '',
    gymName: settings?.gymName || 'IRONCORE Athletics',
    gymAddress: settings?.gymAddress || '',
    gymPhone: settings?.gymPhone || '',
    currency: (settings?.currency || 'INR') as GymSettings['currency'],
  });
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteAccountTarget, setDeleteAccountTarget] = useState<UserAccount | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Role-Based User Accounts
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [accountForm, setAccountForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'trainer' as UserRole,
    linkedTrainerId: 0,
    linkedMemberId: 0,
  });

  useEffect(() => {
    if (settings) {
      setFormState({
        name: settings.name,
        gymName: settings.gymName,
        gymAddress: settings.gymAddress,
        gymPhone: settings.gymPhone,
        currency: settings.currency,
      });
    }
  }, [settings]);

  const loadRoleAccounts = useCallback(async () => {
    if (user?.role !== 'admin') return;
    try {
      const [acctRows, trainerRows, memberRows] = await Promise.all([
        api.getUserAccounts(),
        api.getTrainers(),
        api.getMembers(),
      ]);
      setAccounts(acctRows);
      setTrainers(trainerRows);
      setMembers(memberRows);
      setAccountForm((prev) => ({
        ...prev,
        linkedTrainerId: prev.linkedTrainerId || trainerRows[0]?.id || 0,
        linkedMemberId: prev.linkedMemberId || memberRows[0]?.id || 0,
      }));
    } catch {
      // non-blocking
    }
  }, [user?.role]);

  useEffect(() => {
    void loadRoleAccounts();
  }, [loadRoleAccounts]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    setError(null);
    try {
      await api.updateSettings(formState);
      await refreshSettings();
      setNotice('Facility profile and currency preferences saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSavingPassword(true);
    setNotice(null);
    setError(null);
    try {
      await api.updateSettings({ newPassword });
      setNewPassword('');
      setNotice('Admin password updated and securely hashed with scrypt.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accountForm.password.length < 8) {
      setError('Account password must be at least 8 characters.');
      return;
    }
    setCreatingAccount(true);
    setNotice(null);
    setError(null);
    try {
      await api.createUserAccount({
        name: accountForm.name.trim(),
        email: accountForm.email.trim(),
        password: accountForm.password,
        role: accountForm.role,
        linkedTrainerId:
          accountForm.role === 'trainer' && accountForm.linkedTrainerId
            ? Number(accountForm.linkedTrainerId)
            : null,
        linkedMemberId:
          accountForm.role === 'member' && accountForm.linkedMemberId
            ? Number(accountForm.linkedMemberId)
            : null,
      });
      setAccountForm((prev) => ({
        ...prev,
        name: '',
        email: '',
        password: '',
      }));
      setNotice(`Created ${accountForm.role} portal account.`);
      await loadRoleAccounts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create user account.');
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteAccountTarget) return;
    setDeletingAccount(true);
    setNotice(null);
    setError(null);
    try {
      await api.deleteUserAccount(deleteAccountTarget.id);
      setNotice(`Removed user account ${deleteAccountTarget.email}.`);
      setDeleteAccountTarget(null);
      await loadRoleAccounts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Facility Settings
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Configure IRONCORE branding, currency formatting, role-based accounts, and security credentials.
        </p>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      {/* Facility Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-5"
      >
        <div className="pb-4 border-b border-[#23252C]">
          <h2 className="text-base font-semibold text-white">Gym Identity & Billing Currency</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Changes sync immediately across all dashboards, PDF invoices, and plan cards.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Facility Name</label>
            <input
              type="text"
              required
              value={formState.gymName}
              onChange={(e) => setFormState({ ...formState, gymName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Administrator Name</label>
            <input
              type="text"
              required
              value={formState.name}
              onChange={(e) => setFormState({ ...formState, name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Facility Phone</label>
            <input
              type="text"
              value={formState.gymPhone}
              onChange={(e) => setFormState({ ...formState, gymPhone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Display Currency</label>
            <select
              value={formState.currency}
              onChange={(e) =>
                setFormState({
                  ...formState,
                  currency: e.target.value as GymSettings['currency'],
                })
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
            >
              <option value="INR">INR (₹) — Indian Rupee</option>
              <option value="USD">USD ($) — US Dollar</option>
              <option value="EUR">EUR (€) — Euro</option>
              <option value="GBP">GBP (£) — British Pound</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Facility Address</label>
            <input
              type="text"
              value={formState.gymAddress}
              onChange={(e) => setFormState({ ...formState, gymAddress: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{savingProfile ? 'Saving...' : 'Save Preferences'}</span>
          </button>
        </div>
      </form>

      {/* Role-Based Portal Accounts (Admin Only) */}
      {user?.role === 'admin' && (
        <div className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-5">
          <div className="pb-4 border-b border-[#23252C] flex items-center gap-2.5">
            <Shield className="h-4 w-4 text-[#B8FF2C]" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Role-Based Login Accounts (Admin / Trainer / Member)
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Provision scrypt-secured portal logins linked directly to a Trainer or Member record.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateAccount} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Display Name</label>
              <input
                type="text"
                required
                value={accountForm.name}
                onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                placeholder="e.g., Coach Vikram Rathore"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Login Email</label>
              <input
                type="email"
                required
                value={accountForm.email}
                onChange={(e) => setAccountForm({ ...accountForm, email: e.target.value })}
                placeholder="trainer@ironcore.gym"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Temporary Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={accountForm.password}
                onChange={(e) => setAccountForm({ ...accountForm, password: e.target.value })}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Role</label>
              <select
                value={accountForm.role}
                onChange={(e) =>
                  setAccountForm({ ...accountForm, role: e.target.value as UserRole })
                }
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              >
                <option value="trainer">Trainer Portal</option>
                <option value="member">Member Portal</option>
                <option value="admin">Administrator</option>
              </select>
            </div>

            {accountForm.role === 'trainer' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Link to Trainer Profile
                </label>
                <select
                  value={accountForm.linkedTrainerId}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      linkedTrainerId: Number(e.target.value),
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value={0}>Select trainer profile...</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.trainerCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {accountForm.role === 'member' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Link to Member Profile
                </label>
                <select
                  value={accountForm.linkedMemberId}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      linkedMemberId: Number(e.target.value),
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value={0}>Select member profile...</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.memberCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={creatingAccount}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#18191E] hover:bg-[#22242C] border border-[#2A2D37] text-xs font-medium text-[#B8FF2C] disabled:opacity-60"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{creatingAccount ? 'Creating...' : 'Create Role Account'}</span>
              </button>
            </div>
          </form>

          {accounts.length > 0 && (
            <div className="divide-y divide-[#1C1E25] rounded-lg border border-[#23252C] bg-[#0D0E11]">
              {accounts.map((acct) => (
                <div
                  key={acct.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-200 font-medium truncate">
                      {acct.name}{' '}
                      <span className="font-mono uppercase text-[11px] text-[#B8FF2C] ml-1.5">
                        {acct.role}
                      </span>
                    </p>
                    <p className="text-zinc-500 truncate">{acct.email}</p>
                  </div>
                  {acct.uid !== user.uid && (
                    <button
                      type="button"
                      onClick={() => setDeleteAccountTarget(acct)}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 shrink-0"
                      aria-label={`Delete account ${acct.email}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Admin Security Form */}
      <form
        onSubmit={handleUpdatePassword}
        className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-4"
      >
        <div className="pb-4 border-b border-[#23252C]">
          <h2 className="text-base font-semibold text-white">Account Password</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Signed in as <span className="font-mono text-zinc-300">{user?.email}</span>. Set or rotate
            your local scrypt-hashed password for email/password sign-in.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label htmlFor="new-admin-pw" className="block text-xs font-medium text-zinc-300 mb-1.5">
              New Password (minimum 8 characters)
            </label>
            <input
              id="new-admin-pw"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#18191E] hover:bg-[#22242C] border border-[#2A2D37] text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5 text-[#B8FF2C]" />
            <span>{savingPassword ? 'Updating...' : 'Update Password'}</span>
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={deleteAccountTarget !== null}
        title="Delete Portal Account"
        description="Revoke login access for this user account? Their linked trainer or member profile will remain intact."
        itemLabel={
          deleteAccountTarget
            ? `${deleteAccountTarget.name} (${deleteAccountTarget.email} · ${deleteAccountTarget.role})`
            : undefined
        }
        confirmLabel="Delete Account"
        isLoading={deletingAccount}
        onConfirm={handleConfirmDeleteAccount}
        onCancel={() => setDeleteAccountTarget(null)}
      />
    </div>
  );
}
