export type UserRole = 'admin' | 'trainer' | 'member';

export type NavSection =
  | 'dashboard'
  | 'members'
  | 'memberships'
  | 'attendance'
  | 'payments'
  | 'trainers'
  | 'workouts'
  | 'diet'
  | 'progress'
  | 'ai-assistant'
  | 'feedback'
  | 'notifications'
  | 'activity-log'
  | 'reports'
  | 'settings';

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  linkedTrainerId?: number | null;
  linkedMemberId?: number | null;
  authProvider: 'firebase' | 'local';
}

export interface GymSettings {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
  currency: 'USD' | 'INR' | 'EUR' | 'GBP';
}

export interface MembershipPlan {
  id: number;
  name: string;
  durationMonths: number;
  price: number;
  description: string;
  features: string;
  isActive: boolean;
  totalMembers?: number;
  activeMembers?: number;
}

export interface Trainer {
  id: number;
  trainerCode: string;
  fullName: string;
  email: string;
  phone: string;
  specialty: string;
  certification: string;
  experienceYears: number;
  bio: string | null;
  photoUrl: string | null;
  hourlyRate: number;
  status: 'Active' | 'On Leave' | 'Inactive';
  assignedMembersCount?: number;
  assignedMembers?: Array<{
    id: number;
    fullName: string;
    memberCode: string;
    status: string;
  }>;
  averageRating?: number;
  reviewCount?: number;
}

export interface Member {
  id: number;
  memberCode: string;
  fullName: string;
  email: string;
  phone: string;
  gender: 'Male' | 'Female' | 'Non-Binary' | 'Other';
  age: number;
  photoUrl: string | null;
  emergencyContact: string | null;
  notes: string | null;
  joiningDate: string;
  planId: number | null;
  trainerId?: number | null;
  planStartDate: string;
  planExpiryDate: string;
  status: 'Active' | 'Expired' | 'Suspended';
  createdAt?: string;
  planName?: string | null;
  planPrice?: number;
  planDurationMonths?: number | null;
  trainerName?: string | null;
}

export interface AttendanceRecord {
  id: number;
  memberId: number;
  attendanceDate: string;
  checkInTime: string;
  checkOutTime: string | null;
  durationMinutes: number | null;
  notes: string | null;
  memberName?: string;
  memberCode?: string;
  memberPhoto?: string | null;
  memberStatus?: string;
}

export interface QrScanResult {
  action: 'check_in' | 'check_out';
  member: {
    id: number;
    memberCode: string;
    fullName: string;
    photoUrl: string | null;
    status: string;
    planExpiryDate: string;
    planName: string | null;
  };
  record: AttendanceRecord;
  warning: string | null;
}

export interface PaymentRecord {
  id: number;
  invoiceNumber: string;
  memberId: number;
  planId: number | null;
  amount: number;
  paymentMethod: 'Card' | 'Cash' | 'UPI' | 'Bank Transfer';
  paymentDate: string;
  status: 'Paid' | 'Pending' | 'Refunded';
  notes: string | null;
  createdAt?: string;
  memberName?: string;
  memberCode?: string;
  planName?: string | null;
}

export interface MemberDetail extends Member {
  attendance: AttendanceRecord[];
  payments: Array<{
    id: number;
    invoiceNumber: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    status: string;
    notes: string | null;
    planName: string | null;
  }>;
}

export interface NotificationItem {
  id: number;
  memberId: number;
  type: 'expiry_reminder' | 'expired_alert' | 'general';
  title: string;
  message: string;
  channel: string;
  status: 'Unread' | 'Read' | 'Sent';
  dueDate: string;
  sentAt: string | null;
  createdAt: string;
  memberName: string;
  memberCode: string;
  memberEmail: string;
  memberPhone: string;
  planExpiryDate: string;
}

export interface FitnessProgressRecord {
  id: number;
  memberId: number;
  recordedDate: string;
  weightKg: number;
  heightCm: number;
  bmi: number;
  bodyFatPct: number | null;
  chestCm: number | null;
  waistCm: number | null;
  armsCm: number | null;
  thighsCm: number | null;
  notes: string | null;
  createdAt: string;
  memberName?: string;
  memberCode?: string;
}

export interface WorkoutExercise {
  name: string;
  sets: string;
  reps: string;
  rest: string;
  notes?: string;
}

export interface WorkoutPlan {
  id: number;
  memberId: number;
  trainerId: number | null;
  title: string;
  goal: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  dayOfWeek: string;
  exercises: WorkoutExercise[];
  durationMinutes: number;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  memberName?: string;
  memberCode?: string;
  trainerName?: string | null;
}

export interface DietMeal {
  time: string;
  meal: string;
  items: string;
  calories: number;
  protein: number;
}

export interface DietPlan {
  id: number;
  memberId: number;
  trainerId: number | null;
  title: string;
  goal: string;
  dailyCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  hydrationLiters: number;
  meals: DietMeal[];
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  memberName?: string;
  memberCode?: string;
  trainerName?: string | null;
}

export interface FeedbackRating {
  id: number;
  memberId: number;
  trainerId: number | null;
  rating: number;
  category: 'Trainer' | 'Facility' | 'Equipment' | 'Classes';
  comment: string;
  createdAt: string;
  memberName: string;
  memberCode: string;
  memberPhoto: string | null;
  trainerName: string | null;
  trainerSpecialty: string | null;
}

export interface GeneratedWorkoutPlan {
  programName: string;
  summary: string;
  weeklySplit: Array<{
    dayOfWeek: string;
    title: string;
    durationMinutes: number;
    focus: string;
    exercises: WorkoutExercise[];
  }>;
  progressionTips: string[];
  recoveryGuidance: string;
}

export interface TrainerPortalData {
  trainer: Trainer | null;
  athletes: Array<{
    id: number;
    memberCode: string;
    fullName: string;
    email: string;
    phone: string;
    photoUrl: string | null;
    status: string;
    planExpiryDate: string;
    planName: string | null;
  }>;
  workouts: WorkoutPlan[];
  dietPlans: DietPlan[];
  reviews: FeedbackRating[];
  allTrainers: Trainer[];
}

export interface MemberPortalData {
  member: Member | null;
  trainer: Trainer | null;
  workouts: WorkoutPlan[];
  dietPlans: DietPlan[];
  progress: FitnessProgressRecord[];
  payments: Array<{
    id: number;
    invoiceNumber: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    status: string;
    notes: string | null;
    planName: string | null;
  }>;
  attendance: AttendanceRecord[];
  notifications: NotificationItem[];
  allMembers: Array<{ id: number; fullName: string; memberCode: string }>;
}

export interface UserAccount {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  linkedTrainerId: number | null;
  linkedMemberId: number | null;
  createdAt: string;
}

export interface ActivityLogItem {
  id: number;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RENEW' | 'CHECK_IN' | 'CHECK_OUT' | 'ASSIGN' | 'REMIND';
  entityType: string;
  entityId: string | null;
  entityLabel: string;
  summary: string;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginatedPaymentsResponse extends PaginatedResponse<PaymentRecord> {
  summary: {
    monthlyCollected: number;
    totalCollected: number;
    pendingAmount: number;
    totalCount: number;
  };
}

export interface DashboardSummary {
  kpis: {
    totalMembers: number;
    activeMembers: number;
    expiredMembers: number;
    expiringSoonCount: number;
    todayAttendance: number;
    currentlyCheckedIn: number;
    monthlyRevenue: number;
    totalRevenue: number;
    pendingRevenue: number;
    periodRevenue: number;
    periodCheckIns: number;
    avgSessionDuration: number;
    totalTrainers: number;
    activeTrainers: number;
    unreadNotifications: number;
  };
  dateRange: {
    startDate: string;
    endDate: string;
    granularity: 'day' | 'month';
  };
  recentRegistrations: Member[];
  recentActivity: ActivityLogItem[];
  revenueChart: Array<{ month: string; key: string; revenue: number; count: number }>;
  planAnalytics: Array<{
    name: string;
    members: number;
    active: number;
    revenue: number;
    price: number;
  }>;
  attendanceTrend: Array<{ date: string; label: string; checkIns: number }>;
}

export type ReportType = 'members' | 'attendance' | 'revenue' | 'expiry';

export interface ReportResponse {
  type: ReportType;
  count: number;
  rows: Array<Record<string, string | number | null>>;
}

export const STUDIO_AVATARS = [
  {
    label: 'Portrait 01',
    url: '/src/assets/images/member_avatar_marcus_1796533433200.jpg',
  },
  {
    label: 'Portrait 02',
    url: '/src/assets/images/member_avatar_elena_1796533433337.jpg',
  },
  {
    label: 'Portrait 03',
    url: '/src/assets/images/member_avatar_rohan_1796533435668.jpg',
  },
  {
    label: 'Portrait 04',
    url: '/src/assets/images/member_avatar_priya_1796533435849.jpg',
  },
] as const;

export const LOGIN_HERO_IMAGE = '/src/assets/images/login_gym_hero_1796533432793.jpg';

export function formatCurrency(amount: number, currency: string = 'INR'): string {
  const symbols: Record<string, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
  };
  const symbol = symbols[currency] || '₹';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${amount.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function calculateClientExpiry(startDate: string, durationMonths: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return '—';
  const [y, m, d] = startDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  date.setUTCMonth(date.getUTCMonth() + durationMonths);
  return date.toISOString().slice(0, 10);
}

export function classifyBmi(bmi: number): { label: string; colorClass: string } {
  if (bmi < 18.5) return { label: 'Underweight', colorClass: 'text-sky-400' };
  if (bmi < 25) return { label: 'Healthy', colorClass: 'text-emerald-400' };
  if (bmi < 30) return { label: 'Overweight', colorClass: 'text-amber-400' };
  return { label: 'Obese', colorClass: 'text-rose-400' };
}
