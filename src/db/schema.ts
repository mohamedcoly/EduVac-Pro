import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface StoredAvailability {
  id: number;
  weekday: number;
  startsAt: string;
  endsAt: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('teacher'),
  emailVerifiedAt: timestamp('email_verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
});

export const schoolLevels = pgTable('school_levels', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
});

export const teacherProfiles = pgTable('teacher_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  phone: text('phone'),
  city: text('city').notNull().default('Dakar'),
  biography: text('biography'),
  yearsExperience: integer('years_experience').notNull().default(0),
  mobilityRadiusKm: text('mobility_radius_km'),
  mobilityAreas: jsonb('mobility_areas').$type<string[]>().notNull().default([]),
  isAvailable: boolean('is_available').notNull().default(true),
  profileCompletion: integer('profile_completion').notNull().default(0),
  verificationStatus: text('verification_status').notNull().default('incomplete'),
  subjectIds: jsonb('subject_ids').$type<number[]>().notNull().default([]),
  schoolLevelIds: jsonb('school_level_ids').$type<number[]>().notNull().default([]),
  availabilities: jsonb('availabilities').$type<StoredAvailability[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teacherDocuments = pgTable('teacher_documents', {
  id: serial('id').primaryKey(),
  teacherProfileId: integer('teacher_profile_id')
    .references(() => teacherProfiles.id)
    .notNull(),
  type: text('type').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  verificationStatus: text('verification_status').notNull().default('pending'),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  email: text('email').notNull(),
  phone: text('phone'),
  city: text('city').notNull().default('Dakar'),
  address: text('address'),
  verificationStatus: text('verification_status').notNull().default('pending'),
  verifiedBy: integer('verified_by').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const schoolMembers = pgTable('school_members', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  role: text('role').notNull().default('owner'),
});

export const jobOffers = pgTable('job_offers', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id)
    .notNull(),
  createdBy: integer('created_by')
    .references(() => users.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id)
    .notNull(),
  schoolLevelId: integer('school_level_id')
    .references(() => schoolLevels.id)
    .notNull(),
  city: text('city').notNull(),
  address: text('address'),
  weeklyHours: integer('weekly_hours'),
  salaryMinFcfa: integer('salary_min_fcfa'),
  salaryMaxFcfa: integer('salary_max_fcfa'),
  startsOn: text('starts_on'),
  applicationDeadline: text('application_deadline'),
  status: text('status').notNull().default('draft'),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const applications = pgTable('applications', {
  id: serial('id').primaryKey(),
  jobOfferId: integer('job_offer_id')
    .references(() => jobOffers.id)
    .notNull(),
  teacherProfileId: integer('teacher_profile_id')
    .references(() => teacherProfiles.id)
    .notNull(),
  teacherDocumentId: integer('teacher_document_id').references(() => teacherDocuments.id),
  coverMessage: text('cover_message'),
  status: text('status').notNull().default('submitted'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

export const interviews = pgTable('interviews', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id)
    .notNull(),
  scheduledBy: integer('scheduled_by')
    .references(() => users.id)
    .notNull(),
  scheduledAt: timestamp('scheduled_at').notNull(),
  format: text('format').notNull(),
  locationOrLink: text('location_or_link'),
  internalNotes: text('internal_notes'),
  status: text('status').notNull().default('scheduled'),
  teacherResponse: text('teacher_response').notNull().default('pending'),
  teacherResponseNote: text('teacher_response_note'),
  respondedAt: timestamp('responded_at'),
});

export const missions = pgTable('missions', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id)
    .notNull()
    .unique(),
  proposedBy: integer('proposed_by')
    .references(() => users.id)
    .notNull(),
  startsOn: text('starts_on').notNull(),
  endsOn: text('ends_on'),
  weeklyHours: integer('weekly_hours'),
  payAmountFcfa: integer('pay_amount_fcfa').notNull(),
  paymentFrequency: text('payment_frequency').notNull(),
  scheduleDetails: text('schedule_details'),
  workplaceAddress: text('workplace_address'),
  missionDescription: text('mission_description').notNull(),
  status: text('status').notNull().default('planned'),
  teacherConfirmation: text('teacher_confirmation').notNull().default('pending'),
  teacherResponseNote: text('teacher_response_note'),
  confirmedAt: timestamp('confirmed_at'),
});

export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id)
    .notNull()
    .unique(),
  schoolId: integer('school_id')
    .references(() => schools.id)
    .notNull(),
  teacherProfileId: integer('teacher_profile_id')
    .references(() => teacherProfiles.id)
    .notNull(),
  createdBy: integer('created_by')
    .references(() => users.id)
    .notNull(),
  participantIds: jsonb('participant_ids').$type<number[]>().notNull().default([]),
  lastMessageAt: timestamp('last_message_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id)
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id)
    .notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  url: text('url').notNull(),
  type: text('type').notNull(),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id')
    .references(() => users.id)
    .notNull(),
  action: text('action').notNull(),
  subjectType: text('subject_type').notNull(),
  subjectId: integer('subject_id').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  firebaseUid: text('firebase_uid'),
  flashStatus: text('flash_status'),
  flashErrors: jsonb('flash_errors').$type<string[]>().notNull().default([]),
  oldInput: jsonb('old_input').$type<Record<string, unknown>>().notNull().default({}),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  teacherProfile: one(teacherProfiles, {
    fields: [users.id],
    references: [teacherProfiles.userId],
  }),
  schoolMemberships: many(schoolMembers),
  notifications: many(notifications),
}));

export const teacherProfilesRelations = relations(teacherProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [teacherProfiles.userId],
    references: [users.id],
  }),
  documents: many(teacherDocuments),
  applications: many(applications),
}));

export const schoolsRelations = relations(schools, ({ many }) => ({
  members: many(schoolMembers),
  jobOffers: many(jobOffers),
}));

export const jobOffersRelations = relations(jobOffers, ({ one, many }) => ({
  school: one(schools, {
    fields: [jobOffers.schoolId],
    references: [schools.id],
  }),
  subject: one(subjects, {
    fields: [jobOffers.subjectId],
    references: [subjects.id],
  }),
  schoolLevel: one(schoolLevels, {
    fields: [jobOffers.schoolLevelId],
    references: [schoolLevels.id],
  }),
  applications: many(applications),
}));
