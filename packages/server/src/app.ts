import express, { type Express, type RequestHandler, type ErrorRequestHandler } from 'express';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth, requireRole } from './auth.js';
import { imageUploadArray, validateImageContents, validateOptionalImageContents, grayscaleImages, extToMime } from './upload.js';
import { labelFor, contextPrefix, GOOD_LABEL, BAD_LABEL, SYSTEMS, DEFAULT_SYSTEM, CONDITIONS, NUCLEAR_CLASSES, type Magnification, type System } from './classes.js';
import { logger } from './logger.js';
import type { MlService } from './ml.js';
import type { AuthService, AuthUser } from './auth-service.js';
import type { AlbumImage, AlbumService, AlbumTest, ProbeReport, Questionnaire } from './album-service.js';
import { biologicalAgeFromActivity } from './biological-age.js';
import { PhysiologyEdgesSchema, type PhysiologyEdge, type PhysiologyService } from './physiology.js';
import type { CytomorphologyParamPatch, CytomorphologyService } from './cytomorphology-service.js';
import { combineScores, questionnaireBoosts } from './diagnosis-scoring.js';
import type { UserService } from './user-service.js';
import type { CommunicationService } from './communication-service.js';
import type { CreditLedgerService } from './credit-ledger-service.js';
import type {
  AiObservationService,
  CytologyInput,
  CytologyParamImage,
  CytologyProbeImage,
  ObservationInput,
  ObservationMediaType,
} from './ai-observation.js';

export interface AppOptions {
  maxUploadBytes: number;
  maxImagesPerRequest: number;
  allowedOrigins: string[];
  rateLimit: { windowMs: number; max: number };
  /** Express `trust proxy` setting — set when behind a tunnel/reverse proxy. */
  trustProxy?: boolean | number;
  /** Absolute/relative path to the built Angular app to serve. Empty = API only. */
  staticDir?: string;
}

const LabelSchema = z.string().trim().min(1, 'label is required').max(100);
const LoginSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });
const TitleSchema = z.string().trim().min(1, 'title is required').max(100);
const DescriptionSchema = z.string().trim().max(1000);
const UpdateTestSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(1000).optional(),
  system: z.enum(SYSTEMS).optional(),
});
/** Coerce a request value to a known system, defaulting when unknown. */
const parseSystem = (raw: unknown): System => (SYSTEMS as readonly string[]).includes(raw as string) ? (raw as System) : DEFAULT_SYSTEM;
const MarkImageSchema = z.object({ acceptable: z.boolean().nullable() });
const NotesSchema = z.object({ notes: z.string().max(4000) });
const DiagnoseTeachSchema = z.object({ condition: z.enum(CONDITIONS) });
const RoleSchema = z.enum(['admin', 'user']);
const CreateUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/, 'username may use letters, numbers, . _ -'),
  password: z.string().min(4, 'password must be at least 4 characters').max(200),
  role: RoleSchema,
  credits: z.number().int().min(0).max(1_000_000).optional(),
});
const UpdateUserSchema = z.object({
  password: z.string().min(4, 'password must be at least 4 characters').max(200).optional(),
  role: RoleSchema.optional(),
  credits: z.number().int().min(0).max(1_000_000).optional(),
});
const CorrectSchema = z.object({ label: z.string().trim().min(1).max(120) });
const DiagnosesSchema = z.object({ diagnoses: z.record(z.string(), z.number().min(0).max(1)) });
const NuclearTeachSchema = z.object({ values: z.record(z.string(), z.number().min(0).max(1)) });
const SeverityEnum = z.enum(['light', 'medium', 'hard']);
const AreaEntrySchema = z.object({
  year: z.number().int().min(1900).max(2100).nullable().default(null),
  area: z.string().trim().min(1).max(40),
  severity: SeverityEnum,
});
const ComplaintEntrySchema = z.object({ area: z.string().trim().min(1).max(40), severity: SeverityEnum });
const BadHabitSchema = z.object({
  type: z.enum(['alcohol', 'smoking', 'other']),
  frequency: z.enum(['rare', 'medium', 'often']),
});
const QuestionnaireSchema = z.object({
  sex: z.enum(['male', 'female', 'other']),
  age: z.number().int().min(0).max(120).nullable().default(null),
  operations: z.array(AreaEntrySchema).max(50).default([]),
  injuries: z.array(AreaEntrySchema).max(50).default([]),
  pastDiseases: z.array(AreaEntrySchema).max(50).default([]),
  chronicDiseases: z.array(AreaEntrySchema).max(50).default([]),
  complaints: z.array(ComplaintEntrySchema).max(50).default([]),
  badHabits: z.array(BadHabitSchema).max(10).default([]),
  qualityOfPregnancy: z.array(z.enum(['normal', 'light', 'hard'])).max(30).default([]),
  single: z.record(z.string(), z.string().max(40)).default({}),
  notes: z.string().max(2000).default(''),
  // GDPR consent is mandatory: only `true` is accepted.
  consent: z.literal(true),
});
const ReportSchema = z.object({
  patientName: z.string().max(200).default(''),
  sex: z.enum(['male', 'female', 'other']).nullable().default(null),
  age: z.number().int().min(0).max(120).nullable().default(null),
  diseases: z.array(z.object({ condition: z.string().max(120), percent: z.number().min(0).max(100) })).max(50).default([]),
  nucleiActivePercent: z.number().min(0).max(100).nullable().default(null),
  biologicalAge: z.number().min(0).max(150).nullable().default(null),
  notes: z.string().max(4000).default(''),
});
const CytomorphologyNameSchema = z.string().trim().min(1, 'name is required').max(100);
const CytomorphologyDescriptionSchema = z.string().trim().max(1000);
const MessageBodySchema = z.string().trim().max(2000);
const ResolveSchema = z.object({ approve: z.boolean() });
const RequestPermissionSchema = z.object({ testId: z.string().uuid() });
/** Credits a non-admin user spends per analyze. */
/** Phase 1 (verify) is free; Phase 2 (diagnose) costs this many credits for non-admins. */
const DIAGNOSE_COST = 100;
/** Equalizer teaching: a condition at fit f adds the probe's images round(f × STEPS) times. */
const DIAGNOSIS_WEIGHT_STEPS = 4;
/** Phase 3: analyzing a probe's nuclear-activity pairs costs this many credits for non-admins. */
const NUCLEAR_COST = 10;

/** Per-image magnifications from the multipart body, aligned to the uploaded files. */
const parseMagnifications = (raw: unknown, count: number): Magnification[] => {
  const arr = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  return Array.from({ length: count }, (_, i) => (arr[i] === '400x' ? '400x' : '200x'));
};

/** Per-image verdicts ('good'|'bad'|else) aligned to files. Non-admins can't mark → all null. */
const parseAcceptables = (raw: unknown, count: number, isAdmin: boolean): (boolean | null)[] => {
  const arr = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  return Array.from({ length: count }, (_, i) => (!isAdmin ? null : arr[i] === 'good' ? true : arr[i] === 'bad' ? false : null));
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Wrap an async handler so rejected promises reach the Express error handler. */
const wrap =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Build the Express app. ML, auth and album services are injected (testable).
 * Public: /v1/health and /v1/auth/login. Everything else needs a valid token;
 * teach + model routes additionally require the admin role.
 */
export function createApp(
  ml: MlService,
  auth: AuthService,
  album: AlbumService,
  users: UserService,
  comm: CommunicationService,
  ledger: CreditLedgerService,
  physiology: PhysiologyService,
  ai: AiObservationService,
  cytomorphology: CytomorphologyService,
  opts: AppOptions,
): Express {
  const app = express();
  app.disable('x-powered-by');
  if (opts.trustProxy !== undefined) {
    app.set('trust proxy', opts.trustProxy);
  }
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // 'wasm-unsafe-eval' + blob: are for the CNAV in-browser video transcoder
          // (ffmpeg.wasm): WebAssembly compilation needs wasm-unsafe-eval, and the
          // worker imports the core as a blob: module (see transcode-video.ts).
          scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          // blob: — ffmpeg.wasm fetches its wasm core from a blob: URL.
          connectSrc: ["'self'", 'blob:'],
          // blob: — the ffmpeg.wasm worker is bundled same-origin but loads via blob:.
          workerSrc: ["'self'", 'blob:'],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: opts.allowedOrigins.length > 0 ? opts.allowedOrigins : false,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '16kb' }));

  const limiter = rateLimit({
    windowMs: opts.rateLimit.windowMs,
    max: opts.rateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limited', message: 'Too many requests; slow down.' },
  });

  const authed = requireAuth(auth);
  const adminOnly = requireRole('admin');
  const upload = imageUploadArray(opts.maxUploadBytes, opts.maxImagesPerRequest);
  const currentUser = (res: express.Response): AuthUser => res.locals.user as AuthUser;
  const filesOf = (req: express.Request): Express.Multer.File[] => (req.files as Express.Multer.File[] | undefined) ?? [];

  // --- Auth ---
  app.post(
    '/v1/auth/login',
    limiter,
    wrap(async (req, res) => {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'username and password are required.' });
        return;
      }
      const result = await auth.login(parsed.data.username, parsed.data.password);
      if (!result) {
        res.status(401).json({ error: 'unauthorized', message: 'Invalid username or password.' });
        return;
      }
      res.json(result);
    }),
  );

  app.get('/v1/auth/me', authed, (_req, res) => {
    // Look up the fresh user so credits reflect any admin changes since login.
    const me = currentUser(res);
    res.json({ user: users.get(me.username) ?? { ...me, credits: 0 } });
  });

  // --- Health (public) ---
  app.get('/v1/health', (_req, res) => {
    res.json({
      ok: true,
      modelLoaded: ml.modelLoaded,
      classes: ml.getClasses(),
      diagnosisLoaded: ml.diagnosisLoaded,
      diagnosisClasses: ml.getDiagnosisClasses(),
      nuclearLoaded: ml.nuclearLoaded,
      nuclearClasses: ml.getNuclearClasses(),
      aiObservationsAvailable: ai.available,
    });
  });

  // --- Upload limits (public) so the UI can inform users before they upload ---
  app.get('/v1/limits', (_req, res) => {
    res.json({ maxUploadBytes: opts.maxUploadBytes, maxImagesPerRequest: opts.maxImagesPerRequest });
  });

  // --- Teach (admin only) — one or more images, one label ---
  app.post(
    '/v1/teach',
    authed,
    adminOnly,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const parsed = LabelSchema.safeParse(req.body?.label);
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'invalid label' });
        return;
      }
      const files = filesOf(req);
      const exts = (res.locals.imageExts as string[]) ?? [];
      for (let i = 0; i < files.length; i++) {
        await ml.teach(files[i]!.buffer, parsed.data, exts[i] ?? 'img');
      }
      res.json({ ok: true, label: parsed.data, added: files.length, exampleCount: ml.getExampleCounts()[parsed.data] ?? 0 });
    }),
  );

  // --- Predict (any authenticated user) — one or more images ---
  app.post(
    '/v1/predict',
    authed,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      if (!ml.modelLoaded) {
        res.status(409).json({ error: 'no_model', message: 'No trained model yet — an admin must teach examples first.' });
        return;
      }
      const files = filesOf(req);
      const results = [];
      for (const file of files) {
        results.push(await ml.predict(file.buffer));
      }
      res.json({ results });
    }),
  );

  // --- Album: tests (grouped images + title + description) ---
  // Loads the test by :testId and enforces owner-or-admin access. On failure it
  // sends the response and returns null; callers do `if (!test) return;`.
  const getAccessibleTest = async (req: express.Request, res: express.Response): Promise<AlbumTest | null> => {
    const id = req.params.testId ?? '';
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'bad_request', message: 'Invalid test id.' });
      return null;
    }
    const test = await album.get(id);
    if (!test) {
      res.status(404).json({ error: 'not_found', message: 'Test not found.' });
      return null;
    }
    const user = currentUser(res);
    if (user.role !== 'admin' && test.owner !== user.username) {
      res.status(403).json({ error: 'forbidden', message: 'You can only access your own tests.' });
      return null;
    }
    return test;
  };

  // Shared by /report/generate and /ai-analyze: both need "is this probe's
  // diagnosis data trustworthy" (same gate as /diagnose) before computing anything.
  type ReportGate = { ok: true; targets: AlbumImage[] } | { ok: false; error: string; message: string };
  const checkReportGate = (test: AlbumTest): ReportGate => {
    if (!ml.diagnosisLoaded) {
      return { ok: false, error: 'no_model', message: 'No diagnosis model yet — an admin must teach conditions first.' };
    }
    const good = test.images.filter((i) => i.acceptable === true);
    const verified = good.length > 0 && good.length === test.images.length;
    if (!verified && !test.diagnosisAllowed) {
      return { ok: false, error: 'not_verified', message: 'Verify the probe first — every image must be marked good, or request admin permission.' };
    }
    const targets = verified ? good : test.images;
    if (targets.length === 0) {
      return { ok: false, error: 'no_images', message: 'This probe has no images to report.' };
    }
    return { ok: true, targets };
  };

  // Shared by /report/generate and /ai-analyze: the diagnosis-score + nuclear-
  // electroactivity computation, decoupled from credit charging / persistence so
  // each route can apply its own cost + storage semantics around it.
  const computeDiagnosisAndNuclear = async (
    test: AlbumTest,
    targets: AlbumImage[],
  ): Promise<{ diseases: { condition: string; percent: number }[]; nucleiActivePercent: number | null; biologicalAge: number | null }> => {
    // Diagnose: a probe's hand-set diagnoses win; otherwise compute from the model.
    const scores: Record<string, number> = {};
    if (Object.keys(test.diagnoses).length > 0) {
      Object.assign(scores, test.diagnoses);
    } else {
      for (const img of targets) {
        const stored = await album.getImage(test.id, img.id);
        if (!stored) continue;
        const prediction = await ml.diagnose(stored.data);
        for (const [label, score] of Object.entries(prediction.scores)) {
          scores[label] = Math.max(scores[label] ?? 0, score);
        }
      }
    }
    // Combine the three signals (priority image > physiology > questionnaire).
    const finalScores = combineScores(scores, physiology.getEdges(), questionnaireBoosts(test.questionnaire));
    const diseases = Object.entries(finalScores)
      .map(([condition, fit]) => ({ condition, percent: Math.round(fit * 100) }))
      .filter((d) => d.percent > 0 && d.condition !== 'Healthy')
      .sort((a, b) => b.percent - a.percent);

    // Electro-activity: mean Active fraction across the probe's analyzed pairs.
    let nucleiActivePercent: number | null = null;
    if (ml.nuclearLoaded && test.nuclearPairs.length > 0) {
      const active = NUCLEAR_CLASSES[0];
      const passive = NUCLEAR_CLASSES[1];
      let sum = 0;
      let n = 0;
      for (const pair of test.nuclearPairs) {
        let a = 0;
        let p = 0;
        for (const img of [pair.left, pair.right]) {
          const stored = await album.getNuclearImage(test.id, img.id);
          if (!stored) continue;
          const prediction = await ml.analyzeNuclear(stored.data);
          a += prediction.scores[active] ?? 0;
          p += prediction.scores[passive] ?? 0;
        }
        const total = a + p || 1;
        await album.setNuclearResult(test.id, pair.id, { [active]: a / total, [passive]: p / total });
        sum += a / total;
        n += 1;
      }
      if (n > 0) nucleiActivePercent = Math.round((sum / n) * 100);
    }
    const biologicalAge = nucleiActivePercent === null ? null : biologicalAgeFromActivity(nucleiActivePercent / 100);
    return { diseases, nucleiActivePercent, biologicalAge };
  };

  // Create a test (title + description + one or more images).
  app.post(
    '/v1/album',
    authed,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const title = TitleSchema.safeParse(req.body?.title);
      if (!title.success) {
        res.status(400).json({ error: 'bad_request', message: title.error.issues[0]?.message ?? 'invalid title' });
        return;
      }
      const description = DescriptionSchema.safeParse(req.body?.description ?? '');
      if (!description.success) {
        res.status(400).json({ error: 'bad_request', message: 'description too long (max 1000 chars)' });
        return;
      }
      const files = filesOf(req);
      const exts = (res.locals.imageExts as string[]) ?? [];
      const mags = parseMagnifications(req.body?.magnifications, files.length);
      const accs = parseAcceptables(req.body?.acceptables, files.length, currentUser(res).role === 'admin');
      const images = files.map((f, i) => ({ data: f.buffer, ext: exts[i] ?? 'img', magnification: mags[i]!, acceptable: accs[i]! }));
      const test = await album.create({
        owner: currentUser(res).username,
        title: title.data,
        description: description.data,
        system: parseSystem(req.body?.system),
        images,
      });
      res.json({ test });
    }),
  );

  // List tests (user → own; admin → all, optional ?owner= filter).
  app.get(
    '/v1/album',
    authed,
    wrap(async (req, res) => {
      const user = currentUser(res);
      const owner =
        user.role === 'admin' ? (typeof req.query.owner === 'string' ? req.query.owner : undefined) : user.username;
      res.json({ tests: await album.list(owner) });
    }),
  );

  // Fetch one image of a test.
  app.get(
    '/v1/album/:testId/images/:imageId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid image id.' });
        return;
      }
      const img = await album.getImage(test.id, imageId);
      if (!img) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      // Image bytes for a given id never change → let the browser cache them and
      // skip re-requests entirely (no repeated 304 round-trips). Private: it's auth'd.
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.type(extToMime(img.ext)).send(img.data);
    }),
  );

  // Add image(s) to a test.
  app.post(
    '/v1/album/:testId/images',
    authed,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const files = filesOf(req);
      const exts = (res.locals.imageExts as string[]) ?? [];
      const mags = parseMagnifications(req.body?.magnifications, files.length);
      const accs = parseAcceptables(req.body?.acceptables, files.length, currentUser(res).role === 'admin');
      const images = files.map((f, i) => ({ data: f.buffer, ext: exts[i] ?? 'img', magnification: mags[i]!, acceptable: accs[i]! }));
      res.json({ test: await album.addImages(test.id, images) });
    }),
  );

  // Remove one image from a test.
  app.delete(
    '/v1/album/:testId/images/:imageId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid image id.' });
        return;
      }
      res.json({ test: await album.removeImage(test.id, imageId) });
    }),
  );

  // Edit a test's title/description.
  app.patch(
    '/v1/album/:testId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = UpdateTestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid title or description.' });
        return;
      }
      res.json({ test: await album.update(test.id, parsed.data) });
    }),
  );

  // Delete a test (and its images).
  app.delete(
    '/v1/album/:testId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      await album.remove(test.id);
      res.json({ ok: true });
    }),
  );

  // Analyze: run prediction on all of the test's images.
  app.post(
    '/v1/album/:testId/analyze',
    authed,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      if (!ml.modelLoaded) {
        res.status(409).json({ error: 'no_model', message: 'No trained model yet — an admin must teach examples first.' });
        return;
      }
      // Phase 1 verification is free. Analyze each image separately, SCOPED to its
      // known context (this probe's system + the image's magnification): the model
      // judges good vs bad only among classes in that context. Auto-mark unmarked.
      const images = await album.readImages(test.id);
      const results = [];
      for (const img of images) {
        const prediction = await ml.predict(img.data);
        const ctx = contextPrefix(test.system, img.magnification);
        const goodScore = prediction.scores[`${ctx}${GOOD_LABEL}`] ?? 0;
        const badScore = prediction.scores[`${ctx}${BAD_LABEL}`] ?? 0;
        const known = goodScore > 0 || badScore > 0;
        const good = goodScore >= badScore;
        // Report the in-context verdict when the model knows this context.
        const label = known ? `${ctx}${good ? GOOD_LABEL : BAD_LABEL}` : prediction.label;
        results.push({ imageId: img.id, magnification: img.magnification, ...prediction, label });
        if (known && img.acceptable === null) {
          await album.markImage(test.id, img.id, good);
        }
      }
      res.json({ results });
    }),
  );

  // Mark one image good/bad/unmarked (admin only).
  app.patch(
    '/v1/album/:testId/images/:imageId/mark',
    authed,
    adminOnly,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId) || !test.images.some((i) => i.id === imageId)) {
        res.status(UUID_RE.test(imageId) ? 404 : 400).json({ error: 'bad_request', message: 'Invalid or unknown image id.' });
        return;
      }
      const parsed = MarkImageSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'acceptable must be true, false or null.' });
        return;
      }
      res.json({ test: await album.markImage(test.id, imageId, parsed.data.acceptable) });
    }),
  );

  // Teach the model from ONE image (admin only). Its class = system × magnification × verdict.
  app.post(
    '/v1/album/:testId/images/:imageId/teach',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid image id.' });
        return;
      }
      const image = test.images.find((i) => i.id === imageId);
      if (!image) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      if (image.acceptable === null) {
        res.status(400).json({ error: 'bad_request', message: 'Mark the image good or bad before teaching.' });
        return;
      }
      const stored = await album.getImage(test.id, imageId);
      if (!stored) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      const label = labelFor(test.system, image.magnification, image.acceptable);
      await ml.teach(stored.data, label, stored.ext);
      const updated = await album.markImageTaught(test.id, imageId);
      res.json({ ok: true, label, imageId, test: updated });
    }),
  );

  // Phase 2 — Diagnose a VERIFIED probe (all images good) against the diagnostic
  // conditions, aggregating per condition across the probe's images (max fit).
  app.post(
    '/v1/album/:testId/diagnose',
    authed,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      if (!ml.diagnosisLoaded) {
        res.status(409).json({ error: 'no_model', message: 'No diagnosis model yet — an admin must teach conditions first (via a probe equalizer).' });
        return;
      }
      const good = test.images.filter((i) => i.acceptable === true);
      const verified = good.length > 0 && good.length === test.images.length;
      // Normally every image must be verified good; an admin-granted override
      // (via an approved permission request) lets diagnosis run over ALL images.
      if (!verified && !test.diagnosisAllowed) {
        res.status(409).json({ error: 'not_verified', message: 'Verify the probe first — every image must be marked good, or request admin permission.' });
        return;
      }
      const targets = verified ? good : test.images;
      if (targets.length === 0) {
        res.status(409).json({ error: 'no_images', message: 'This probe has no images to diagnose.' });
        return;
      }
      const me = currentUser(res);
      const account = me.role === 'admin' ? null : users.get(me.username);
      if (account && account.credits < DIAGNOSE_COST) {
        res.status(402).json({ error: 'insufficient_credits', message: `Not enough credits — diagnosis costs ${DIAGNOSE_COST}.` });
        return;
      }
      const scores: Record<string, number> = {};
      for (const img of targets) {
        const stored = await album.getImage(test.id, img.id);
        if (!stored) continue;
        const prediction = await ml.diagnose(stored.data);
        for (const [label, score] of Object.entries(prediction.scores)) {
          scores[label] = Math.max(scores[label] ?? 0, score);
        }
      }
      if (account) {
        const balanceAfter = account.credits - DIAGNOSE_COST;
        await users.update(me.username, { credits: balanceAfter });
        await ledger.record({ username: me.username, delta: -DIAGNOSE_COST, balanceAfter, reason: 'diagnose', by: me.username });
      }
      const conditions = Object.entries(scores)
        .map(([label, score]) => ({ label, score }))
        .sort((a, b) => b.score - a.score);
      res.json({ conditions });
    }),
  );

  // Teach the diagnosis model: this probe's good images exhibit `condition` (admin).
  app.post(
    '/v1/album/:testId/diagnose/teach',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = DiagnoseTeachSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'Unknown diagnostic condition.' });
        return;
      }
      const good = test.images.filter((i) => i.acceptable === true);
      if (good.length === 0) {
        res.status(400).json({ error: 'bad_request', message: 'Mark some images good before teaching a diagnosis.' });
        return;
      }
      for (const img of good) {
        const stored = await album.getImage(test.id, img.id);
        if (stored) await ml.teachDiagnosis(stored.data, parsed.data.condition, stored.ext);
      }
      res.json({ ok: true, condition: parsed.data.condition, taught: good.length });
    }),
  );

  // Admin's diagnosis equalizer (Phase 2 teaching). Stores the chosen per-condition
  // fits on the probe (UI memory) and — when the probe is VERIFIED GOOD — teaches the
  // shared diagnosis model from ALL its images: each condition with fit > 0 gets the
  // images added `round(fit × STEPS)` times, so a higher slider pulls KNN votes harder.
  // Unknown conditions are dropped; fits are in [0, 1]. Diagnosis results always come
  // from the trained model (this never short-circuits /diagnose).
  app.patch(
    '/v1/album/:testId/diagnoses',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = DiagnosesSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'diagnoses must map conditions to a fit between 0 and 1.' });
        return;
      }
      const known = new Set<string>(CONDITIONS);
      const diagnoses: Record<string, number> = {};
      for (const [label, score] of Object.entries(parsed.data.diagnoses)) {
        if (known.has(label)) diagnoses[label] = score;
      }
      const updated = await album.setDiagnoses(test.id, diagnoses);

      // Teach only from a fully-verified probe (Phase 2 follows Phase 1). Each good
      // image is embedded ONCE and added under every condition at its weight, so the
      // request stays fast (≈ one MobileNet pass per image, not per copy).
      const good = test.images.filter((i) => i.acceptable === true);
      const verified = good.length > 0 && good.length === test.images.length;
      let taught = 0;
      if (verified) {
        const entries = Object.entries(diagnoses)
          .map(([label, fit]) => ({ label, count: Math.round(fit * DIAGNOSIS_WEIGHT_STEPS) }))
          .filter((e) => e.count > 0);
        if (entries.length > 0) {
          const perImage = entries.reduce((sum, e) => sum + e.count, 0);
          for (const img of good) {
            const stored = await album.getImage(test.id, img.id);
            if (!stored) continue;
            await ml.teachDiagnosisBatch(stored.data, stored.ext, entries);
            taught += perImage;
          }
        }
      }
      // Mark which images the diagnosis model now accounts for (the good ones).
      const result = taught > 0 ? ((await album.stampDiagnosisTaught(test.id)) ?? updated) : updated;
      res.json({ test: result, verified, taught });
    }),
  );

  // Save the probe's patient questionnaire (any owner/admin). Mandatory fields +
  // GDPR consent are enforced; not yet used by the model.
  app.put(
    '/v1/album/:testId/questionnaire',
    authed,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = QuestionnaireSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'Invalid questionnaire.' });
        return;
      }
      const questionnaire: Questionnaire = { ...parsed.data, updatedAt: new Date().toISOString() };
      res.json({ test: await album.setQuestionnaire(test.id, questionnaire) });
    }),
  );

  // Save the finalized per-probe report (admin only). Users view/download it read-only;
  // the report's values may intentionally diverge from the live model.
  app.put(
    '/v1/album/:testId/report',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = ReportSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'Invalid report.' });
        return;
      }
      const report: ProbeReport = { ...parsed.data, updatedAt: new Date().toISOString() };
      res.json({ test: await album.setReport(test.id, report) });
    }),
  );

  // Generate a report by RUNNING the models: diagnose (verified probe) + nuclear
  // electro-activity. Charges the report fee ONCE for non-admins (admins free),
  // saves the computed report, and returns the updated probe. Re-running re-charges.
  app.post(
    '/v1/album/:testId/report/generate',
    authed,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const gate = checkReportGate(test);
      if (!gate.ok) {
        res.status(409).json({ error: gate.error, message: gate.message });
        return;
      }
      const me = currentUser(res);
      const account = me.role === 'admin' ? null : users.get(me.username);
      if (account && account.credits < DIAGNOSE_COST) {
        res.status(402).json({ error: 'insufficient_credits', message: `Not enough credits — the report costs ${DIAGNOSE_COST}.` });
        return;
      }

      const { diseases, nucleiActivePercent, biologicalAge } = await computeDiagnosisAndNuclear(test, gate.targets);

      if (account) {
        const balanceAfter = account.credits - DIAGNOSE_COST;
        await users.update(me.username, { credits: balanceAfter });
        await ledger.record({ username: me.username, delta: -DIAGNOSE_COST, balanceAfter, reason: 'report', by: me.username });
      }

      const report: ProbeReport = {
        patientName: test.title,
        sex: test.questionnaire?.sex ?? null,
        age: test.questionnaire?.age ?? null,
        diseases,
        nucleiActivePercent,
        biologicalAge,
        notes: test.notes,
        updatedAt: new Date().toISOString(),
      };
      res.json({ test: await album.setReport(test.id, report) });
    }),
  );

  // AI Analyze (§4E) — standalone Claude narrative, independent of the saved
  // report: the cytology section is a VISION comparison of the probe's images
  // against admin-defined cytomorphology etalons (/v1/cytomorphology-params);
  // nuclear/pH/questionnaire stay text-only, reading the probe's LIVE nuclear
  // numbers, the questionnaire's reported pH (single.salivaPh), and the
  // structured questionnaire (never `notes`). Admin-only for now, so it's free
  // (no credit charge) — when opened to non-admins, add a credit check here the
  // same way /report/generate does. Same verification gate as /diagnose —
  // unverified images give meaningless scores.
  app.post(
    '/v1/album/:testId/ai-analyze',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      if (!ai.available) {
        res.status(503).json({ error: 'service_unavailable', message: 'AI observations are not configured on this server.' });
        return;
      }
      const gate = checkReportGate(test);
      if (!gate.ok) {
        res.status(409).json({ error: gate.error, message: gate.message });
        return;
      }

      const { nucleiActivePercent, biologicalAge } = await computeDiagnosisAndNuclear(test, gate.targets);

      const cytologyParams: CytologyParamImage[] = [];
      for (const p of await cytomorphology.list()) {
        const img = await cytomorphology.getImage(p.id);
        if (!img) continue;
        cytologyParams.push({
          name: p.name,
          description: p.description,
          imageBase64: img.data.toString('base64'),
          mediaType: extToMime(img.ext) as ObservationMediaType,
        });
      }
      const cytologyProbeImages: CytologyProbeImage[] = [];
      for (const img of gate.targets) {
        const stored = await album.getImage(test.id, img.id);
        if (!stored) continue;
        cytologyProbeImages.push({
          id: img.id,
          magnification: img.magnification,
          imageBase64: stored.data.toString('base64'),
          mediaType: extToMime(stored.ext) as ObservationMediaType,
        });
      }
      const cytology: CytologyInput | null =
        cytologyParams.length > 0 && cytologyProbeImages.length > 0 ? { params: cytologyParams, probeImages: cytologyProbeImages } : null;

      const phRaw = test.questionnaire?.single?.['salivaPh'];
      const phParsed = phRaw !== undefined ? Number(phRaw) : NaN;
      const input: ObservationInput = {
        cytology,
        nucleiActivePercent,
        biologicalAge,
        phValue: Number.isFinite(phParsed) ? phParsed : null,
        questionnaire: test.questionnaire
          ? {
              sex: test.questionnaire.sex,
              age: test.questionnaire.age,
              operations: test.questionnaire.operations,
              injuries: test.questionnaire.injuries,
              pastDiseases: test.questionnaire.pastDiseases,
              chronicDiseases: test.questionnaire.chronicDiseases,
              complaints: test.questionnaire.complaints,
              badHabits: test.questionnaire.badHabits,
              single: test.questionnaire.single,
            }
          : null,
      };
      const observations = await ai.generate(input);
      res.json({ test: await album.setAiObservations(test.id, observations) });
    }),
  );

  // Physiology dependencies — global, admin-only medical-knowledge config that
  // influences report classification (see diagnosis-scoring.ts). Users never see it.
  app.get(
    '/v1/physiology',
    authed,
    adminOnly,
    wrap(async (_req, res) => {
      res.json({ edges: physiology.getEdges() });
    }),
  );
  app.put(
    '/v1/physiology',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const body = (req.body ?? {}) as { edges?: unknown };
      const parsed = PhysiologyEdgesSchema.safeParse(body.edges);
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid physiology edges.' });
        return;
      }
      res.json({ edges: await physiology.setEdges(parsed.data as PhysiologyEdge[]) });
    }),
  );

  // Cytomorphology reference ("etalon") parameters — global, admin-only. Each is a
  // name + one example image; the AI-analyze cytology agent (§4E) compares a
  // probe's images against every defined parameter via Claude Vision. Grayscaled
  // at ingestion like every other image route, so the etalon matches what the
  // probe images actually look like (they're grayscaled too — see upload.ts).
  // Admin-only end to end, same as physiology: never shown to non-admin users.
  app.get(
    '/v1/cytomorphology-params',
    authed,
    adminOnly,
    wrap(async (_req, res) => {
      res.json({ params: await cytomorphology.list() });
    }),
  );
  app.post(
    '/v1/cytomorphology-params',
    authed,
    adminOnly,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const name = CytomorphologyNameSchema.safeParse(req.body?.name);
      if (!name.success) {
        res.status(400).json({ error: 'bad_request', message: name.error.issues[0]?.message ?? 'invalid name' });
        return;
      }
      const description = CytomorphologyDescriptionSchema.safeParse(req.body?.description ?? '');
      if (!description.success) {
        res.status(400).json({ error: 'bad_request', message: 'description too long (max 1000 chars)' });
        return;
      }
      const files = filesOf(req);
      if (files.length !== 1) {
        res.status(400).json({ error: 'bad_request', message: 'Exactly one reference image is required.' });
        return;
      }
      const exts = (res.locals.imageExts as string[]) ?? [];
      const param = await cytomorphology.add(name.data, description.data, { data: files[0]!.buffer, ext: exts[0] ?? 'img' });
      res.status(201).json({ param });
    }),
  );
  // Edit a saved parameter: any of name/description/image may be changed; omitted
  // fields keep their current value (image is optional here — unlike create, where
  // it's required). Same grayscale-at-ingestion treatment when a new image is sent.
  app.patch(
    '/v1/cytomorphology-params/:paramId',
    authed,
    adminOnly,
    limiter,
    upload,
    wrap(validateOptionalImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const patch: CytomorphologyParamPatch = {};
      if (req.body?.name !== undefined) {
        const name = CytomorphologyNameSchema.safeParse(req.body.name);
        if (!name.success) {
          res.status(400).json({ error: 'bad_request', message: name.error.issues[0]?.message ?? 'invalid name' });
          return;
        }
        patch.name = name.data;
      }
      if (req.body?.description !== undefined) {
        const description = CytomorphologyDescriptionSchema.safeParse(req.body.description);
        if (!description.success) {
          res.status(400).json({ error: 'bad_request', message: 'description too long (max 1000 chars)' });
          return;
        }
        patch.description = description.data;
      }
      const files = filesOf(req);
      if (files.length > 1) {
        res.status(400).json({ error: 'bad_request', message: 'At most one reference image is allowed.' });
        return;
      }
      if (files.length === 1) {
        const exts = (res.locals.imageExts as string[]) ?? [];
        patch.file = { data: files[0]!.buffer, ext: exts[0] ?? 'img' };
      }
      const param = await cytomorphology.update(req.params.paramId ?? '', patch);
      if (!param) {
        res.status(404).json({ error: 'not_found', message: 'Parameter not found.' });
        return;
      }
      res.json({ param });
    }),
  );
  app.delete(
    '/v1/cytomorphology-params/:paramId',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      await cytomorphology.remove(req.params.paramId ?? '');
      res.json({ ok: true });
    }),
  );
  app.get(
    '/v1/cytomorphology-params/:paramId/image',
    authed,
    adminOnly,
    wrap(async (req, res) => {
      const img = await cytomorphology.getImage(req.params.paramId ?? '');
      if (!img) {
        res.status(404).json({ error: 'not_found', message: 'Parameter image not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.type(extToMime(img.ext)).send(img.data);
    }),
  );

  // Set the probe's free-text specialist notes (admin only). Display-only commentary —
  // never read by any model path; users see it read-only.
  app.patch(
    '/v1/album/:testId/notes',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = NotesSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'notes must be a string (max 4000 chars).' });
        return;
      }
      res.json({ test: await album.setNotes(test.id, parsed.data.notes) });
    }),
  );

  // --- Phase 3: Cells Nuclear Activity (CNAV) ---
  // Add a pair: exactly two picked video frames (left = max-left, right = max-right),
  // sent as the `images` field in order. Owner or admin. Frames are grayscaled like
  // every other stored image so the model's preprocessing path stays identical.
  app.post(
    '/v1/album/:testId/nuclear-pairs',
    authed,
    limiter,
    upload,
    wrap(validateImageContents),
    wrap(grayscaleImages),
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const files = filesOf(req);
      const exts = (res.locals.imageExts as string[]) ?? [];
      if (files.length !== 2) {
        res.status(400).json({ error: 'bad_request', message: 'Exactly two frames (left and right) are required.' });
        return;
      }
      const pair = {
        left: { data: files[0]!.buffer, ext: exts[0] ?? 'img' },
        right: { data: files[1]!.buffer, ext: exts[1] ?? 'img' },
      };
      res.status(201).json({ test: await album.addNuclearPair(test.id, pair) });
    }),
  );

  // Remove one nuclear pair.
  app.delete(
    '/v1/album/:testId/nuclear-pairs/:pairId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const pairId = req.params.pairId ?? '';
      if (!UUID_RE.test(pairId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid pair id.' });
        return;
      }
      res.json({ test: await album.removeNuclearPair(test.id, pairId) });
    }),
  );

  // Fetch one nuclear frame's bytes.
  app.get(
    '/v1/album/:testId/nuclear-images/:imageId',
    authed,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid image id.' });
        return;
      }
      const img = await album.getNuclearImage(test.id, imageId);
      if (!img) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.type(extToMime(img.ext)).send(img.data);
    }),
  );

  // Analyze ALL of the probe's nuclear pairs: score each frame as active vs passive,
  // aggregate per pair (stored) and across the run (returned). Non-admins pay NUCLEAR_COST.
  app.post(
    '/v1/album/:testId/nuclear/analyze',
    authed,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      if (!ml.nuclearLoaded) {
        res.status(409).json({ error: 'no_model', message: 'No nuclear-activity model yet — an admin must teach it first.' });
        return;
      }
      if (test.nuclearPairs.length === 0) {
        res.status(409).json({ error: 'no_pairs', message: 'Add at least one nuclear-activity pair first.' });
        return;
      }
      const me = currentUser(res);
      const account = me.role === 'admin' ? null : users.get(me.username);
      if (account && account.credits < NUCLEAR_COST) {
        res.status(402).json({ error: 'insufficient_credits', message: `Not enough credits — analysis costs ${NUCLEAR_COST}.` });
        return;
      }
      const active = NUCLEAR_CLASSES[0];
      const passive = NUCLEAR_CLASSES[1];
      let runActive = 0;
      let runPassive = 0;
      const pairs: { id: string; result: Record<string, number> }[] = [];
      for (const pair of test.nuclearPairs) {
        let a = 0;
        let p = 0;
        for (const img of [pair.left, pair.right]) {
          const stored = await album.getNuclearImage(test.id, img.id);
          if (!stored) continue;
          const prediction = await ml.analyzeNuclear(stored.data);
          a += prediction.scores[active] ?? 0;
          p += prediction.scores[passive] ?? 0;
        }
        const total = a + p || 1;
        const result = { [active]: a / total, [passive]: p / total };
        await album.setNuclearResult(test.id, pair.id, result);
        runActive += a / total;
        runPassive += p / total;
        pairs.push({ id: pair.id, result });
      }
      if (account) {
        const balanceAfter = account.credits - NUCLEAR_COST;
        await users.update(me.username, { credits: balanceAfter });
        await ledger.record({ username: me.username, delta: -NUCLEAR_COST, balanceAfter, reason: 'nuclear', by: me.username });
      }
      const runTotal = runActive + runPassive || 1;
      res.json({
        result: { [active]: runActive / runTotal, [passive]: runPassive / runTotal },
        pairs,
      });
    }),
  );

  // Teach the nuclear model from this probe's pair frames (admin). The equalizer
  // sends the two classes' weights (0..1); each frame is added round(weight × STEPS) times.
  app.post(
    '/v1/album/:testId/nuclear/teach',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const parsed = NuclearTeachSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'values must map active/passive to a weight between 0 and 1.' });
        return;
      }
      const known = new Set<string>(NUCLEAR_CLASSES);
      const entries = Object.entries(parsed.data.values)
        .filter(([label]) => known.has(label))
        .map(([label, weight]) => ({ label, count: Math.round(weight * DIAGNOSIS_WEIGHT_STEPS) }))
        .filter((e) => e.count > 0);
      if (entries.length === 0) {
        res.status(400).json({ error: 'bad_request', message: 'Set an active and/or passive weight above zero.' });
        return;
      }
      const images = await album.readNuclearImages(test.id);
      if (images.length === 0) {
        res.status(400).json({ error: 'bad_request', message: 'Add nuclear-activity pairs before teaching.' });
        return;
      }
      for (const img of images) {
        await ml.teachNuclearBatch(img.data, img.ext, entries);
      }
      // Persist the admin's chosen weights on the probe so the equalizer reseeds to them.
      const weights = Object.fromEntries(Object.entries(parsed.data.values).filter(([label]) => known.has(label)));
      const updated = await album.setNuclearWeights(test.id, weights);
      res.json({ ok: true, taught: images.length, classes: ml.getNuclearClasses(), test: updated ?? test });
    }),
  );

  // Correct the model from an analyzed image (admin). The UI's equalizer picks
  // the right class; this re-teaches THIS image under that class, shifting the
  // KNN vote so future predictions improve. Returns the re-prediction.
  app.post(
    '/v1/album/:testId/images/:imageId/correct',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const test = await getAccessibleTest(req, res);
      if (!test) return;
      const imageId = req.params.imageId ?? '';
      if (!UUID_RE.test(imageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid image id.' });
        return;
      }
      const parsed = CorrectSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'invalid correction' });
        return;
      }
      const { label } = parsed.data;
      if (!ml.getClasses().includes(label)) {
        res.status(400).json({ error: 'bad_request', message: 'Unknown class label.' });
        return;
      }
      const image = await album.getImage(test.id, imageId);
      if (!image) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      await ml.teach(image.data, label, image.ext);
      const result = await ml.predict(image.data);
      res.json({ ok: true, label, result, exampleCount: ml.getExampleCounts()[label] ?? 0 });
    }),
  );

  // --- User administration (admin only) ---
  app.get('/v1/users', authed, adminOnly, (_req, res) => {
    res.json({ users: users.list() });
  });

  // Credit history (admin): every spend + admin grant/adjust, newest first.
  // Optional ?username= filters to one user.
  app.get('/v1/credits/ledger', authed, adminOnly, (req, res) => {
    const username = typeof req.query['username'] === 'string' ? req.query['username'] : undefined;
    res.json({ entries: ledger.list(username ? { username } : undefined) });
  });

  app.post(
    '/v1/users',
    authed,
    adminOnly,
    wrap(async (req, res) => {
      const parsed = CreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'invalid user' });
        return;
      }
      const startingCredits = parsed.data.credits ?? 0;
      const created = await users.create(parsed.data.username, parsed.data.password, parsed.data.role, startingCredits);
      if (!created) {
        res.status(409).json({ error: 'conflict', message: 'A user with that name already exists.' });
        return;
      }
      if (startingCredits > 0) {
        await ledger.record({ username: created.username, delta: startingCredits, balanceAfter: startingCredits, reason: 'admin_create', by: currentUser(res).username });
      }
      res.status(201).json({ user: created });
    }),
  );

  app.patch(
    '/v1/users/:username',
    authed,
    adminOnly,
    wrap(async (req, res) => {
      const parsed = UpdateUserSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: parsed.error.issues[0]?.message ?? 'invalid update' });
        return;
      }
      const before = users.get(req.params.username ?? '');
      const updated = await users.update(req.params.username ?? '', parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'not_found', message: 'User not found.' });
        return;
      }
      // Record an admin credit adjustment when the balance actually changed.
      if (before && updated.credits !== before.credits) {
        await ledger.record({
          username: updated.username,
          delta: updated.credits - before.credits,
          balanceAfter: updated.credits,
          reason: 'admin_adjust',
          by: currentUser(res).username,
        });
      }
      res.json({ user: updated });
    }),
  );

  app.delete(
    '/v1/users/:username',
    authed,
    adminOnly,
    wrap(async (req, res) => {
      const username = req.params.username ?? '';
      if (username === currentUser(res).username) {
        res.status(400).json({ error: 'bad_request', message: 'You cannot delete your own account.' });
        return;
      }
      const removed = await users.remove(username);
      if (!removed) {
        res.status(404).json({ error: 'not_found', message: 'User not found.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  // --- Communication: admin ↔ user chat (with image attachments) + permission requests ---
  // A user only talks to the admin; the admin talks to many users. The conversation
  // key is always the non-admin participant's username.

  // Admin overview of all conversations (most-recently-active first).
  app.get(
    '/v1/conversations',
    authed,
    adminOnly,
    wrap(async (_req, res) => {
      res.json({ conversations: await comm.conversations() });
    }),
  );

  // A conversation's messages. User → own; admin → ?user=<username> (required).
  app.get(
    '/v1/messages',
    authed,
    wrap(async (req, res) => {
      const me = currentUser(res);
      const target = me.role === 'admin' ? (typeof req.query.user === 'string' ? req.query.user : '') : me.username;
      if (!target) {
        res.status(400).json({ error: 'bad_request', message: 'Specify which user to view (?user=).' });
        return;
      }
      res.json({ messages: await comm.list(target) });
    }),
  );

  // Send a message (optional single image attachment via the `images` field).
  app.post(
    '/v1/messages',
    authed,
    limiter,
    upload,
    wrap(validateOptionalImageContents),
    wrap(async (req, res) => {
      const me = currentUser(res);
      const bodyParsed = MessageBodySchema.safeParse(req.body?.body ?? '');
      if (!bodyParsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'Message is too long (max 2000 chars).' });
        return;
      }
      const target = me.role === 'admin' ? (typeof req.body?.user === 'string' ? req.body.user : '') : me.username;
      const targetUser = users.get(target);
      if (!targetUser || targetUser.role !== 'user') {
        res.status(400).json({ error: 'bad_request', message: 'Choose a valid user to message.' });
        return;
      }
      const files = filesOf(req);
      const exts = (res.locals.imageExts as string[]) ?? [];
      const attachment = files[0] ? { data: files[0].buffer, ext: exts[0] ?? 'img' } : null;
      if (!bodyParsed.data && !attachment) {
        res.status(400).json({ error: 'bad_request', message: 'Message cannot be empty.' });
        return;
      }
      const message = await comm.send({
        user: target,
        sender: me.username,
        senderRole: me.role,
        body: bodyParsed.data,
        attachment,
      });
      res.status(201).json({ message });
    }),
  );

  // Fetch a message's image attachment (admin, or the conversation's own user).
  app.get(
    '/v1/messages/:messageId/image',
    authed,
    wrap(async (req, res) => {
      const me = currentUser(res);
      const messageId = req.params.messageId ?? '';
      if (!UUID_RE.test(messageId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid message id.' });
        return;
      }
      if (me.role !== 'admin') {
        const mine = await comm.list(me.username);
        if (!mine.some((m) => m.id === messageId)) {
          res.status(403).json({ error: 'forbidden', message: 'You can only view your own messages.' });
          return;
        }
      }
      const att = await comm.getAttachment(messageId);
      if (!att) {
        res.status(404).json({ error: 'not_found', message: 'Image not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.type(extToMime(att.ext)).send(att.data);
    }),
  );

  // User asks the admin to allow diagnosis on a probe despite its verdict.
  app.post(
    '/v1/permission-requests',
    authed,
    limiter,
    wrap(async (req, res) => {
      const me = currentUser(res);
      const parsed = RequestPermissionSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'A valid probe id is required.' });
        return;
      }
      const test = await album.get(parsed.data.testId);
      if (!test) {
        res.status(404).json({ error: 'not_found', message: 'Test not found.' });
        return;
      }
      if (test.owner !== me.username) {
        res.status(403).json({ error: 'forbidden', message: 'You can only request access for your own probes.' });
        return;
      }
      const message = await comm.createRequest({
        user: test.owner,
        testId: test.id,
        testTitle: test.title,
        body: 'Requesting permission to diagnose this probe despite its verification result.',
      });
      res.status(201).json({ message });
    }),
  );

  // Admin approves/denies a permission request; approval unlocks diagnosis on the probe.
  app.post(
    '/v1/permission-requests/:requestId/resolve',
    authed,
    adminOnly,
    limiter,
    wrap(async (req, res) => {
      const requestId = req.params.requestId ?? '';
      if (!UUID_RE.test(requestId)) {
        res.status(400).json({ error: 'bad_request', message: 'Invalid request id.' });
        return;
      }
      const parsed = ResolveSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'bad_request', message: 'approve must be true or false.' });
        return;
      }
      const request = await comm.getRequest(requestId);
      if (!request) {
        res.status(404).json({ error: 'not_found', message: 'Request not found.' });
        return;
      }
      const message = await comm.resolveRequest(requestId, parsed.data.approve);
      if (parsed.data.approve && request.testId) {
        await album.setDiagnosisAllowed(request.testId, true);
      }
      res.json({ message });
    }),
  );

  // --- Static SPA (optional): serve the built Angular app + client-side routing fallback ---
  const staticDir = opts.staticDir ? resolve(opts.staticDir) : '';
  if (staticDir && existsSync(staticDir)) {
    const indexHtml = join(staticDir, 'index.html');
    // index.html must always revalidate so a new build loads on a normal reload
    // (without an explicit header browsers heuristically cache it and serve stale
    // chunk references). Hashed JS/CSS are content-addressed → cache long-term.
    app.use(
      express.static(staticDir, {
        setHeaders: (res, filePath) => {
          res.setHeader('Cache-Control', filePath.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.get(/^\/(?!v1\/).*/, (req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  // --- 404 (API + anything unmatched) ---
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Unknown route.' });
  });

  // --- Central error handler: predictable JSON, no stack leaks ---
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const mb = Math.round(opts.maxUploadBytes / (1024 * 1024));
        res.status(413).json({ error: 'payload_too_large', message: `An image exceeds the maximum size of ${mb} MB.` });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        res.status(400).json({ error: 'upload_error', message: 'Too many files in one request.' });
        return;
      }
      res.status(400).json({ error: 'upload_error', message: err.code });
      return;
    }
    logger.error('Unhandled request error', {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    res.status(500).json({ error: 'internal_error', message: 'An unexpected server error occurred.' });
  };
  app.use(errorHandler);

  return app;
}
