import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/index.js';
import { getTeacherProfileByUserId, getUserSchools, slugify } from '../db/repository.js';
import { users } from '../db/schema.js';
import {
  ensureSchoolForUser,
  ensureTeacherProfileForUser,
  getOrCreateUserByUid,
} from '../db/users.js';
import { adminAuth, publicFirebaseConfig } from '../lib/firebase-admin.js';
import {
  isAuthorizedAdmin,
  isFirebaseTokenRevoked,
  loginUser,
  logoutUser,
  requireAuth,
  setFlashErrors,
  setFlashStatus,
  setNoStoreHeaders,
} from '../middleware/auth.js';

export const authRouter = Router();

authRouter.get('/inscription', (req, res) => {
  setNoStoreHeaders(res);
  if (req.currentUser) {
    res.redirect('/dashboard');
    return;
  }
  const presetRole = req.query.role === 'school' ? 'school' : 'teacher';
  res.render('auth/register', {
    firebaseConfig: publicFirebaseConfig,
    presetRole,
    mode: 'register',
  });
});

authRouter.get('/connexion', async (req, res) => {
  setNoStoreHeaders(res);
  const loggedOut = req.query.logged_out === '1';
  if (loggedOut && req.currentUser) {
    await logoutUser(req, res);
  } else if (req.currentUser) {
    res.redirect('/dashboard');
    return;
  }
  res.render('auth/login', {
    firebaseConfig: publicFirebaseConfig,
    loggedOut,
    mode: 'login',
  });
});

// Verify Firebase ID token sent via Authorization: Bearer <idToken>
authRouter.post('/api/auth/firebase', async (req, res) => {
  setNoStoreHeaders(res);
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Jeton d’authentification manquant.' });
    return;
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (isFirebaseTokenRevoked(decoded.uid, decoded.iat)) {
      res.status(401).json({ error: 'Session déconnectée. Veuillez vous reconnecter avec Google.' });
      return;
    }
    const email = decoded.email || `${decoded.uid}@firebase.local`;
    const body = (req.body ?? {}) as Record<string, string>;
    const accountType = body.account_type;
    const preferredRole =
      accountType === 'school'
        ? ('school_manager' as const)
        : accountType === 'teacher'
          ? ('teacher' as const)
          : undefined;

    let user = await getOrCreateUserByUid(
      decoded.uid,
      email,
      decoded.name,
      preferredRole,
      Boolean(decoded.email_verified),
    );

    // If user previously connected without finishing onboarding (no profile and no school),
    // allow switching their unassigned role when registering via /inscription.
    if (preferredRole && user.role !== 'platform_admin' && user.role !== preferredRole) {
      const [existingProfile, existingSchools] = await Promise.all([
        getTeacherProfileByUserId(user.id),
        getUserSchools(user.id),
      ]);
      if (!existingProfile && existingSchools.length === 0) {
        const [updated] = await db
          .update(users)
          .set({ role: preferredRole })
          .where(eq(users.id, user.id))
          .returning();
        if (updated) user = updated;
      }
    }

    let createdNewTeacherProfile = false;

    if (accountType === 'teacher' && user.role === 'teacher') {
      const existingProfile = await getTeacherProfileByUserId(user.id);
      if (!existingProfile) {
        const parts = (decoded.name || user.name || 'Enseignant EduVac').trim().split(/\s+/);
        const firstName = body.first_name?.trim() || parts[0] || 'Enseignant';
        const lastName = body.last_name?.trim() || parts.slice(1).join(' ') || 'EduVac';
        await ensureTeacherProfileForUser(
          user.id,
          firstName,
          lastName,
          body.city?.trim() || 'Dakar',
          body.phone?.trim() || null,
        );
        createdNewTeacherProfile = true;
      }
    } else if (
      accountType === 'school' &&
      (user.role === 'school_manager' || user.role === 'school_recruiter') &&
      body.school_name?.trim()
    ) {
      const sName = body.school_name.trim();
      await ensureSchoolForUser(
        user.id,
        sName,
        `${slugify(sName)}-${user.id}`,
        user.email,
        body.city?.trim() || 'Dakar',
        body.phone?.trim() || null,
      );
    }

    await loginUser(req, res, user);

    let redirectTo = '/dashboard';
    if (isAuthorizedAdmin(user) && !accountType) {
      redirectTo = '/dashboard';
    } else if (user.role === 'teacher') {
      const profile = await getTeacherProfileByUserId(user.id);
      if (!profile) {
        redirectTo = '/onboarding';
      } else if (createdNewTeacherProfile) {
        setFlashStatus(
          req,
          'Compte créé avec succès. Complétez vos matières, niveaux et CV pour activer votre profil.',
        );
        redirectTo = '/mon-profil';
      }
    } else if (user.role === 'school_manager' || user.role === 'school_recruiter') {
      const userSchools = await getUserSchools(user.id);
      if (userSchools.length === 0) {
        redirectTo = '/onboarding';
      }
    }

    res.json({
      ok: true,
      redirectTo,
      user: {
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Firebase token verification or DB sync failed:', error);
    res.status(401).json({ error: 'Authentification Google invalide ou expirée.' });
  }
});

authRouter.get('/api/session-check', (req, res) => {
  setNoStoreHeaders(res);
  res.json({
    authenticated: Boolean(req.currentUser),
    userId: req.currentUser?.id ?? null,
  });
});

authRouter.get('/onboarding', requireAuth, async (req, res) => {
  const user = req.currentUser!;
  if (user.role === 'platform_admin') {
    res.redirect('/dashboard');
    return;
  }
  if (user.role === 'teacher') {
    const profile = await getTeacherProfileByUserId(user.id);
    if (profile) {
      res.redirect('/dashboard');
      return;
    }
  } else if (user.role === 'school_manager' || user.role === 'school_recruiter') {
    const schools = await getUserSchools(user.id);
    if (schools.length > 0) {
      res.redirect('/dashboard');
      return;
    }
  }

  res.render('auth/onboarding', { user });
});

authRouter.post('/onboarding', requireAuth, async (req, res) => {
  try {
    const user = req.currentUser!;
    const body = req.body as Record<string, string>;
    const accountType = body.account_type;

    if (!['teacher', 'school'].includes(accountType)) {
      setFlashErrors(req, ['Choisissez un profil enseignant ou établissement.']);
      res.redirect('/onboarding');
      return;
    }

    if (accountType === 'teacher') {
      const firstName = body.first_name?.trim();
      const lastName = body.last_name?.trim();
      if (!firstName || !lastName) {
        setFlashErrors(req, ['Le prénom et le nom sont requis.']);
        res.redirect('/onboarding');
        return;
      }
      if (user.role !== 'platform_admin') {
        await db.update(users).set({ role: 'teacher' }).where(eq(users.id, user.id));
      }
      await ensureTeacherProfileForUser(
        user.id,
        firstName,
        lastName,
        body.city?.trim() || 'Dakar',
        body.phone?.trim() || null,
      );
      setFlashStatus(req, 'Votre espace enseignant est prêt. Complétez vos matières et votre CV.');
      res.redirect('/mon-profil');
      return;
    }

    const schoolName = body.school_name?.trim();
    if (!schoolName) {
      setFlashErrors(req, ['Le nom de l’établissement est requis.']);
      res.redirect('/onboarding');
      return;
    }
    if (user.role !== 'platform_admin') {
      await db.update(users).set({ role: 'school_manager' }).where(eq(users.id, user.id));
    }
    await ensureSchoolForUser(
      user.id,
      schoolName,
      `${slugify(schoolName)}-${user.id}`,
      user.email,
      body.city?.trim() || 'Dakar',
      body.phone?.trim() || null,
    );
    setFlashStatus(req, 'Votre établissement a été enregistré et est en attente de vérification.');
    res.redirect('/dashboard');
  } catch (error) {
    console.error('Onboarding failed:', error);
    setFlashErrors(req, ['Une erreur est survenue lors de l’enregistrement.']);
    res.redirect('/onboarding');
  }
});

authRouter.post('/deconnexion', async (req, res) => {
  await logoutUser(req, res);
  res.redirect('/connexion?logged_out=1');
});
