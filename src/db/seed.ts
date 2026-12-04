import crypto from 'node:crypto';
import { count } from 'drizzle-orm';
import { db } from './index.js';
import {
  applications,
  conversations,
  interviews,
  jobOffers,
  messages,
  notifications,
  schoolLevels,
  schoolMembers,
  schools,
  subjects,
  teacherDocuments,
  teacherProfiles,
  users,
} from './schema.js';

let seededPromise: Promise<void> | null = null;

export function ensureSampleDataSeeded(): Promise<void> {
  if (!seededPromise) {
    seededPromise = runLazySeed().catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  return seededPromise;
}

async function runLazySeed(): Promise<void> {
  try {
    const existingSchools = await db.select({ total: count() }).from(schools);
    if ((existingSchools[0]?.total ?? 0) > 0) {
      return;
    }

    const now = new Date();
    const subjectRows = await db.select().from(subjects);
    const levelRows = await db.select().from(schoolLevels);
    const bySlug = (list: Array<{ id: number; slug: string }>, slug: string, fallback: number) =>
      list.find((item) => item.slug === slug)?.id ?? fallback;

    const mathId = bySlug(subjectRows, 'mathematiques', 1);
    const frId = bySlug(subjectRows, 'francais', 2);
    const enId = bySlug(subjectRows, 'anglais', 3);
    const histId = bySlug(subjectRows, 'histoire-geographie', 5);
    const physId = bySlug(subjectRows, 'physique-chimie', 7);
    const infoId = bySlug(subjectRows, 'informatique', 8);

    const collegeId = bySlug(levelRows, 'college', 3);
    const lyceeId = bySlug(levelRows, 'lycee', 4);

    // Seed sample Dakar users (non-loginable demo placeholders, auth happens via Google Sign-In)
    const [adminUser] = await db
      .insert(users)
      .values({
        uid: 'seed-admin-eduvac',
        name: 'Administrateur EduVac',
        email: 'admin@eduvac.sn',
        role: 'platform_admin',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    const [schoolUser1] = await db
      .insert(users)
      .values({
        uid: 'seed-school-1',
        name: 'Cheikh Diop',
        email: 'ecole@eduvac.sn',
        role: 'school_manager',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    const [schoolUser2] = await db
      .insert(users)
      .values({
        uid: 'seed-school-2',
        name: 'Mariama Ba',
        email: 'ecole.attente@eduvac.sn',
        role: 'school_manager',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    const [teacherUser1] = await db
      .insert(users)
      .values({
        uid: 'seed-teacher-1',
        name: 'Awa Ndiaye',
        email: 'prof@eduvac.sn',
        role: 'teacher',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    const [teacherUser2] = await db
      .insert(users)
      .values({
        uid: 'seed-teacher-2',
        name: 'Moussa Diallo',
        email: 'prof2@eduvac.sn',
        role: 'teacher',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    const [teacherUser3] = await db
      .insert(users)
      .values({
        uid: 'seed-teacher-3',
        name: 'Fatou Sarr',
        email: 'prof3@eduvac.sn',
        role: 'teacher',
        emailVerifiedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (!adminUser || !schoolUser1 || !schoolUser2 || !teacherUser1 || !teacherUser2 || !teacherUser3) {
      return;
    }

    const [school1] = await db
      .insert(schools)
      .values({
        name: 'Lycée Excellence Dakar',
        slug: 'lycee-excellence-dakar',
        email: 'ecole@eduvac.sn',
        phone: '+221 33 821 45 10',
        city: 'Dakar',
        address: 'Plateau, Avenue Léopold Sédar Senghor',
        verificationStatus: 'verified',
        verifiedBy: adminUser.id,
        verifiedAt: now,
      })
      .returning();

    const [school2] = await db
      .insert(schools)
      .values({
        name: 'Collège Les Flamboyants',
        slug: 'college-les-flamboyants',
        email: 'ecole.attente@eduvac.sn',
        phone: '+221 77 540 12 88',
        city: 'Dakar',
        address: 'Parcelles Assainies Unité 14',
        verificationStatus: 'pending',
      })
      .returning();

    await db.insert(schoolMembers).values([
      { schoolId: school1.id, userId: schoolUser1.id, role: 'owner' },
      { schoolId: school2.id, userId: schoolUser2.id, role: 'owner' },
    ]);

    const [profile1] = await db
      .insert(teacherProfiles)
      .values({
        userId: teacherUser1.id,
        firstName: 'Awa',
        lastName: 'Ndiaye',
        phone: '+221 77 612 34 90',
        city: 'Dakar',
        biography:
          'Professeure certifiée en Mathématiques et Physique-Chimie avec 6 ans d’expérience en classes de Seconde à Terminale S à Dakar.',
        yearsExperience: 6,
        mobilityRadiusKm: '15',
        mobilityAreas: ['Plateau', 'Mermoz', 'Sacré-Cœur', 'Point E'],
        isAvailable: true,
        profileCompletion: 100,
        verificationStatus: 'verified',
        subjectIds: [mathId, physId],
        schoolLevelIds: [collegeId, lyceeId],
        availabilities: [
          { id: 1, weekday: 1, startsAt: '08:00', endsAt: '13:00' },
          { id: 2, weekday: 3, startsAt: '14:00', endsAt: '18:00' },
          { id: 3, weekday: 5, startsAt: '08:00', endsAt: '12:00' },
        ],
      })
      .returning();

    await db.insert(teacherProfiles).values([
      {
        userId: teacherUser2.id,
        firstName: 'Moussa',
        lastName: 'Diallo',
        phone: '+221 78 301 99 22',
        city: 'Dakar',
        biography:
          'Enseignant vacataire de Français et Histoire-Géographie, spécialisé dans la préparation au BFEM et au Baccalauréat.',
        yearsExperience: 4,
        mobilityRadiusKm: '20',
        mobilityAreas: ['Yoff', 'Almadies', 'Ngor', 'Ouakam'],
        isAvailable: true,
        profileCompletion: 100,
        verificationStatus: 'verified',
        subjectIds: [frId, histId],
        schoolLevelIds: [collegeId, lyceeId],
        availabilities: [
          { id: 4, weekday: 2, startsAt: '08:00', endsAt: '17:00' },
          { id: 5, weekday: 4, startsAt: '08:00', endsAt: '17:00' },
        ],
      },
      {
        userId: teacherUser3.id,
        firstName: 'Fatou',
        lastName: 'Sarr',
        phone: '+221 76 445 81 09',
        city: 'Pikine',
        biography: 'Professeure d’Anglais diplômée de l’UCAD, disponible pour remplacements urgents.',
        yearsExperience: 2,
        mobilityRadiusKm: '12',
        mobilityAreas: ['Pikine', 'Guédiawaye', 'Dakar'],
        isAvailable: true,
        profileCompletion: 100,
        verificationStatus: 'pending_review',
        subjectIds: [enId],
        schoolLevelIds: [collegeId],
        availabilities: [{ id: 6, weekday: 1, startsAt: '09:00', endsAt: '16:00' }],
      },
    ]);

    const samplePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF',
      'utf-8',
    );
    const [doc1] = await db
      .insert(teacherDocuments)
      .values({
        teacherProfileId: profile1.id,
        type: 'cv',
        originalName: 'CV_Awa_Ndiaye_Mathematiques.pdf',
        mimeType: 'application/pdf',
        sizeBytes: samplePdf.length,
        verificationStatus: 'verified',
        contentBase64: samplePdf.toString('base64'),
      })
      .returning();

    const futureDate = (days: number): string =>
      new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);

    const [offer1] = await db
      .insert(jobOffers)
      .values({
        schoolId: school1.id,
        createdBy: schoolUser1.id,
        title: 'Professeur vacataire de Mathématiques (Terminale S)',
        description:
          'Remplacement de 6 semaines en classes de Terminale S et Première S. Suivi du programme officiel sénégalais, préparation aux devoirs surveillés et correction des copies.',
        subjectId: mathId,
        schoolLevelId: lyceeId,
        city: 'Dakar',
        address: 'Plateau, Dakar',
        weeklyHours: 14,
        salaryMinFcfa: 180000,
        salaryMaxFcfa: 240000,
        startsOn: futureDate(7),
        applicationDeadline: futureDate(20),
        status: 'published',
        publishedAt: now,
      })
      .returning();

    await db.insert(jobOffers).values([
      {
        schoolId: school1.id,
        createdBy: schoolUser1.id,
        title: 'Professeur de Français — Collège (4e / 3e)',
        description:
          'Intervention hebdomadaire pour renforcer la rédaction et la préparation au BFEM auprès de deux classes de 3e au sein de notre établissement.',
        subjectId: frId,
        schoolLevelId: collegeId,
        city: 'Dakar',
        address: 'Plateau, Dakar',
        weeklyHours: 10,
        salaryMinFcfa: 140000,
        salaryMaxFcfa: 185000,
        startsOn: futureDate(10),
        applicationDeadline: futureDate(25),
        status: 'published',
        publishedAt: now,
      },
      {
        schoolId: school1.id,
        createdBy: schoolUser1.id,
        title: 'Enseignant d’Informatique & Algorithmique',
        description:
          'Encadrement des travaux pratiques d’informatique et d’initiation à la programmation pour les classes de Seconde et Première.',
        subjectId: infoId,
        schoolLevelId: lyceeId,
        city: 'Dakar',
        address: 'Plateau, Dakar',
        weeklyHours: 8,
        salaryMinFcfa: 160000,
        startsOn: futureDate(14),
        applicationDeadline: futureDate(30),
        status: 'draft',
      },
    ]);

    const [app1] = await db
      .insert(applications)
      .values({
        jobOfferId: offer1.id,
        teacherProfileId: profile1.id,
        teacherDocumentId: doc1.id,
        coverMessage:
          'Bonjour, je suis disponible dès la semaine prochaine pour assurer les cours de Mathématiques en Terminale S.',
        status: 'interview',
      })
      .returning();

    await db.insert(interviews).values({
      applicationId: app1.id,
      scheduledBy: schoolUser1.id,
      scheduledAt: new Date(Date.now() + 2 * 86400_000),
      format: 'in_person',
      locationOrLink: 'Bureau du proviseur — Lycée Excellence Dakar',
      internalNotes: 'Vérifier la disponibilité sur les créneaux du matin.',
      status: 'scheduled',
      teacherResponse: 'pending',
    });

    const [conv1] = await db
      .insert(conversations)
      .values({
        applicationId: app1.id,
        schoolId: school1.id,
        teacherProfileId: profile1.id,
        createdBy: schoolUser1.id,
        participantIds: [teacherUser1.id, schoolUser1.id],
        lastMessageAt: now,
      })
      .returning();

    await db.insert(messages).values({
      conversationId: conv1.id,
      senderId: schoolUser1.id,
      body: 'Bonjour Awa, votre profil retient toute notre attention pour la classe de Terminale S. Pouvons-nous confirmer le créneau d’entretien ?',
    });

    await db.insert(notifications).values({
      id: crypto.randomUUID(),
      userId: adminUser.id,
      title: 'Nouvelle demande de validation',
      message: 'Collège Les Flamboyants attend une vérification.',
      url: '/dashboard',
      type: 'school_pending',
    });
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
