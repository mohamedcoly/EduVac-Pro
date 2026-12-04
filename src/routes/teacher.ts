import multer from 'multer';
import { Router } from 'express';
import {
  addNotification,
  addTeacherDocument,
  createApplication,
  getApplicationById,
  getInterviewById,
  getMissionById,
  getOfferWithDetails,
  getSchoolMemberUserIds,
  getTeacherDocumentById,
  getTeacherProfileByUserId,
  getUserSchools,
  hasAppliedToOffer,
  listApplicationsForTeacher,
  listPublishedOffers,
  listSchoolLevels,
  listSubjects,
  listTeacherDocuments,
  respondToInterview,
  respondToMission,
  updateApplicationStatus,
  updateTeacherProfile,
} from '../db/repository.js';
import type { StoredAvailability } from '../db/schema.js';
import { isAuthorizedAdmin, requireRole, requireVerified, setFlashErrors, setFlashStatus } from '../middleware/auth.js';

export const teacherRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

teacherRouter.get('/mon-profil', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!profile) {
      res.redirect('/onboarding');
      return;
    }
    const [documents, subjects, schoolLevels] = await Promise.all([
      listTeacherDocuments(profile.id),
      listSubjects(),
      listSchoolLevels(),
    ]);
    res.render('teachers/profile', { profile, documents, subjects, schoolLevels });
  } catch (error) {
    console.error('Error loading teacher profile:', error);
    res.status(500).send('Erreur lors du chargement du profil enseignant.');
  }
});

teacherRouter.put('/mon-profil', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!profile) {
      res.status(404).send('Profil enseignant introuvable.');
      return;
    }

    const body = req.body as Record<string, unknown>;
    const firstName = String(body.first_name ?? '').trim();
    const lastName = String(body.last_name ?? '').trim();
    const phone = String(body.phone ?? '').trim() || null;
    const city = String(body.city ?? '').trim();
    const biography = String(body.biography ?? '').trim() || null;
    const yearsExperience = Number(body.years_experience ?? 0);
    const mobilityRadiusKm = String(body.mobility_radius_km ?? '').trim() || null;
    const isAvailable = body.is_available === '1' || body.is_available === 'on' || body.is_available === true;
    const mobilityAreasText = String(body.mobility_areas_text ?? '');

    const errors: string[] = [];
    if (!firstName || !lastName) errors.push('Le prénom et le nom sont requis.');
    if (!city) errors.push('La ville est requise.');
    if (Number.isNaN(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
      errors.push('Le nombre d’années d’expérience doit être compris entre 0 et 60.');
    }

    const toNumberArray = (val: unknown): number[] => {
      if (Array.isArray(val)) return val.map(Number).filter((n) => !Number.isNaN(n));
      if (typeof val === 'string' && val !== '') return [Number(val)].filter((n) => !Number.isNaN(n));
      return [];
    };

    const subjectIds = toNumberArray(body.subject_ids);
    const schoolLevelIds = toNumberArray(body.school_level_ids);

    const rawAvail = Array.isArray(body.availabilities) ? body.availabilities : [];
    const nextAvailabilities: StoredAvailability[] = [];
    let slotIdx = 1;
    for (const item of rawAvail) {
      if (!item || typeof item !== 'object') continue;
      const slot = item as Record<string, string>;
      const hasAny = Boolean(slot.weekday || slot.starts_at || slot.ends_at);
      if (!hasAny) continue;
      const weekday = Number(slot.weekday);
      if (!weekday || weekday < 1 || weekday > 7 || !slot.starts_at || !slot.ends_at || slot.ends_at <= slot.starts_at) {
        errors.push('Chaque créneau de disponibilité doit contenir un jour valide et une heure de fin postérieure au début.');
        break;
      }
      nextAvailabilities.push({
        id: slotIdx++,
        weekday,
        startsAt: slot.starts_at,
        endsAt: slot.ends_at,
      });
    }

    if (errors.length > 0) {
      setFlashErrors(req, errors);
      res.redirect('/mon-profil');
      return;
    }

    const areas = Array.from(
      new Set(
        mobilityAreasText
          .split(/\r\n|\r|\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );

    await updateTeacherProfile(profile.id, {
      firstName,
      lastName,
      phone,
      city,
      biography,
      yearsExperience,
      mobilityRadiusKm,
      mobilityAreas: areas,
      isAvailable,
      subjectIds,
      schoolLevelIds,
      availabilities: nextAvailabilities,
      currentStatus: profile.verificationStatus,
    });

    setFlashStatus(req, 'Votre profil enseignant a été mis à jour.');
    res.redirect('/mon-profil');
  } catch (error) {
    console.error('Error updating teacher profile:', error);
    setFlashErrors(req, ['Impossible de sauvegarder le profil pour le moment.']);
    res.redirect('/mon-profil');
  }
});

teacherRouter.post('/mes-documents', requireVerified, requireRole('teacher', 'platform_admin'), upload.single('document'), async (req, res) => {
  try {
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!profile) {
      res.status(404).send('Profil enseignant introuvable.');
      return;
    }
    const file = req.file;
    const type = String(req.body.type ?? 'cv');
    if (!file) {
      setFlashErrors(req, ['Veuillez sélectionner un fichier PDF, DOC ou DOCX.']);
      res.redirect('/mon-profil');
      return;
    }
    if (!['cv', 'diploma', 'certificate', 'identity', 'other'].includes(type)) {
      setFlashErrors(req, ['Type de document invalide.']);
      res.redirect('/mon-profil');
      return;
    }

    await addTeacherDocument({
      teacherProfileId: profile.id,
      type,
      originalName: file.originalname,
      mimeType: file.mimetype || 'application/octet-stream',
      sizeBytes: file.size,
      contentBuffer: file.buffer,
    });

    setFlashStatus(req, 'Document ajouté. Il reste privé et pourra être vérifié par l’équipe EduVac Pro.');
    res.redirect('/mon-profil');
  } catch (error) {
    console.error('Error uploading document:', error);
    setFlashErrors(req, ['Erreur lors de l’envoi du document.']);
    res.redirect('/mon-profil');
  }
});

teacherRouter.get('/documents/:id/download', requireVerified, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getTeacherDocumentById(docId);
    if (!doc) {
      res.status(404).send('Document introuvable.');
      return;
    }

    const user = req.currentUser!;
    let authorized = false;
    if (isAuthorizedAdmin(user)) {
      authorized = true;
    } else if (user.role === 'teacher') {
      const profile = await getTeacherProfileByUserId(user.id);
      authorized = profile?.id === doc.teacherProfileId;
    } else {
      const userSchoolIds = (await getUserSchools(user.id)).map((s) => s.id);
      const schoolApps = await listApplicationsForTeacher(doc.teacherProfileId);
      authorized = schoolApps.some(
        (item) => item.application.teacherDocumentId === doc.id && userSchoolIds.includes(item.offer.schoolId),
      );
    }

    if (!authorized) {
      res.status(403).send('Accès refusé à ce document privé.');
      return;
    }

    const safeName = doc.originalName.replace(/[^A-Za-z0-9._-]/g, '_');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(Buffer.from(doc.contentBase64, 'base64'));
  } catch (error) {
    console.error('Error downloading document:', error);
    res.status(500).send('Erreur lors du téléchargement du document.');
  }
});

teacherRouter.get('/offres', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const cityFilter = String(req.query.city ?? '').trim();
    const subjectFilter = req.query.subject_id ? Number(req.query.subject_id) : null;
    const levelFilter = req.query.school_level_id ? Number(req.query.school_level_id) : null;

    const [offers, subjects, schoolLevels] = await Promise.all([
      listPublishedOffers({ city: cityFilter, subjectId: subjectFilter, levelId: levelFilter }),
      listSubjects(),
      listSchoolLevels(),
    ]);

    res.render('teachers/offers/index', {
      offers,
      subjects,
      schoolLevels,
      filters: {
        city: cityFilter,
        subject_id: req.query.subject_id ? String(req.query.subject_id) : '',
        school_level_id: req.query.school_level_id ? String(req.query.school_level_id) : '',
      },
    });
  } catch (error) {
    console.error('Error loading offers:', error);
    res.status(500).send('Erreur lors du chargement des offres.');
  }
});

teacherRouter.get('/offres/:id', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const details = await getOfferWithDetails(Number(req.params.id));
    if (!details || details.offer.status !== 'published' || details.school.verificationStatus !== 'verified') {
      res.status(404).send('Offre introuvable.');
      return;
    }
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!profile) {
      res.redirect('/onboarding');
      return;
    }
    const [docs, hasApplied] = await Promise.all([
      listTeacherDocuments(profile.id),
      hasAppliedToOffer(details.offer.id, profile.id),
    ]);
    const cvDocs = docs.filter((d) => d.type === 'cv');

    res.render('teachers/offers/show', {
      offer: details.offer,
      school: details.school,
      subject: details.subject,
      schoolLevel: details.schoolLevel,
      profile,
      cvDocs,
      hasApplied,
    });
  } catch (error) {
    console.error('Error loading offer details:', error);
    res.status(500).send('Erreur lors du chargement de l’offre.');
  }
});

teacherRouter.post('/offres/:id/candidater', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const details = await getOfferWithDetails(Number(req.params.id));
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!details || !profile || details.offer.status !== 'published') {
      res.status(404).send('Offre introuvable.');
      return;
    }
    const offer = details.offer;
    if (profile.verificationStatus !== 'verified' || !profile.isAvailable) {
      setFlashErrors(req, ['Votre profil doit être vérifié et disponible pour candidater.']);
      res.redirect(`/offres/${offer.id}`);
      return;
    }

    if (await hasAppliedToOffer(offer.id, profile.id)) {
      setFlashErrors(req, ['Vous avez déjà candidaté à cette offre.']);
      res.redirect(`/offres/${offer.id}`);
      return;
    }

    const docId = Number(req.body.teacher_document_id);
    const doc = await getTeacherDocumentById(docId);
    if (!doc || doc.teacherProfileId !== profile.id || doc.type !== 'cv') {
      setFlashErrors(req, ['Sélectionnez un CV de votre propre profil.']);
      res.redirect(`/offres/${offer.id}`);
      return;
    }

    await createApplication({
      jobOfferId: offer.id,
      teacherProfileId: profile.id,
      teacherDocumentId: doc.id,
      coverMessage: String(req.body.cover_message ?? '').trim().slice(0, 3000) || null,
    });

    const memberIds = await getSchoolMemberUserIds(offer.schoolId);
    await Promise.all(
      memberIds.map((uid) =>
        addNotification(
          uid,
          'Nouvelle candidature',
          `Un enseignant vient de candidater à « ${offer.title} ».`,
          '/etablissement/candidatures',
          'application_submitted',
        ),
      ),
    );

    setFlashStatus(req, 'Votre candidature a été transmise.');
    res.redirect(`/offres/${offer.id}`);
  } catch (error) {
    console.error('Error submitting application:', error);
    setFlashErrors(req, ['Impossible d’enregistrer votre candidature pour le moment.']);
    res.redirect(`/offres/${req.params.id}`);
  }
});

teacherRouter.get('/mes-candidatures', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!profile) {
      res.redirect('/onboarding');
      return;
    }
    const applications = await listApplicationsForTeacher(profile.id);
    res.render('applications/index', { applications, isTeacher: true });
  } catch (error) {
    console.error('Error listing applications:', error);
    res.status(500).send('Erreur lors du chargement des candidatures.');
  }
});

teacherRouter.patch('/mes-candidatures/:id/retirer', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const app = await getApplicationById(Number(req.params.id));
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!app || !profile || app.teacherProfileId !== profile.id) {
      res.status(403).send('Action non autorisée.');
      return;
    }
    await updateApplicationStatus(app.id, 'withdrawn');
    setFlashStatus(req, 'Votre candidature a été retirée.');
    res.redirect('/mes-candidatures');
  } catch (error) {
    console.error('Error withdrawing application:', error);
    setFlashErrors(req, ['Impossible de retirer la candidature.']);
    res.redirect('/mes-candidatures');
  }
});

teacherRouter.patch('/mes-entretiens/:id/repondre', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const interview = await getInterviewById(Number(req.params.id));
    if (!interview) {
      res.status(404).send('Entretien introuvable.');
      return;
    }
    const app = await getApplicationById(interview.applicationId);
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!app || !profile || app.teacherProfileId !== profile.id) {
      res.status(403).send('Action non autorisée.');
      return;
    }
    if (interview.status !== 'scheduled' || interview.teacherResponse !== 'pending') {
      setFlashErrors(req, ['Cet entretien a déjà reçu une réponse ou n’est plus actif.']);
      res.redirect('/mes-candidatures');
      return;
    }

    const response = String(req.body.teacher_response ?? '');
    const note = String(req.body.teacher_response_note ?? '').trim().slice(0, 2000) || null;
    if (!['accepted', 'declined', 'reschedule_requested'].includes(response)) {
      setFlashErrors(req, ['Réponse invalide.']);
      res.redirect('/mes-candidatures');
      return;
    }
    if (response === 'reschedule_requested' && !note) {
      setFlashErrors(req, ['Précisez brièvement vos disponibilités ou le motif de report.']);
      res.redirect('/mes-candidatures');
      return;
    }

    await respondToInterview(interview.id, response, note);
    await addNotification(
      interview.scheduledBy,
      'Réponse à un entretien',
      'L’enseignant a répondu à votre invitation d’entretien.',
      '/etablissement/candidatures',
      'interview_teacher_response',
    );

    setFlashStatus(req, 'Votre réponse à l’entretien a été enregistrée.');
    res.redirect('/mes-candidatures');
  } catch (error) {
    console.error('Error responding to interview:', error);
    setFlashErrors(req, ['Impossible d’enregistrer votre réponse.']);
    res.redirect('/mes-candidatures');
  }
});

teacherRouter.patch('/mes-missions/:id/repondre', requireVerified, requireRole('teacher', 'platform_admin'), async (req, res) => {
  try {
    const mission = await getMissionById(Number(req.params.id));
    if (!mission) {
      res.status(404).send('Mission introuvable.');
      return;
    }
    const app = await getApplicationById(mission.applicationId);
    const profile = await getTeacherProfileByUserId(req.currentUser!.id);
    if (!app || !profile || app.teacherProfileId !== profile.id) {
      res.status(403).send('Action non autorisée.');
      return;
    }
    if (mission.status !== 'planned' || mission.teacherConfirmation !== 'pending') {
      setFlashErrors(req, ['Cette proposition n’est plus en attente de réponse.']);
      res.redirect('/mes-candidatures');
      return;
    }

    const decision = String(req.body.teacher_confirmation ?? '');
    if (!['accepted', 'declined'].includes(decision)) {
      setFlashErrors(req, ['Décision invalide.']);
      res.redirect('/mes-candidatures');
      return;
    }

    const note = String(req.body.teacher_response_note ?? '').trim().slice(0, 2000) || null;
    await respondToMission(mission.id, decision as 'accepted' | 'declined', note);
    await addNotification(
      mission.proposedBy,
      'Réponse à la proposition de mission',
      decision === 'accepted'
        ? 'L’enseignant a accepté la mission proposée.'
        : 'L’enseignant a décliné la proposition de mission.',
      '/etablissement/candidatures',
      'mission_teacher_response',
    );

    setFlashStatus(
      req,
      decision === 'accepted'
        ? 'Mission acceptée. Elle est maintenant active.'
        : 'Proposition de mission déclinée.',
    );
    res.redirect('/mes-candidatures');
  } catch (error) {
    console.error('Error responding to mission:', error);
    setFlashErrors(req, ['Impossible d’enregistrer votre décision.']);
    res.redirect('/mes-candidatures');
  }
});
