import { eq } from 'drizzle-orm';
import { db } from './index.js';
import {
  schoolMembers,
  schools,
  teacherProfiles,
  users,
} from './schema.js';
import type { UserRole } from '../types.js';

export async function getOrCreateUserByUid(
  uid: string,
  email: string,
  displayName?: string,
  preferredRole?: UserRole,
  emailVerified = false,
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0 && existingByEmail[0].uid !== uid) {
      if (!emailVerified) {
        throw new Error('Verified email required to link existing account.');
      }
      const updated = await db
        .update(users)
        .set({
          uid,
          emailVerifiedAt: existingByEmail[0].emailVerifiedAt ?? new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    const defaultRole: UserRole =
      preferredRole ??
      (normalizedEmail === 'mohamedcoly317@gmail.com' ? 'platform_admin' : 'teacher');

    const result = await db
      .insert(users)
      .values({
        uid,
        name: displayName?.trim() || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        role: defaultRole,
        emailVerifiedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          emailVerifiedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUserByUid:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserById(id: number) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserById:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByEmail(email: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserByEmail:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function ensureTeacherProfileForUser(
  userId: number,
  firstName: string,
  lastName: string,
  city = 'Dakar',
  phone: string | null = null,
) {
  try {
    const existing = await db
      .select()
      .from(teacherProfiles)
      .where(eq(teacherProfiles.userId, userId))
      .limit(1);
    if (existing.length > 0) return existing[0];

    const inserted = await db
      .insert(teacherProfiles)
      .values({
        userId,
        firstName,
        lastName,
        phone,
        city,
        profileCompletion: 29,
        verificationStatus: 'incomplete',
      })
      .onConflictDoNothing({ target: teacherProfiles.userId })
      .returning();

    if (inserted.length > 0) return inserted[0];
    const fallback = await db
      .select()
      .from(teacherProfiles)
      .where(eq(teacherProfiles.userId, userId))
      .limit(1);
    return fallback[0];
  } catch (error) {
    console.error('Database query failed in ensureTeacherProfileForUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function ensureSchoolForUser(
  userId: number,
  schoolName: string,
  slug: string,
  email: string,
  city = 'Dakar',
  phone: string | null = null,
) {
  try {
    const memberships = await db
      .select()
      .from(schoolMembers)
      .where(eq(schoolMembers.userId, userId))
      .limit(1);
    if (memberships.length > 0) {
      const existingSchool = await db
        .select()
        .from(schools)
        .where(eq(schools.id, memberships[0].schoolId))
        .limit(1);
      return existingSchool[0];
    }

    const inserted = await db
      .insert(schools)
      .values({
        name: schoolName,
        slug,
        email,
        phone,
        city,
        verificationStatus: 'pending',
      })
      .returning();
    const school = inserted[0];

    await db.insert(schoolMembers).values({
      schoolId: school.id,
      userId,
      role: 'owner',
    });
    return school;
  } catch (error) {
    console.error('Database query failed in ensureSchoolForUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
