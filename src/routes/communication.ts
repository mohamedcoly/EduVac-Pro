import { Router } from 'express';
import {
  addMessage,
  addNotification,
  findOrCreateConversation,
  getApplicationById,
  getConversationById,
  getConversationWithMessages,
  getOfferWithDetails,
  getSchoolMemberUserIds,
  getTeacherProfileById,
  listConversationsForUser,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../db/repository.js';
import { requireVerified, setFlashErrors, setFlashStatus } from '../middleware/auth.js';

export const communicationRouter = Router();

communicationRouter.get('/messages', requireVerified, async (req, res) => {
  try {
    const conversations = await listConversationsForUser(req.currentUser!.id);
    res.render('messages/index', { conversations });
  } catch (error) {
    console.error('Error loading conversations:', error);
    res.status(500).send('Erreur lors du chargement de la messagerie.');
  }
});

communicationRouter.post('/messages/application/:applicationId/start', requireVerified, async (req, res) => {
  try {
    const app = await getApplicationById(Number(req.params.applicationId));
    if (!app) {
      res.status(404).send('Candidature introuvable.');
      return;
    }
    const offerDetails = await getOfferWithDetails(app.jobOfferId);
    const profile = await getTeacherProfileById(app.teacherProfileId);
    if (!offerDetails || !profile) {
      res.status(404).send('Ressource introuvable.');
      return;
    }

    const user = req.currentUser!;
    const schoolMemberIds = await getSchoolMemberUserIds(offerDetails.school.id);
    const isTeacher = profile.userId === user.id;
    const isSchoolMember = schoolMemberIds.includes(user.id);
    if (!isTeacher && !isSchoolMember) {
      res.status(403).send('Accès refusé.');
      return;
    }

    const participantIds = Array.from(new Set([profile.userId, ...schoolMemberIds]));
    const conversation = await findOrCreateConversation({
      applicationId: app.id,
      schoolId: offerDetails.school.id,
      teacherProfileId: profile.id,
      createdBy: user.id,
      participantIds,
    });

    setFlashStatus(req, 'Conversation ouverte.');
    res.redirect(`/messages/${conversation.id}`);
  } catch (error) {
    console.error('Error starting conversation:', error);
    res.status(500).send('Impossible d’ouvrir la conversation.');
  }
});

communicationRouter.get('/messages/:id', requireVerified, async (req, res) => {
  try {
    const data = await getConversationWithMessages(Number(req.params.id), req.currentUser!.id);
    if (!data) {
      res.status(403).send('Accès refusé à cette conversation.');
      return;
    }

    res.render('messages/show', {
      conversation: data.conversation,
      school: data.school,
      teacherUser: data.teacherUser,
      messages: data.messages,
    });
  } catch (error) {
    console.error('Error loading conversation:', error);
    res.status(500).send('Erreur lors du chargement de la conversation.');
  }
});

communicationRouter.post('/messages/:id', requireVerified, async (req, res) => {
  try {
    const conv = await getConversationById(Number(req.params.id));
    const user = req.currentUser!;
    if (!conv || !conv.participantIds.includes(user.id)) {
      res.status(403).send('Accès refusé.');
      return;
    }

    const body = String(req.body.body ?? '').trim();
    if (!body || body.length > 5000) {
      setFlashErrors(req, ['Le message doit contenir entre 1 et 5 000 caractères.']);
      res.redirect(`/messages/${conv.id}`);
      return;
    }

    await addMessage(conv.id, user.id, body);
    await Promise.all(
      conv.participantIds
        .filter((id) => id !== user.id)
        .map((recipientId) =>
          addNotification(
            recipientId,
            'Nouveau message EduVac',
            `${user.name} vous a envoyé un message.`,
            `/messages/${conv.id}`,
            'message_received',
          ),
        ),
    );

    setFlashStatus(req, 'Message envoyé.');
    res.redirect(`/messages/${conv.id}`);
  } catch (error) {
    console.error('Error sending message:', error);
    setFlashErrors(req, ['Impossible d’envoyer le message.']);
    res.redirect(`/messages/${req.params.id}`);
  }
});

communicationRouter.get('/notifications', requireVerified, async (req, res) => {
  try {
    const notifications = await listNotificationsForUser(req.currentUser!.id);
    res.render('notifications/index', { notifications });
  } catch (error) {
    console.error('Error loading notifications:', error);
    res.status(500).send('Erreur lors du chargement des notifications.');
  }
});

communicationRouter.patch('/notifications/read-all', requireVerified, async (req, res) => {
  try {
    await markAllNotificationsRead(req.currentUser!.id);
    setFlashStatus(req, 'Toutes les notifications ont été marquées comme lues.');
    res.redirect('/notifications');
  } catch (error) {
    console.error('Error marking notifications read:', error);
    res.redirect('/notifications');
  }
});

communicationRouter.patch('/notifications/:id/read', requireVerified, async (req, res) => {
  try {
    const record = await markNotificationRead(String(req.params.id), req.currentUser!.id);
    if (!record) {
      res.status(404).send('Notification introuvable.');
      return;
    }
    res.redirect(record.url || '/notifications');
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.redirect('/notifications');
  }
});
