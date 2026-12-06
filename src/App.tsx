import { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AttendancePage } from './pages/AttendancePage';
import { DashboardPage } from './pages/DashboardPage';
import { DietPage } from './pages/DietPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { LoginPage } from './pages/LoginPage';
import { MemberDashboardPage } from './pages/MemberDashboardPage';
import { MembersPage } from './pages/MembersPage';
import { MembershipsPage } from './pages/MembershipsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { ProgressPage } from './pages/ProgressPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TrainerDashboardPage } from './pages/TrainerDashboardPage';
import { TrainersPage } from './pages/TrainersPage';
import { WorkoutsPage } from './pages/WorkoutsPage';
import { api } from './services/api';
import type { NavSection, UserRole } from './types/gym';

function IroncoreShell() {
  const { user, settings, loading, logout } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [roleViewOverride, setRoleViewOverride] = useState<UserRole | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [refreshTick, setRefreshTick] = useState(0);
  const [openMemberCreateTrigger, setOpenMemberCreateTrigger] = useState(0);
  const [openPlanCreateTrigger, setOpenPlanCreateTrigger] = useState(0);
  const [openPaymentCreateTrigger, setOpenPaymentCreateTrigger] = useState(0);
  const [openTrainerCreateTrigger, setOpenTrainerCreateTrigger] = useState(0);
  const [openWorkoutCreateTrigger, setOpenWorkoutCreateTrigger] = useState(0);
  const [openDietCreateTrigger, setOpenDietCreateTrigger] = useState(0);
  const [openProgressCreateTrigger, setOpenProgressCreateTrigger] = useState(0);
  const [inspectMemberId, setInspectMemberId] = useState<number | null>(null);

  const actualRole: UserRole = user?.role || 'admin';
  const effectiveRole: UserRole =
    actualRole === 'admin' && roleViewOverride ? roleViewOverride : actualRole;

  const refreshUnreadCount = useCallback(async () => {
    if (!user) return;
    try {
      const items = await api.getNotifications({ status: 'Unread' });
      setUnreadNotifications(items.length);
    } catch {
      // non-blocking
    }
  }, [user]);

  useEffect(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount, refreshTick]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center gap-4">
        <div className="h-10 w-10 rounded-md bg-[#B8FF2C] text-[#09090B] flex items-center justify-center">
          <BarChart3 className="h-5 w-5 stroke-[2.5]" />
        </div>
        <p className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wider text-white">
          IRONCORE
        </p>
        <p className="text-xs text-zinc-500">Loading workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const currency = settings?.currency || 'INR';
  const gymName = settings?.gymName || 'IRONCORE Athletics';
  const gymAddress = settings?.gymAddress || '42 Indiranagar 100ft Road, Bengaluru 560038';
  const gymPhone = settings?.gymPhone || '+91 80 4123 8910';

  const handleDataMutated = () => {
    setRefreshTick((t) => t + 1);
  };

  const handleChangeRoleView = (nextRole: UserRole) => {
    setRoleViewOverride(nextRole);
    setActiveSection('dashboard');
  };

  const handleQuickAction = () => {
    if (activeSection === 'dashboard' || activeSection === 'members') {
      setActiveSection('members');
      setOpenMemberCreateTrigger((c) => c + 1);
    } else if (activeSection === 'memberships') {
      setOpenPlanCreateTrigger((c) => c + 1);
    } else if (activeSection === 'payments') {
      setOpenPaymentCreateTrigger((c) => c + 1);
    } else if (activeSection === 'trainers') {
      setOpenTrainerCreateTrigger((c) => c + 1);
    } else if (activeSection === 'workouts') {
      setOpenWorkoutCreateTrigger((c) => c + 1);
    } else if (activeSection === 'diet') {
      setOpenDietCreateTrigger((c) => c + 1);
    } else if (activeSection === 'progress') {
      setOpenProgressCreateTrigger((c) => c + 1);
    }
  };

  const handleInspectMember = (memberId: number) => {
    setInspectMemberId(memberId);
    setActiveSection('members');
  };

  const canManageCoaching = effectiveRole === 'admin' || effectiveRole === 'trainer';
  const canManageAdmin = effectiveRole === 'admin';

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        actualRole={actualRole}
        activeRoleView={effectiveRole}
        onChangeRoleView={handleChangeRoleView}
        unreadNotifications={unreadNotifications}
        gymName={gymName}
        userName={settings?.name || user.name}
        userEmail={user.email}
        onLogout={logout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          activeSection={activeSection}
          activeRoleView={effectiveRole}
          unreadNotifications={unreadNotifications}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNotifications={() => setActiveSection('notifications')}
          onQuickAction={handleQuickAction}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && effectiveRole === 'admin' && (
            <DashboardPage
              currency={currency}
              onNavigate={setActiveSection}
              onInspectMember={handleInspectMember}
              refreshTick={refreshTick}
            />
          )}
          {activeSection === 'dashboard' && effectiveRole === 'trainer' && (
            <TrainerDashboardPage
              isAdminPreview={actualRole === 'admin'}
              onNavigate={setActiveSection}
              refreshTick={refreshTick}
            />
          )}
          {activeSection === 'dashboard' && effectiveRole === 'member' && (
            <MemberDashboardPage
              isAdminPreview={actualRole === 'admin'}
              currency={currency}
              gymName={gymName}
              gymAddress={gymAddress}
              gymPhone={gymPhone}
              onNavigate={setActiveSection}
              refreshTick={refreshTick}
            />
          )}

          {activeSection === 'members' && (
            <MembersPage
              currency={currency}
              gymName={gymName}
              gymAddress={gymAddress}
              gymPhone={gymPhone}
              openCreateTrigger={openMemberCreateTrigger}
              inspectMemberId={inspectMemberId}
              onClearInspect={() => setInspectMemberId(null)}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'memberships' && (
            <MembershipsPage
              currency={currency}
              openCreatePlanTrigger={openPlanCreateTrigger}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'attendance' && (
            <AttendancePage onDataMutated={handleDataMutated} />
          )}
          {activeSection === 'payments' && (
            <PaymentsPage
              currency={currency}
              gymName={gymName}
              gymAddress={gymAddress}
              gymPhone={gymPhone}
              openCreateTrigger={openPaymentCreateTrigger}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'notifications' && (
            <NotificationsPage
              canManage={canManageAdmin}
              gymName={gymName}
              gymAddress={gymAddress}
              gymPhone={gymPhone}
              onNotificationsChanged={handleDataMutated}
            />
          )}
          {activeSection === 'trainers' && (
            <TrainersPage
              currency={currency}
              canManage={canManageAdmin}
              openCreateTrigger={openTrainerCreateTrigger}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'workouts' && (
            <WorkoutsPage
              canManage={canManageCoaching}
              openCreateTrigger={openWorkoutCreateTrigger}
              defaultMemberId={user.linkedMemberId}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'diet' && (
            <DietPage
              canManage={canManageCoaching}
              openCreateTrigger={openDietCreateTrigger}
              defaultMemberId={user.linkedMemberId}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'progress' && (
            <ProgressPage
              canSelectAnyMember={canManageCoaching}
              defaultMemberId={user.linkedMemberId}
              openCreateTrigger={openProgressCreateTrigger}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'ai-assistant' && (
            <AiAssistantPage
              canSelectAnyMember={canManageCoaching}
              defaultMemberId={user.linkedMemberId}
              onWorkoutSaved={handleDataMutated}
            />
          )}
          {activeSection === 'feedback' && (
            <FeedbackPage
              canDelete={canManageAdmin}
              canSelectAnyMember={canManageCoaching}
              defaultMemberId={user.linkedMemberId}
              onDataMutated={handleDataMutated}
            />
          )}
          {activeSection === 'activity-log' && <ActivityLogPage />}
          {activeSection === 'reports' && <ReportsPage />}
          {activeSection === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <IroncoreShell />
    </AuthProvider>
  );
}
