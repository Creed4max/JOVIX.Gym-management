import {
  Activity,
  BarChart3,
  Bell,
  CalendarCheck,
  CreditCard,
  Dumbbell,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import type { NavSection, UserRole } from '../types/gym';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  actualRole: UserRole;
  activeRoleView: UserRole;
  onChangeRoleView: (role: UserRole) => void;
  unreadNotifications: number;
  gymName: string;
  userName: string;
  userEmail: string;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItemConfig[] }> = [
  {
    title: 'Core Operations',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'trainer', 'member'] },
      { id: 'members', label: 'Members', icon: Users, roles: ['admin'] },
      { id: 'memberships', label: 'Memberships', icon: Dumbbell, roles: ['admin'] },
      { id: 'attendance', label: 'Attendance & QR', icon: CalendarCheck, roles: ['admin', 'trainer'] },
      { id: 'payments', label: 'Payments', icon: CreditCard, roles: ['admin'] },
      { id: 'notifications', label: 'Notifications', icon: Bell, roles: ['admin', 'trainer', 'member'] },
    ],
  },
  {
    title: 'Coaching & Fitness',
    items: [
      { id: 'trainers', label: 'Trainers', icon: UserCheck, roles: ['admin', 'trainer'] },
      { id: 'workouts', label: 'Workout Planner', icon: Dumbbell, roles: ['admin', 'trainer', 'member'] },
      { id: 'diet', label: 'Diet Planner', icon: Utensils, roles: ['admin', 'trainer', 'member'] },
      { id: 'progress', label: 'Progress & BMI', icon: Activity, roles: ['admin', 'trainer', 'member'] },
      { id: 'ai-assistant', label: 'AI Fitness Coach', icon: Sparkles, roles: ['admin', 'trainer', 'member'] },
      { id: 'feedback', label: 'Feedback & Ratings', icon: MessageSquare, roles: ['admin', 'trainer', 'member'] },
    ],
  },
  {
    title: 'Administration',
    items: [
      { id: 'activity-log', label: 'Activity Log', icon: History, roles: ['admin'] },
      { id: 'reports', label: 'Reports', icon: FileSpreadsheet, roles: ['admin'] },
      { id: 'settings', label: 'Settings', icon: Settings, roles: ['admin'] },
    ],
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  actualRole,
  activeRoleView,
  onChangeRoleView,
  unreadNotifications,
  gymName,
  userName,
  userEmail,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-[#0D0E11] border-r border-[#23252C]">
      {/* Brand Wordmark */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#23252C] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-md bg-[#B8FF2C] text-[#09090B] flex items-center justify-center shrink-0">
            <BarChart3 className="h-4.5 w-4.5 stroke-[2.5]" />
          </div>
          <span className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wider text-white whitespace-nowrap">
            IRONCORE
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-md text-zinc-400 hover:text-white hover:bg-[#18191E]"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Admin Portal Perspective Switcher */}
      {actualRole === 'admin' && (
        <div className="px-3 pt-4 pb-1 shrink-0">
          <p className="px-1.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Role Dashboard View
          </p>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#09090B] border border-[#23252C]">
            {(['admin', 'trainer', 'member'] as const).map((roleOption) => {
              const selected = activeRoleView === roleOption;
              return (
                <button
                  key={roleOption}
                  type="button"
                  onClick={() => {
                    onChangeRoleView(roleOption);
                    onCloseMobile();
                  }}
                  className={`py-1.5 rounded-md text-[11px] font-medium capitalize transition-colors ${
                    selected
                      ? 'bg-[#B8FF2C] text-[#09090B] font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {roleOption}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grouped Navigation */}
      <nav aria-label="Main navigation" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            item.roles.includes(activeRoleView)
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {group.title}
              </p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C] ${
                      isActive
                        ? 'bg-[#181B14] text-[#B8FF2C] border border-[#B8FF2C]/25'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#16171C] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#B8FF2C]">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Facility & Account Footer */}
      <div className="p-4 border-t border-[#23252C] space-y-3 shrink-0">
        <div className="px-2">
          <p className="text-xs font-medium text-zinc-200 truncate">{gymName}</p>
          <p className="text-xs text-zinc-500 truncate mt-0.5">
            {userName} · <span className="capitalize">{actualRole}</span>
          </p>
          <p className="text-[11px] text-zinc-600 truncate">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-[#141519] hover:bg-[#1C1E24] hover:text-white border border-[#23252C] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF2C]"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{content}</div>
        </div>
      )}
    </>
  );
}
