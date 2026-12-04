import crypto from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.js';
import { getUnreadNotificationsCount } from '../db/repository.js';
import { userSessions, type users } from '../db/schema.js';
import { ensureSampleDataSeeded } from '../db/seed.js';
import { getOrCreateUserByUid, getUserById } from '../db/users.js';
import { adminAuth } from '../lib/firebase-admin.js';
import type { UserRole } from '../types.js';

export type DbUser = typeof users.$inferSelect;

export interface SessionData {
  userId: number | null;
  firebaseUid?: string | null;
  flashStatus?: string;
  flashErrors?: string[];
  oldInput?: Record<string, unknown>;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map<string, SessionData>();
const revokedFirebaseBeforeSec = new Map<string, number>();
const COOKIE_NAME = 'eduvac_sid';

export function isFirebaseTokenRevoked(uid: string, iatSeconds?: number): boolean {
  const revokedBefore = revokedFirebaseBeforeSec.get(uid);
  if (!revokedBefore || !iatSeconds) return false;
  return iatSeconds < revokedBefore;
}

export function markFirebaseUidRevokedNow(uid: string): void {
  // Reject tokens minted strictly before the moment of logout
  revokedFirebaseBeforeSec.set(uid, Math.floor(Date.now() / 1000));
}

const rawPortalPath = (process.env.ADMIN_PORTAL_PATH || '/_console-eduvac').trim();
export const ADMIN_PORTAL_PATH = rawPortalPath.startsWith('/') ? rawPortalPath.replace(/\/+$/, '') : `/${rawPortalPath}`;

const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || 'mohamedcoly317@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

export function isAuthorizedAdmin(user: DbUser | null | undefined): boolean {
  if (!user || !user.emailVerifiedAt) return false;
  if (user.role === 'platform_admin') return true;
  return ADMIN_EMAILS.has(user.email.trim().toLowerCase());
}

export function evictUserSessionsFromMemory(userId: number): void {
  for (const [sid, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(sid);
    }
  }
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (xfProto.includes('https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  const xfHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (xfHost && !xfHost.startsWith('localhost') && !xfHost.startsWith('127.0.0.1')) {
    return true;
  }
  return false;
}

export function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function buildSessionCookieHeader(req: Request, value: string, maxAgeSeconds: number): string {
  const isHttps = isHttpsRequest(req);
  const cookieParts = [
    `${COOKIE_NAME}=${value}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (isHttps) {
    cookieParts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    cookieParts.push('SameSite=Lax');
  }
  return cookieParts.join('; ');
}

function buildLogoutCookieHeaders(req: Request): string[] {
  const expired = 'Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly';
  const headers = [`${COOKIE_NAME}=; ${expired}; SameSite=Lax`];
  if (isHttpsRequest(req)) {
    headers.push(`${COOKIE_NAME}=; ${expired}; Secure; SameSite=None`);
    headers.push(`${COOKIE_NAME}=; ${expired}; Secure; SameSite=None; Partitioned`);
  }
  return headers;
}

async function loadSessionFromDb(sid: string): Promise<SessionData | null> {
  try {
    const rows = await db
      .select()
      .from(userSessions)
      .where(and(eq(userSessions.id, sid), gt(userSessions.expiresAt, new Date())))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      userId: row.userId ?? null,
      firebaseUid: row.firebaseUid ?? null,
      flashStatus: row.flashStatus ?? undefined,
      flashErrors: row.flashErrors.length > 0 ? row.flashErrors : undefined,
      oldInput: Object.keys(row.oldInput).length > 0 ? row.oldInput : undefined,
    };
  } catch (err) {
    console.warn('Session DB read skipped:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function persistSessionToDb(sid: string, data: SessionData): Promise<void> {
  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    await db
      .insert(userSessions)
      .values({
        id: sid,
        userId: data.userId,
        firebaseUid: data.firebaseUid ?? null,
        flashStatus: data.flashStatus ?? null,
        flashErrors: data.flashErrors ?? [],
        oldInput: data.oldInput ?? {},
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSessions.id,
        set: {
          userId: data.userId,
          firebaseUid: data.firebaseUid ?? null,
          flashStatus: data.flashStatus ?? null,
          flashErrors: data.flashErrors ?? [],
          oldInput: data.oldInput ?? {},
          expiresAt,
          updatedAt: now,
        },
      });
  } catch (err) {
    console.warn('Session DB write skipped:', err instanceof Error ? err.message : err);
  }
}

async function deleteSessionFromDb(sid: string): Promise<void> {
  try {
    await db.delete(userSessions).where(eq(userSessions.id, sid));
  } catch (err) {
    console.warn('Session DB delete skipped:', err instanceof Error ? err.message : err);
  }
}

export async function sessionMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.path === '/health' || req.path.startsWith('/assets/') || req.path.startsWith('/css/')) {
    next();
    return;
  }

  try {
    let sid = req.cookies?.[COOKIE_NAME] as string | undefined;
    let session = sid ? sessions.get(sid) : undefined;

    if (sid && !session) {
      const dbSession = await loadSessionFromDb(sid);
      if (dbSession) {
        sessions.set(sid, dbSession);
        session = dbSession;
      }
    }

    if (req.path === '/deconnexion') {
      req.sessionId = sid || '';
      req.sessionData = session ?? { userId: null, firebaseUid: null };
      req.sessionDirty = false;
      if (req.sessionData.userId !== null) {
        req.currentUser = await getUserById(req.sessionData.userId);
      } else {
        req.currentUser = null;
      }
      next();
      return;
    }

    if (!sid || !session) {
      sid = crypto.randomBytes(24).toString('hex');
      session = { userId: null };
      sessions.set(sid, session);
      res.setHeader('Set-Cookie', buildSessionCookieHeader(req, sid, Math.floor(SESSION_TTL_MS / 1000)));
    }

    req.sessionId = sid;
    req.sessionData = session;
    req.sessionDirty = false;

    // Ensure flash updates persist to PostgreSQL before redirect responses leave
    const originalRedirect = res.redirect.bind(res);
    res.redirect = ((...args: unknown[]) => {
      if (req.sessionDirty) {
        req.sessionDirty = false;
        void persistSessionToDb(req.sessionId, req.sessionData).finally(() => {
          Reflect.apply(originalRedirect, res, args);
        });
        return;
      }
      Reflect.apply(originalRedirect, res, args);
    }) as Response['redirect'];

    // Lazy seed on first interactive request
    await ensureSampleDataSeeded().catch((err) => {
      console.warn('Lazy seed skipped due to DB unavailability:', err?.message ?? err);
    });

    if (session.userId !== null) {
      req.currentUser = await getUserById(session.userId);
      if (!req.currentUser) {
        session.userId = null;
        session.firebaseUid = null;
        if (sid) {
          await deleteSessionFromDb(sid);
        }
      }
    } else {
      req.currentUser = null;
    }

    if (req.currentUser) {
      setNoStoreHeaders(res);
    }

    const authorizedAdmin = isAuthorizedAdmin(req.currentUser);
    res.locals.user = req.currentUser;
    res.locals.isAuthorizedAdmin = authorizedAdmin;
    res.locals.adminPortalPath = authorizedAdmin ? ADMIN_PORTAL_PATH : null;
    res.locals.currentPath = req.path;
    res.locals.flashStatus = session.flashStatus ?? null;
    res.locals.flashErrors = session.flashErrors ?? [];
    res.locals.oldInput = session.oldInput ?? {};
    res.locals.unreadNotificationsCount = req.currentUser
      ? await getUnreadNotificationsCount(req.currentUser.id).catch(() => 0)
      : 0;

    if (req.method === 'GET' && (session.flashStatus || session.flashErrors || session.oldInput)) {
      delete session.flashStatus;
      delete session.flashErrors;
      delete session.oldInput;
      if (session.userId !== null) {
        void persistSessionToDb(sid, session);
      }
    }

    next();
  } catch (error) {
    console.error('Session middleware error:', error);
    res.status(500).send('Erreur temporaire de session ou de base de données.');
  }
}

export function methodOverrideMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object' && typeof req.body._method === 'string') {
    const m = req.body._method.toUpperCase();
    if (['PUT', 'PATCH', 'DELETE'].includes(m)) {
      req.method = m;
    }
    delete req.body._method;
  }
  next();
}

function normalizeHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/:(80|443)$/, '');
}

export function csrfOriginCheckMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  if (req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }

  const forwardedHosts = String(req.headers['x-forwarded-host'] || '')
    .split(',')
    .map(normalizeHost)
    .filter(Boolean);
  const allowedHosts = new Set([
    ...forwardedHosts,
    ...(req.headers.host ? [normalizeHost(String(req.headers.host))] : []),
    ...(req.hostname ? [normalizeHost(req.hostname)] : []),
  ]);

  const rawOrigin = req.headers.origin;
  if (rawOrigin && rawOrigin !== 'null') {
    try {
      const originHost = normalizeHost(new URL(rawOrigin).host);
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        res.status(403).send('Requête cross-origin refusée.');
        return;
      }
    } catch {
      res.status(403).send('Origine invalide.');
      return;
    }
  } else if (req.headers.referer) {
    try {
      const refHost = normalizeHost(new URL(req.headers.referer).host);
      if (allowedHosts.size > 0 && !allowedHosts.has(refHost)) {
        res.status(403).send('Requête cross-origin refusée.');
        return;
      }
    } catch {
      // Ignore malformed referer when Origin is absent/null
    }
  }
  next();
}

export async function loginUser(req: Request, res: Response, user: DbUser): Promise<void> {
  const previousSid = req.sessionId;
  const newSid = crypto.randomBytes(24).toString('hex');
  const nextSession: SessionData = {
    userId: user.id,
    firebaseUid: user.uid,
  };

  revokedFirebaseBeforeSec.delete(user.uid);

  if (previousSid) {
    sessions.delete(previousSid);
    await deleteSessionFromDb(previousSid);
  }

  sessions.set(newSid, nextSession);
  req.sessionId = newSid;
  req.sessionData = nextSession;
  req.currentUser = user;
  req.sessionDirty = false;

  await persistSessionToDb(newSid, nextSession);
  res.setHeader('Set-Cookie', buildSessionCookieHeader(req, newSid, Math.floor(SESSION_TTL_MS / 1000)));
}

export async function logoutUser(req: Request, res: Response): Promise<void> {
  const sid = req.sessionId;
  const userId = req.currentUser?.id ?? req.sessionData?.userId ?? null;
  const firebaseUid = req.currentUser?.uid ?? req.sessionData?.firebaseUid ?? null;

  if (sid) {
    sessions.delete(sid);
    await deleteSessionFromDb(sid);
  }

  if (userId !== null) {
    evictUserSessionsFromMemory(userId);
    try {
      await db.delete(userSessions).where(eq(userSessions.userId, userId));
    } catch (err) {
      console.warn('User sessions DB clear skipped:', err instanceof Error ? err.message : err);
    }
  }

  if (firebaseUid) {
    markFirebaseUidRevokedNow(firebaseUid);
  }

  req.sessionData = { userId: null, firebaseUid: null };
  req.currentUser = null;
  req.sessionDirty = false;

  res.locals.user = null;
  res.locals.isAuthorizedAdmin = false;
  res.locals.adminPortalPath = null;
  res.locals.flashStatus = null;
  res.locals.flashErrors = [];
  res.locals.oldInput = {};
  res.locals.unreadNotificationsCount = 0;

  setNoStoreHeaders(res);
  res.setHeader('Set-Cookie', buildLogoutCookieHeaders(req));
}

export function setFlashStatus(req: Request, message: string): void {
  req.sessionData.flashStatus = message;
  req.sessionDirty = true;
}

export function setFlashErrors(req: Request, errors: string[], oldInput?: Record<string, unknown>): void {
  req.sessionData.flashErrors = errors;
  if (oldInput) req.sessionData.oldInput = oldInput;
  req.sessionDirty = true;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  setNoStoreHeaders(res);
  if (!req.currentUser) {
    res.redirect('/connexion');
    return;
  }
  next();
}

export function requireVerified(req: Request, res: Response, next: NextFunction): void {
  setNoStoreHeaders(res);
  if (!req.currentUser) {
    res.redirect('/connexion');
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    setNoStoreHeaders(res);
    if (!req.currentUser) {
      res.redirect('/connexion');
      return;
    }
    if (!roles.includes(req.currentUser.role as UserRole)) {
      res.status(403).send('Accès non autorisé pour ce rôle.');
      return;
    }
    next();
  };
}

export function requireHiddenAdmin(req: Request, res: Response, next: NextFunction): void {
  setNoStoreHeaders(res);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (!isAuthorizedAdmin(req.currentUser)) {
    res.status(404).send('Page introuvable.');
    return;
  }
  next();
}

export const requireApiAuth = async (req: Request, res: Response, next: NextFunction) => {
  setNoStoreHeaders(res);
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      if (isFirebaseTokenRevoked(decodedToken.uid, decodedToken.iat)) {
        res.status(401).json({ error: 'Unauthorized: Session revoked' });
        return;
      }
      req.firebaseUser = decodedToken;
      const email = decodedToken.email || `${decodedToken.uid}@firebase.local`;
      const dbUser = await getOrCreateUserByUid(
        decodedToken.uid,
        email,
        decodedToken.name,
        undefined,
        Boolean(decodedToken.email_verified),
      );
      req.currentUser = dbUser;
      next();
      return;
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid token' });
      return;
    }
  }

  if (req.currentUser) {
    next();
    return;
  }

  res.status(401).json({ error: 'Unauthorized: Missing token' });
};

declare global {
  namespace Express {
    interface Request {
      sessionId: string;
      sessionData: SessionData;
      sessionDirty?: boolean;
      currentUser: DbUser | null;
      firebaseUser?: DecodedIdToken;
    }
  }
}
