import { Router } from 'express';
import {
  addNotification,
  getAdminDatabaseExplorerData,
  getSchoolMemberUserIds,
  getTeacherProfileById,
  listAllOffersForAdmin,
  listAllSchools,
  listAllTeacherDocumentsSummary,
  listAllTeacherProfilesWithUsers,
  listAllUsersWithSessionCounts,
  listRecentAuditLogsWithActors,
  listSubjects,
  moderateOfferStatusAsAdmin,
  revokeUserSessionsInDb,
  updateSchoolVerification,
  updateTeacherVerification,
} from '../db/repository.js';
import {
  ADMIN_PORTAL_PATH,
  evictUserSessionsFromMemory,
  requireHiddenAdmin,
  setFlashErrors,
  setFlashStatus,
} from '../middleware/auth.js';

export const adminRouter = Router();

function parsePositiveId(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

// Secured, non-exposed admin console (returns stealth 404 to non-admins)
adminRouter.get(ADMIN_PORTAL_PATH, requireHiddenAdmin, async (req, res) => {
  try {
    const [schools, teacherRows, subjects, docs, offers, usersList, auditEntries, dbTables] = await Promise.all([
      listAllSchools(),
      listAllTeacherProfilesWithUsers(),
      listSubjects(),
      listAllTeacherDocumentsSummary(),
      listAllOffersForAdmin(),
      listAllUsersWithSessionCounts(),
      listRecentAuditLogsWithActors(40),
      getAdminDatabaseExplorerData(),
    ]);

    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const docsByProfile = new Map<number, typeof docs>();
    for (const doc of docs) {
      const arr = docsByProfile.get(doc.teacherProfileId) ?? [];
      arr.push(doc);
      docsByProfile.set(doc.teacherProfileId, arr);
    }

    const teachers = teacherRows.map((row) => ({
      profile: row.profile,
      user: row.user,
      subjects: row.profile.subjectIds
        .map((id) => subjectMap.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
      documents: docsByProfile.get(row.profile.id) ?? [],
    }));

    const requestedTab = typeof req.query.tab === 'string' ? req.query.tab : 'schools';
    const allowedTabs = ['schools', 'teachers', 'offers', 'users', 'audit', 'database'];
    const activeTab = allowedTabs.includes(requestedTab) ? requestedTab : 'schools';

    res.render('admin/console', {
      user: req.currentUser!,
      adminPortalPath: ADMIN_PORTAL_PATH,
      activeTab,
      schools,
      teachers,
      offers,
      usersList,
      auditEntries,
      dbTables,
    });
  } catch (error) {
    console.error('Error loading secured admin console:', error);
    res.status(500).send('Erreur lors du chargement de la console sécurisée.');
  }
});

adminRouter.patch(`${ADMIN_PORTAL_PATH}/ecoles/:id/verification`, requireHiddenAdmin, async (req, res) => {
  try {
    const status = String(req.body.verification_status ?? '');
    if (!['verified', 'rejected', 'suspended'].includes(status)) {
      setFlashErrors(req, ['Statut de vérification invalide.']);
      res.redirect(ADMIN_PORTAL_PATH);
      return;
    }

    const schoolId = parsePositiveId(req.params.id);
    if (!schoolId) {
      res.status(404).send('Établissement introuvable.');
      return;
    }

    const reason = String(req.body.reason ?? '').trim().slice(0, 500) || null;
    const updated = await updateSchoolVerification(
      schoolId,
      status,
      req.currentUser!.id,
      reason,
    );
    if (!updated) {
      res.status(404).send('Établissement introuvable.');
      return;
    }

    const memberIds = await getSchoolMemberUserIds(updated.id);
    const notifTitle =
      status === 'verified'
        ? 'Établissement validé'
        : status === 'suspended'
          ? 'Compte établissement suspendu'
          : 'Vérification établissement refusée';
    const notifBody =
      status === 'verified'
        ? `Votre établissement « ${updated.name} » est désormais vérifié et peut publier des offres.`
        : `Le statut de votre établissement « ${updated.name} » a été mis à jour (${status}).${reason ? ' Motif : ' + reason : ''}`;

    await Promise.all(
      memberIds.map((uid) => addNotification(uid, notifTitle, notifBody, '/dashboard', `school_${status}`)),
    );

    setFlashStatus(req, `Établissement « ${updated.name} » mis à jour (${status}).`);
    res.redirect(ADMIN_PORTAL_PATH);
  } catch (error) {
    console.error('Error verifying school:', error);
    setFlashErrors(req, ['Impossible de mettre à jour la vérification de l’établissement.']);
    res.redirect(ADMIN_PORTAL_PATH);
  }
});

adminRouter.patch(`${ADMIN_PORTAL_PATH}/enseignants/:id/verification`, requireHiddenAdmin, async (req, res) => {
  try {
    const status = String(req.body.verification_status ?? '');
    if (!['verified', 'rejected', 'suspended'].includes(status)) {
      setFlashErrors(req, ['Statut de vérification invalide.']);
      res.redirect(ADMIN_PORTAL_PATH);
      return;
    }

    const profileId = parsePositiveId(req.params.id);
    if (!profileId) {
      res.status(404).send('Profil enseignant introuvable.');
      return;
    }
    const reason = String(req.body.reason ?? '').trim().slice(0, 500) || null;
    const updated = await updateTeacherVerification(profileId, status, req.currentUser!.id, reason);
    if (!updated) {
      res.status(404).send('Profil enseignant introuvable.');
      return;
    }

    const profile = await getTeacherProfileById(profileId);
    if (profile) {
      await addNotification(
        profile.userId,
        status === 'verified' ? 'Profil enseignant vérifié' : 'Mise à jour de votre dossier',
        status === 'verified'
          ? 'Votre profil enseignant a été validé. Vous pouvez désormais candidater aux offres publiées.'
          : `Le statut de votre dossier est désormais : ${status}.${reason ? ' Motif : ' + reason : ''}`,
        '/mon-profil',
        `teacher_${status}`,
      );
    }

    setFlashStatus(req, `Profil de ${updated.firstName} ${updated.lastName} mis à jour (${status}).`);
    res.redirect(ADMIN_PORTAL_PATH);
  } catch (error) {
    console.error('Error verifying teacher:', error);
    setFlashErrors(req, ['Impossible de mettre à jour la vérification de l’enseignant.']);
    res.redirect(ADMIN_PORTAL_PATH);
  }
});

adminRouter.patch(`${ADMIN_PORTAL_PATH}/offres/:id/statut`, requireHiddenAdmin, async (req, res) => {
  try {
    const status = String(req.body.status ?? '');
    if (!['published', 'paused', 'closed'].includes(status)) {
      setFlashErrors(req, ['Statut d’offre invalide.']);
      res.redirect(ADMIN_PORTAL_PATH);
      return;
    }
    const offerId = parsePositiveId(req.params.id);
    if (!offerId) {
      res.status(404).send('Offre introuvable.');
      return;
    }
    const reason = String(req.body.reason ?? '').trim().slice(0, 500) || null;
    const updated = await moderateOfferStatusAsAdmin(
      offerId,
      status as 'published' | 'paused' | 'closed',
      req.currentUser!.id,
      reason,
    );
    if (!updated) {
      res.status(404).send('Offre introuvable.');
      return;
    }

    setFlashStatus(req, `Offre « ${updated.title} » passée au statut ${status}.`);
    res.redirect(ADMIN_PORTAL_PATH);
  } catch (error) {
    console.error('Error moderating offer:', error);
    setFlashErrors(req, ['Impossible de modérer cette offre.']);
    res.redirect(ADMIN_PORTAL_PATH);
  }
});

adminRouter.post(`${ADMIN_PORTAL_PATH}/utilisateurs/:id/revoquer-sessions`, requireHiddenAdmin, async (req, res) => {
  try {
    const targetUserId = parsePositiveId(req.params.id);
    if (!targetUserId) {
      res.status(404).send('Utilisateur introuvable.');
      return;
    }
    if (targetUserId === req.currentUser!.id) {
      setFlashErrors(req, ['Utilisez la déconnexion pour fermer votre propre session.']);
      res.redirect(ADMIN_PORTAL_PATH);
      return;
    }
    const count = await revokeUserSessionsInDb(targetUserId, req.currentUser!.id, 'Révocation manuelle par administrateur');
    evictUserSessionsFromMemory(targetUserId);
    setFlashStatus(req, `${count} session(s) active(s) révoquée(s) pour l’utilisateur #${targetUserId}.`);
    res.redirect(ADMIN_PORTAL_PATH);
  } catch (error) {
    console.error('Error revoking user sessions:', error);
    setFlashErrors(req, ['Impossible de révoquer les sessions.']);
    res.redirect(ADMIN_PORTAL_PATH);
  }
});

// Keep legacy /admin/* paths stealth-protected (return 404 to non-admins)
adminRouter.patch('/admin/ecoles/:id/verification', requireHiddenAdmin, async (req, res) => {
  const schoolId = parsePositiveId(req.params.id);
  const status = String(req.body.verification_status ?? '');
  if (!schoolId || !['verified', 'rejected', 'suspended'].includes(status)) {
    res.redirect(ADMIN_PORTAL_PATH);
    return;
  }
  await updateSchoolVerification(
    schoolId,
    status,
    req.currentUser!.id,
    String(req.body.reason ?? '').trim().slice(0, 500) || null,
  );
  setFlashStatus(req, 'Le statut de vérification de l’établissement a été mis à jour.');
  res.redirect(ADMIN_PORTAL_PATH);
});

adminRouter.patch('/admin/enseignants/:id/verification', requireHiddenAdmin, async (req, res) => {
  const profileId = parsePositiveId(req.params.id);
  const status = String(req.body.verification_status ?? '');
  if (!profileId || !['verified', 'rejected', 'suspended'].includes(status)) {
    res.redirect(ADMIN_PORTAL_PATH);
    return;
  }
  await updateTeacherVerification(
    profileId,
    status,
    req.currentUser!.id,
    String(req.body.reason ?? '').trim().slice(0, 500) || null,
  );
  setFlashStatus(req, 'Le statut de vérification de l’enseignant a été mis à jour.');
  res.redirect(ADMIN_PORTAL_PATH);
});

adminRouter.use('/admin', requireHiddenAdmin, (_req, res) => {
  res.redirect(ADMIN_PORTAL_PATH);
});
