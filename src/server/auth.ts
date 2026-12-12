import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db';
import type { UserRole } from '../engine/types';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  companyIds: string[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7); // 7 days
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    userId,
    tokenHash,
    expires.toISOString(),
    now.toISOString()
  );
  return { token, expiresAt: expires.toISOString() };
}

export function getUserByToken(token: string): AuthUser | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.role, u.is_active, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | { id: string; email: string; full_name: string; role: UserRole; is_active: number; expires_at: string }
    | undefined;

  if (!row || row.is_active !== 1) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  let companyIds: string[] = [];
  if (row.role === 'SYSTEM_OWNER' || row.role === 'MANAGER') {
    const allCompanies = db.prepare('SELECT id FROM companies WHERE is_archived = 0').all() as Array<{ id: string }>;
    companyIds = allCompanies.map((c) => c.id);
  } else {
    const memberships = db
      .prepare('SELECT company_id FROM company_memberships WHERE user_id = ?')
      .all(row.id) as Array<{ company_id: string }>;
    companyIds = memberships.map((m) => m.company_id);
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    companyIds,
  };
}

export function logAudit(params: {
  companyId?: string | null;
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO audit_events (id, company_id, actor_id, actor_email, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    params.companyId ?? null,
    params.actorId ?? null,
    params.actorEmail ?? null,
    params.action,
    params.entityType,
    params.entityId ?? null,
    JSON.stringify(params.details ?? {}),
    new Date().toISOString()
  );
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRoles(roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient role permissions.' });
      return;
    }
    next();
  };
}

export function canAccessCompany(user: AuthUser, companyId: string): boolean {
  if (user.role === 'SYSTEM_OWNER' || user.role === 'MANAGER') return true;
  return user.companyIds.includes(companyId);
}

export function isManagerRole(role: UserRole): boolean {
  return role === 'SYSTEM_OWNER' || role === 'MANAGER';
}
