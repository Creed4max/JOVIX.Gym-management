import { Bell, Menu, Plus } from 'lucide-react';
import type { NavSection, UserRole } from '../types/gym';

interface HeaderProps {
  activeSection: NavSection;
  activeRoleView: UserRole;
  unreadNotifications: number;
  onOpenMobileMenu: () => void;
  onOpenNotifications: () => void;
  onQuickAction: () => void;
}

const SECTION_META: Record<
  NavSection,
  {
    title: string;
    breadcrumb: string;
    actionLabel: string | null;
    actionRoles?: UserRole[];
  }
> = {
  dashboard: {
    title: 'Overview',
    breadcrumb: 'IRONCORE / Dashboard',
    actionLabel: 'Add Member',
    actionRoles: ['admin'],
  },
  members: {
    title: 'Members',
    breadcrumb: 'IRONCORE / Member Directory',
    actionLabel: 'Add Member',
    actionRoles: ['admin'],
  },
  memberships: {
    title: 'Memberships',
    breadcrumb: 'IRONCORE / Plans & Renewals',
    actionLabel: 'Create Plan',
    actionRoles: ['admin'],
  },
  attendance: {
    title: 'Attendance & QR',
    breadcrumb: 'IRONCORE / Floor Check-Ins & QR Scanner',
    actionLabel: null,
  },
  payments: {
    title: 'Payments',
    breadcrumb: 'IRONCORE / Revenue Ledger & PDF Invoices',
    actionLabel: 'Record Payment',
    actionRoles: ['admin'],
  },
  trainers: {
    title: 'Trainers',
    breadcrumb: 'IRONCORE / Coaching Roster',
    actionLabel: 'Add Trainer',
    actionRoles: ['admin'],
  },
  workouts: {
    title: 'Workout Planner',
    breadcrumb: 'IRONCORE / Weekly Exercise Schedules',
    actionLabel: 'Assign Workout',
    actionRoles: ['admin', 'trainer'],
  },
  diet: {
    title: 'Diet Planner',
    breadcrumb: 'IRONCORE / Daily Meal & Macro Schedules',
    actionLabel: 'Assign Diet Plan',
    actionRoles: ['admin', 'trainer'],
  },
  progress: {
    title: 'Progress & BMI',
    breadcrumb: 'IRONCORE / Biometric Tracking',
    actionLabel: 'Log Measurement',
    actionRoles: ['admin', 'trainer', 'member'],
  },
  'ai-assistant': {
    title: 'AI Fitness Coach',
    breadcrumb: 'IRONCORE / AI Workout Program Generator',
    actionLabel: null,
  },
  feedback: {
    title: 'Feedback & Ratings',
    breadcrumb: 'IRONCORE / Athlete Reviews & Scorecards',
    actionLabel: null,
  },
  notifications: {
    title: 'Notifications',
    breadcrumb: 'IRONCORE / Expiry Alerts & Automatic Reminders',
    actionLabel: null,
  },
  'activity-log': {
    title: 'Activity Log',
    breadcrumb: 'IRONCORE / Audit Trail & Record Changes',
    actionLabel: null,
  },
  reports: {
    title: 'Reports',
    breadcrumb: 'IRONCORE / Data Exports',
    actionLabel: null,
  },
  settings: {
    title: 'Settings',
    breadcrumb: 'IRONCORE / Facility & Role Accounts',
    actionLabel: null,
  },
};

export function Header({
  activeSection,
  activeRoleView,
  unreadNotifications,
  onOpenMobileMenu,
  onOpenNotifications,
  onQuickAction,
}: HeaderProps) {
  const meta = SECTION_META[activeSection];
  const canShowQuickAction =
    Boolean(meta.actionLabel) &&
    (!meta.actionRoles || meta.actionRoles.includes(activeRoleView));

  return (
    <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-[#23252C] bg-[#09090B]/95 backdrop-blur-xs sticky top-0 z-30 flex items-center justify-between gap-6">
      {/* Left: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white hover:bg-[#16171C]"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex items-center gap-2.5">
          <p className="text-xs text-zinc-500 truncate">{meta.breadcrumb}</p>
          {activeRoleView !== 'admin' && (
            <span className="text-[11px] font-mono uppercase text-[#B8FF2C] whitespace-nowrap">
              · {activeRoleView} view
            </span>
          )}
        </div>
      </div>

      {/* Right: Date + Notifications + Contextual Action */}
      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        <span className="hidden md:inline text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
          {new Date().toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>

        <button
          type="button"
          onClick={onOpenNotifications}
          className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
            activeSection === 'notifications'
              ? 'bg-[#181B14] border-[#B8FF2C]/30 text-[#B8FF2C]'
              : 'bg-[#121316] border-[#23252C] text-zinc-400 hover:text-white hover:border-[#323640]'
          }`}
          aria-label="Open expiry notifications"
        >
          <Bell className="h-4 w-4" />
          {unreadNotifications > 0 && (
            <span className="font-mono tabular-nums font-semibold text-[#B8FF2C]">
              {unreadNotifications}
            </span>
          )}
        </button>

        {canShowQuickAction && meta.actionLabel && (
          <button
            type="button"
            onClick={onQuickAction}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>{meta.actionLabel}</span>
          </button>
        )}
      </div>
    </header>
  );
}
