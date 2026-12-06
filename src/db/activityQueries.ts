import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { activityLogs } from './schema.ts';

export type ActivityAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'RENEW'
  | 'CHECK_IN'
  | 'CHECK_OUT'
  | 'ASSIGN'
  | 'REMIND';

export type ActivityEntityType =
  | 'Member'
  | 'Payment'
  | 'Plan'
  | 'Trainer'
  | 'Attendance'
  | 'Workout'
  | 'Diet'
  | 'Progress'
  | 'Notification'
  | 'Feedback'
  | 'User'
  | 'Settings';

export interface ActivityActor {
  uid: string;
  name: string;
  email: string;
  role: string;
}

export async function recordActivityLog(input: {
  actor?: ActivityActor | null;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId?: string | number | null;
  entityLabel: string;
  summary: string;
}) {
  try {
    const actor = input.actor ?? {
      uid: 'system',
      name: 'System',
      email: 'system@ironcore.gym',
      role: 'admin',
    };
    await db.insert(activityLogs).values({
      actorUid: actor.uid,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId != null ? String(input.entityId) : null,
      entityLabel: input.entityLabel,
      summary: input.summary,
    });
  } catch (error) {
    // Audit log failures should never break the primary user mutation
    console.error('Failed to persist activity log entry:', error);
  }
}

export async function listActivityLogs(filters?: {
  search?: string;
  entityType?: string;
  action?: string;
  page?: number;
  pageSize?: number;
}) {
  try {
    const page = Math.max(1, filters?.page || 1);
    const pageSize = Math.min(100, Math.max(5, filters?.pageSize || 15));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (filters?.entityType && filters.entityType !== 'All') {
      conditions.push(eq(activityLogs.entityType, filters.entityType));
    }
    if (filters?.action && filters.action !== 'All') {
      conditions.push(eq(activityLogs.action, filters.action));
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(activityLogs.actorName, pattern),
          ilike(activityLogs.actorEmail, pattern),
          ilike(activityLogs.entityLabel, pattern),
          ilike(activityLogs.summary, pattern)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, countRows] = await Promise.all([
      db
        .select()
        .from(activityLogs)
        .where(whereClause)
        .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
        .limit(pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(activityLogs)
        .where(whereClause),
    ]);

    const total = Number(countRows[0]?.count ?? 0);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  } catch (error) {
    console.error('Database query failed in listActivityLogs:', error);
    throw new Error('Failed to load activity log.', { cause: error });
  }
}
