import { Router, type Response } from 'express';
import { z } from 'zod';
import { recordActivityLog } from '../db/activityQueries.ts';
import {
  assignTrainerToMember,
  createDietPlan,
  createFeedback,
  createFitnessProgress,
  createManualReminder,
  createRoleUserAccount,
  createTrainer,
  createWorkoutPlan,
  deleteDietPlan,
  deleteFeedback,
  deleteFitnessProgress,
  deleteNotification,
  deleteTrainer,
  deleteUserAccount,
  deleteWorkoutPlan,
  getMemberPortalData,
  getTrainerPortalData,
  listDietPlans,
  listFeedback,
  listFitnessProgress,
  listNotifications,
  listTrainers,
  listUserAccounts,
  listWorkoutPlans,
  markAllNotificationsRead,
  processQrAttendanceScan,
  syncExpiryNotifications,
  updateNotificationStatus,
  updateTrainer,
} from '../db/extendedQueries.ts';
import { getMemberDetail } from '../db/queries.ts';
import { hashPassword } from '../lib/crypto.ts';
import { chatWithFitnessCoach, generateAiWorkoutPlan } from '../lib/gemini.ts';
import { type AuthRequest, requireRole } from '../middleware/auth.ts';

export const extendedRouter = Router();

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const safePhotoUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('/src/assets/') ||
      val.startsWith('https://') ||
      val.startsWith('http://'),
    { message: 'Photo URL must be an https:// URL or local asset path.' }
  )
  .optional()
  .nullable();

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function sendValidationError(res: Response, parsedError: z.ZodError) {
  const first = parsedError.issues[0];
  res.status(400).json({ error: first?.message || 'Invalid request input.' });
}

// ---------------------------------------------------------------------------
// 1. Membership Expiry Notifications & Automatic Reminders
// ---------------------------------------------------------------------------

extendedRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const memberId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : typeof req.query.memberId === 'string'
          ? parseId(req.query.memberId) ?? undefined
          : undefined;
    const rows = await listNotifications({ status, memberId });
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load notifications.' });
  }
});

extendedRouter.post('/notifications/sync', requireRole('admin', 'trainer'), async (_req: AuthRequest, res) => {
  try {
    const result = await syncExpiryNotifications();
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Sync failed.' });
  }
});

extendedRouter.post('/notifications/remind', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive(),
      title: z.string().trim().min(3).max(160),
      message: z.string().trim().min(5).max(500),
      channel: z.enum(['In-App & Email', 'SMS & In-App', 'Email']).default('In-App & Email'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createManualReminder(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'REMIND',
      entityType: 'Notification',
      entityId: created.id,
      entityLabel: parsed.data.title,
      summary: `Sent manual ${parsed.data.channel} reminder to member #${parsed.data.memberId}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to send reminder.' });
  }
});

extendedRouter.patch('/notifications/read-all', async (_req: AuthRequest, res) => {
  try {
    await markAllNotificationsRead();
    res.json({ ok: true });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Update failed.' });
  }
});

extendedRouter.patch('/notifications/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['Unread', 'Read', 'Sent']) }).safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await updateNotificationStatus(id, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    if (parsed.data.status === 'Sent') {
      await recordActivityLog({
        actor: req.user,
        action: 'REMIND',
        entityType: 'Notification',
        entityId: updated.id,
        entityLabel: updated.title,
        summary: `Dispatched reminder to member #${updated.memberId}`,
      });
    }
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update notification.' });
  }
});

extendedRouter.delete('/notifications/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const ok = await deleteNotification(id);
    if (!ok) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete notification.' });
  }
});

// ---------------------------------------------------------------------------
// 2. QR Attendance Scanning
// ---------------------------------------------------------------------------

extendedRouter.post('/attendance/qr-scan', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        qrPayload: z.string().trim().min(4, 'QR code payload is required.').max(120),
        notes: z.string().trim().max(250).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await processQrAttendanceScan(parsed.data.qrPayload, parsed.data.notes);
    await recordActivityLog({
      actor: req.user,
      action: result.action === 'check_in' ? 'CHECK_IN' : 'CHECK_OUT',
      entityType: 'Attendance',
      entityId: result.record.id,
      entityLabel: `${result.member.fullName} (${result.member.memberCode})`,
      summary:
        result.action === 'check_in'
          ? 'QR Pass scan check-in'
          : `QR Pass scan check-out (${result.record.durationMinutes ?? 1} min)`,
    });
    res.json(result);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'QR scan failed.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Fitness Progress Tracking (Weight, BMI & Body Measurements)
// ---------------------------------------------------------------------------

extendedRouter.get('/progress', async (req: AuthRequest, res) => {
  try {
    const memberId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : typeof req.query.memberId === 'string'
          ? parseId(req.query.memberId) ?? undefined
          : undefined;
    const rows = await listFitnessProgress(memberId);
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load progress logs.' });
  }
});

extendedRouter.post('/progress', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive(),
      recordedDate: isoDateSchema,
      weightKg: z.coerce.number().min(25, 'Weight must be at least 25 kg.').max(350),
      heightCm: z.coerce.number().min(100, 'Height must be at least 100 cm.').max(250),
      bodyFatPct: z.coerce.number().min(3).max(65).optional().nullable(),
      chestCm: z.coerce.number().min(40).max(200).optional().nullable(),
      waistCm: z.coerce.number().min(40).max(200).optional().nullable(),
      armsCm: z.coerce.number().min(15).max(80).optional().nullable(),
      thighsCm: z.coerce.number().min(25).max(120).optional().nullable(),
      notes: z.string().trim().max(400).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    // Enforce member can only log their own progress
    if (req.user?.role === 'member' && req.user.linkedMemberId && parsed.data.memberId !== req.user.linkedMemberId) {
      res.status(403).json({ error: 'Members can only log their own fitness measurements.' });
      return;
    }

    const created = await createFitnessProgress(parsed.data);
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to save progress.' });
  }
});

extendedRouter.delete('/progress/:id', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid progress log ID.' });
      return;
    }
    const ok = await deleteFitnessProgress(id);
    if (!ok) {
      res.status(404).json({ error: 'Progress log not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete log.' });
  }
});

// ---------------------------------------------------------------------------
// 4. Trainer Management & Member Assignment
// ---------------------------------------------------------------------------

extendedRouter.get('/trainers', async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rows = await listTrainers(search);
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load trainers.' });
  }
});

extendedRouter.post('/trainers', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(150),
      phone: z.string().trim().min(6).max(40),
      specialty: z.string().trim().min(2).max(120),
      certification: z.string().trim().min(2).max(140),
      experienceYears: z.coerce.number().int().min(0).max(50),
      bio: z.string().trim().max(500).optional().nullable(),
      photoUrl: safePhotoUrlSchema,
      hourlyRate: z.coerce.number().min(10).max(50000),
      status: z.enum(['Active', 'On Leave', 'Inactive']).optional().default('Active'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createTrainer(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Trainer',
      entityId: created.id,
      entityLabel: `${created.fullName} (${created.trainerCode})`,
      summary: `Added coach specializing in ${created.specialty}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to create trainer.';
    res.status(msg.includes('already exists') ? 409 : 400).json({ error: msg });
  }
});

extendedRouter.put('/trainers/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid trainer ID.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().max(150).optional(),
      phone: z.string().trim().min(6).max(40).optional(),
      specialty: z.string().trim().min(2).max(120).optional(),
      certification: z.string().trim().min(2).max(140).optional(),
      experienceYears: z.coerce.number().int().min(0).max(50).optional(),
      bio: z.string().trim().max(500).optional().nullable(),
      photoUrl: safePhotoUrlSchema,
      hourlyRate: z.coerce.number().min(10).max(50000).optional(),
      status: z.enum(['Active', 'On Leave', 'Inactive']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await updateTrainer(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Trainer not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'UPDATE',
      entityType: 'Trainer',
      entityId: updated.id,
      entityLabel: `${updated.fullName} (${updated.trainerCode})`,
      summary: `Updated trainer profile (Status: ${updated.status})`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update trainer.' });
  }
});

extendedRouter.delete('/trainers/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid trainer ID.' });
      return;
    }
    const ok = await deleteTrainer(id);
    if (!ok) {
      res.status(404).json({ error: 'Trainer not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Trainer',
      entityId: id,
      entityLabel: `Trainer #${id}`,
      summary: 'Removed trainer from coaching roster',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete trainer.' });
  }
});

extendedRouter.patch('/members/:id/trainer', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const memberId = parseId(req.params.id);
    if (!memberId) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const parsed = z
      .object({
        trainerId: z.coerce.number().int().positive().nullable(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await assignTrainerToMember(memberId, parsed.data.trainerId);
    if (!updated) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'ASSIGN',
      entityType: 'Member',
      entityId: memberId,
      entityLabel: `${updated.fullName} (${updated.memberCode})`,
      summary: parsed.data.trainerId
        ? `Assigned trainer #${parsed.data.trainerId} to member`
        : 'Unassigned personal trainer from member',
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Assignment failed.' });
  }
});

// ---------------------------------------------------------------------------
// 5. Workout Planner
// ---------------------------------------------------------------------------

extendedRouter.get('/workouts', async (req: AuthRequest, res) => {
  try {
    const memberId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : typeof req.query.memberId === 'string'
          ? parseId(req.query.memberId) ?? undefined
          : undefined;
    const trainerId =
      typeof req.query.trainerId === 'string' ? parseId(req.query.trainerId) ?? undefined : undefined;
    const dayOfWeek = typeof req.query.dayOfWeek === 'string' ? req.query.dayOfWeek : undefined;
    const rows = await listWorkoutPlans({ memberId, trainerId, dayOfWeek });
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load workouts.' });
  }
});

extendedRouter.post('/workouts', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive(),
      trainerId: z.coerce.number().int().positive().optional().nullable(),
      title: z.string().trim().min(2).max(140),
      goal: z.string().trim().min(2).max(100),
      difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
      dayOfWeek: z.enum([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ]),
      durationMinutes: z.coerce.number().int().min(10).max(240).default(60),
      notes: z.string().trim().max(500).optional().nullable(),
      exercises: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(120),
            sets: z.string().trim().min(1).max(20),
            reps: z.string().trim().min(1).max(30),
            rest: z.string().trim().min(1).max(30),
            notes: z.string().trim().max(200).optional().default(''),
          })
        )
        .min(1, 'Include at least one exercise.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    if (req.user?.role === 'member' && req.user.linkedMemberId && parsed.data.memberId !== req.user.linkedMemberId) {
      res.status(403).json({ error: 'Members can only create workouts for their own profile.' });
      return;
    }
    const created = await createWorkoutPlan(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Workout',
      entityId: created.id,
      entityLabel: created.title,
      summary: `Scheduled ${created.dayOfWeek} workout for member #${created.memberId}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create workout plan.' });
  }
});

extendedRouter.delete('/workouts/:id', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid workout ID.' });
      return;
    }
    const ok = await deleteWorkoutPlan(id);
    if (!ok) {
      res.status(404).json({ error: 'Workout plan not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Workout',
      entityId: id,
      entityLabel: `Workout #${id}`,
      summary: 'Deleted workout schedule',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete workout.' });
  }
});

// ---------------------------------------------------------------------------
// 6. Diet Planner
// ---------------------------------------------------------------------------

extendedRouter.get('/diet-plans', async (req: AuthRequest, res) => {
  try {
    const memberId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : typeof req.query.memberId === 'string'
          ? parseId(req.query.memberId) ?? undefined
          : undefined;
    const trainerId =
      typeof req.query.trainerId === 'string' ? parseId(req.query.trainerId) ?? undefined : undefined;
    const rows = await listDietPlans({ memberId, trainerId });
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load diet plans.' });
  }
});

extendedRouter.post('/diet-plans', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive(),
      trainerId: z.coerce.number().int().positive().optional().nullable(),
      title: z.string().trim().min(2).max(140),
      goal: z.string().trim().min(2).max(100),
      dailyCalories: z.coerce.number().int().min(1000).max(7000),
      proteinGrams: z.coerce.number().int().min(30).max(500),
      carbsGrams: z.coerce.number().int().min(20).max(900),
      fatGrams: z.coerce.number().int().min(15).max(300),
      hydrationLiters: z.coerce.number().min(1).max(10).default(3.0),
      notes: z.string().trim().max(500).optional().nullable(),
      meals: z
        .array(
          z.object({
            time: z.string().trim().min(1).max(20),
            meal: z.string().trim().min(1).max(60),
            items: z.string().trim().min(1).max(300),
            calories: z.coerce.number().int().min(0).max(3000),
            protein: z.coerce.number().int().min(0).max(250),
          })
        )
        .min(1, 'Include at least one meal entry.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createDietPlan(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Diet',
      entityId: created.id,
      entityLabel: created.title,
      summary: `Assigned ${created.dailyCalories} kcal meal plan to member #${created.memberId}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create diet plan.' });
  }
});

extendedRouter.delete('/diet-plans/:id', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid diet plan ID.' });
      return;
    }
    const ok = await deleteDietPlan(id);
    if (!ok) {
      res.status(404).json({ error: 'Diet plan not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Diet',
      entityId: id,
      entityLabel: `Diet Plan #${id}`,
      summary: 'Removed diet schedule',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete diet plan.' });
  }
});

// ---------------------------------------------------------------------------
// 7. AI Fitness Assistant (Server-Side Gemini API)
// ---------------------------------------------------------------------------

extendedRouter.post('/ai/workout-assistant', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive().optional().nullable(),
      goal: z.string().trim().min(2).max(120),
      experienceLevel: z.enum(['Beginner', 'Intermediate', 'Advanced']),
      daysPerWeek: z.coerce.number().int().min(2).max(6),
      sessionDurationMinutes: z.coerce.number().int().min(20).max(120),
      equipment: z.string().trim().min(2).max(160),
      focusAreas: z.string().trim().max(200).optional(),
      injuriesOrConstraints: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    let memberContext = null;
    if (parsed.data.memberId) {
      const [detail, progressLogs] = await Promise.all([
        getMemberDetail(parsed.data.memberId),
        listFitnessProgress(parsed.data.memberId),
      ]);
      if (detail) {
        const latest = progressLogs[0];
        memberContext = {
          fullName: detail.fullName,
          age: detail.age,
          gender: detail.gender,
          latestWeightKg: latest?.weightKg,
          latestBmi: latest?.bmi,
          latestBodyFatPct: latest?.bodyFatPct ?? null,
        };
      }
    }

    const plan = await generateAiWorkoutPlan({
      ...parsed.data,
      memberContext,
    });
    res.json(plan);
  } catch (error: unknown) {
    res.status(502).json({
      error: error instanceof Error ? error.message : 'AI Fitness Assistant request failed.',
    });
  }
});

extendedRouter.post('/ai/chat', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive().optional().nullable(),
      messages: z
        .array(
          z.object({
            role: z.enum(['user', 'model']),
            text: z.string().trim().min(1).max(2000),
          })
        )
        .min(1)
        .max(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const effectiveMemberId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : parsed.data.memberId ?? null;

    let memberContext = null;
    if (effectiveMemberId) {
      const [detail, progressLogs] = await Promise.all([
        getMemberDetail(effectiveMemberId),
        listFitnessProgress(effectiveMemberId),
      ]);
      if (detail) {
        const latest = progressLogs[0];
        memberContext = {
          fullName: detail.fullName,
          age: detail.age,
          gender: detail.gender,
          latestWeightKg: latest?.weightKg,
          latestBmi: latest?.bmi,
          latestBodyFatPct: latest?.bodyFatPct ?? null,
        };
      }
    }

    const reply = await chatWithFitnessCoach({
      messages: parsed.data.messages,
      memberContext,
    });
    res.json({ reply });
  } catch (error: unknown) {
    res.status(502).json({
      error: error instanceof Error ? error.message : 'AI chat request failed.',
    });
  }
});

// ---------------------------------------------------------------------------
// 8. Member Feedback & Trainer Ratings
// ---------------------------------------------------------------------------

extendedRouter.get('/feedback', async (req: AuthRequest, res) => {
  try {
    const trainerId =
      typeof req.query.trainerId === 'string' ? parseId(req.query.trainerId) ?? undefined : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const rows = await listFeedback({ trainerId, category });
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load feedback.' });
  }
});

extendedRouter.post('/feedback', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      memberId: z.coerce.number().int().positive(),
      trainerId: z.coerce.number().int().positive().optional().nullable(),
      rating: z.coerce.number().int().min(1).max(5),
      category: z.enum(['Trainer', 'Facility', 'Equipment', 'Classes']),
      comment: z.string().trim().min(4, 'Please write a brief feedback comment.').max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    if (req.user?.role === 'member' && req.user.linkedMemberId && parsed.data.memberId !== req.user.linkedMemberId) {
      res.status(403).json({ error: 'Members can only submit feedback under their own profile.' });
      return;
    }
    const created = await createFeedback(parsed.data);
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to submit feedback.' });
  }
});

extendedRouter.delete('/feedback/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }
    const ok = await deleteFeedback(id);
    if (!ok) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete feedback.' });
  }
});

// ---------------------------------------------------------------------------
// 9. Role-Based Dashboards & Role Account Management
// ---------------------------------------------------------------------------

extendedRouter.get('/portals/trainer', requireRole('admin', 'trainer'), async (req: AuthRequest, res) => {
  try {
    const requestedId =
      req.user?.role === 'trainer' && req.user.linkedTrainerId
        ? req.user.linkedTrainerId
        : typeof req.query.trainerId === 'string'
          ? parseId(req.query.trainerId) ?? undefined
          : undefined;
    const data = await getTrainerPortalData(requestedId);
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load trainer portal.' });
  }
});

extendedRouter.get('/portals/member', async (req: AuthRequest, res) => {
  try {
    const requestedId =
      req.user?.role === 'member' && req.user.linkedMemberId
        ? req.user.linkedMemberId
        : typeof req.query.memberId === 'string'
          ? parseId(req.query.memberId) ?? undefined
          : undefined;
    const data = await getMemberPortalData(requestedId);
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load member portal.' });
  }
});

extendedRouter.get('/users', requireRole('admin'), async (_req: AuthRequest, res) => {
  try {
    const rows = await listUserAccounts();
    res.json(rows);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load user accounts.' });
  }
});

extendedRouter.post('/users', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
      role: z.enum(['admin', 'trainer', 'member']),
      linkedTrainerId: z.coerce.number().int().positive().optional().nullable(),
      linkedMemberId: z.coerce.number().int().positive().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const created = await createRoleUserAccount({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: parsed.data.role,
      linkedTrainerId: parsed.data.role === 'trainer' ? parsed.data.linkedTrainerId ?? null : null,
      linkedMemberId: parsed.data.role === 'member' ? parsed.data.linkedMemberId ?? null : null,
    });
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'User',
      entityId: created.id,
      entityLabel: `${created.name} (${created.role})`,
      summary: `Provisioned ${created.role} login account for ${created.email}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to create account.';
    res.status(msg.includes('already exists') ? 409 : 400).json({ error: msg });
  }
});

extendedRouter.delete('/users/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id || !req.user) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const ok = await deleteUserAccount(id, req.user.uid);
    if (!ok) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'User',
      entityId: id,
      entityLabel: `User #${id}`,
      summary: 'Revoked and deleted role-based portal account',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to delete account.' });
  }
});
