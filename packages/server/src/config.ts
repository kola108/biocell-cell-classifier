import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  // Secret used to sign/verify JWTs. Must be long & random in production.
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  USERS_FILE: z.string().default('./data/users.json'),
  CREDIT_LEDGER_FILE: z.string().default('./data/credit-ledger.json'),
  PHYSIOLOGY_FILE: z.string().default('./data/physiology.json'),
  TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(28_800), // 8h
  MODEL_PATH: z.string().default('./data/model/cells.json'),
  EXAMPLES_DIR: z.string().default('./data/examples'),
  // Feature backbone: 'convnext' (ConvNeXt V2-Tiny via ONNX Runtime + DirectML) or 'mobilenet' (pure-JS tfjs).
  EMBEDDER: z.enum(['convnext', 'mobilenet']).default('convnext'),
  CONVNEXT_ONNX_PATH: z.string().default('./models/convnextv2-tiny.onnx'),
  ALBUMS_DIR: z.string().default('./data/albums'),
  MESSAGES_DIR: z.string().default('./data/messages'),
  CYTOMORPHOLOGY_DIR: z.string().default('./data/cytomorphology-params'),
  MAX_IMAGES_PER_REQUEST: z.coerce.number().int().positive().default(20),
  // Built Angular app to serve (so one origin/tunnel exposes UI + API). Empty = API only.
  STATIC_DIR: z.string().default(''),
  FRONTEND_ORIGINS: z.string().default(''),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  // 'true'/'false', or a number of proxy hops to trust. Set when behind a tunnel/reverse proxy.
  TRUST_PROXY: z.string().default('false'),
  // Optional — the server boots without it; the AI Observations route returns 503 until set.
  ANTHROPIC_API_KEY: z.string().optional(),
  // Models for the 4 parallel section agents and the 1 synthesis call (see ai-observation-service.ts).
  // Default is claude-opus-4-8 for both; operators may set a cheaper model (e.g. claude-sonnet-5) for
  // ANTHROPIC_AGENT_MODEL as an explicit cost/quality tradeoff — never changed automatically.
  ANTHROPIC_AGENT_MODEL: z.string().default('claude-opus-4-8'),
  ANTHROPIC_SYNTHESIS_MODEL: z.string().default('claude-opus-4-8'),
});

export interface AppConfig {
  port: number;
  jwtSecret: string;
  usersFile: string;
  creditLedgerFile: string;
  physiologyFile: string;
  tokenTtlSeconds: number;
  modelPath: string;
  examplesDir: string;
  embedder: 'convnext' | 'mobilenet';
  convnextOnnxPath: string;
  albumsDir: string;
  messagesDir: string;
  cytomorphologyDir: string;
  maxImagesPerRequest: number;
  staticDir: string;
  allowedOrigins: string[];
  maxUploadBytes: number;
  rateLimit: { windowMs: number; max: number };
  trustProxy: boolean | number;
  anthropicApiKey: string | undefined;
  anthropicAgentModel: string;
  anthropicSynthesisModel: string;
}

const csv = (s: string): string[] =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Parse + validate environment into a typed config. Throws on invalid input. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${issues}`);
  }
  const e = parsed.data;
  return {
    port: e.PORT,
    jwtSecret: e.JWT_SECRET,
    usersFile: e.USERS_FILE,
    creditLedgerFile: e.CREDIT_LEDGER_FILE,
    physiologyFile: e.PHYSIOLOGY_FILE,
    tokenTtlSeconds: e.TOKEN_TTL_SECONDS,
    modelPath: e.MODEL_PATH,
    examplesDir: e.EXAMPLES_DIR,
    embedder: e.EMBEDDER,
    convnextOnnxPath: e.CONVNEXT_ONNX_PATH,
    albumsDir: e.ALBUMS_DIR,
    messagesDir: e.MESSAGES_DIR,
    cytomorphologyDir: e.CYTOMORPHOLOGY_DIR,
    maxImagesPerRequest: e.MAX_IMAGES_PER_REQUEST,
    staticDir: e.STATIC_DIR,
    allowedOrigins: csv(e.FRONTEND_ORIGINS),
    maxUploadBytes: e.MAX_UPLOAD_BYTES,
    rateLimit: { windowMs: e.RATE_LIMIT_WINDOW_MS, max: e.RATE_LIMIT_MAX },
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
    anthropicApiKey: e.ANTHROPIC_API_KEY,
    anthropicAgentModel: e.ANTHROPIC_AGENT_MODEL,
    anthropicSynthesisModel: e.ANTHROPIC_SYNTHESIS_MODEL,
  };
}

/** 'true'/'false' → boolean; a numeric string → hop count; anything else → false. */
function parseTrustProxy(value: string): boolean | number {
  if (value === 'true') return true;
  if (value === 'false') return false;
  const hops = Number(value);
  return Number.isInteger(hops) && hops >= 0 ? hops : false;
}
