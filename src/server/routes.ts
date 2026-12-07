import { Router, type Response } from 'express';
import { z } from 'zod';
import { listActivityLogs, recordActivityLog } from '../db/activityQueries.ts';
import {
  checkInMember,
  checkOutMember,
  claimLocalAdminAccount,
  convertToSafeCsv,
  createMember,
  createPayment,
  createPlan,
  deleteAttendanceRecord,
  deleteMember,
  deletePayment,
  findUserByEmail,
  getDashboardSummary,
  getLocalAdminStatus,
  getMemberDetail,
  getReportData,
  getUserSettings,
  listAttendance,
  listMembers,
  listMembersPaginated,
  listPayments,
  listPaymentsPaginated,
  listPlans,
  renewMembership,
  updateMember,
  updatePaymentStatus,
  updatePlan,
  updateUserSettings,
} from '../db/queries.ts';
import {
  hashPassword,
  signLocalToken,
  verifyPasscodeEnv,
  verifyPassword,
} from '../lib/crypto.ts';
import { type AuthRequest, requireAuth, requireRole } from '../middleware/auth.ts';
import { extendedRouter } from './extendedRoutes.ts';

export const apiRouter = Router();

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

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const setupAdminSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Valid email address is required.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const memberCreateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(150),
  phone: z.string().trim().min(6, 'Phone number is required.').max(40),
  gender: z.enum(['Male', 'Female', 'Non-Binary', 'Other']),
  age: z.coerce.number().int().min(14, 'Minimum age is 14.').max(100, 'Maximum age is 100.'),
  photoUrl: safePhotoUrlSchema,
  emergencyContact: z.string().trim().max(150).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  joiningDate: isoDateSchema,
  planId: z.coerce.number().int().positive('Please select a membership plan.'),
  trainerId: z.coerce.number().int().positive().optional().nullable(),
  planStartDate: isoDateSchema,
  recordInitialPayment: z.boolean().optional().default(true),
  paymentMethod: z.enum(['Card', 'Cash', 'UPI', 'Bank Transfer']).optional().default('Card'),
});

const memberUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(150).optional(),
  phone: z.string().trim().min(6).max(40).optional(),
  gender: z.enum(['Male', 'Female', 'Non-Binary', 'Other']).optional(),
  age: z.coerce.number().int().min(14).max(100).optional(),
  photoUrl: safePhotoUrlSchema,
  emergencyContact: z.string().trim().max(150).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  joiningDate: isoDateSchema.optional(),
  planId: z.coerce.number().int().positive().optional(),
  trainerId: z.coerce.number().int().positive().optional().nullable(),
  planStartDate: isoDateSchema.optional(),
  status: z.enum(['Active', 'Expired', 'Suspended']).optional(),
});

const planSchema = z.object({
  name: z.string().trim().min(2).max(60),
  durationMonths: z.coerce.number().int().min(1).max(36),
  price: z.coerce.number().positive('Price must be greater than zero.').max(10000000),
  description: z.string().trim().min(4).max(300),
  features: z.string().trim().min(2).max(1000),
  isActive: z.boolean().optional(),
});

const renewSchema = z.object({
  memberId: z.coerce.number().int().positive(),
  planId: z.coerce.number().int().positive(),
  startDate: isoDateSchema,
  paymentMethod: z.enum(['Card', 'Cash', 'UPI', 'Bank Transfer']),
  notes: z.string().trim().max(300).optional(),
});

const checkInSchema = z.object({
  memberId: z.coerce.number().int().positive(),
  notes: z.string().trim().max(250).optional(),
});

const paymentCreateSchema = z.object({
  memberId: z.coerce.number().int().positive(),
  planId: z.coerce.number().int().positive().optional().nullable(),
  amount: z.coerce.number().positive('Amount must be greater than zero.').max(10000000),
  paymentMethod: z.enum(['Card', 'Cash', 'UPI', 'Bank Transfer']),
  paymentDate: isoDateSchema,
  status: z.enum(['Paid', 'Pending', 'Refunded']).default('Paid'),
  notes: z.string().trim().max(300).optional().nullable(),
});

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  gymName: z.string().trim().min(2).max(100).optional(),
  gymAddress: z.string().trim().max(200).optional(),
  gymPhone: z.string().trim().max(40).optional(),
  currency: z.enum(['USD', 'INR', 'EUR', 'GBP']).optional(),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128).optional(),
});

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function sendValidationError(res: Response, parsedError: z.ZodError) {
  const first = parsedError.issues[0];
  res.status(400).json({ error: first?.message || 'Invalid request input.' });
}

// ---------------------------------------------------------------------------
// Health & Public Auth Endpoints
// ---------------------------------------------------------------------------

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'IRONCORE API' });
});

apiRouter.get('/auth/status', async (_req, res) => {
  try {
    const status = await getLocalAdminStatus();
    res.json(status);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Status check failed.' });
  }
});

apiRouter.post('/auth/setup', async (req, res) => {
  try {
    const parsed = setupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const envConfigured = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );
    if (envConfigured) {
      res.status(403).json({
        error: 'Admin passcode is managed via environment configuration. Please sign in directly.',
      });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await claimLocalAdminAccount({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });

    if (!created) {
      res.status(409).json({
        error: 'An admin account has already been set up. Please sign in with your credentials.',
      });
      return;
    }

    const token = signLocalToken({
      uid: created.uid,
      email: created.email,
      name: created.name,
      role: created.role,
    });

    res.status(201).json({
      token,
      user: {
        uid: created.uid,
        email: created.email,
        name: created.name,
        role: created.role,
        authProvider: 'local',
      },
    });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Admin setup failed.' });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    // Check env ADMIN_PASSCODE override first if configured
    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
      if (!verifyPasscodeEnv(password)) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }

      const existing = await findUserByEmail(normalizedEmail);
      const uid = existing?.uid || `local:${normalizedEmail}`;
      const name = existing?.name || normalizedEmail.split('@')[0];

      const token = signLocalToken({
        uid,
        email: normalizedEmail,
        name,
        role: 'admin',
      });

      res.json({
        token,
        user: { uid, email: normalizedEmail, name, role: 'admin', authProvider: 'local' },
      });
      return;
    }

    const user = await findUserByEmail(normalizedEmail);
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signLocalToken({
      uid: user.uid,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    res.json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        name: user.name,
        role: user.role,
        linkedTrainerId: user.linkedTrainerId ?? null,
        linkedMemberId: user.linkedMemberId ?? null,
        authProvider: 'local',
      },
    });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Login failed.' });
  }
});

// ---------------------------------------------------------------------------
// Protected Routes (All routes below require Bearer authentication)
// ---------------------------------------------------------------------------

apiRouter.use(requireAuth);
apiRouter.use(extendedRouter);

apiRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const settings = req.user ? await getUserSettings(req.user.uid) : null;
    res.json({
      user: req.user,
      settings,
    });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile.' });
  }
});

apiRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const startDate =
      typeof req.query.startDate === 'string' && req.query.startDate ? req.query.startDate : undefined;
    const endDate =
      typeof req.query.endDate === 'string' && req.query.endDate ? req.query.endDate : undefined;
    const summary = await getDashboardSummary({ startDate, endDate });
    res.json(summary);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load dashboard.' });
  }
});

// Activity Log (Admin Audit Trail)
apiRouter.get('/activity-logs', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const page = typeof req.query.page === 'string' ? parseId(req.query.page) ?? 1 : 1;
    const pageSize = typeof req.query.pageSize === 'string' ? parseId(req.query.pageSize) ?? 15 : 15;
    const data = await listActivityLogs({ search, entityType, action, page, pageSize });
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load activity log.' });
  }
});

// Members
apiRouter.get('/members', async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const planId = typeof req.query.planId === 'string' ? parseId(req.query.planId) ?? undefined : undefined;
    if (req.query.page !== undefined || req.query.pageSize !== undefined) {
      const page = typeof req.query.page === 'string' ? parseId(req.query.page) ?? 1 : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? parseId(req.query.pageSize) ?? 10 : 10;
      const paginated = await listMembersPaginated({ search, status, planId, page, pageSize });
      res.json(paginated);
      return;
    }
    const data = await listMembers({ search, status, planId });
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load members.' });
  }
});

apiRouter.get('/members/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const detail = await getMemberDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    res.json(detail);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch member.' });
  }
});

apiRouter.post('/members', async (req: AuthRequest, res) => {
  try {
    const parsed = memberCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createMember(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Member',
      entityId: created.id,
      entityLabel: `${created.fullName} (${created.memberCode})`,
      summary: `Enrolled member on ${created.planName} plan`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to create member.';
    res.status(msg.includes('already exists') ? 409 : 400).json({ error: msg });
  }
});

apiRouter.put('/members/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const parsed = memberUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await updateMember(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'UPDATE',
      entityType: 'Member',
      entityId: updated.id,
      entityLabel: `${updated.fullName} (${updated.memberCode})`,
      summary: `Updated member profile (Status: ${updated.status})`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update member.' });
  }
});

apiRouter.delete('/members/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const existing = await getMemberDetail(id);
    const deleted = await deleteMember(id);
    if (!deleted) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Member',
      entityId: id,
      entityLabel: existing ? `${existing.fullName} (${existing.memberCode})` : `Member #${id}`,
      summary: 'Permanently removed member profile and associated history',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete member.' });
  }
});

// Membership Plans & Renewals
apiRouter.get('/plans', async (_req: AuthRequest, res) => {
  try {
    const data = await listPlans();
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load plans.' });
  }
});

apiRouter.post('/plans', async (req: AuthRequest, res) => {
  try {
    const parsed = planSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createPlan(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Plan',
      entityId: created.id,
      entityLabel: created.name,
      summary: `Created ${created.durationMonths}-month plan at ₹${created.price.toLocaleString('en-IN')}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create plan.' });
  }
});

apiRouter.put('/plans/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid plan ID.' });
      return;
    }
    const parsed = planSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await updatePlan(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'UPDATE',
      entityType: 'Plan',
      entityId: updated.id,
      entityLabel: updated.name,
      summary: `Updated plan pricing/terms (₹${updated.price.toLocaleString('en-IN')})`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update plan.' });
  }
});

apiRouter.post('/memberships/renew', async (req: AuthRequest, res) => {
  try {
    const parsed = renewSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const result = await renewMembership(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'RENEW',
      entityType: 'Member',
      entityId: result.member.id,
      entityLabel: `${result.member.fullName} (${result.member.memberCode})`,
      summary: `Renewed membership through ${result.member.planExpiryDate} (Invoice ${result.payment.invoiceNumber})`,
    });
    res.json(result);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Renewal failed.' });
  }
});

// Attendance
apiRouter.get('/attendance', async (req: AuthRequest, res) => {
  try {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const onlyCheckedIn = req.query.onlyCheckedIn === 'true';
    const data = await listAttendance({ date, search, onlyCheckedIn });
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load attendance.' });
  }
});

apiRouter.post('/attendance/check-in', async (req: AuthRequest, res) => {
  try {
    const parsed = checkInSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const record = await checkInMember(parsed.data.memberId, parsed.data.notes);
    await recordActivityLog({
      actor: req.user,
      action: 'CHECK_IN',
      entityType: 'Attendance',
      entityId: record.id,
      entityLabel: `Member #${record.memberId}`,
      summary: 'Checked member in at front desk',
    });
    res.status(201).json(record);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Check-in failed.';
    res.status(msg.includes('already checked in') ? 409 : 400).json({ error: msg });
  }
});

apiRouter.patch('/attendance/:id/check-out', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid attendance ID.' });
      return;
    }
    const updated = await checkOutMember(id);
    if (!updated) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'CHECK_OUT',
      entityType: 'Attendance',
      entityId: updated.id,
      entityLabel: `Member #${updated.memberId}`,
      summary: `Checked member out (${updated.durationMinutes ?? 1} min session)`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Check-out failed.' });
  }
});

apiRouter.delete('/attendance/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid attendance ID.' });
      return;
    }
    const deleted = await deleteAttendanceRecord(id);
    if (!deleted) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Attendance',
      entityId: id,
      entityLabel: `Attendance #${id}`,
      summary: 'Deleted attendance log entry',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete attendance.' });
  }
});

// Payments
apiRouter.get('/payments', async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const method = typeof req.query.method === 'string' ? req.query.method : undefined;
    if (req.query.page !== undefined || req.query.pageSize !== undefined) {
      const page = typeof req.query.page === 'string' ? parseId(req.query.page) ?? 1 : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? parseId(req.query.pageSize) ?? 10 : 10;
      const paginated = await listPaymentsPaginated({ search, status, method, page, pageSize });
      res.json(paginated);
      return;
    }
    const data = await listPayments({ search, status, method });
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load payments.' });
  }
});

apiRouter.post('/payments', async (req: AuthRequest, res) => {
  try {
    const parsed = paymentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const created = await createPayment(parsed.data);
    await recordActivityLog({
      actor: req.user,
      action: 'CREATE',
      entityType: 'Payment',
      entityId: created.id,
      entityLabel: created.invoiceNumber,
      summary: `Recorded ${created.status} payment of ₹${created.amount.toLocaleString('en-IN')} via ${created.paymentMethod}`,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create payment.' });
  }
});

apiRouter.patch('/payments/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['Paid', 'Pending', 'Refunded']) }).safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const updated = await updatePaymentStatus(id, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'UPDATE',
      entityType: 'Payment',
      entityId: updated.id,
      entityLabel: updated.invoiceNumber,
      summary: `Changed invoice status to ${updated.status}`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update payment.' });
  }
});

apiRouter.delete('/payments/:id', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }
    const deleted = await deletePayment(id);
    if (!deleted) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    await recordActivityLog({
      actor: req.user,
      action: 'DELETE',
      entityType: 'Payment',
      entityId: id,
      entityLabel: `Payment #${id}`,
      summary: 'Deleted payment invoice from revenue ledger',
    });
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete payment.' });
  }
});

// Reports & CSV Export
apiRouter.get('/reports', async (req: AuthRequest, res) => {
  try {
    const typeRaw = typeof req.query.type === 'string' ? req.query.type : 'members';
    const validTypes = ['members', 'attendance', 'revenue', 'expiry'] as const;
    const type = validTypes.includes(typeRaw as (typeof validTypes)[number])
      ? (typeRaw as (typeof validTypes)[number])
      : 'members';

    const rows = await getReportData(type);

    if (req.query.format === 'csv') {
      const csv = convertToSafeCsv(rows as Array<Record<string, unknown>>);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ironcore-${type}-report.csv"`);
      res.send(csv);
      return;
    }

    res.json({ type, count: rows.length, rows });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to generate report.' });
  }
});

// Settings
apiRouter.get('/settings', async (req: AuthRequest, res) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const settings = await getUserSettings(req.user.uid);
    res.json(settings);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch settings.' });
  }
});

apiRouter.put('/settings', async (req: AuthRequest, res) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const { newPassword, ...rest } = parsed.data;
    const passwordHash = newPassword ? await hashPassword(newPassword) : undefined;
    const updated = await updateUserSettings(req.user.uid, { ...rest, passwordHash });
    await recordActivityLog({
      actor: req.user,
      action: 'UPDATE',
      entityType: 'Settings',
      entityId: updated?.id ?? req.user.uid,
      entityLabel: updated?.gymName || 'Facility Settings',
      summary: newPassword
        ? 'Updated account security password'
        : `Updated facility settings (Currency: ${updated?.currency || 'INR'})`,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save settings.' });
  }
});
