import crypto from 'node:crypto';
import { and, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from './index.js';
import {
  applications,
  auditLogs,
  conversations,
  interviews,
  jobOffers,
  messages,
  missions,
  notifications,
  schoolLevels,
  schoolMembers,
  schools,
  subjects,
  teacherDocuments,
  teacherProfiles,
  userSessions,
  users,
  type StoredAvailability,
} from './schema.js';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database query failed in ${context}:`, error);
  throw new Error('Database query failed. Please try again later.', { cause: error });
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Catalog
export async function listSubjects() {
  try {
    return await db.select().from(subjects).orderBy(subjects.name);
  } catch (error) {
    wrapDbError('listSubjects', error);
  }
}

export async function listSchoolLevels() {
  try {
    return await db.select().from(schoolLevels).orderBy(schoolLevels.name);
  } catch (error) {
    wrapDbError('listSchoolLevels', error);
  }
}

// Teacher profiles & documents
export async function getTeacherProfileByUserId(userId: number) {
  try {
    const rows = await db
      .select()
      .from(teacherProfiles)
      .where(eq(teacherProfiles.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getTeacherProfileByUserId', error);
  }
}

export async function getTeacherProfileById(profileId: number) {
  try {
    const rows = await db
      .select()
      .from(teacherProfiles)
      .where(eq(teacherProfiles.id, profileId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getTeacherProfileById', error);
  }
}

export async function listAllTeacherProfilesWithUsers() {
  try {
    const rows = await db
      .select({
        profile: teacherProfiles,
        user: users,
      })
      .from(teacherProfiles)
      .leftJoin(users, eq(teacherProfiles.userId, users.id))
      .orderBy(desc(teacherProfiles.id));
    return rows;
  } catch (error) {
    wrapDbError('listAllTeacherProfilesWithUsers', error);
  }
}

export async function listVerifiedAvailableTeachers(filters?: {
  q?: string;
  subjectId?: number | null;
  levelId?: number | null;
  city?: string;
  minExperience?: number | null;
  includeUnverified?: boolean;
}) {
  try {
    const conditions = [eq(teacherProfiles.isAvailable, true)];
    if (!filters?.includeUnverified) {
      conditions.push(eq(teacherProfiles.verificationStatus, 'verified'));
    }
    if (filters?.city) {
      conditions.push(ilike(teacherProfiles.city, `%${filters.city}%`));
    }
    if (filters?.minExperience !== null && filters?.minExperience !== undefined && !Number.isNaN(filters.minExperience)) {
      conditions.push(gte(teacherProfiles.yearsExperience, filters.minExperience));
    }
    if (filters?.q) {
      const pattern = `%${filters.q}%`;
      const searchCond = or(
        ilike(teacherProfiles.firstName, pattern),
        ilike(teacherProfiles.lastName, pattern),
        ilike(teacherProfiles.city, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    const rows = await db
      .select()
      .from(teacherProfiles)
      .where(and(...conditions))
      .orderBy(desc(teacherProfiles.profileCompletion));

    return rows.filter((t) => {
      if (filters?.subjectId && !t.subjectIds.includes(filters.subjectId)) return false;
      if (filters?.levelId && !t.schoolLevelIds.includes(filters.levelId)) return false;
      return true;
    });
  } catch (error) {
    wrapDbError('listVerifiedAvailableTeachers', error);
  }
}

export async function updateTeacherProfile(
  profileId: number,
  data: {
    firstName: string;
    lastName: string;
    phone: string | null;
    city: string;
    biography: string | null;
    yearsExperience: number;
    mobilityRadiusKm: string | null;
    mobilityAreas: string[];
    isAvailable: boolean;
    subjectIds: number[];
    schoolLevelIds: number[];
    availabilities: StoredAvailability[];
    currentStatus: string;
  },
) {
  try {
    const docs = await db
      .select()
      .from(teacherDocuments)
      .where(and(eq(teacherDocuments.teacherProfileId, profileId), eq(teacherDocuments.type, 'cv')));

    const checks = [
      Boolean(data.firstName && data.lastName),
      Boolean(data.phone),
      Boolean(data.biography),
      data.subjectIds.length > 0,
      data.schoolLevelIds.length > 0,
      docs.length > 0,
      data.availabilities.length > 0,
    ];
    const profileCompletion = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    let verificationStatus = data.currentStatus;
    if (profileCompletion === 100 && (verificationStatus === 'incomplete' || verificationStatus === 'rejected')) {
      verificationStatus = 'pending_review';
    }

    const updated = await db
      .update(teacherProfiles)
      .set({
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        city: data.city,
        biography: data.biography,
        yearsExperience: data.yearsExperience,
        mobilityRadiusKm: data.mobilityRadiusKm,
        mobilityAreas: data.mobilityAreas,
        isAvailable: data.isAvailable,
        subjectIds: data.subjectIds,
        schoolLevelIds: data.schoolLevelIds,
        availabilities: data.availabilities,
        profileCompletion,
        verificationStatus,
      })
      .where(eq(teacherProfiles.id, profileId))
      .returning();

    return updated[0];
  } catch (error) {
    wrapDbError('updateTeacherProfile', error);
  }
}

export async function listTeacherDocuments(profileId: number) {
  try {
    return await db
      .select()
      .from(teacherDocuments)
      .where(eq(teacherDocuments.teacherProfileId, profileId))
      .orderBy(desc(teacherDocuments.createdAt));
  } catch (error) {
    wrapDbError('listTeacherDocuments', error);
  }
}

export async function getTeacherDocumentById(docId: number) {
  try {
    const rows = await db
      .select()
      .from(teacherDocuments)
      .where(eq(teacherDocuments.id, docId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getTeacherDocumentById', error);
  }
}

export async function addTeacherDocument(data: {
  teacherProfileId: number;
  type: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  contentBuffer: Buffer;
}) {
  try {
    const inserted = await db
      .insert(teacherDocuments)
      .values({
        teacherProfileId: data.teacherProfileId,
        type: data.type,
        originalName: data.originalName.slice(0, 180),
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        verificationStatus: 'pending',
        contentBase64: data.contentBuffer.toString('base64'),
      })
      .returning();

    const profile = await getTeacherProfileById(data.teacherProfileId);
    if (profile) {
      await updateTeacherProfile(profile.id, {
        firstName: profile.firstName,
        lastName: profile.lastName,
        phone: profile.phone,
        city: profile.city,
        biography: profile.biography,
        yearsExperience: profile.yearsExperience,
        mobilityRadiusKm: profile.mobilityRadiusKm,
        mobilityAreas: profile.mobilityAreas,
        isAvailable: profile.isAvailable,
        subjectIds: profile.subjectIds,
        schoolLevelIds: profile.schoolLevelIds,
        availabilities: profile.availabilities,
        currentStatus: profile.verificationStatus,
      });
    }

    return inserted[0];
  } catch (error) {
    wrapDbError('addTeacherDocument', error);
  }
}

// Schools
export async function listAllSchools() {
  try {
    return await db.select().from(schools).orderBy(desc(schools.createdAt));
  } catch (error) {
    wrapDbError('listAllSchools', error);
  }
}

export async function getSchoolById(schoolId: number) {
  try {
    const rows = await db.select().from(schools).where(eq(schools.id, schoolId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getSchoolById', error);
  }
}

export async function getUserSchools(userId: number) {
  try {
    const rows = await db
      .select({ school: schools })
      .from(schoolMembers)
      .innerJoin(schools, eq(schoolMembers.schoolId, schools.id))
      .where(eq(schoolMembers.userId, userId));
    return rows.map((r) => r.school);
  } catch (error) {
    wrapDbError('getUserSchools', error);
  }
}

export async function getSchoolMemberUserIds(schoolId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ userId: schoolMembers.userId })
      .from(schoolMembers)
      .where(eq(schoolMembers.schoolId, schoolId));
    return rows.map((r) => r.userId);
  } catch (error) {
    wrapDbError('getSchoolMemberUserIds', error);
  }
}

// Job Offers
export async function listPublishedOffers(filters?: {
  city?: string;
  subjectId?: number | null;
  levelId?: number | null;
}) {
  try {
    const conditions = [
      eq(jobOffers.status, 'published'),
      eq(schools.verificationStatus, 'verified'),
    ];
    if (filters?.city) {
      conditions.push(ilike(jobOffers.city, `%${filters.city}%`));
    }
    if (filters?.subjectId) {
      conditions.push(eq(jobOffers.subjectId, filters.subjectId));
    }
    if (filters?.levelId) {
      conditions.push(eq(jobOffers.schoolLevelId, filters.levelId));
    }

    const rows = await db
      .select({
        offer: jobOffers,
        school: schools,
        subject: subjects,
        schoolLevel: schoolLevels,
      })
      .from(jobOffers)
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(schoolLevels, eq(jobOffers.schoolLevelId, schoolLevels.id))
      .where(and(...conditions))
      .orderBy(desc(jobOffers.publishedAt));

    const todayStr = new Date().toISOString().slice(0, 10);
    return rows.filter((r) => !r.offer.applicationDeadline || r.offer.applicationDeadline >= todayStr);
  } catch (error) {
    wrapDbError('listPublishedOffers', error);
  }
}

export async function listSchoolOffers(schoolIds: number[]) {
  try {
    if (schoolIds.length === 0) return [];
    const rows = await db
      .select({
        offer: jobOffers,
        school: schools,
        subject: subjects,
        schoolLevel: schoolLevels,
      })
      .from(jobOffers)
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(schoolLevels, eq(jobOffers.schoolLevelId, schoolLevels.id))
      .where(inArray(jobOffers.schoolId, schoolIds))
      .orderBy(desc(jobOffers.createdAt));

    const appRows = await db
      .select({
        jobOfferId: applications.jobOfferId,
        count: sql<number>`count(*)::int`,
      })
      .from(applications)
      .groupBy(applications.jobOfferId);

    const countMap = new Map(appRows.map((r) => [r.jobOfferId, Number(r.count)]));
    return rows.map((r) => ({
      ...r,
      applicationsCount: countMap.get(r.offer.id) ?? 0,
    }));
  } catch (error) {
    wrapDbError('listSchoolOffers', error);
  }
}

export async function getOfferWithDetails(offerId: number) {
  try {
    const rows = await db
      .select({
        offer: jobOffers,
        school: schools,
        subject: subjects,
        schoolLevel: schoolLevels,
      })
      .from(jobOffers)
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(schoolLevels, eq(jobOffers.schoolLevelId, schoolLevels.id))
      .where(eq(jobOffers.id, offerId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getOfferWithDetails', error);
  }
}

export async function createJobOffer(data: {
  schoolId: number;
  createdBy: number;
  title: string;
  description: string;
  subjectId: number;
  schoolLevelId: number;
  city: string;
  address: string | null;
  weeklyHours: number | null;
  salaryMinFcfa: number | null;
  salaryMaxFcfa: number | null;
  startsOn: string | null;
  applicationDeadline: string | null;
}) {
  try {
    const rows = await db
      .insert(jobOffers)
      .values({
        ...data,
        status: 'draft',
      })
      .returning();
    return rows[0];
  } catch (error) {
    wrapDbError('createJobOffer', error);
  }
}

export async function updateJobOffer(
  offerId: number,
  data: {
    title: string;
    description: string;
    subjectId: number;
    schoolLevelId: number;
    city: string;
    address: string | null;
    weeklyHours: number | null;
    salaryMinFcfa: number | null;
    salaryMaxFcfa: number | null;
    startsOn: string | null;
    applicationDeadline: string | null;
  },
) {
  try {
    const rows = await db.update(jobOffers).set(data).where(eq(jobOffers.id, offerId)).returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('updateJobOffer', error);
  }
}

export async function setOfferStatus(offerId: number, status: 'published' | 'closed' | 'draft' | 'paused') {
  try {
    const rows = await db
      .update(jobOffers)
      .set({
        status,
        publishedAt: status === 'published' ? new Date() : undefined,
      })
      .where(eq(jobOffers.id, offerId))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('setOfferStatus', error);
  }
}

// Applications, Interviews, Missions
export async function hasAppliedToOffer(offerId: number, teacherProfileId: number): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.jobOfferId, offerId), eq(applications.teacherProfileId, teacherProfileId)))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    wrapDbError('hasAppliedToOffer', error);
  }
}

export async function createApplication(data: {
  jobOfferId: number;
  teacherProfileId: number;
  teacherDocumentId: number | null;
  coverMessage: string | null;
}) {
  try {
    const rows = await db
      .insert(applications)
      .values({
        ...data,
        status: 'submitted',
      })
      .returning();
    return rows[0];
  } catch (error) {
    wrapDbError('createApplication', error);
  }
}

export async function getApplicationById(applicationId: number) {
  try {
    const rows = await db.select().from(applications).where(eq(applications.id, applicationId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getApplicationById', error);
  }
}

export async function listApplicationsForTeacher(teacherProfileId: number) {
  try {
    const rows = await db
      .select({
        application: applications,
        offer: jobOffers,
        school: schools,
        subject: subjects,
        teacherProfile: teacherProfiles,
        teacherDocument: teacherDocuments,
      })
      .from(applications)
      .innerJoin(jobOffers, eq(applications.jobOfferId, jobOffers.id))
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .innerJoin(teacherProfiles, eq(applications.teacherProfileId, teacherProfiles.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(teacherDocuments, eq(applications.teacherDocumentId, teacherDocuments.id))
      .where(eq(applications.teacherProfileId, teacherProfileId))
      .orderBy(desc(applications.submittedAt));

    return await attachInterviewsAndMissions(rows);
  } catch (error) {
    wrapDbError('listApplicationsForTeacher', error);
  }
}

export async function listApplicationsForSchools(schoolIds: number[]) {
  try {
    if (schoolIds.length === 0) return [];
    const rows = await db
      .select({
        application: applications,
        offer: jobOffers,
        school: schools,
        subject: subjects,
        teacherProfile: teacherProfiles,
        teacherDocument: teacherDocuments,
      })
      .from(applications)
      .innerJoin(jobOffers, eq(applications.jobOfferId, jobOffers.id))
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .innerJoin(teacherProfiles, eq(applications.teacherProfileId, teacherProfiles.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(teacherDocuments, eq(applications.teacherDocumentId, teacherDocuments.id))
      .where(inArray(jobOffers.schoolId, schoolIds))
      .orderBy(desc(applications.submittedAt));

    return await attachInterviewsAndMissions(rows);
  } catch (error) {
    wrapDbError('listApplicationsForSchools', error);
  }
}

async function attachInterviewsAndMissions<
  T extends { application: typeof applications.$inferSelect },
>(rows: T[]) {
  if (rows.length === 0) return [];
  const appIds = rows.map((r) => r.application.id);
  const allInterviews = await db
    .select()
    .from(interviews)
    .where(inArray(interviews.applicationId, appIds))
    .orderBy(desc(interviews.scheduledAt));
  const allMissions = await db
    .select()
    .from(missions)
    .where(inArray(missions.applicationId, appIds));

  return rows.map((row) => ({
    ...row,
    interviews: allInterviews.filter((i) => i.applicationId === row.application.id),
    mission: allMissions.find((m) => m.applicationId === row.application.id) ?? null,
  }));
}

export async function updateApplicationStatus(applicationId: number, status: string) {
  try {
    const rows = await db
      .update(applications)
      .set({ status })
      .where(eq(applications.id, applicationId))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('updateApplicationStatus', error);
  }
}

export async function createInterview(data: {
  applicationId: number;
  scheduledBy: number;
  scheduledAt: Date;
  format: string;
  locationOrLink: string | null;
  internalNotes: string | null;
}) {
  try {
    const rows = await db
      .insert(interviews)
      .values({
        ...data,
        status: 'scheduled',
        teacherResponse: 'pending',
      })
      .returning();
    await db.update(applications).set({ status: 'interview' }).where(eq(applications.id, data.applicationId));
    return rows[0];
  } catch (error) {
    wrapDbError('createInterview', error);
  }
}

export async function getInterviewById(interviewId: number) {
  try {
    const rows = await db.select().from(interviews).where(eq(interviews.id, interviewId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getInterviewById', error);
  }
}

export async function respondToInterview(
  interviewId: number,
  teacherResponse: string,
  teacherResponseNote: string | null,
) {
  try {
    const rows = await db
      .update(interviews)
      .set({
        teacherResponse,
        teacherResponseNote,
        respondedAt: new Date(),
        status: teacherResponse === 'declined' ? 'cancelled' : 'scheduled',
      })
      .where(eq(interviews.id, interviewId))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('respondToInterview', error);
  }
}

export async function cancelInterview(interviewId: number) {
  try {
    const rows = await db
      .update(interviews)
      .set({ status: 'cancelled' })
      .where(eq(interviews.id, interviewId))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('cancelInterview', error);
  }
}

export async function getMissionByApplicationId(applicationId: number) {
  try {
    const rows = await db
      .select()
      .from(missions)
      .where(eq(missions.applicationId, applicationId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getMissionByApplicationId', error);
  }
}

export async function getMissionById(missionId: number) {
  try {
    const rows = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getMissionById', error);
  }
}

export async function createMission(data: {
  applicationId: number;
  proposedBy: number;
  startsOn: string;
  endsOn: string | null;
  weeklyHours: number | null;
  payAmountFcfa: number;
  paymentFrequency: string;
  scheduleDetails: string | null;
  workplaceAddress: string | null;
  missionDescription: string;
}) {
  try {
    const rows = await db
      .insert(missions)
      .values({
        ...data,
        status: 'planned',
        teacherConfirmation: 'pending',
      })
      .returning();
    return rows[0];
  } catch (error) {
    wrapDbError('createMission', error);
  }
}

export async function respondToMission(
  missionId: number,
  teacherConfirmation: 'accepted' | 'declined',
  teacherResponseNote: string | null,
) {
  try {
    const rows = await db
      .update(missions)
      .set({
        teacherConfirmation,
        teacherResponseNote,
        confirmedAt: new Date(),
        status: teacherConfirmation === 'accepted' ? 'active' : 'cancelled',
      })
      .where(eq(missions.id, missionId))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('respondToMission', error);
  }
}

// Conversations & Messages
export async function listConversationsForUser(userId: number) {
  try {
    const allConvs = await db
      .select({
        conversation: conversations,
        school: schools,
        teacherProfile: teacherProfiles,
        teacherUser: users,
      })
      .from(conversations)
      .leftJoin(schools, eq(conversations.schoolId, schools.id))
      .leftJoin(teacherProfiles, eq(conversations.teacherProfileId, teacherProfiles.id))
      .leftJoin(users, eq(teacherProfiles.userId, users.id))
      .orderBy(desc(conversations.lastMessageAt), desc(conversations.createdAt));

    const userConvs = allConvs.filter((c) => c.conversation.participantIds.includes(userId));
    if (userConvs.length === 0) return [];

    const convIds = userConvs.map((c) => c.conversation.id);
    const unreadRows = await db
      .select({
        conversationId: messages.conversationId,
        count: sql<number>`count(*)::int`,
      })
      .from(messages)
      .where(
        and(
          inArray(messages.conversationId, convIds),
          ne(messages.senderId, userId),
          isNull(messages.readAt),
        ),
      )
      .groupBy(messages.conversationId);

    const unreadMap = new Map(unreadRows.map((r) => [r.conversationId, Number(r.count)]));
    return userConvs.map((c) => ({
      ...c,
      unreadCount: unreadMap.get(c.conversation.id) ?? 0,
    }));
  } catch (error) {
    wrapDbError('listConversationsForUser', error);
  }
}

export async function findOrCreateConversation(data: {
  applicationId: number;
  schoolId: number;
  teacherProfileId: number;
  createdBy: number;
  participantIds: number[];
}) {
  try {
    const existing = await db
      .select()
      .from(conversations)
      .where(eq(conversations.applicationId, data.applicationId))
      .limit(1);
    if (existing.length > 0) return existing[0];

    const inserted = await db
      .insert(conversations)
      .values(data)
      .onConflictDoNothing({ target: conversations.applicationId })
      .returning();
    if (inserted.length > 0) return inserted[0];

    const fallback = await db
      .select()
      .from(conversations)
      .where(eq(conversations.applicationId, data.applicationId))
      .limit(1);
    return fallback[0];
  } catch (error) {
    wrapDbError('findOrCreateConversation', error);
  }
}

export async function getConversationWithMessages(conversationId: number, currentUserId: number) {
  try {
    const rows = await db
      .select({
        conversation: conversations,
        school: schools,
        teacherProfile: teacherProfiles,
        teacherUser: users,
      })
      .from(conversations)
      .leftJoin(schools, eq(conversations.schoolId, schools.id))
      .leftJoin(teacherProfiles, eq(conversations.teacherProfileId, teacherProfiles.id))
      .leftJoin(users, eq(teacherProfiles.userId, users.id))
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (rows.length === 0) return null;
    const conv = rows[0];
    if (!conv.conversation.participantIds.includes(currentUserId)) return null;

    await db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          ne(messages.senderId, currentUserId),
          isNull(messages.readAt),
        ),
      );

    const msgRows = await db
      .select({
        message: messages,
        sender: users,
      })
      .from(messages)
      .leftJoin(users, eq(messages.senderId, users.id))
      .where(eq(messages.conversationId, conversationId))
      .orderBy(messages.createdAt);

    return {
      ...conv,
      messages: msgRows,
    };
  } catch (error) {
    wrapDbError('getConversationWithMessages', error);
  }
}

export async function getConversationById(conversationId: number) {
  try {
    const rows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getConversationById', error);
  }
}

export async function addMessage(conversationId: number, senderId: number, body: string) {
  try {
    const now = new Date();
    const inserted = await db
      .insert(messages)
      .values({
        conversationId,
        senderId,
        body,
      })
      .returning();
    await db
      .update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.id, conversationId));
    return inserted[0];
  } catch (error) {
    wrapDbError('addMessage', error);
  }
}

// Notifications
export async function addNotification(
  userId: number,
  title: string,
  message: string,
  url: string,
  type: string,
) {
  try {
    const id = crypto.randomUUID();
    const rows = await db
      .insert(notifications)
      .values({
        id,
        userId,
        title,
        message,
        url,
        type,
      })
      .returning();
    return rows[0];
  } catch (error) {
    wrapDbError('addNotification', error);
  }
}

export async function listNotificationsForUser(userId: number) {
  try {
    return await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt));
  } catch (error) {
    wrapDbError('listNotificationsForUser', error);
  }
}

export async function getUnreadNotificationsCount(userId: number): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return Number(rows[0]?.count ?? 0);
  } catch (error) {
    wrapDbError('getUnreadNotificationsCount', error);
  }
}

export async function markNotificationRead(notificationId: string, userId: number) {
  try {
    const rows = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('markNotificationRead', error);
  }
}

export async function markAllNotificationsRead(userId: number) {
  try {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  } catch (error) {
    wrapDbError('markAllNotificationsRead', error);
  }
}

// Admin verification & audit logs
export async function updateSchoolVerification(
  schoolId: number,
  status: string,
  actorId: number,
  reason: string | null,
) {
  try {
    const rows = await db
      .update(schools)
      .set({
        verificationStatus: status,
        verifiedBy: status === 'verified' ? actorId : null,
        verifiedAt: status === 'verified' ? new Date() : null,
      })
      .where(eq(schools.id, schoolId))
      .returning();
    if (rows.length === 0) return null;

    await db.insert(auditLogs).values({
      actorId,
      action: `school.verification_${status}`,
      subjectType: 'School',
      subjectId: schoolId,
      reason,
    });
    return rows[0];
  } catch (error) {
    wrapDbError('updateSchoolVerification', error);
  }
}

export async function updateTeacherVerification(
  profileId: number,
  status: string,
  actorId: number,
  reason: string | null,
) {
  try {
    const rows = await db
      .update(teacherProfiles)
      .set({ verificationStatus: status })
      .where(eq(teacherProfiles.id, profileId))
      .returning();
    if (rows.length === 0) return null;

    await db.insert(auditLogs).values({
      actorId,
      action: `teacher.verification_${status}`,
      subjectType: 'TeacherProfile',
      subjectId: profileId,
      reason,
    });
    return rows[0];
  } catch (error) {
    wrapDbError('updateTeacherVerification', error);
  }
}

export async function listRecentAuditLogs(limit = 10) {
  try {
    return await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  } catch (error) {
    wrapDbError('listRecentAuditLogs', error);
  }
}

export async function listRecentAuditLogsWithActors(limit = 40) {
  try {
    return await db
      .select({
        log: auditLogs,
        actor: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  } catch (error) {
    wrapDbError('listRecentAuditLogsWithActors', error);
  }
}

export async function listAllOffersForAdmin() {
  try {
    return await db
      .select({
        offer: jobOffers,
        school: schools,
        subject: subjects,
        schoolLevel: schoolLevels,
      })
      .from(jobOffers)
      .innerJoin(schools, eq(jobOffers.schoolId, schools.id))
      .leftJoin(subjects, eq(jobOffers.subjectId, subjects.id))
      .leftJoin(schoolLevels, eq(jobOffers.schoolLevelId, schoolLevels.id))
      .orderBy(desc(jobOffers.createdAt));
  } catch (error) {
    wrapDbError('listAllOffersForAdmin', error);
  }
}

export async function moderateOfferStatusAsAdmin(
  offerId: number,
  status: 'published' | 'paused' | 'closed',
  actorId: number,
  reason: string | null,
) {
  try {
    const rows = await db
      .update(jobOffers)
      .set({
        status,
        publishedAt: status === 'published' ? new Date() : undefined,
      })
      .where(eq(jobOffers.id, offerId))
      .returning();
    if (rows.length === 0) return null;

    await db.insert(auditLogs).values({
      actorId,
      action: `offer.status_${status}`,
      subjectType: 'JobOffer',
      subjectId: offerId,
      reason,
    });
    return rows[0];
  } catch (error) {
    wrapDbError('moderateOfferStatusAsAdmin', error);
  }
}

export async function listAllTeacherDocumentsSummary() {
  try {
    return await db
      .select({
        id: teacherDocuments.id,
        teacherProfileId: teacherDocuments.teacherProfileId,
        type: teacherDocuments.type,
        originalName: teacherDocuments.originalName,
        verificationStatus: teacherDocuments.verificationStatus,
        createdAt: teacherDocuments.createdAt,
      })
      .from(teacherDocuments)
      .orderBy(desc(teacherDocuments.createdAt));
  } catch (error) {
    wrapDbError('listAllTeacherDocumentsSummary', error);
  }
}

export async function listAllUsersWithSessionCounts() {
  try {
    const now = new Date();
    const [allUsers, activeSessions] = await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db
        .select({
          userId: userSessions.userId,
        })
        .from(userSessions)
        .where(sql`${userSessions.userId} is not null and ${userSessions.expiresAt} > ${now}`),
    ]);

    const counts = new Map<number, number>();
    for (const s of activeSessions) {
      if (s.userId !== null) {
        counts.set(s.userId, (counts.get(s.userId) ?? 0) + 1);
      }
    }

    return allUsers.map((u) => ({
      ...u,
      activeSessionsCount: counts.get(u.id) ?? 0,
    }));
  } catch (error) {
    wrapDbError('listAllUsersWithSessionCounts', error);
  }
}

export async function revokeUserSessionsInDb(targetUserId: number, actorId: number, reason: string | null) {
  try {
    const deleted = await db
      .delete(userSessions)
      .where(eq(userSessions.userId, targetUserId))
      .returning({ id: userSessions.id });

    await db.insert(auditLogs).values({
      actorId,
      action: 'user.sessions_revoked',
      subjectType: 'User',
      subjectId: targetUserId,
      reason: reason || `${deleted.length} session(s) révoquée(s)`,
    });

    return deleted.length;
  } catch (error) {
    wrapDbError('revokeUserSessionsInDb', error);
  }
}

export interface DbExplorerTable {
  tableName: string;
  label: string;
  totalCount: number;
  columns: string[];
  rows: string[][];
}

function formatExplorerCell(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (val instanceof Date) {
    return val.toISOString().replace('T', ' ').slice(0, 19);
  }
  if (Array.isArray(val) || typeof val === 'object') {
    const json = JSON.stringify(val);
    return json.length > 90 ? `${json.slice(0, 87)}…` : json;
  }
  const str = String(val);
  return str.length > 90 ? `${str.slice(0, 87)}…` : str;
}

export async function getAdminDatabaseExplorerData(): Promise<DbExplorerTable[]> {
  try {
    const [
      usersRows,
      schoolsRows,
      schoolMembersRows,
      teacherProfilesRows,
      teacherDocsRows,
      subjectsRows,
      levelsRows,
      offersRows,
      appsRows,
      interviewsRows,
      missionsRows,
      convRows,
      msgRows,
      notifRows,
      auditRows,
      sessionRows,
      countsResult,
    ] = await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.id))
        .limit(50),
      db.select().from(schools).orderBy(desc(schools.id)).limit(50),
      db.select().from(schoolMembers).orderBy(desc(schoolMembers.id)).limit(50),
      db
        .select({
          id: teacherProfiles.id,
          userId: teacherProfiles.userId,
          firstName: teacherProfiles.firstName,
          lastName: teacherProfiles.lastName,
          city: teacherProfiles.city,
          yearsExperience: teacherProfiles.yearsExperience,
          isAvailable: teacherProfiles.isAvailable,
          profileCompletion: teacherProfiles.profileCompletion,
          verificationStatus: teacherProfiles.verificationStatus,
        })
        .from(teacherProfiles)
        .orderBy(desc(teacherProfiles.id))
        .limit(50),
      db
        .select({
          id: teacherDocuments.id,
          teacherProfileId: teacherDocuments.teacherProfileId,
          type: teacherDocuments.type,
          originalName: teacherDocuments.originalName,
          mimeType: teacherDocuments.mimeType,
          sizeBytes: teacherDocuments.sizeBytes,
          verificationStatus: teacherDocuments.verificationStatus,
          createdAt: teacherDocuments.createdAt,
        })
        .from(teacherDocuments)
        .orderBy(desc(teacherDocuments.id))
        .limit(50),
      db.select().from(subjects).orderBy(subjects.id).limit(50),
      db.select().from(schoolLevels).orderBy(schoolLevels.id).limit(50),
      db
        .select({
          id: jobOffers.id,
          schoolId: jobOffers.schoolId,
          title: jobOffers.title,
          city: jobOffers.city,
          weeklyHours: jobOffers.weeklyHours,
          salaryMinFcfa: jobOffers.salaryMinFcfa,
          salaryMaxFcfa: jobOffers.salaryMaxFcfa,
          status: jobOffers.status,
          createdAt: jobOffers.createdAt,
        })
        .from(jobOffers)
        .orderBy(desc(jobOffers.id))
        .limit(50),
      db.select().from(applications).orderBy(desc(applications.id)).limit(50),
      db.select().from(interviews).orderBy(desc(interviews.id)).limit(50),
      db.select().from(missions).orderBy(desc(missions.id)).limit(50),
      db.select().from(conversations).orderBy(desc(conversations.id)).limit(50),
      db.select().from(messages).orderBy(desc(messages.id)).limit(50),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(50),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(50),
      db
        .select({
          idPrefix: sql<string>`left(${userSessions.id}, 8) || '…'`,
          userId: userSessions.userId,
          expiresAt: userSessions.expiresAt,
          updatedAt: userSessions.updatedAt,
        })
        .from(userSessions)
        .orderBy(desc(userSessions.updatedAt))
        .limit(50),
      Promise.all([
        db.select({ c: sql<number>`count(*)::int` }).from(users),
        db.select({ c: sql<number>`count(*)::int` }).from(schools),
        db.select({ c: sql<number>`count(*)::int` }).from(schoolMembers),
        db.select({ c: sql<number>`count(*)::int` }).from(teacherProfiles),
        db.select({ c: sql<number>`count(*)::int` }).from(teacherDocuments),
        db.select({ c: sql<number>`count(*)::int` }).from(subjects),
        db.select({ c: sql<number>`count(*)::int` }).from(schoolLevels),
        db.select({ c: sql<number>`count(*)::int` }).from(jobOffers),
        db.select({ c: sql<number>`count(*)::int` }).from(applications),
        db.select({ c: sql<number>`count(*)::int` }).from(interviews),
        db.select({ c: sql<number>`count(*)::int` }).from(missions),
        db.select({ c: sql<number>`count(*)::int` }).from(conversations),
        db.select({ c: sql<number>`count(*)::int` }).from(messages),
        db.select({ c: sql<number>`count(*)::int` }).from(notifications),
        db.select({ c: sql<number>`count(*)::int` }).from(auditLogs),
        db.select({ c: sql<number>`count(*)::int` }).from(userSessions),
      ]),
    ]);

    const c = countsResult.map((r) => Number(r[0]?.c ?? 0));

    return [
      {
        tableName: 'users',
        label: 'Utilisateurs',
        totalCount: c[0],
        columns: ['id', 'name', 'email', 'role', 'email_verified_at', 'created_at'],
        rows: usersRows.map((r) =>
          [r.id, r.name, r.email, r.role, r.emailVerifiedAt, r.createdAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'schools',
        label: 'Établissements',
        totalCount: c[1],
        columns: ['id', 'name', 'city', 'email', 'verification_status', 'created_at'],
        rows: schoolsRows.map((r) =>
          [r.id, r.name, r.city, r.email, r.verificationStatus, r.createdAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'school_members',
        label: 'Membres établissements',
        totalCount: c[2],
        columns: ['id', 'school_id', 'user_id', 'role'],
        rows: schoolMembersRows.map((r) =>
          [r.id, r.schoolId, r.userId, r.role].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'teacher_profiles',
        label: 'Profils enseignants',
        totalCount: c[3],
        columns: ['id', 'user_id', 'first_name', 'last_name', 'city', 'years_experience', 'profile_completion', 'verification_status'],
        rows: teacherProfilesRows.map((r) =>
          [
            r.id,
            r.userId,
            r.firstName,
            r.lastName,
            r.city,
            r.yearsExperience,
            `${r.profileCompletion}%`,
            r.verificationStatus,
          ].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'teacher_documents',
        label: 'Documents justificatifs',
        totalCount: c[4],
        columns: ['id', 'teacher_profile_id', 'type', 'original_name', 'mime_type', 'size_bytes', 'verification_status'],
        rows: teacherDocsRows.map((r) =>
          [
            r.id,
            r.teacherProfileId,
            r.type,
            r.originalName,
            r.mimeType,
            r.sizeBytes,
            r.verificationStatus,
          ].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'job_offers',
        label: 'Offres de vacation',
        totalCount: c[7],
        columns: ['id', 'school_id', 'title', 'city', 'weekly_hours', 'salary_min_fcfa', 'salary_max_fcfa', 'status'],
        rows: offersRows.map((r) =>
          [
            r.id,
            r.schoolId,
            r.title,
            r.city,
            r.weeklyHours,
            r.salaryMinFcfa,
            r.salaryMaxFcfa,
            r.status,
          ].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'applications',
        label: 'Candidatures',
        totalCount: c[8],
        columns: ['id', 'job_offer_id', 'teacher_profile_id', 'status', 'submitted_at'],
        rows: appsRows.map((r) =>
          [r.id, r.jobOfferId, r.teacherProfileId, r.status, r.submittedAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'interviews',
        label: 'Entretiens',
        totalCount: c[9],
        columns: ['id', 'application_id', 'format', 'scheduled_at', 'status', 'teacher_response'],
        rows: interviewsRows.map((r) =>
          [r.id, r.applicationId, r.format, r.scheduledAt, r.status, r.teacherResponse].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'missions',
        label: 'Missions',
        totalCount: c[10],
        columns: ['id', 'application_id', 'starts_on', 'pay_amount_fcfa', 'payment_frequency', 'status', 'teacher_confirmation'],
        rows: missionsRows.map((r) =>
          [
            r.id,
            r.applicationId,
            r.startsOn,
            r.payAmountFcfa,
            r.paymentFrequency,
            r.status,
            r.teacherConfirmation,
          ].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'conversations',
        label: 'Conversations',
        totalCount: c[11],
        columns: ['id', 'application_id', 'school_id', 'teacher_profile_id', 'last_message_at'],
        rows: convRows.map((r) =>
          [r.id, r.applicationId, r.schoolId, r.teacherProfileId, r.lastMessageAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'messages',
        label: 'Messages',
        totalCount: c[12],
        columns: ['id', 'conversation_id', 'sender_id', 'body', 'read_at', 'created_at'],
        rows: msgRows.map((r) =>
          [r.id, r.conversationId, r.senderId, r.body, r.readAt, r.createdAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'notifications',
        label: 'Notifications',
        totalCount: c[13],
        columns: ['id', 'user_id', 'title', 'type', 'read_at', 'created_at'],
        rows: notifRows.map((r) =>
          [r.id, r.userId, r.title, r.type, r.readAt, r.createdAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'subjects',
        label: 'Matières',
        totalCount: c[5],
        columns: ['id', 'name', 'slug'],
        rows: subjectsRows.map((r) => [r.id, r.name, r.slug].map(formatExplorerCell)),
      },
      {
        tableName: 'school_levels',
        label: 'Niveaux scolaires',
        totalCount: c[6],
        columns: ['id', 'name', 'slug'],
        rows: levelsRows.map((r) => [r.id, r.name, r.slug].map(formatExplorerCell)),
      },
      {
        tableName: 'audit_logs',
        label: 'Journal d’audit',
        totalCount: c[14],
        columns: ['id', 'actor_id', 'action', 'subject_type', 'subject_id', 'reason', 'created_at'],
        rows: auditRows.map((r) =>
          [r.id, r.actorId, r.action, r.subjectType, r.subjectId, r.reason, r.createdAt].map(formatExplorerCell),
        ),
      },
      {
        tableName: 'user_sessions',
        label: 'Sessions (masquées)',
        totalCount: c[15],
        columns: ['id_prefix', 'user_id', 'expires_at', 'updated_at'],
        rows: sessionRows.map((r) =>
          [r.idPrefix, r.userId, r.expiresAt, r.updatedAt].map(formatExplorerCell),
        ),
      },
    ];
  } catch (error) {
    wrapDbError('getAdminDatabaseExplorerData', error);
  }
}


