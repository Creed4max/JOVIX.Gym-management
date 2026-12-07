import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyLocalToken } from '../lib/crypto.ts';
import { getOrCreateFirebaseUser } from '../db/queries.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRole = 'admin' | 'trainer' | 'member';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  linkedTrainerId?: number | null;
  linkedMemberId?: number | null;
  authProvider: 'firebase' | 'local';
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

function normalizeRole(role: string | null | undefined): UserRole {
  if (role === 'trainer' || role === 'member') return role;
  return 'admin';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  // 1. Check local scrypt-authenticated token
  if (token.startsWith('ic_local.')) {
    const payload = verifyLocalToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    try {
      const dbUserRows = await db
        .select({
          role: users.role,
          name: users.name,
          linkedTrainerId: users.linkedTrainerId,
          linkedMemberId: users.linkedMemberId,
        })
        .from(users)
        .where(eq(users.uid, payload.uid))
        .limit(1);

      const dbUser = dbUserRows[0];
      req.user = {
        uid: payload.uid,
        email: payload.email,
        name: dbUser?.name || payload.name,
        role: normalizeRole(dbUser?.role || payload.role),
        linkedTrainerId: dbUser?.linkedTrainerId ?? null,
        linkedMemberId: dbUser?.linkedMemberId ?? null,
        authProvider: 'local',
      };
      next();
      return;
    } catch (error) {
      console.error('Error loading local user session:', error);
      res.status(500).json({ error: 'Failed to verify session permissions.' });
      return;
    }
  }

  // 2. Verify Firebase ID Token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@ironcore.local`;
    const displayName = decoded.name || email.split('@')[0] || 'Admin';

    const dbUser = await getOrCreateFirebaseUser(decoded.uid, email, displayName);

    req.user = {
      uid: decoded.uid,
      email,
      name: dbUser.name || displayName,
      role: normalizeRole(dbUser.role),
      linkedTrainerId: dbUser.linkedTrainerId ?? null,
      linkedMemberId: dbUser.linkedMemberId ?? null,
      authProvider: 'firebase',
    };
    next();
  } catch (error) {
    console.error('Error verifying authentication token:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} permissions.`,
      });
      return;
    }
    next();
  };
};
