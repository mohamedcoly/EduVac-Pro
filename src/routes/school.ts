import { Router } from 'express';
import {
  addNotification,
  cancelInterview,
  createInterview,
  createJobOffer,
  createMission,
  getApplicationById,
  getInterviewById,
  getMissionByApplicationId,
  getOfferWithDetails,
  getSchoolById,
  getTeacherProfileById,
  getUserSchools,
  listAllSchools,
  listApplicationsForSchools,
  listSchoolLevels,
  listSchoolOffers,
  listSubjects,
  listVerifiedAvailableTeachers,
  setOfferStatus,
  updateApplicationStatus,
  updateJobOffer,
} from '../db/repository.js';
import { requireRole, requireVerified, setFlashErrors, setFlashStatus } from '../middleware/auth.js';
import { rankTeachersForOffer } from '../services/matching.js';

export const schoolRouter = Router();

async function getVisibleSchools(userId: number, role: string) {
  if (role === 'platform_admin') return await listAllSchools();
  return await getUserSchools(userId);
}

async function canAccessSchool(userId: number, role: string, schoolId: number): Promise<boolean> {
  if (role === 'platform_admin') return true;
  const schools = await getUserSchools(userId);
  return schools.some((s) => s.id === schoolId);
}

schoolRouter.get(
  '/etablissement/offres',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const visibleSchools = await getVisibleSchools(req.currentUser!.id, req.currentUser!.role);
      const offers = await listSchoolOffers(visibleSchools.map((s) => s.id));
      res.render('schools/offers/index', { offers });
    } catch (error) {
      console.error('Error listing school offers:', error);
      res.status(500).send('Erreur lors du chargement des offres.');
    }
  },
);

schoolRouter.get(
  '/etablissement/offres/creer',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const schools = (await getVisibleSchools(req.currentUser!.id, req.currentUser!.role)).filter(
        (s) => s.verificationStatus === 'verified',
      );
      if (schools.length === 0) {
        setFlashErrors(req, ['Votre établissement doit être vérifié par l’administration avant de créer une offre.']);
        res.redirect('/dashboard');
        return;
      }
      const [subjects, schoolLevels] = await Promise.all([listSubjects(), listSchoolLevels()]);
      res.render('schools/offers/form', { offer: null, schools, subjects, schoolLevels });
    } catch (error) {
      console.error('Error loading create offer form:', error);
      res.status(500).send('Erreur lors du chargement du formulaire.');
    }
  },
);

schoolRouter.post(
  '/etablissement/offres',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const body = req.body as Record<string, string>;
      const schoolId = Number(body.school_id);
      const school = await getSchoolById(schoolId);
      if (
        !school ||
        !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, schoolId)) ||
        school.verificationStatus !== 'verified'
      ) {
        res.status(403).send('Établissement non autorisé ou non vérifié.');
        return;
      }

      const errors: string[] = [];
      const title = (body.title ?? '').trim();
      const description = (body.description ?? '').trim();
      const city = (body.city ?? '').trim();
      if (!title) errors.push('L’intitulé du poste est requis.');
      if (description.length < 30) errors.push('La description doit contenir au moins 30 caractères.');
      if (!city) errors.push('La ville est requise.');

      if (errors.length > 0) {
        setFlashErrors(req, errors, body);
        res.redirect('/etablissement/offres/creer');
        return;
      }

      const offer = await createJobOffer({
        schoolId,
        createdBy: req.currentUser!.id,
        title,
        description,
        subjectId: Number(body.subject_id),
        schoolLevelId: Number(body.school_level_id),
        city,
        address: body.address?.trim() || null,
        weeklyHours: body.weekly_hours ? Number(body.weekly_hours) : null,
        salaryMinFcfa: body.salary_min_fcfa ? Number(body.salary_min_fcfa) : null,
        salaryMaxFcfa: body.salary_max_fcfa ? Number(body.salary_max_fcfa) : null,
        startsOn: body.starts_on || null,
        applicationDeadline: body.application_deadline || null,
      });

      setFlashStatus(req, 'Offre enregistrée en brouillon.');
      res.redirect(`/etablissement/offres/${offer.id}/modifier`);
    } catch (error) {
      console.error('Error creating offer:', error);
      setFlashErrors(req, ['Impossible de créer l’offre.']);
      res.redirect('/etablissement/offres/creer');
    }
  },
);

schoolRouter.get(
  '/etablissement/offres/:id/modifier',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const details = await getOfferWithDetails(Number(req.params.id));
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      const [schools, subjects, schoolLevels] = await Promise.all([
        getVisibleSchools(req.currentUser!.id, req.currentUser!.role),
        listSubjects(),
        listSchoolLevels(),
      ]);
      res.render('schools/offers/form', { offer: details.offer, schools, subjects, schoolLevels });
    } catch (error) {
      console.error('Error loading offer edit form:', error);
      res.status(500).send('Erreur lors du chargement de l’offre.');
    }
  },
);

schoolRouter.put(
  '/etablissement/offres/:id',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const details = await getOfferWithDetails(Number(req.params.id));
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      const body = req.body as Record<string, string>;
      const title = (body.title ?? '').trim();
      const description = (body.description ?? '').trim();
      const city = (body.city ?? '').trim();
      if (!title || description.length < 30 || !city) {
        setFlashErrors(req, ['Veuillez remplir correctement le titre, la ville et la description (30 caractères min.).']);
        res.redirect(`/etablissement/offres/${details.offer.id}/modifier`);
        return;
      }

      await updateJobOffer(details.offer.id, {
        title,
        description,
        subjectId: Number(body.subject_id),
        schoolLevelId: Number(body.school_level_id),
        city,
        address: body.address?.trim() || null,
        weeklyHours: body.weekly_hours ? Number(body.weekly_hours) : null,
        salaryMinFcfa: body.salary_min_fcfa ? Number(body.salary_min_fcfa) : null,
        salaryMaxFcfa: body.salary_max_fcfa ? Number(body.salary_max_fcfa) : null,
        startsOn: body.starts_on || null,
        applicationDeadline: body.application_deadline || null,
      });

      setFlashStatus(req, 'Offre mise à jour.');
      res.redirect(`/etablissement/offres/${details.offer.id}/modifier`);
    } catch (error) {
      console.error('Error updating offer:', error);
      setFlashErrors(req, ['Impossible de mettre à jour l’offre.']);
      res.redirect(`/etablissement/offres/${req.params.id}/modifier`);
    }
  },
);

schoolRouter.patch(
  '/etablissement/offres/:id/publier',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const details = await getOfferWithDetails(Number(req.params.id));
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      if (details.school.verificationStatus !== 'verified') {
        res.status(403).send('Établissement non vérifié.');
        return;
      }
      await setOfferStatus(details.offer.id, 'published');
      setFlashStatus(req, 'Offre publiée. Elle est maintenant visible par les enseignants vérifiés.');
      res.redirect('/etablissement/offres');
    } catch (error) {
      console.error('Error publishing offer:', error);
      setFlashErrors(req, ['Impossible de publier l’offre.']);
      res.redirect('/etablissement/offres');
    }
  },
);

schoolRouter.patch(
  '/etablissement/offres/:id/cloturer',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const details = await getOfferWithDetails(Number(req.params.id));
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      await setOfferStatus(details.offer.id, 'closed');
      setFlashStatus(req, 'Offre clôturée.');
      res.redirect('/etablissement/offres');
    } catch (error) {
      console.error('Error closing offer:', error);
      setFlashErrors(req, ['Impossible de clôturer l’offre.']);
      res.redirect('/etablissement/offres');
    }
  },
);

schoolRouter.get(
  '/etablissement/offres/:id/matching',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const details = await getOfferWithDetails(Number(req.params.id));
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      const matches = await rankTeachersForOffer(details.offer);
      res.render('schools/offers/matching', {
        offer: details.offer,
        school: details.school,
        subject: details.subject,
        schoolLevel: details.schoolLevel,
        matches,
      });
    } catch (error) {
      console.error('Error computing matching:', error);
      res.status(500).send('Erreur lors du calcul du matching.');
    }
  },
);

schoolRouter.get(
  '/etablissement/enseignants',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const subjectId = req.query.subject_id ? Number(req.query.subject_id) : null;
      const levelId = req.query.school_level_id ? Number(req.query.school_level_id) : null;
      const city = String(req.query.city ?? '').trim();
      const minExp = req.query.min_experience ? Number(req.query.min_experience) : null;

      const [rawTeachers, subjects, schoolLevels] = await Promise.all([
        listVerifiedAvailableTeachers({
          q,
          subjectId,
          levelId,
          city,
          minExperience: minExp,
          includeUnverified: req.currentUser!.role === 'platform_admin',
        }),
        listSubjects(),
        listSchoolLevels(),
      ]);

      const subjectMap = new Map(subjects.map((s) => [s.id, s]));
      const levelMap = new Map(schoolLevels.map((l) => [l.id, l]));

      const teachers = rawTeachers.map((profile) => ({
        profile,
        subjects: profile.subjectIds.map((id) => subjectMap.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s)),
        schoolLevels: profile.schoolLevelIds
          .map((id) => levelMap.get(id))
          .filter((l): l is NonNullable<typeof l> => Boolean(l)),
      }));

      res.render('schools/teachers/index', {
        teachers,
        subjects,
        schoolLevels,
        filters: {
          q,
          subject_id: req.query.subject_id ? String(req.query.subject_id) : '',
          school_level_id: req.query.school_level_id ? String(req.query.school_level_id) : '',
          city,
          min_experience: req.query.min_experience ? String(req.query.min_experience) : '',
        },
      });
    } catch (error) {
      console.error('Error loading teacher directory:', error);
      res.status(500).send('Erreur lors du chargement de l’annuaire.');
    }
  },
);

schoolRouter.get(
  '/etablissement/candidatures',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const visibleSchools = await getVisibleSchools(req.currentUser!.id, req.currentUser!.role);
      const applications = await listApplicationsForSchools(visibleSchools.map((s) => s.id));
      res.render('applications/index', { applications, isTeacher: false });
    } catch (error) {
      console.error('Error listing school applications:', error);
      res.status(500).send('Erreur lors du chargement des candidatures.');
    }
  },
);

schoolRouter.patch(
  '/etablissement/candidatures/:id/statut',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const app = await getApplicationById(Number(req.params.id));
      if (!app) {
        res.status(404).send('Candidature introuvable.');
        return;
      }
      const details = await getOfferWithDetails(app.jobOfferId);
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }

      const status = String(req.body.status ?? '');
      if (!['shortlisted', 'interview', 'selected', 'rejected'].includes(status)) {
        setFlashErrors(req, ['Statut invalide.']);
        res.redirect('/etablissement/candidatures');
        return;
      }

      await updateApplicationStatus(app.id, status);
      const teacherProfile = await getTeacherProfileById(app.teacherProfileId);
      if (teacherProfile) {
        await addNotification(
          teacherProfile.userId,
          'Votre candidature a évolué',
          `Le statut de votre candidature pour « ${details.offer.title} » a été mis à jour.`,
          '/mes-candidatures',
          'application_status_changed',
        );
      }

      setFlashStatus(req, 'Statut de candidature mis à jour.');
      res.redirect('/etablissement/candidatures');
    } catch (error) {
      console.error('Error updating application status:', error);
      setFlashErrors(req, ['Impossible de mettre à jour le statut.']);
      res.redirect('/etablissement/candidatures');
    }
  },
);

schoolRouter.post(
  '/etablissement/candidatures/:id/entretiens',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const app = await getApplicationById(Number(req.params.id));
      if (!app) {
        res.status(404).send('Candidature introuvable.');
        return;
      }
      const details = await getOfferWithDetails(app.jobOfferId);
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      if (!['shortlisted', 'interview'].includes(app.status)) {
        setFlashErrors(req, ['Seules les candidatures présélectionnées peuvent recevoir un entretien.']);
        res.redirect('/etablissement/candidatures');
        return;
      }

      const scheduledAt = new Date(String(req.body.scheduled_at ?? ''));
      const format = String(req.body.format ?? '');
      if (Number.isNaN(scheduledAt.getTime()) || !['in_person', 'online', 'phone'].includes(format)) {
        setFlashErrors(req, ['Veuillez fournir une date et un format d’entretien valides.']);
        res.redirect('/etablissement/candidatures');
        return;
      }

      await createInterview({
        applicationId: app.id,
        scheduledBy: req.currentUser!.id,
        scheduledAt,
        format,
        locationOrLink: String(req.body.location_or_link ?? '').trim().slice(0, 500) || null,
        internalNotes: String(req.body.internal_notes ?? '').trim().slice(0, 3000) || null,
      });

      const teacherProfile = await getTeacherProfileById(app.teacherProfileId);
      if (teacherProfile) {
        await addNotification(
          teacherProfile.userId,
          'Entretien planifié',
          `Un entretien est prévu pour votre candidature « ${details.offer.title} ».`,
          '/mes-candidatures',
          'interview_scheduled',
        );
      }

      setFlashStatus(req, 'Entretien planifié. L’enseignant peut maintenant confirmer ou répondre.');
      res.redirect('/etablissement/candidatures');
    } catch (error) {
      console.error('Error scheduling interview:', error);
      setFlashErrors(req, ['Impossible de planifier l’entretien.']);
      res.redirect('/etablissement/candidatures');
    }
  },
);

schoolRouter.patch(
  '/etablissement/entretiens/:id/annuler',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const interview = await getInterviewById(Number(req.params.id));
      if (!interview) {
        res.status(404).send('Entretien introuvable.');
        return;
      }
      const app = await getApplicationById(interview.applicationId);
      if (!app) {
        res.status(404).send('Candidature introuvable.');
        return;
      }
      const details = await getOfferWithDetails(app.jobOfferId);
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }

      await cancelInterview(interview.id);
      const teacherProfile = await getTeacherProfileById(app.teacherProfileId);
      if (teacherProfile) {
        await addNotification(
          teacherProfile.userId,
          'Entretien annulé',
          'L’établissement a annulé votre entretien.',
          '/mes-candidatures',
          'interview_cancelled',
        );
      }

      setFlashStatus(req, 'Entretien annulé.');
      res.redirect('/etablissement/candidatures');
    } catch (error) {
      console.error('Error cancelling interview:', error);
      setFlashErrors(req, ['Impossible d’annuler l’entretien.']);
      res.redirect('/etablissement/candidatures');
    }
  },
);

schoolRouter.post(
  '/etablissement/candidatures/:id/mission',
  requireVerified,
  requireRole('school_manager', 'school_recruiter', 'platform_admin'),
  async (req, res) => {
    try {
      const app = await getApplicationById(Number(req.params.id));
      if (!app) {
        res.status(404).send('Candidature introuvable.');
        return;
      }
      const details = await getOfferWithDetails(app.jobOfferId);
      if (!details || !(await canAccessSchool(req.currentUser!.id, req.currentUser!.role, details.offer.schoolId))) {
        res.status(403).send('Accès refusé.');
        return;
      }
      if (app.status !== 'selected') {
        setFlashErrors(req, ['La mission ne peut être proposée qu’après la sélection du candidat.']);
        res.redirect('/etablissement/candidatures');
        return;
      }
      if (await getMissionByApplicationId(app.id)) {
        setFlashErrors(req, ['Une mission existe déjà pour cette candidature.']);
        res.redirect('/etablissement/candidatures');
        return;
      }

      const body = req.body as Record<string, string>;
      const payAmountFcfa = Number(body.pay_amount_fcfa);
      const paymentFrequency = body.payment_frequency;
      const missionDescription = (body.mission_description ?? '').trim();

      if (!body.starts_on || Number.isNaN(payAmountFcfa) || payAmountFcfa < 1 || missionDescription.length < 20) {
        setFlashErrors(req, ['Veuillez renseigner la date de début, la rémunération et une description (20 caractères min.).']);
        res.redirect('/etablissement/candidatures');
        return;
      }

      await createMission({
        applicationId: app.id,
        proposedBy: req.currentUser!.id,
        startsOn: body.starts_on,
        endsOn: body.ends_on || null,
        weeklyHours: body.weekly_hours ? Number(body.weekly_hours) : null,
        payAmountFcfa,
        paymentFrequency,
        scheduleDetails: body.schedule_details?.trim() || null,
        workplaceAddress: body.workplace_address?.trim() || null,
        missionDescription,
      });

      const teacherProfile = await getTeacherProfileById(app.teacherProfileId);
      if (teacherProfile) {
        await addNotification(
          teacherProfile.userId,
          'Proposition de mission',
          `Une mission vous a été proposée pour votre candidature « ${details.offer.title} ».`,
          '/mes-candidatures',
          'mission_proposed',
        );
      }

      setFlashStatus(req, 'Proposition de mission envoyée à l’enseignant.');
      res.redirect('/etablissement/candidatures');
    } catch (error) {
      console.error('Error creating mission:', error);
      setFlashErrors(req, ['Impossible de proposer la mission.']);
      res.redirect('/etablissement/candidatures');
    }
  },
);
