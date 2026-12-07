import { auth } from '../lib/firebase';
import type {
  ActivityLogItem,
  AttendanceRecord,
  AuthUser,
  DashboardSummary,
  DietMeal,
  DietPlan,
  FeedbackRating,
  FitnessProgressRecord,
  GeneratedWorkoutPlan,
  GymSettings,
  Member,
  MemberDetail,
  MemberPortalData,
  MembershipPlan,
  NotificationItem,
  PaginatedPaymentsResponse,
  PaginatedResponse,
  PaymentRecord,
  QrScanResult,
  ReportResponse,
  ReportType,
  Trainer,
  TrainerPortalData,
  UserAccount,
  UserRole,
  WorkoutExercise,
  WorkoutPlan,
} from '../types/gym';

let inMemoryLocalToken: string | null = null;

export function setLocalAuthToken(token: string | null) {
  inMemoryLocalToken = token;
}

async function getBearerToken(): Promise<string | null> {
  if (inMemoryLocalToken) return inMemoryLocalToken;
  if (auth.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return null;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  requireToken = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (requireToken) {
    const token = await getBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  // Public Auth
  getAuthStatus: () =>
    request<{ hasLocalAdmin: boolean; hasEnvPasscode: boolean; adminEmailHint: string | null }>(
      '/auth/status',
      {},
      false
    ),

  setupLocalAdmin: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>(
      '/auth/setup',
      { method: 'POST', body: JSON.stringify(payload) },
      false
    ),

  loginLocalAdmin: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      false
    ),

  // Protected Auth & Settings
  getMe: () => request<{ user: AuthUser; settings: GymSettings | null }>('/auth/me'),

  getSettings: () => request<GymSettings>('/settings'),

  updateSettings: (payload: {
    name?: string;
    gymName?: string;
    gymAddress?: string;
    gymPhone?: string;
    currency?: 'USD' | 'INR' | 'EUR' | 'GBP';
    newPassword?: string;
  }) =>
    request<GymSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Dashboard (supports date range filtering)
  getDashboard: (params?: { startDate?: string; endDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<DashboardSummary>(`/dashboard${suffix}`);
  },

  // Activity Log
  getActivityLogs: (params?: {
    search?: string;
    entityType?: string;
    action?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.entityType && params.entityType !== 'All') qs.set('entityType', params.entityType);
    if (params?.action && params.action !== 'All') qs.set('action', params.action);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<PaginatedResponse<ActivityLogItem>>(`/activity-logs${suffix}`);
  },

  // Members
  getMembers: (params?: { search?: string; status?: string; planId?: number }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.planId) qs.set('planId', String(params.planId));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<Member[]>(`/members${suffix}`);
  },

  getMembersPaginated: (params: {
    search?: string;
    status?: string;
    planId?: number;
    page: number;
    pageSize: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status && params.status !== 'All') qs.set('status', params.status);
    if (params.planId) qs.set('planId', String(params.planId));
    qs.set('page', String(params.page));
    qs.set('pageSize', String(params.pageSize));
    return request<PaginatedResponse<Member>>(`/members?${qs.toString()}`);
  },

  getMemberDetail: (id: number) => request<MemberDetail>(`/members/${id}`),

  createMember: (payload: {
    fullName: string;
    email: string;
    phone: string;
    gender: string;
    age: number;
    photoUrl?: string | null;
    emergencyContact?: string | null;
    notes?: string | null;
    joiningDate: string;
    planId: number;
    trainerId?: number | null;
    planStartDate: string;
    recordInitialPayment?: boolean;
    paymentMethod?: string;
  }) =>
    request<Member>('/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMember: (id: number, payload: Partial<Member>) =>
    request<Member>(`/members/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteMember: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/members/${id}`, {
      method: 'DELETE',
    }),

  assignMemberTrainer: (memberId: number, trainerId: number | null) =>
    request<Member>(`/members/${memberId}/trainer`, {
      method: 'PATCH',
      body: JSON.stringify({ trainerId }),
    }),

  // Membership Plans
  getPlans: () => request<MembershipPlan[]>('/plans'),

  createPlan: (payload: {
    name: string;
    durationMonths: number;
    price: number;
    description: string;
    features: string;
    isActive?: boolean;
  }) =>
    request<MembershipPlan>('/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePlan: (
    id: number,
    payload: Partial<{
      name: string;
      durationMonths: number;
      price: number;
      description: string;
      features: string;
      isActive: boolean;
    }>
  ) =>
    request<MembershipPlan>(`/plans/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  renewMembership: (payload: {
    memberId: number;
    planId: number;
    startDate: string;
    paymentMethod: string;
    notes?: string;
  }) =>
    request<{ member: Member; payment: PaymentRecord }>('/memberships/renew', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Attendance & QR Scan
  getAttendance: (params?: { date?: string; search?: string; onlyCheckedIn?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.search) qs.set('search', params.search);
    if (params?.onlyCheckedIn) qs.set('onlyCheckedIn', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<AttendanceRecord[]>(`/attendance${suffix}`);
  },

  checkIn: (memberId: number, notes?: string) =>
    request<AttendanceRecord>('/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({ memberId, notes }),
    }),

  qrScanAttendance: (qrPayload: string, notes?: string) =>
    request<QrScanResult>('/attendance/qr-scan', {
      method: 'POST',
      body: JSON.stringify({ qrPayload, notes }),
    }),

  checkOut: (attendanceId: number) =>
    request<AttendanceRecord>(`/attendance/${attendanceId}/check-out`, {
      method: 'PATCH',
    }),

  deleteAttendance: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/attendance/${id}`, {
      method: 'DELETE',
    }),

  // Payments
  getPayments: (params?: { search?: string; status?: string; method?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.method && params.method !== 'All') qs.set('method', params.method);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<PaymentRecord[]>(`/payments${suffix}`);
  },

  getPaymentsPaginated: (params: {
    search?: string;
    status?: string;
    method?: string;
    page: number;
    pageSize: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status && params.status !== 'All') qs.set('status', params.status);
    if (params.method && params.method !== 'All') qs.set('method', params.method);
    qs.set('page', String(params.page));
    qs.set('pageSize', String(params.pageSize));
    return request<PaginatedPaymentsResponse>(`/payments?${qs.toString()}`);
  },

  createPayment: (payload: {
    memberId: number;
    planId?: number | null;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    status: string;
    notes?: string | null;
  }) =>
    request<PaymentRecord>('/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePaymentStatus: (id: number, status: 'Paid' | 'Pending' | 'Refunded') =>
    request<PaymentRecord>(`/payments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deletePayment: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/payments/${id}`, {
      method: 'DELETE',
    }),

  // Notifications
  getNotifications: (params?: { status?: string; memberId?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'All') qs.set('status', params.status);
    if (params?.memberId) qs.set('memberId', String(params.memberId));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<NotificationItem[]>(`/notifications${suffix}`);
  },

  syncNotifications: () =>
    request<{ createdCount: number }>('/notifications/sync', { method: 'POST' }),

  sendManualReminder: (payload: {
    memberId: number;
    title: string;
    message: string;
    channel: 'In-App & Email' | 'SMS & In-App' | 'Email';
  }) =>
    request<NotificationItem>('/notifications/remind', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateNotificationStatus: (id: number, status: 'Unread' | 'Read' | 'Sent') =>
    request<NotificationItem>(`/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/read-all', { method: 'PATCH' }),

  deleteNotification: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/notifications/${id}`, { method: 'DELETE' }),

  // Trainers
  getTrainers: (search?: string) => {
    const suffix = search ? `?search=${encodeURIComponent(search)}` : '';
    return request<Trainer[]>(`/trainers${suffix}`);
  },

  createTrainer: (payload: {
    fullName: string;
    email: string;
    phone: string;
    specialty: string;
    certification: string;
    experienceYears: number;
    bio?: string | null;
    photoUrl?: string | null;
    hourlyRate: number;
    status?: string;
  }) =>
    request<Trainer>('/trainers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTrainer: (id: number, payload: Partial<Trainer>) =>
    request<Trainer>(`/trainers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteTrainer: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/trainers/${id}`, { method: 'DELETE' }),

  // Fitness Progress
  getProgress: (memberId?: number) => {
    const suffix = memberId ? `?memberId=${memberId}` : '';
    return request<FitnessProgressRecord[]>(`/progress${suffix}`);
  },

  createProgress: (payload: {
    memberId: number;
    recordedDate: string;
    weightKg: number;
    heightCm: number;
    bodyFatPct?: number | null;
    chestCm?: number | null;
    waistCm?: number | null;
    armsCm?: number | null;
    thighsCm?: number | null;
    notes?: string | null;
  }) =>
    request<FitnessProgressRecord>('/progress', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteProgress: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/progress/${id}`, { method: 'DELETE' }),

  // Workout Planner
  getWorkouts: (params?: { memberId?: number; trainerId?: number; dayOfWeek?: string }) => {
    const qs = new URLSearchParams();
    if (params?.memberId) qs.set('memberId', String(params.memberId));
    if (params?.trainerId) qs.set('trainerId', String(params.trainerId));
    if (params?.dayOfWeek && params.dayOfWeek !== 'All') qs.set('dayOfWeek', params.dayOfWeek);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<WorkoutPlan[]>(`/workouts${suffix}`);
  },

  createWorkout: (payload: {
    memberId: number;
    trainerId?: number | null;
    title: string;
    goal: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    dayOfWeek: string;
    durationMinutes: number;
    notes?: string | null;
    exercises: WorkoutExercise[];
  }) =>
    request<WorkoutPlan>('/workouts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteWorkout: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/workouts/${id}`, { method: 'DELETE' }),

  // Diet Planner
  getDietPlans: (params?: { memberId?: number; trainerId?: number }) => {
    const qs = new URLSearchParams();
    if (params?.memberId) qs.set('memberId', String(params.memberId));
    if (params?.trainerId) qs.set('trainerId', String(params.trainerId));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<DietPlan[]>(`/diet-plans${suffix}`);
  },

  createDietPlan: (payload: {
    memberId: number;
    trainerId?: number | null;
    title: string;
    goal: string;
    dailyCalories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatGrams: number;
    hydrationLiters: number;
    notes?: string | null;
    meals: DietMeal[];
  }) =>
    request<DietPlan>('/diet-plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDietPlan: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/diet-plans/${id}`, { method: 'DELETE' }),

  // AI Fitness Assistant
  generateAiWorkout: (
    payload: {
      memberId?: number | null;
      goal: string;
      experienceLevel: 'Beginner' | 'Intermediate' | 'Advanced';
      daysPerWeek: number;
      sessionDurationMinutes: number;
      equipment: string;
      focusAreas?: string;
      injuriesOrConstraints?: string;
    },
    signal?: AbortSignal
  ) =>
    request<GeneratedWorkoutPlan>('/ai/workout-assistant', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  chatWithAiCoach: (
    payload: {
      memberId?: number | null;
      messages: Array<{ role: 'user' | 'model'; text: string }>;
    },
    signal?: AbortSignal
  ) =>
    request<{ reply: string }>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  // Feedback & Ratings
  getFeedback: (params?: { trainerId?: number; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.trainerId) qs.set('trainerId', String(params.trainerId));
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<FeedbackRating[]>(`/feedback${suffix}`);
  },

  createFeedback: (payload: {
    memberId: number;
    trainerId?: number | null;
    rating: number;
    category: 'Trainer' | 'Facility' | 'Equipment' | 'Classes';
    comment: string;
  }) =>
    request<FeedbackRating>('/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFeedback: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/feedback/${id}`, { method: 'DELETE' }),

  // Role-Based Portals & User Accounts
  getTrainerPortal: (trainerId?: number) => {
    const suffix = trainerId ? `?trainerId=${trainerId}` : '';
    return request<TrainerPortalData>(`/portals/trainer${suffix}`);
  },

  getMemberPortal: (memberId?: number) => {
    const suffix = memberId ? `?memberId=${memberId}` : '';
    return request<MemberPortalData>(`/portals/member${suffix}`);
  },

  getUserAccounts: () => request<UserAccount[]>('/users'),

  createUserAccount: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    linkedTrainerId?: number | null;
    linkedMemberId?: number | null;
  }) =>
    request<UserAccount>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteUserAccount: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/users/${id}`, { method: 'DELETE' }),

  // Reports
  getReport: (type: ReportType) => request<ReportResponse>(`/reports?type=${type}`),

  downloadReportCsv: async (type: ReportType) => {
    const token = await getBearerToken();
    const res = await fetch(`/api/reports?type=${type}&format=csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Failed to export CSV report.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ironcore-${type}-report.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
};
