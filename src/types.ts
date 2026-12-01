export type UserRole = 'teacher' | 'school_manager' | 'school_recruiter' | 'platform_admin';

export type VerificationStatus = 'incomplete' | 'pending_review' | 'pending' | 'verified' | 'rejected' | 'suspended';

export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface Subject {
  id: number;
  name: string;
  slug: string;
}

export interface SchoolLevel {
  id: number;
  name: string;
  slug: string;
}

export interface TeacherAvailability {
  id: number;
  teacherProfileId: number;
  weekday: number; // 1 = Monday .. 7 = Sunday
  startsAt: string; // HH:mm
  endsAt: string; // HH:mm
}

export type DocumentType = 'cv' | 'diploma' | 'certificate' | 'identity' | 'other';

export interface TeacherDocument {
  id: number;
  teacherProfileId: number;
  type: DocumentType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  contentBuffer: Buffer;
  createdAt: Date;
}

export interface TeacherProfile {
  id: number;
  userId: number;
  firstName: string;
  lastName: string;
  phone: string | null;
  city: string;
  biography: string | null;
  yearsExperience: number;
  mobilityRadiusKm: string | null;
  mobilityAreas: string[];
  isAvailable: boolean;
  profileCompletion: number;
  verificationStatus: VerificationStatus;
  subjectIds: number[];
  schoolLevelIds: number[];
  availabilities: TeacherAvailability[];
}

export interface School {
  id: number;
  name: string;
  slug: string;
  email: string;
  phone: string | null;
  city: string;
  address: string | null;
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'suspended';
  verifiedBy: number | null;
  verifiedAt: Date | null;
  createdAt: Date;
}

export interface SchoolMember {
  id: number;
  schoolId: number;
  userId: number;
  role: 'owner' | 'recruiter';
}

export type JobOfferStatus = 'draft' | 'published' | 'paused' | 'closed';

export interface JobOffer {
  id: number;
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
  startsOn: string | null; // YYYY-MM-DD
  applicationDeadline: string | null; // YYYY-MM-DD
  status: JobOfferStatus;
  publishedAt: Date | null;
  createdAt: Date;
}

export type ApplicationStatus = 'submitted' | 'shortlisted' | 'interview' | 'selected' | 'rejected' | 'withdrawn';

export interface Application {
  id: number;
  jobOfferId: number;
  teacherProfileId: number;
  teacherDocumentId: number | null;
  coverMessage: string | null;
  status: ApplicationStatus;
  submittedAt: Date;
}

export type InterviewFormat = 'in_person' | 'online' | 'phone';
export type InterviewStatus = 'scheduled' | 'completed' | 'cancelled';
export type InterviewTeacherResponse = 'pending' | 'accepted' | 'declined' | 'reschedule_requested';

export interface Interview {
  id: number;
  applicationId: number;
  scheduledBy: number;
  scheduledAt: Date;
  format: InterviewFormat;
  locationOrLink: string | null;
  internalNotes: string | null;
  status: InterviewStatus;
  teacherResponse: InterviewTeacherResponse;
  teacherResponseNote: string | null;
  respondedAt: Date | null;
}

export type PaymentFrequency = 'hourly' | 'weekly' | 'monthly' | 'fixed';
export type MissionStatus = 'planned' | 'active' | 'completed' | 'cancelled';
export type MissionConfirmation = 'pending' | 'accepted' | 'declined';

export interface Mission {
  id: number;
  applicationId: number;
  proposedBy: number;
  startsOn: string;
  endsOn: string | null;
  weeklyHours: number | null;
  payAmountFcfa: number;
  paymentFrequency: PaymentFrequency;
  scheduleDetails: string | null;
  workplaceAddress: string | null;
  missionDescription: string;
  status: MissionStatus;
  teacherConfirmation: MissionConfirmation;
  teacherResponseNote: string | null;
  confirmedAt: Date | null;
}

export interface Conversation {
  id: number;
  applicationId: number;
  schoolId: number;
  teacherProfileId: number;
  createdBy: number;
  participantIds: number[];
  lastReadByUser: Map<number, Date>;
  lastMessageAt: Date | null;
  createdAt: Date;
}

export interface Message {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface AppNotification {
  id: string;
  userId: number;
  title: string;
  message: string;
  url: string;
  type: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface AuditLog {
  id: number;
  actorId: number;
  action: string;
  subjectType: string;
  subjectId: number;
  reason: string | null;
  createdAt: Date;
}
