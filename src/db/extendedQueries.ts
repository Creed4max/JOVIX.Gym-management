import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  attendance,
  dietPlans,
  feedbackRatings,
  fitnessProgress,
  members,
  membershipPlans,
  notifications,
  payments,
  trainers,
  users,
  workoutPlans,
} from './schema.ts';
import { computeEffectiveStatus, getTodayIso, syncExpiredMembers } from './queries.ts';

// ---------------------------------------------------------------------------
// 1. Membership Expiry Notifications & Automatic Reminders
// ---------------------------------------------------------------------------

export async function syncExpiryNotifications() {
  try {
    await syncExpiredMembers();
    const today = getTodayIso();
    const thirtyDaysOut = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const allMembers = await db
      .select({
        id: members.id,
        fullName: members.fullName,
        memberCode: members.memberCode,
        planExpiryDate: members.planExpiryDate,
        status: members.status,
        planName: membershipPlans.name,
      })
      .from(members)
      .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id));

    const existing = await db
      .select({
        memberId: notifications.memberId,
        dueDate: notifications.dueDate,
        type: notifications.type,
      })
      .from(notifications);

    const existingKeys = new Set(existing.map((e) => `${e.memberId}:${e.dueDate}:${e.type}`));
    let createdCount = 0;

    for (const m of allMembers) {
      if (m.status === 'Suspended') continue;
      const effective = computeEffectiveStatus(m.planExpiryDate, m.status);
      const isExpired = effective === 'Expired';
      const isExpiringSoon =
        effective === 'Active' && m.planExpiryDate >= today && m.planExpiryDate <= thirtyDaysOut;

      if (!isExpired && !isExpiringSoon) continue;

      const type = isExpired ? 'expired_alert' : 'expiry_reminder';
      const key = `${m.id}:${m.planExpiryDate}:${type}`;
      if (existingKeys.has(key)) continue;

      const diffDays = Math.ceil(
        (new Date(m.planExpiryDate).getTime() - new Date(today).getTime()) /
          (1000 * 60 * 60 * 24)
      );

      const title = isExpired
        ? `Membership Expired — ${m.fullName}`
        : `Renewal Reminder (${diffDays}d left) — ${m.fullName}`;

      const message = isExpired
        ? `${m.fullName} (${m.memberCode})'s ${m.planName || 'gym'} plan expired on ${m.planExpiryDate}. Send renewal link to restore active floor access.`
        : `${m.fullName} (${m.memberCode})'s ${m.planName || 'gym'} plan expires on ${m.planExpiryDate} (${diffDays} days remaining). Automated renewal reminder queued.`;

      await db.insert(notifications).values({
        memberId: m.id,
        type,
        title,
        message,
        channel: 'In-App & Email',
        status: 'Unread',
        dueDate: m.planExpiryDate,
      });

      existingKeys.add(key);
      createdCount += 1;
    }

    return { createdCount };
  } catch (error) {
    console.error('Database query failed in syncExpiryNotifications:', error);
    throw new Error('Failed to synchronize expiry reminders.', { cause: error });
  }
}

export async function listNotifications(filters?: { status?: string; memberId?: number }) {
  try {
    await syncExpiryNotifications();

    const conditions = [];
    if (filters?.status && filters.status !== 'All') {
      conditions.push(eq(notifications.status, filters.status));
    }
    if (filters?.memberId) {
      conditions.push(eq(notifications.memberId, filters.memberId));
    }

    return await db
      .select({
        id: notifications.id,
        memberId: notifications.memberId,
        type: notifications.type,
        title: notifications.title,
        message: notifications.message,
        channel: notifications.channel,
        status: notifications.status,
        dueDate: notifications.dueDate,
        sentAt: notifications.sentAt,
        createdAt: notifications.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
        memberEmail: members.email,
        memberPhone: members.phone,
        planExpiryDate: members.planExpiryDate,
      })
      .from(notifications)
      .innerJoin(members, eq(notifications.memberId, members.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(notifications.createdAt));
  } catch (error) {
    console.error('Database query failed in listNotifications:', error);
    throw new Error('Failed to load notifications.', { cause: error });
  }
}

export async function updateNotificationStatus(id: number, status: 'Unread' | 'Read' | 'Sent') {
  try {
    const updated = await db
      .update(notifications)
      .set({
        status,
        ...(status === 'Sent' ? { sentAt: new Date() } : {}),
      })
      .where(eq(notifications.id, id))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Database query failed in updateNotificationStatus:', error);
    throw new Error('Failed to update notification.', { cause: error });
  }
}

export async function markAllNotificationsRead() {
  try {
    await db
      .update(notifications)
      .set({ status: 'Read' })
      .where(eq(notifications.status, 'Unread'));
    return { ok: true };
  } catch (error) {
    console.error('Database query failed in markAllNotificationsRead:', error);
    throw new Error('Failed to mark notifications as read.', { cause: error });
  }
}

export async function createManualReminder(input: {
  memberId: number;
  title: string;
  message: string;
  channel: string;
}) {
  try {
    const inserted = await db
      .insert(notifications)
      .values({
        memberId: input.memberId,
        type: 'general',
        title: input.title,
        message: input.message,
        channel: input.channel,
        status: 'Sent',
        dueDate: getTodayIso(),
        sentAt: new Date(),
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database query failed in createManualReminder:', error);
    throw new Error('Failed to send reminder.', { cause: error });
  }
}

export async function deleteNotification(id: number) {
  try {
    const deleted = await db
      .delete(notifications)
      .where(eq(notifications.id, id))
      .returning({ id: notifications.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteNotification:', error);
    throw new Error('Failed to delete notification.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 2. QR Code Attendance Scan (Smart Check-In / Check-Out Toggle)
// ---------------------------------------------------------------------------

export async function processQrAttendanceScan(rawPayload: string, notes?: string) {
  try {
    const trimmed = rawPayload.trim();
    const match = trimmed.match(/(?:IRONCORE:MEMBER:)?(IC-\d+)/i);
    if (!match) {
      throw new Error('Invalid IRONCORE QR code format. Expected IRONCORE:MEMBER:IC-XXXX.');
    }
    const memberCode = match[1].toUpperCase();

    const memberRows = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        photoUrl: members.photoUrl,
        status: members.status,
        planExpiryDate: members.planExpiryDate,
        planName: membershipPlans.name,
      })
      .from(members)
      .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
      .where(eq(members.memberCode, memberCode))
      .limit(1);

    if (!memberRows[0]) {
      throw new Error(`No member found for QR code ${memberCode}.`);
    }

    const member = memberRows[0];
    const effectiveStatus = computeEffectiveStatus(member.planExpiryDate, member.status);
    const today = getTodayIso();

    const openSessions = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.memberId, member.id),
          eq(attendance.attendanceDate, today),
          isNull(attendance.checkOutTime)
        )
      )
      .limit(1);

    if (openSessions.length > 0) {
      const session = openSessions[0];
      const checkOutTime = new Date();
      const durationMinutes = Math.max(
        1,
        Math.round((checkOutTime.getTime() - new Date(session.checkInTime).getTime()) / 60000)
      );

      const updated = await db
        .update(attendance)
        .set({ checkOutTime, durationMinutes })
        .where(eq(attendance.id, session.id))
        .returning();

      return {
        action: 'check_out' as const,
        member: { ...member, status: effectiveStatus },
        record: updated[0],
        warning:
          effectiveStatus !== 'Active'
            ? `Note: ${member.fullName}'s membership status is ${effectiveStatus}.`
            : null,
      };
    }

    const inserted = await db
      .insert(attendance)
      .values({
        memberId: member.id,
        attendanceDate: today,
        checkInTime: new Date(),
        notes: notes || 'Verified via QR scan',
      })
      .returning();

    return {
      action: 'check_in' as const,
      member: { ...member, status: effectiveStatus },
      record: inserted[0],
      warning:
        effectiveStatus !== 'Active'
          ? `Alert: ${member.fullName}'s membership is ${effectiveStatus} (expired ${member.planExpiryDate}).`
          : null,
    };
  } catch (error) {
    console.error('Database query failed in processQrAttendanceScan:', error);
    if (error instanceof Error && (error.message.includes('QR') || error.message.includes('No member'))) {
      throw error;
    }
    throw new Error('Failed to process QR attendance scan.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 3. Fitness Progress Tracking (Weight, BMI & Body Measurements)
// ---------------------------------------------------------------------------

export async function listFitnessProgress(memberId?: number) {
  try {
    const rows = await db
      .select({
        id: fitnessProgress.id,
        memberId: fitnessProgress.memberId,
        recordedDate: fitnessProgress.recordedDate,
        weightKg: fitnessProgress.weightKg,
        heightCm: fitnessProgress.heightCm,
        bmi: fitnessProgress.bmi,
        bodyFatPct: fitnessProgress.bodyFatPct,
        chestCm: fitnessProgress.chestCm,
        waistCm: fitnessProgress.waistCm,
        armsCm: fitnessProgress.armsCm,
        thighsCm: fitnessProgress.thighsCm,
        notes: fitnessProgress.notes,
        createdAt: fitnessProgress.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
      })
      .from(fitnessProgress)
      .innerJoin(members, eq(fitnessProgress.memberId, members.id))
      .where(memberId ? eq(fitnessProgress.memberId, memberId) : undefined)
      .orderBy(desc(fitnessProgress.recordedDate), desc(fitnessProgress.createdAt));

    return rows.map((r) => ({
      ...r,
      weightKg: Number(r.weightKg),
      heightCm: Number(r.heightCm),
      bmi: Number(r.bmi),
      bodyFatPct: r.bodyFatPct !== null ? Number(r.bodyFatPct) : null,
      chestCm: r.chestCm !== null ? Number(r.chestCm) : null,
      waistCm: r.waistCm !== null ? Number(r.waistCm) : null,
      armsCm: r.armsCm !== null ? Number(r.armsCm) : null,
      thighsCm: r.thighsCm !== null ? Number(r.thighsCm) : null,
    }));
  } catch (error) {
    console.error('Database query failed in listFitnessProgress:', error);
    throw new Error('Failed to load fitness progress logs.', { cause: error });
  }
}

export async function createFitnessProgress(input: {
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
}) {
  try {
    const heightM = input.heightCm / 100;
    const bmiVal = Number((input.weightKg / (heightM * heightM)).toFixed(2));

    const inserted = await db
      .insert(fitnessProgress)
      .values({
        memberId: input.memberId,
        recordedDate: input.recordedDate,
        weightKg: input.weightKg.toFixed(2),
        heightCm: input.heightCm.toFixed(2),
        bmi: bmiVal.toFixed(2),
        bodyFatPct: input.bodyFatPct != null ? input.bodyFatPct.toFixed(2) : null,
        chestCm: input.chestCm != null ? input.chestCm.toFixed(2) : null,
        waistCm: input.waistCm != null ? input.waistCm.toFixed(2) : null,
        armsCm: input.armsCm != null ? input.armsCm.toFixed(2) : null,
        thighsCm: input.thighsCm != null ? input.thighsCm.toFixed(2) : null,
        notes: input.notes || null,
      })
      .returning();

    const row = inserted[0];
    return {
      ...row,
      weightKg: Number(row.weightKg),
      heightCm: Number(row.heightCm),
      bmi: Number(row.bmi),
      bodyFatPct: row.bodyFatPct !== null ? Number(row.bodyFatPct) : null,
      chestCm: row.chestCm !== null ? Number(row.chestCm) : null,
      waistCm: row.waistCm !== null ? Number(row.waistCm) : null,
      armsCm: row.armsCm !== null ? Number(row.armsCm) : null,
      thighsCm: row.thighsCm !== null ? Number(row.thighsCm) : null,
    };
  } catch (error) {
    console.error('Database query failed in createFitnessProgress:', error);
    throw new Error('Failed to log fitness progress.', { cause: error });
  }
}

export async function deleteFitnessProgress(id: number) {
  try {
    const deleted = await db
      .delete(fitnessProgress)
      .where(eq(fitnessProgress.id, id))
      .returning({ id: fitnessProgress.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteFitnessProgress:', error);
    throw new Error('Failed to delete progress log.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 4. Trainer Management & Member Assignment
// ---------------------------------------------------------------------------

export async function listTrainers(search?: string) {
  try {
    const conditions = [];
    if (search && search.trim().length > 0) {
      const pattern = `%${search.trim()}%`;
      conditions.push(
        or(
          ilike(trainers.fullName, pattern),
          ilike(trainers.specialty, pattern),
          ilike(trainers.trainerCode, pattern),
          ilike(trainers.email, pattern)
        )
      );
    }

    const [trainerRows, memberRows, ratingRows] = await Promise.all([
      db
        .select()
        .from(trainers)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(trainers.fullName),
      db
        .select({
          id: members.id,
          fullName: members.fullName,
          memberCode: members.memberCode,
          status: members.status,
          trainerId: members.trainerId,
        })
        .from(members),
      db
        .select({
          trainerId: feedbackRatings.trainerId,
          rating: feedbackRatings.rating,
        })
        .from(feedbackRatings),
    ]);

    return trainerRows.map((t) => {
      const assigned = memberRows.filter((m) => m.trainerId === t.id);
      const tRatings = ratingRows.filter((r) => r.trainerId === t.id);
      const avgRating =
        tRatings.length > 0
          ? Number((tRatings.reduce((s, r) => s + r.rating, 0) / tRatings.length).toFixed(1))
          : 0;
      return {
        ...t,
        hourlyRate: Number(t.hourlyRate),
        assignedMembersCount: assigned.length,
        assignedMembers: assigned,
        averageRating: avgRating,
        reviewCount: tRatings.length,
      };
    });
  } catch (error) {
    console.error('Database query failed in listTrainers:', error);
    throw new Error('Failed to load trainers.', { cause: error });
  }
}

export async function createTrainer(input: {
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
}) {
  try {
    const countRes = await db
      .select({ maxId: sql<number>`COALESCE(MAX(${trainers.id}), 0)` })
      .from(trainers);
    const nextNum = 101 + Number(countRes[0]?.maxId ?? 0);
    const trainerCode = `TR-${nextNum}`;

    const inserted = await db
      .insert(trainers)
      .values({
        trainerCode,
        fullName: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        specialty: input.specialty,
        certification: input.certification,
        experienceYears: input.experienceYears,
        bio: input.bio || null,
        photoUrl: input.photoUrl || null,
        hourlyRate: input.hourlyRate.toFixed(2),
        status: input.status || 'Active',
      })
      .returning();

    return { ...inserted[0], hourlyRate: Number(inserted[0].hourlyRate) };
  } catch (error: unknown) {
    console.error('Database query failed in createTrainer:', error);
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('A trainer with that email address already exists.', { cause: error });
    }
    throw new Error('Failed to create trainer profile.', { cause: error });
  }
}

export async function updateTrainer(
  id: number,
  input: Partial<{
    fullName: string;
    email: string;
    phone: string;
    specialty: string;
    certification: string;
    experienceYears: number;
    bio: string | null;
    photoUrl: string | null;
    hourlyRate: number;
    status: string;
  }>
) {
  try {
    const updated = await db
      .update(trainers)
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.specialty !== undefined ? { specialty: input.specialty } : {}),
        ...(input.certification !== undefined ? { certification: input.certification } : {}),
        ...(input.experienceYears !== undefined ? { experienceYears: input.experienceYears } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
        ...(input.hourlyRate !== undefined ? { hourlyRate: input.hourlyRate.toFixed(2) } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(trainers.id, id))
      .returning();

    if (!updated[0]) return null;
    return { ...updated[0], hourlyRate: Number(updated[0].hourlyRate) };
  } catch (error) {
    console.error('Database query failed in updateTrainer:', error);
    throw new Error('Failed to update trainer profile.', { cause: error });
  }
}

export async function deleteTrainer(id: number) {
  try {
    const deleted = await db
      .delete(trainers)
      .where(eq(trainers.id, id))
      .returning({ id: trainers.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteTrainer:', error);
    throw new Error('Failed to delete trainer.', { cause: error });
  }
}

export async function assignTrainerToMember(memberId: number, trainerId: number | null) {
  try {
    const updated = await db
      .update(members)
      .set({ trainerId, updatedAt: new Date() })
      .where(eq(members.id, memberId))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Database query failed in assignTrainerToMember:', error);
    throw new Error('Failed to assign trainer to member.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 5. Workout Planner
// ---------------------------------------------------------------------------

export async function listWorkoutPlans(filters?: {
  memberId?: number;
  trainerId?: number;
  dayOfWeek?: string;
}) {
  try {
    const conditions = [];
    if (filters?.memberId) conditions.push(eq(workoutPlans.memberId, filters.memberId));
    if (filters?.trainerId) conditions.push(eq(workoutPlans.trainerId, filters.trainerId));
    if (filters?.dayOfWeek && filters.dayOfWeek !== 'All') {
      conditions.push(eq(workoutPlans.dayOfWeek, filters.dayOfWeek));
    }

    const rows = await db
      .select({
        id: workoutPlans.id,
        memberId: workoutPlans.memberId,
        trainerId: workoutPlans.trainerId,
        title: workoutPlans.title,
        goal: workoutPlans.goal,
        difficulty: workoutPlans.difficulty,
        dayOfWeek: workoutPlans.dayOfWeek,
        exercisesJson: workoutPlans.exercisesJson,
        durationMinutes: workoutPlans.durationMinutes,
        notes: workoutPlans.notes,
        isActive: workoutPlans.isActive,
        createdAt: workoutPlans.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
        trainerName: trainers.fullName,
      })
      .from(workoutPlans)
      .innerJoin(members, eq(workoutPlans.memberId, members.id))
      .leftJoin(trainers, eq(workoutPlans.trainerId, trainers.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(workoutPlans.createdAt));

    return rows.map((r) => {
      let exercises = [];
      try {
        exercises = JSON.parse(r.exercisesJson);
      } catch {
        exercises = [];
      }
      return { ...r, exercises };
    });
  } catch (error) {
    console.error('Database query failed in listWorkoutPlans:', error);
    throw new Error('Failed to load workout plans.', { cause: error });
  }
}

export async function createWorkoutPlan(input: {
  memberId: number;
  trainerId?: number | null;
  title: string;
  goal: string;
  difficulty: string;
  dayOfWeek: string;
  exercises: Array<{ name: string; sets: string; reps: string; rest: string; notes?: string }>;
  durationMinutes: number;
  notes?: string | null;
}) {
  try {
    const inserted = await db
      .insert(workoutPlans)
      .values({
        memberId: input.memberId,
        trainerId: input.trainerId ?? null,
        title: input.title,
        goal: input.goal,
        difficulty: input.difficulty,
        dayOfWeek: input.dayOfWeek,
        exercisesJson: JSON.stringify(input.exercises),
        durationMinutes: input.durationMinutes,
        notes: input.notes || null,
        isActive: true,
      })
      .returning();

    return { ...inserted[0], exercises: input.exercises };
  } catch (error) {
    console.error('Database query failed in createWorkoutPlan:', error);
    throw new Error('Failed to create workout plan.', { cause: error });
  }
}

export async function deleteWorkoutPlan(id: number) {
  try {
    const deleted = await db
      .delete(workoutPlans)
      .where(eq(workoutPlans.id, id))
      .returning({ id: workoutPlans.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteWorkoutPlan:', error);
    throw new Error('Failed to delete workout plan.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 6. Diet Planner
// ---------------------------------------------------------------------------

export async function listDietPlans(filters?: { memberId?: number; trainerId?: number }) {
  try {
    const conditions = [];
    if (filters?.memberId) conditions.push(eq(dietPlans.memberId, filters.memberId));
    if (filters?.trainerId) conditions.push(eq(dietPlans.trainerId, filters.trainerId));

    const rows = await db
      .select({
        id: dietPlans.id,
        memberId: dietPlans.memberId,
        trainerId: dietPlans.trainerId,
        title: dietPlans.title,
        goal: dietPlans.goal,
        dailyCalories: dietPlans.dailyCalories,
        proteinGrams: dietPlans.proteinGrams,
        carbsGrams: dietPlans.carbsGrams,
        fatGrams: dietPlans.fatGrams,
        hydrationLiters: dietPlans.hydrationLiters,
        mealsJson: dietPlans.mealsJson,
        notes: dietPlans.notes,
        isActive: dietPlans.isActive,
        createdAt: dietPlans.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
        trainerName: trainers.fullName,
      })
      .from(dietPlans)
      .innerJoin(members, eq(dietPlans.memberId, members.id))
      .leftJoin(trainers, eq(dietPlans.trainerId, trainers.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(dietPlans.createdAt));

    return rows.map((r) => {
      let meals = [];
      try {
        meals = JSON.parse(r.mealsJson);
      } catch {
        meals = [];
      }
      return { ...r, hydrationLiters: Number(r.hydrationLiters), meals };
    });
  } catch (error) {
    console.error('Database query failed in listDietPlans:', error);
    throw new Error('Failed to load diet plans.', { cause: error });
  }
}

export async function createDietPlan(input: {
  memberId: number;
  trainerId?: number | null;
  title: string;
  goal: string;
  dailyCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  hydrationLiters: number;
  meals: Array<{ time: string; meal: string; items: string; calories: number; protein: number }>;
  notes?: string | null;
}) {
  try {
    const inserted = await db
      .insert(dietPlans)
      .values({
        memberId: input.memberId,
        trainerId: input.trainerId ?? null,
        title: input.title,
        goal: input.goal,
        dailyCalories: input.dailyCalories,
        proteinGrams: input.proteinGrams,
        carbsGrams: input.carbsGrams,
        fatGrams: input.fatGrams,
        hydrationLiters: input.hydrationLiters.toFixed(1),
        mealsJson: JSON.stringify(input.meals),
        notes: input.notes || null,
        isActive: true,
      })
      .returning();

    return {
      ...inserted[0],
      hydrationLiters: Number(inserted[0].hydrationLiters),
      meals: input.meals,
    };
  } catch (error) {
    console.error('Database query failed in createDietPlan:', error);
    throw new Error('Failed to create diet plan.', { cause: error });
  }
}

export async function deleteDietPlan(id: number) {
  try {
    const deleted = await db
      .delete(dietPlans)
      .where(eq(dietPlans.id, id))
      .returning({ id: dietPlans.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteDietPlan:', error);
    throw new Error('Failed to delete diet plan.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 7. Member Feedback & Trainer Ratings
// ---------------------------------------------------------------------------

export async function listFeedback(filters?: {
  trainerId?: number;
  category?: string;
  memberId?: number;
}) {
  try {
    const conditions = [];
    if (filters?.trainerId) conditions.push(eq(feedbackRatings.trainerId, filters.trainerId));
    if (filters?.memberId) conditions.push(eq(feedbackRatings.memberId, filters.memberId));
    if (filters?.category && filters.category !== 'All') {
      conditions.push(eq(feedbackRatings.category, filters.category));
    }

    return await db
      .select({
        id: feedbackRatings.id,
        memberId: feedbackRatings.memberId,
        trainerId: feedbackRatings.trainerId,
        rating: feedbackRatings.rating,
        category: feedbackRatings.category,
        comment: feedbackRatings.comment,
        createdAt: feedbackRatings.createdAt,
        memberName: members.fullName,
        memberCode: members.memberCode,
        memberPhoto: members.photoUrl,
        trainerName: trainers.fullName,
        trainerSpecialty: trainers.specialty,
      })
      .from(feedbackRatings)
      .innerJoin(members, eq(feedbackRatings.memberId, members.id))
      .leftJoin(trainers, eq(feedbackRatings.trainerId, trainers.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(feedbackRatings.createdAt));
  } catch (error) {
    console.error('Database query failed in listFeedback:', error);
    throw new Error('Failed to load feedback and ratings.', { cause: error });
  }
}

export async function createFeedback(input: {
  memberId: number;
  trainerId?: number | null;
  rating: number;
  category: string;
  comment: string;
}) {
  try {
    const inserted = await db
      .insert(feedbackRatings)
      .values({
        memberId: input.memberId,
        trainerId: input.trainerId ?? null,
        rating: input.rating,
        category: input.category,
        comment: input.comment,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database query failed in createFeedback:', error);
    throw new Error('Failed to submit feedback.', { cause: error });
  }
}

export async function deleteFeedback(id: number) {
  try {
    const deleted = await db
      .delete(feedbackRatings)
      .where(eq(feedbackRatings.id, id))
      .returning({ id: feedbackRatings.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteFeedback:', error);
    throw new Error('Failed to delete feedback.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// 8. Role-Based Dashboards (Trainer & Member) + Account Management
// ---------------------------------------------------------------------------

export async function getTrainerPortalData(trainerId?: number) {
  try {
    const allTrainers = await listTrainers();
    const activeTrainer = trainerId
      ? allTrainers.find((t) => t.id === trainerId) ?? allTrainers[0]
      : allTrainers[0];

    if (!activeTrainer) {
      return { trainer: null, athletes: [], workouts: [], dietPlans: [], reviews: [], allTrainers };
    }

    const [athletes, workouts, diets, reviews] = await Promise.all([
      db
        .select({
          id: members.id,
          memberCode: members.memberCode,
          fullName: members.fullName,
          email: members.email,
          phone: members.phone,
          photoUrl: members.photoUrl,
          status: members.status,
          planExpiryDate: members.planExpiryDate,
          planName: membershipPlans.name,
        })
        .from(members)
        .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
        .where(eq(members.trainerId, activeTrainer.id)),
      listWorkoutPlans({ trainerId: activeTrainer.id }),
      listDietPlans({ trainerId: activeTrainer.id }),
      listFeedback({ trainerId: activeTrainer.id }),
    ]);

    return {
      trainer: activeTrainer,
      athletes: athletes.map((a) => ({
        ...a,
        status: computeEffectiveStatus(a.planExpiryDate, a.status),
      })),
      workouts,
      dietPlans: diets,
      reviews,
      allTrainers,
    };
  } catch (error) {
    console.error('Database query failed in getTrainerPortalData:', error);
    throw new Error('Failed to load trainer dashboard.', { cause: error });
  }
}

export async function getMemberPortalData(memberId?: number) {
  try {
    const allMembers = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        email: members.email,
        phone: members.phone,
        gender: members.gender,
        age: members.age,
        photoUrl: members.photoUrl,
        joiningDate: members.joiningDate,
        planStartDate: members.planStartDate,
        planExpiryDate: members.planExpiryDate,
        status: members.status,
        trainerId: members.trainerId,
        planName: membershipPlans.name,
        planPrice: membershipPlans.price,
      })
      .from(members)
      .leftJoin(membershipPlans, eq(members.planId, membershipPlans.id))
      .orderBy(members.id);

    const activeMember = memberId
      ? allMembers.find((m) => m.id === memberId) ?? allMembers[0]
      : allMembers[0];

    if (!activeMember) {
      return {
        member: null,
        trainer: null,
        workouts: [],
        dietPlans: [],
        progress: [],
        payments: [],
        attendance: [],
        notifications: [],
        allMembers: [],
      };
    }

    const [trainerRows, workouts, diets, progress, memberPayments, memberAttendance, memberAlerts] =
      await Promise.all([
        activeMember.trainerId
          ? db.select().from(trainers).where(eq(trainers.id, activeMember.trainerId)).limit(1)
          : Promise.resolve([]),
        listWorkoutPlans({ memberId: activeMember.id }),
        listDietPlans({ memberId: activeMember.id }),
        listFitnessProgress(activeMember.id),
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
          .where(eq(payments.memberId, activeMember.id))
          .orderBy(desc(payments.paymentDate)),
        db
          .select()
          .from(attendance)
          .where(eq(attendance.memberId, activeMember.id))
          .orderBy(desc(attendance.checkInTime))
          .limit(10),
        listNotifications({ memberId: activeMember.id }),
      ]);

    return {
      member: {
        ...activeMember,
        planPrice: activeMember.planPrice ? Number(activeMember.planPrice) : 0,
        status: computeEffectiveStatus(activeMember.planExpiryDate, activeMember.status),
      },
      trainer: trainerRows[0]
        ? { ...trainerRows[0], hourlyRate: Number(trainerRows[0].hourlyRate) }
        : null,
      workouts,
      dietPlans: diets,
      progress,
      payments: memberPayments.map((p) => ({ ...p, amount: Number(p.amount) })),
      attendance: memberAttendance,
      notifications: memberAlerts,
      allMembers: allMembers.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        memberCode: m.memberCode,
      })),
    };
  } catch (error) {
    console.error('Database query failed in getMemberPortalData:', error);
    throw new Error('Failed to load member dashboard.', { cause: error });
  }
}

export async function listUserAccounts() {
  try {
    return await db
      .select({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        role: users.role,
        linkedTrainerId: users.linkedTrainerId,
        linkedMemberId: users.linkedMemberId,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
  } catch (error) {
    console.error('Database query failed in listUserAccounts:', error);
    throw new Error('Failed to load user accounts.', { cause: error });
  }
}

export async function createRoleUserAccount(input: {
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'trainer' | 'member';
  linkedTrainerId?: number | null;
  linkedMemberId?: number | null;
}) {
  try {
    const normalizedEmail = input.email.toLowerCase();
    const inserted = await db
      .insert(users)
      .values({
        uid: `local:${normalizedEmail}`,
        name: input.name,
        email: normalizedEmail,
        passwordHash: input.passwordHash,
        role: input.role,
        linkedTrainerId: input.linkedTrainerId ?? null,
        linkedMemberId: input.linkedMemberId ?? null,
      })
      .returning({
        id: users.id,
        uid: users.uid,
        name: users.name,
        email: users.email,
        role: users.role,
        linkedTrainerId: users.linkedTrainerId,
        linkedMemberId: users.linkedMemberId,
        createdAt: users.createdAt,
      });
    return inserted[0];
  } catch (error: unknown) {
    console.error('Database query failed in createRoleUserAccount:', error);
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      throw new Error('A login account with that email already exists.', { cause: error });
    }
    throw new Error('Failed to create user account.', { cause: error });
  }
}

export async function deleteUserAccount(id: number, requesterUid: string) {
  try {
    const target = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target[0]) return false;
    if (target[0].uid === requesterUid) {
      throw new Error('You cannot delete your own active account.');
    }
    await db.delete(users).where(eq(users.id, id));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteUserAccount:', error);
    if (error instanceof Error && error.message.includes('cannot delete')) throw error;
    throw new Error('Failed to delete user account.', { cause: error });
  }
}
