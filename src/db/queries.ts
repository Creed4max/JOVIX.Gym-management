import { and, desc, eq, gte, ilike, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  attendance,
  members,
  membershipPlans,
  notifications,
  payments,
  trainers,
  users,
} from './schema.ts';

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function calculateExpiryDate(startDateIso: string, durationMonths: number): string {
  const [y, m, d] = startDateIso.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  date.setUTCMonth(date.getUTCMonth() + durationMonths);
  return date.toISOString().slice(0, 10);
}

export function computeEffectiveStatus(planExpiryDate: string, currentStatus: string): string {
  if (currentStatus === 'Suspended') return 'Suspended';
  const today = getTodayIso();
  return planExpiryDate < today ? 'Expired' : 'Active';
}

// ---------------------------------------------------------------------------
// Users & Gym Settings
// ---------------------------------------------------------------------------

export async function getOrCreateFirebaseUser(uid: string, email: string, name: string) {
  try {
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);

    if (existingByEmail.length > 0) {
      const existing = existingByEmail[0];
      if (existing.uid !== uid) {
        const updated = await db
          .update(users)
          .set({ uid, name: existing.name || name, updatedAt: new Date() })
          .where(eq(users.id, existing.id))
          .returning();
        return updated[0];
      }
      return existing;
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: email.toLowerCase(),
        name,
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: email.toLowerCase(), updatedAt: new Date() },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateFirebaseUser:', error);
    throw new Error('Failed to synchronize admin profile.', { cause: error });
  }
}

export async function getLocalAdminStatus() {
  try {
    const rows = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(isNotNull(users.passwordHash))
      .limit(1);

    const hasEnvPasscode = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );

    return {
      hasLocalAdmin: rows.length > 0,
      hasEnvPasscode,
      adminEmailHint: rows.length > 0 ? rows[0].email : null,
    };
  } catch (error) {
    console.error('Database query failed in getLocalAdminStatus:', error);
    throw new Error('Failed to check admin setup status.', { cause: error });
  }
}

export async function findUserByEmail(email: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findUserByEmail:', error);
    throw new Error('Failed to look up user account.', { cause: error });
  }
}

export async function claimLocalAdminAccount(input: {
  name: string;
  email: string;
  passwordHash: string;
}) {
  try {
    const existingLocal = await db
      .select({ id: users.id })
      .from(users)
      .where(isNotNull(users.passwordHash))
      .limit(1);

    if (existingLocal.length > 0) {
      return null;
    }

    const normalizedEmail = input.email.toLowerCase();
    const existingEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({
          name: input.name,
          passwordHash: input.passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingEmail[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: `local:${normalizedEmail}`,
        name: input.name,
        email: normalizedEmail,
        passwordHash: input.passwordHash,
        role: 'admin',
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in claimLocalAdminAccount:', error);
    throw new Error('Failed to create local admin account.', { cause: error });
  }
}

export async function getUserSettings(uid: string) {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        role: users.role,
        gymName: users.gymName,
        gymAddress: users.gymAddress,
        gymPhone: users.gymPhone,
        currency: users.currency,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserSettings:', error);
    throw new Error('Failed to load gym settings.', { cause: error });
  }
}

export async function updateUserSettings(
  uid: string,
  data: {
    name?: string;
    gymName?: string;
    gymAddress?: string;
    gymPhone?: string;
    currency?: string;
    passwordHash?: string;
  }
) {
  try {
    const updated = await db
      .update(users)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.gymName !== undefined ? { gymName: data.gymName } : {}),
        ...(data.gymAddress !== undefined ? { gymAddress: data.gymAddress } : {}),
        ...(data.gymPhone !== undefined ? { gymPhone: data.gymPhone } : {}),
        ...(data.currency !== undefined ? { currency: data.currency } : {}),
        ...(data.passwordHash !== undefined ? { passwordHash: data.passwordHash } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        role: users.role,
        gymName: users.gymName,
        gymAddress: users.gymAddress,
        gymPhone: users.gymPhone,
        currency: users.currency,
      });
    return updated[0] ?? null;
  } catch (error) {
    console.error('Database query failed in updateUserSettings:', error);
    throw new Error('Failed to update settings.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Membership Plans
// ---------------------------------------------------------------------------

export async function listPlans() {
  try {
    const planRows = await db
      .select()
      .from(membershipPlans)
      .orderBy(membershipPlans.durationMonths);

    const memberRows = await db
      .select({
        planId: members.planId,
        status: members.status,
        planExpiryDate: members.planExpiryDate,
      })
      .from(members);

    return planRows.map((plan) => {
      const assigned = memberRows.filter((m) => m.planId === plan.id);
      const activeCount = assigned.filter(
        (m) => computeEffectiveStatus(m.planExpiryDate, m.status) === 'Active'
      ).length;
      return {
        ...plan,
        price: Number(plan.price),
        totalMembers: assigned.length,
        activeMembers: activeCount,
      };
    });
  } catch (error) {
    console.error('Database query failed in listPlans:', error);
    throw new Error('Failed to load membership plans.', { cause: error });
  }
}

export async function createPlan(input: {
  name: string;
  durationMonths: number;
  price: number;
  description: string;
  features: string;
  isActive?: boolean;
}) {
  try {
    const inserted = await db
      .insert(membershipPlans)
      .values({
        name: input.name,
        durationMonths: input.durationMonths,
        price: input.price.toFixed(2),
        description: input.description,
        features: input.features,
        isActive: input.isActive ?? true,
      })
      .returning();
    return { ...inserted[0], price: Number(inserted[0].price) };
  } catch (error) {
    console.error('Database query failed in createPlan:', error);
    throw new Error('Failed to create membership plan. Ensure the plan name is unique.', {
      cause: error,
    });
  }
}

export async function updatePlan(
  id: number,
  input: {
    name?: string;
    durationMonths?: number;
    price?: number;
    description?: string;
    features?: string;
    isActive?: boolean;
  }
) {
  try {
    const updated = await db
      .update(membershipPlans)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.durationMonths !== undefined ? { durationMonths: input.durationMonths } : {}),
        ...(input.price !== undefined ? { price: input.price.toFixed(2) } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.features !== undefined ? { features: input.features } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(membershipPlans.id, id))
      .returning();
    if (!updated[0]) return null;
    return { ...updated[0], price: Number(updated[0].price) };
  } catch (error) {
    console.error('Database query failed in updatePlan:', error);
    throw new Error('Failed to update membership plan.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export async function syncExpiredMembers() {
  try {
    const today = getTodayIso();
    await db
      .update(members)
      .set({ status: 'Expired', updatedAt: new Date() })
      .where(and(eq(members.status, 'Active'), lte(members.planExpiryDate, today)));
  } catch (error) {
    console.error('Failed to sync expired statuses:', error);
  }
}

export async function listMembers(filters?: {
  search?: string;
  status?: string;
  planId?: number;
}) {
  try {
    await syncExpiredMembers();

    const conditions = [];
    if (filters?.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(members.fullName, pattern),
          ilike(members.email, pattern),
          ilike(members.phone, pattern),
          ilike(members.memberCode, pattern)
        )
      );
    }
    if (filters?.status && filters.status !== 'All') {
      conditions.push(eq(members.status, filters.status));
    }
    if (filters?.planId) {
      conditions.push(eq(members.planId, filters.planId));
    }

    const rows = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        email: members.email,
        phone: members.phone,
        gender: members.gender,
        age: members.age,
        photoUrl: members.photoUrl,
        emergencyContact: members.emergencyContact,
        notes: members.notes,
        joiningDate: members.joiningDate,
        planId: members.planId,
        trainerId: members.trainerId,
        planStartDate: members.planStartDate,
        planExpiryDate: members.planExpiryDate,
        status: members.status,
        createdAt: members.createdAt,
        planName: membershipPlans.name,
        planPrice: membershipPlans.price,
        planDurationMonths: membershipPlans.durationMonths,
        trainerName: trainers.fullName,
      })
      .from(members)
      .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
      .leftJoin(trainers, eq(members.trainerId, trainers.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(members.createdAt));

    return rows.map((row) => ({
      ...row,
      planPrice: row.planPrice ? Number(row.planPrice) : 0,
      status: computeEffectiveStatus(row.planExpiryDate, row.status),
    }));
  } catch (error) {
    console.error('Database query failed in listMembers:', error);
    throw new Error('Failed to load members.', { cause: error });
  }
}

export async function listMembersPaginated(filters?: {
  search?: string;
  status?: string;
  planId?: number;
  page?: number;
  pageSize?: number;
}) {
  const all = await listMembers(filters);
  const page = Math.max(1, filters?.page || 1);
  const pageSize = Math.min(100, Math.max(5, filters?.pageSize || 10));
  const total = all.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: all.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

export async function getMemberDetail(id: number) {
  try {
    const memberRows = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        email: members.email,
        phone: members.phone,
        gender: members.gender,
        age: members.age,
        photoUrl: members.photoUrl,
        emergencyContact: members.emergencyContact,
        notes: members.notes,
        joiningDate: members.joiningDate,
        planId: members.planId,
        trainerId: members.trainerId,
        planStartDate: members.planStartDate,
        planExpiryDate: members.planExpiryDate,
        status: members.status,
        createdAt: members.createdAt,
        planName: membershipPlans.name,
        planPrice: membershipPlans.price,
        planDurationMonths: membershipPlans.durationMonths,
        trainerName: trainers.fullName,
      })
      .from(members)
      .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
      .leftJoin(trainers, eq(members.trainerId, trainers.id))
      .where(eq(members.id, id))
      .limit(1);

    if (!memberRows[0]) return null;

    const [recentAttendance, recentPayments] = await Promise.all([
      db
        .select()
        .from(attendance)
        .where(eq(attendance.memberId, id))
        .orderBy(desc(attendance.checkInTime))
        .limit(15),
      db
        .select({
          id: payments.id,
          invoiceNumber: payments.invoiceNumber,
          amount: payments.amount,
          paymentMethod: payments.paymentMethod,
          paymentDate: payments.paymentDate,
          status: payments.status,
          notes: payments.notes,
          planName: membershipPlans.name,
        })
        .from(payments)
        .leftJoin(membershipPlans, eq(payments.planId, membershipPlans.id))
        .where(eq(payments.memberId, id))
        .orderBy(desc(payments.paymentDate))
        .limit(15),
    ]);

    return {
      ...memberRows[0],
      planPrice: memberRows[0].planPrice ? Number(memberRows[0].planPrice) : 0,
      status: computeEffectiveStatus(memberRows[0].planExpiryDate, memberRows[0].status),
      attendance: recentAttendance,
      payments: recentPayments.map((p) => ({ ...p, amount: Number(p.amount) })),
    };
  } catch (error) {
    console.error('Database query failed in getMemberDetail:', error);
    throw new Error('Failed to load member details.', { cause: error });
  }
}

export async function createMember(input: {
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
}) {
  try {
    const planRows = await db
      .select()
      .from(membershipPlans)
      .where(eq(membershipPlans.id, input.planId))
      .limit(1);

    if (!planRows[0]) {
      throw new Error('Selected membership plan does not exist.');
    }

    const plan = planRows[0];
    const planExpiryDate = calculateExpiryDate(input.planStartDate, plan.durationMonths);
    const status = computeEffectiveStatus(planExpiryDate, 'Active');

    const countRes = await db.select({ maxId: sql<number>`COALESCE(MAX(${members.id}), 0)` }).from(members);
    const nextNum = 1001 + Number(countRes[0]?.maxId ?? 0);
    const memberCode = `IC-${nextNum}`;

    const inserted = await db
      .insert(members)
      .values({
        memberCode,
        fullName: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        gender: input.gender,
        age: input.age,
        photoUrl: input.photoUrl || null,
        emergencyContact: input.emergencyContact || null,
        notes: input.notes || null,
        joiningDate: input.joiningDate,
        planId: plan.id,
        trainerId: input.trainerId ?? null,
        planStartDate: input.planStartDate,
        planExpiryDate,
        status,
      })
      .returning();

    const createdMember = inserted[0];

    if (input.recordInitialPayment) {
      const invoiceNumber = `INV-${input.planStartDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;
      await db.insert(payments).values({
        invoiceNumber,
        memberId: createdMember.id,
        planId: plan.id,
        amount: plan.price,
        paymentMethod: input.paymentMethod || 'Card',
        paymentDate: input.planStartDate,
        status: 'Paid',
        notes: `Initial ${plan.name} membership enrollment`,
      });
    }

    return {
      ...createdMember,
      planName: plan.name,
      planPrice: Number(plan.price),
      planDurationMonths: plan.durationMonths,
    };
  } catch (error: unknown) {
    console.error('Database query failed in createMember:', error);
    const pgCode = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('A member with that email address already exists.', { cause: error });
    }
    throw new Error(
      error instanceof Error && error.message.includes('membership plan')
        ? error.message
        : 'Failed to create member record.',
      { cause: error }
    );
  }
}

export async function updateMember(
  id: number,
  input: {
    fullName?: string;
    email?: string;
    phone?: string;
    gender?: string;
    age?: number;
    photoUrl?: string | null;
    emergencyContact?: string | null;
    notes?: string | null;
    joiningDate?: string;
    planId?: number;
    trainerId?: number | null;
    planStartDate?: string;
    status?: string;
  }
) {
  try {
    const existingRows = await db.select().from(members).where(eq(members.id, id)).limit(1);
    if (!existingRows[0]) return null;
    const existing = existingRows[0];

    const targetPlanId = input.planId ?? existing.planId;
    const targetStartDate = input.planStartDate ?? existing.planStartDate;
    let planExpiryDate = existing.planExpiryDate;

    if (targetPlanId && (input.planId !== undefined || input.planStartDate !== undefined)) {
      const planRows = await db
        .select()
        .from(membershipPlans)
        .where(eq(membershipPlans.id, targetPlanId))
        .limit(1);
      if (planRows[0]) {
        planExpiryDate = calculateExpiryDate(targetStartDate, planRows[0].durationMonths);
      }
    }

    const nextStatus =
      input.status === 'Suspended'
        ? 'Suspended'
        : computeEffectiveStatus(planExpiryDate, input.status ?? existing.status);

    const updated = await db
      .update(members)
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.age !== undefined ? { age: input.age } : {}),
        ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
        ...(input.emergencyContact !== undefined
          ? { emergencyContact: input.emergencyContact }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.joiningDate !== undefined ? { joiningDate: input.joiningDate } : {}),
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        planId: targetPlanId,
        planStartDate: targetStartDate,
        planExpiryDate,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(members.id, id))
      .returning();

    return updated[0];
  } catch (error) {
    console.error('Database query failed in updateMember:', error);
    throw new Error('Failed to update member details.', { cause: error });
  }
}

export async function renewMembership(input: {
  memberId: number;
  planId: number;
  startDate: string;
  paymentMethod: string;
  notes?: string;
}) {
  try {
    const [memberRows, planRows] = await Promise.all([
      db.select().from(members).where(eq(members.id, input.memberId)).limit(1),
      db.select().from(membershipPlans).where(eq(membershipPlans.id, input.planId)).limit(1),
    ]);

    if (!memberRows[0]) throw new Error('Member not found.');
    if (!planRows[0]) throw new Error('Membership plan not found.');

    const plan = planRows[0];
    const planExpiryDate = calculateExpiryDate(input.startDate, plan.durationMonths);
    const status = computeEffectiveStatus(planExpiryDate, 'Active');

    const updated = await db
      .update(members)
      .set({
        planId: plan.id,
        planStartDate: input.startDate,
        planExpiryDate,
        status,
        updatedAt: new Date(),
      })
      .where(eq(members.id, input.memberId))
      .returning();

    const invoiceNumber = `INV-${input.startDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;
    const paymentInserted = await db
      .insert(payments)
      .values({
        invoiceNumber,
        memberId: input.memberId,
        planId: plan.id,
        amount: plan.price,
        paymentMethod: input.paymentMethod,
        paymentDate: input.startDate,
        status: 'Paid',
        notes: input.notes || `${plan.name} plan renewal`,
      })
      .returning();

    return {
      member: updated[0],
      payment: { ...paymentInserted[0], amount: Number(paymentInserted[0].amount) },
    };
  } catch (error) {
    console.error('Database query failed in renewMembership:', error);
    throw new Error('Failed to renew membership.', { cause: error });
  }
}

export async function deleteMember(id: number) {
  try {
    const deleted = await db.delete(members).where(eq(members.id, id)).returning({ id: members.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteMember:', error);
    throw new Error('Failed to delete member.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

export async function listAttendance(filters?: {
  date?: string;
  search?: string;
  onlyCheckedIn?: boolean;
}) {
  try {
    const conditions = [];
    if (filters?.date) {
      conditions.push(eq(attendance.attendanceDate, filters.date));
    }
    if (filters?.onlyCheckedIn) {
      conditions.push(isNull(attendance.checkOutTime));
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(members.fullName, pattern),
          ilike(members.memberCode, pattern),
          ilike(members.phone, pattern)
        )
      );
    }

    const rows = await db
      .select({
        id: attendance.id,
        memberId: attendance.memberId,
        attendanceDate: attendance.attendanceDate,
        checkInTime: attendance.checkInTime,
        checkOutTime: attendance.checkOutTime,
        durationMinutes: attendance.durationMinutes,
        notes: attendance.notes,
        memberName: members.fullName,
        memberCode: members.memberCode,
        memberPhoto: members.photoUrl,
        memberStatus: members.status,
      })
      .from(attendance)
      .innerJoin(members, eq(attendance.memberId, members.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(attendance.checkInTime))
      .limit(150);

    return rows;
  } catch (error) {
    console.error('Database query failed in listAttendance:', error);
    throw new Error('Failed to load attendance logs.', { cause: error });
  }
}

export async function checkInMember(memberId: number, notes?: string) {
  try {
    const memberRows = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
    if (!memberRows[0]) {
      throw new Error('Member not found.');
    }

    const today = getTodayIso();
    const openSession = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.memberId, memberId),
          eq(attendance.attendanceDate, today),
          isNull(attendance.checkOutTime)
        )
      )
      .limit(1);

    if (openSession.length > 0) {
      throw new Error('This member is already checked in on the floor.');
    }

    const inserted = await db
      .insert(attendance)
      .values({
        memberId,
        attendanceDate: today,
        checkInTime: new Date(),
        notes: notes || null,
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in checkInMember:', error);
    if (error instanceof Error && (error.message.includes('already checked in') || error.message.includes('not found'))) {
      throw error;
    }
    throw new Error('Failed to check in member.', { cause: error });
  }
}

export async function checkOutMember(attendanceId: number) {
  try {
    const rows = await db
      .select()
      .from(attendance)
      .where(eq(attendance.id, attendanceId))
      .limit(1);
    if (!rows[0]) return null;

    const checkOutTime = new Date();
    const checkInMs = new Date(rows[0].checkInTime).getTime();
    const durationMinutes = Math.max(1, Math.round((checkOutTime.getTime() - checkInMs) / 60000));

    const updated = await db
      .update(attendance)
      .set({
        checkOutTime,
        durationMinutes,
      })
      .where(eq(attendance.id, attendanceId))
      .returning();

    return updated[0];
  } catch (error) {
    console.error('Database query failed in checkOutMember:', error);
    throw new Error('Failed to check out member.', { cause: error });
  }
}

export async function deleteAttendanceRecord(id: number) {
  try {
    const deleted = await db
      .delete(attendance)
      .where(eq(attendance.id, id))
      .returning({ id: attendance.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteAttendanceRecord:', error);
    throw new Error('Failed to remove attendance record.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export async function listPayments(filters?: {
  search?: string;
  status?: string;
  method?: string;
}) {
  try {
    const conditions = [];
    if (filters?.status && filters.status !== 'All') {
      conditions.push(eq(payments.status, filters.status));
    }
    if (filters?.method && filters.method !== 'All') {
      conditions.push(eq(payments.paymentMethod, filters.method));
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(payments.invoiceNumber, pattern),
          ilike(members.fullName, pattern),
          ilike(members.memberCode, pattern)
        )
      );
    }

    const rows = await db
      .select({
        id: payments.id,
        invoiceNumber: payments.invoiceNumber,
        memberId: payments.memberId,
        planId: payments.planId,
        amount: payments.amount,
        paymentMethod: payments.paymentMethod,
        paymentDate: payments.paymentDate,
        status: payments.status,
        notes: payments.notes,
        createdAt: payments.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
        planName: membershipPlans.name,
      })
      .from(payments)
      .innerJoin(members, eq(payments.memberId, members.id))
      .leftJoin(membershipPlans, eq(payments.planId, membershipPlans.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(payments.paymentDate), desc(payments.createdAt));

    return rows.map((row) => ({
      ...row,
      amount: Number(row.amount),
    }));
  } catch (error) {
    console.error('Database query failed in listPayments:', error);
    throw new Error('Failed to load payment records.', { cause: error });
  }
}

export async function listPaymentsPaginated(filters?: {
  search?: string;
  status?: string;
  method?: string;
  page?: number;
  pageSize?: number;
}) {
  const all = await listPayments(filters);
  const currentMonth = getTodayIso().slice(0, 7);
  const monthlyCollected = all
    .filter((p) => p.status === 'Paid' && p.paymentDate.startsWith(currentMonth))
    .reduce((sum, p) => sum + p.amount, 0);
  const totalCollected = all
    .filter((p) => p.status === 'Paid')
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingAmount = all
    .filter((p) => p.status === 'Pending')
    .reduce((sum, p) => sum + p.amount, 0);

  const page = Math.max(1, filters?.page || 1);
  const pageSize = Math.min(100, Math.max(5, filters?.pageSize || 10));
  const total = all.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: all.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
    summary: {
      monthlyCollected,
      totalCollected,
      pendingAmount,
      totalCount: total,
    },
  };
}

export async function createPayment(input: {
  memberId: number;
  planId?: number | null;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  status: string;
  notes?: string | null;
}) {
  try {
    const invoiceNumber = `INV-${input.paymentDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;
    const inserted = await db
      .insert(payments)
      .values({
        invoiceNumber,
        memberId: input.memberId,
        planId: input.planId ?? null,
        amount: input.amount.toFixed(2),
        paymentMethod: input.paymentMethod,
        paymentDate: input.paymentDate,
        status: input.status,
        notes: input.notes || null,
      })
      .returning();

    return { ...inserted[0], amount: Number(inserted[0].amount) };
  } catch (error) {
    console.error('Database query failed in createPayment:', error);
    throw new Error('Failed to record payment.', { cause: error });
  }
}

export async function updatePaymentStatus(id: number, status: string) {
  try {
    const updated = await db
      .update(payments)
      .set({ status })
      .where(eq(payments.id, id))
      .returning();
    if (!updated[0]) return null;
    return { ...updated[0], amount: Number(updated[0].amount) };
  } catch (error) {
    console.error('Database query failed in updatePaymentStatus:', error);
    throw new Error('Failed to update payment status.', { cause: error });
  }
}

export async function deletePayment(id: number) {
  try {
    const deleted = await db
      .delete(payments)
      .where(eq(payments.id, id))
      .returning({ id: payments.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deletePayment:', error);
    throw new Error('Failed to delete payment record.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Dashboard Analytics & Reports
// ---------------------------------------------------------------------------

export async function getDashboardSummary(options?: {
  startDate?: string;
  endDate?: string;
}) {
  try {
    await syncExpiredMembers();

    const today = getTodayIso();
    const currentMonthPrefix = today.slice(0, 7);

    const endDate =
      options?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate)
        ? options.endDate
        : today;

    let startDate =
      options?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)
        ? options.startDate
        : (() => {
            const [y, m] = currentMonthPrefix.split('-').map(Number);
            const d = new Date(Date.UTC(y, m - 6, 1));
            return d.toISOString().slice(0, 10);
          })();

    if (startDate > endDate) {
      startDate = endDate;
    }

    const [
      allMembers,
      allPlans,
      allPayments,
      allAttendance,
      allTrainers,
      unreadNotifs,
      recentActivity,
    ] = await Promise.all([
      db
        .select({
          id: members.id,
          memberCode: members.memberCode,
          fullName: members.fullName,
          email: members.email,
          photoUrl: members.photoUrl,
          joiningDate: members.joiningDate,
          planId: members.planId,
          planStartDate: members.planStartDate,
          planExpiryDate: members.planExpiryDate,
          status: members.status,
          createdAt: members.createdAt,
          planName: membershipPlans.name,
        })
        .from(members)
        .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
        .orderBy(desc(members.createdAt)),
      db.select().from(membershipPlans).orderBy(membershipPlans.durationMonths),
      db.select().from(payments).orderBy(desc(payments.paymentDate)),
      db.select().from(attendance).orderBy(desc(attendance.checkInTime)),
      db.select({ id: trainers.id, status: trainers.status }).from(trainers),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(notifications)
        .where(eq(notifications.status, 'Unread')),
      db
        .select()
        .from(activityLogs)
        .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
        .limit(6),
    ]);

    const normalizedMembers = allMembers.map((m) => ({
      ...m,
      status: computeEffectiveStatus(m.planExpiryDate, m.status),
    }));

    const totalMembers = normalizedMembers.length;
    const activeMembers = normalizedMembers.filter((m) => m.status === 'Active').length;
    const expiredMembers = normalizedMembers.filter((m) => m.status === 'Expired').length;

    const thirtyDaysOut = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const expiringSoonCount = normalizedMembers.filter(
      (m) => m.status === 'Active' && m.planExpiryDate >= today && m.planExpiryDate <= thirtyDaysOut
    ).length;

    const todayAttendanceRows = allAttendance.filter((a) => a.attendanceDate === today);
    const todayAttendance = todayAttendanceRows.length;
    const currentlyCheckedIn = todayAttendanceRows.filter((a) => a.checkOutTime === null).length;

    const paidPayments = allPayments.filter((p) => p.status === 'Paid');
    const monthlyRevenue = paidPayments
      .filter((p) => p.paymentDate.startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const totalRevenue = paidPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const pendingRevenue = allPayments
      .filter((p) => p.status === 'Pending')
      .reduce((sum, p) => sum + Number(p.amount), 0);

    // Filter series strictly by selected date range [startDate, endDate]
    const rangePaidPayments = paidPayments.filter(
      (p) => p.paymentDate >= startDate && p.paymentDate <= endDate
    );
    const rangeAttendance = allAttendance.filter(
      (a) => a.attendanceDate >= startDate && a.attendanceDate <= endDate
    );

    const periodRevenue = rangePaidPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const periodCheckIns = rangeAttendance.length;

    const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
    const spanDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
    const granularity: 'day' | 'month' = spanDays <= 45 ? 'day' : 'month';

    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    const revenueChart: Array<{ month: string; key: string; revenue: number; count: number }> = [];
    const attendanceTrend: Array<{ date: string; label: string; checkIns: number }> = [];

    if (granularity === 'day') {
      const cursor = new Date(`${startDate}T00:00:00Z`);
      const endObj = new Date(`${endDate}T00:00:00Z`);
      while (cursor <= endObj) {
        const iso = cursor.toISOString().slice(0, 10);
        const label = `${monthNames[cursor.getUTCMonth()]} ${cursor.getUTCDate()}`;
        const matchingPay = rangePaidPayments.filter((p) => p.paymentDate === iso);
        revenueChart.push({
          month: label,
          key: iso,
          revenue: matchingPay.reduce((sum, p) => sum + Number(p.amount), 0),
          count: matchingPay.length,
        });
        const checkIns = rangeAttendance.filter((a) => a.attendanceDate === iso).length;
        attendanceTrend.push({ date: iso, label, checkIns });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
    } else {
      const startMonth = new Date(
        Date.UTC(Number(startDate.slice(0, 4)), Number(startDate.slice(5, 7)) - 1, 1)
      );
      const endMonth = new Date(
        Date.UTC(Number(endDate.slice(0, 4)), Number(endDate.slice(5, 7)) - 1, 1)
      );
      const cursor = new Date(startMonth);
      while (cursor <= endMonth) {
        const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
        const label = `${monthNames[cursor.getUTCMonth()]} '${String(cursor.getUTCFullYear()).slice(-2)}`;
        const matchingPay = rangePaidPayments.filter((p) => p.paymentDate.startsWith(key));
        revenueChart.push({
          month: label,
          key,
          revenue: matchingPay.reduce((sum, p) => sum + Number(p.amount), 0),
          count: matchingPay.length,
        });
        const checkIns = rangeAttendance.filter((a) => a.attendanceDate.startsWith(key)).length;
        attendanceTrend.push({ date: key, label, checkIns });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }

    // Build membership plan breakdown (using revenue within the selected date range)
    const planAnalytics = allPlans.map((plan) => {
      const planMembers = normalizedMembers.filter((m) => m.planId === plan.id);
      const activeCount = planMembers.filter((m) => m.status === 'Active').length;
      const planRev = rangePaidPayments
        .filter((p) => p.planId === plan.id)
        .reduce((sum, p) => sum + Number(p.amount), 0);
      return {
        name: plan.name,
        members: planMembers.length,
        active: activeCount,
        revenue: planRev,
        price: Number(plan.price),
      };
    });

    const avgSessionDuration = (() => {
      const completed = allAttendance.filter((a) => typeof a.durationMinutes === 'number');
      if (completed.length === 0) return 0;
      const total = completed.reduce((s, a) => s + (a.durationMinutes || 0), 0);
      return Math.round(total / completed.length);
    })();

    const totalTrainers = allTrainers.length;
    const activeTrainers = allTrainers.filter((t) => t.status === 'Active').length;
    const unreadNotifications = Number(unreadNotifs[0]?.count ?? 0);

    return {
      kpis: {
        totalMembers,
        activeMembers,
        expiredMembers,
        expiringSoonCount,
        todayAttendance,
        currentlyCheckedIn,
        monthlyRevenue,
        totalRevenue,
        pendingRevenue,
        periodRevenue,
        periodCheckIns,
        avgSessionDuration,
        totalTrainers,
        activeTrainers,
        unreadNotifications,
      },
      dateRange: {
        startDate,
        endDate,
        granularity,
      },
      recentRegistrations: normalizedMembers.slice(0, 6),
      recentActivity,
      revenueChart,
      planAnalytics,
      attendanceTrend,
    };
  } catch (error) {
    console.error('Database query failed in getDashboardSummary:', error);
    throw new Error('Failed to load dashboard analytics.', { cause: error });
  }
}

export async function getReportData(type: 'members' | 'attendance' | 'revenue' | 'expiry') {
  try {
    await syncExpiredMembers();

    if (type === 'members') {
      const rows = await listMembers();
      return rows.map((m) => ({
        memberCode: m.memberCode,
        fullName: m.fullName,
        email: m.email,
        phone: m.phone,
        gender: m.gender,
        age: m.age,
        plan: m.planName || 'Unassigned',
        joiningDate: m.joiningDate,
        planStartDate: m.planStartDate,
        planExpiryDate: m.planExpiryDate,
        status: m.status,
      }));
    }

    if (type === 'attendance') {
      const rows = await listAttendance();
      return rows.map((a) => ({
        attendanceDate: a.attendanceDate,
        memberCode: a.memberCode,
        memberName: a.memberName,
        checkInTime: new Date(a.checkInTime).toISOString(),
        checkOutTime: a.checkOutTime ? new Date(a.checkOutTime).toISOString() : 'Active on floor',
        durationMinutes: a.durationMinutes ?? '',
        notes: a.notes || '',
      }));
    }

    if (type === 'revenue') {
      const rows = await listPayments();
      return rows.map((p) => ({
        invoiceNumber: p.invoiceNumber,
        paymentDate: p.paymentDate,
        memberCode: p.memberCode,
        memberName: p.memberName,
        plan: p.planName || 'Custom',
        amount: p.amount.toFixed(2),
        paymentMethod: p.paymentMethod,
        status: p.status,
        notes: p.notes || '',
      }));
    }

    // Expiry report: Expired + Expiring within 30 days
    const today = getTodayIso();
    const thirtyDaysOut = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const rows = await listMembers();
    return rows
      .filter((m) => m.status === 'Expired' || (m.planExpiryDate >= today && m.planExpiryDate <= thirtyDaysOut))
      .map((m) => {
        const diffDays = Math.ceil(
          (new Date(m.planExpiryDate).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
        );
        return {
          memberCode: m.memberCode,
          fullName: m.fullName,
          email: m.email,
          phone: m.phone,
          plan: m.planName || 'Unassigned',
          planExpiryDate: m.planExpiryDate,
          daysRemaining: diffDays,
          status: diffDays < 0 ? 'Expired' : 'Expiring Soon',
        };
      });
  } catch (error) {
    console.error('Database query failed in getReportData:', error);
    throw new Error('Failed to generate report data.', { cause: error });
  }
}

export function convertToSafeCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);

  const sanitizeCell = (value: unknown): string => {
    let str = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(sanitizeCell).join(','),
    ...rows.map((row) => headers.map((h) => sanitizeCell(row[h])).join(',')),
  ];

  return lines.join('\r\n');
}
