import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getTeacherProfileByUserId,
  getUserSchools,
  listApplicationsForSchools,
  listApplicationsForTeacher,
  listPublishedOffers,
  listSchoolOffers,
  listSubjects,
} from './src/db/repository.js';
import {
  ADMIN_PORTAL_PATH,
  csrfOriginCheckMiddleware,
  isAuthorizedAdmin,
  methodOverrideMiddleware,
  requireApiAuth,
  requireVerified,
  sessionMiddleware,
} from './src/middleware/auth.js';
import { adminRouter } from './src/routes/admin.js';
import { authRouter } from './src/routes/auth.js';
import { communicationRouter } from './src/routes/communication.js';
import { schoolRouter } from './src/routes/school.js';
import { teacherRouter } from './src/routes/teacher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);

const envPort = Number(process.env.PORT);
const PORT = envPort && envPort !== 8080 ? envPort : 3000;
const HOST = '0.0.0.0';

const viewsDir = fs.existsSync(path.join(__dirname, 'views'))
  ? path.join(__dirname, 'views')
  : path.join(process.cwd(), 'views');

const publicDir = fs.existsSync(path.join(__dirname, 'public'))
  ? path.join(__dirname, 'public')
  : path.join(process.cwd(), 'public');

const assetsDir = fs.existsSync(path.join(__dirname, 'src', 'assets'))
  ? path.join(__dirname, 'src', 'assets')
  : path.join(process.cwd(), 'src', 'assets');

app.set('view engine', 'ejs');
app.set('views', viewsDir);

app.use('/css', express.static(path.join(publicDir, 'css')));
app.use('/assets', express.static(assetsDir));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(methodOverrideMiddleware);
app.use(csrfOriginCheckMiddleware);
app.use(sessionMiddleware);

app.use((_req, res, next) => {
  res.locals.formatDate = (d: Date | string | null | undefined): string => {
    if (!d) return 'Non précisée';
    const date = typeof d === 'string' ? new Date(d) : d;
    if (Number.isNaN(date.getTime())) return String(d);
    return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  res.locals.formatDateTime = (d: Date | string | null | undefined): string => {
    if (!d) return '';
    const date = typeof d === 'string' ? new Date(d) : d;
    if (Number.isNaN(date.getTime())) return String(d);
    const day = date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `${day} à ${time}`;
  };
  res.locals.formatFcfa = (amount: number | null | undefined): string => {
    if (amount === null || amount === undefined) return '';
    return new Intl.NumberFormat('fr-FR').format(amount);
  };
  next();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/', async (_req, res) => {
  try {
    const [offers, subjects] = await Promise.all([
      listPublishedOffers().catch(() => []),
      listSubjects().catch(() => []),
    ]);
    res.render('welcome', {
      featuredOffers: offers.slice(0, 3),
      subjectsCount: subjects.length,
    });
  } catch {
    res.render('welcome', { featuredOffers: [], subjectsCount: 12 });
  }
});

app.get('/dashboard', requireVerified, async (req, res) => {
  try {
    const user = req.currentUser!;

    if (isAuthorizedAdmin(user) && req.query.space !== 'user') {
      res.redirect(ADMIN_PORTAL_PATH);
      return;
    }

    if (user.role === 'school_manager' || user.role === 'school_recruiter') {
      const schools = await getUserSchools(user.id);
      if (schools.length === 0) {
        res.redirect('/onboarding');
        return;
      }
      const schoolIds = schools.map((s) => s.id);
      const [offers, applications] = await Promise.all([
        listSchoolOffers(schoolIds),
        listApplicationsForSchools(schoolIds),
      ]);
      res.render('dashboards/school', {
        user,
        school: schools[0],
        offers,
        applications,
      });
      return;
    }

    if (user.role === 'teacher' || user.role === 'platform_admin') {
      const profile = await getTeacherProfileByUserId(user.id);
      if (!profile) {
        if (user.role === 'platform_admin') {
          res.redirect('/etablissement/offres');
          return;
        }
        res.redirect('/onboarding');
        return;
      }
      const [applications, publishedOffers, subjects] = await Promise.all([
        listApplicationsForTeacher(profile.id),
        listPublishedOffers(),
        listSubjects(),
      ]);
      const subjectMap = new Map(subjects.map((s) => [s.id, s]));
      const profileSubjects = profile.subjectIds
        .map((id) => subjectMap.get(id)?.name)
        .filter((name): name is string => Boolean(name));

      res.render('dashboards/teacher', {
        user,
        profile,
        profileSubjects,
        applications,
        recentOffers: publishedOffers.slice(0, 4),
        publishedOffersCount: publishedOffers.length,
      });
      return;
    }

    res.status(403).send('Aucun espace n’est associé à ce compte.');
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).send('Erreur lors du chargement du tableau de bord.');
  }
});

// Authenticated JSON API endpoints secured by Firebase Auth
app.get('/api/me', requireApiAuth, (req, res) => {
  const user = req.currentUser!;
  res.json({
    id: user.id,
    uid: user.uid,
    name: user.name,
    email: user.email,
    role: user.role,
  });
});

app.get('/api/offers', requireApiAuth, async (_req, res) => {
  try {
    const offers = await listPublishedOffers();
    res.json(offers);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Database query failed.';
    res.status(500).json({ error: msg });
  }
});

app.use(authRouter);
app.use(teacherRouter);
app.use(schoolRouter);
app.use(communicationRouter);
app.use(adminRouter);

app.listen(PORT, HOST, () => {
  console.log(`EduVac Pro running on http://${HOST}:${PORT}`);
});
