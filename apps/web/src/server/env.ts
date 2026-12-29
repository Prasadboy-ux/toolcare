import { z } from 'zod';
import { DEFAULT_TIME_ZONE } from '@toolcare/domain';

/**
 * Environment validation (T1.3). Runs at server start (see src/instrumentation.ts) so a
 * misconfigured deployment fails immediately instead of at the first request.
 *
 * Errors name the variable and the problem, never the value, so secrets cannot leak into logs.
 */

const PLACEHOLDER_PREFIX = /^replace-with/i;

const notPlaceholder = (value: string): boolean =>
  !PLACEHOLDER_PREFIX.test(value) && !/:replace-with[^@]*@/i.test(value);

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function isBase64Of32Bytes(value: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, 'base64').length === 32;
}

const WEAK_SECRET_SUBSTRING =
  /(changeme|secret123|password|example|default|placeholder|test-secret|dev-secret|ci-only|unit-test)/i;

function hasMinimumCharVariety(value: string, minUnique: number): boolean {
  return new Set(value).size >= minUnique;
}

function hasMinimumByteVariety(base64Key: string, minUnique: number): boolean {
  return new Set(Buffer.from(base64Key, 'base64')).size >= minUnique;
}

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_URL: z.url(),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// URL')
      .refine(notPlaceholder, 'still contains a placeholder value'),
    SESSION_SECRET: z
      .string()
      .min(32, 'must be at least 32 characters')
      .refine(notPlaceholder, 'still contains a placeholder value'),
    SESSION_SECRET_PREVIOUS: z
      .string()
      .min(32, 'must be at least 32 characters')
      .refine(notPlaceholder, 'still contains a placeholder value')
      .optional(),
    MFA_ENCRYPTION_KEY: z
      .string()
      .refine(isBase64Of32Bytes, 'must be the base64 encoding of exactly 32 bytes')
      .refine(notPlaceholder, 'still contains a placeholder value'),
    MFA_ENCRYPTION_KEY_PREVIOUS: z
      .string()
      .refine(isBase64Of32Bytes, 'must be the base64 encoding of exactly 32 bytes')
      .refine(notPlaceholder, 'still contains a placeholder value')
      .optional(),
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    SMTP_FROM: z.email(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    STORAGE_PATH: z.string().min(1),
    COMPANY_NAME: z.string().min(1).max(150),
    APP_TIME_ZONE: z
      .string()
      .refine(isValidTimeZone, 'must be a valid IANA time zone')
      .default(DEFAULT_TIME_ZONE),
    SESSION_IDLE_MINUTES: positiveInt(30),
    SESSION_ABSOLUTE_HOURS: positiveInt(12),
    REAUTH_WINDOW_MINUTES: positiveInt(5),
    UPLOAD_MAX_BYTES: positiveInt(10 * 1024 * 1024),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(1).max(10).default(1),
    ENABLE_SCHEDULER: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.SESSION_SECRET === env.MFA_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY'],
        message: 'must differ from SESSION_SECRET',
      });
    }
    if (env.SESSION_SECRET_PREVIOUS && env.SESSION_SECRET_PREVIOUS === env.SESSION_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_SECRET_PREVIOUS'],
        message: 'must differ from active SESSION_SECRET when set for rotation',
      });
    }
    if (
      env.MFA_ENCRYPTION_KEY_PREVIOUS &&
      env.MFA_ENCRYPTION_KEY_PREVIOUS === env.MFA_ENCRYPTION_KEY
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY_PREVIOUS'],
        message: 'must differ from active MFA_ENCRYPTION_KEY when set for rotation',
      });
    }
    if (env.NODE_ENV === 'production') {
      if (
        !hasMinimumCharVariety(env.SESSION_SECRET, 10) ||
        WEAK_SECRET_SUBSTRING.test(env.SESSION_SECRET)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_SECRET'],
          message: 'insufficient entropy or weak default pattern for production signing',
        });
      }
      if (
        env.SESSION_SECRET_PREVIOUS &&
        (!hasMinimumCharVariety(env.SESSION_SECRET_PREVIOUS, 10) ||
          WEAK_SECRET_SUBSTRING.test(env.SESSION_SECRET_PREVIOUS))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_SECRET_PREVIOUS'],
          message: 'insufficient entropy or weak default pattern for production rotation',
        });
      }
      if (!hasMinimumByteVariety(env.MFA_ENCRYPTION_KEY, 10)) {
        ctx.addIssue({
          code: 'custom',
          path: ['MFA_ENCRYPTION_KEY'],
          message: 'insufficient cryptographic byte diversity for production encryption',
        });
      }
      if (
        env.MFA_ENCRYPTION_KEY_PREVIOUS &&
        !hasMinimumByteVariety(env.MFA_ENCRYPTION_KEY_PREVIOUS, 10)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['MFA_ENCRYPTION_KEY_PREVIOUS'],
          message: 'insufficient cryptographic byte diversity for production rotation',
        });
      }
      if (!env.APP_URL.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['APP_URL'],
          message: 'must use https in production (session cookies are Secure)',
        });
      }
    }
    if (env.SESSION_IDLE_MINUTES > env.SESSION_ABSOLUTE_HOURS * 60) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_IDLE_MINUTES'],
        message: 'must not exceed the absolute session timeout',
      });
    }
    if ((env.SMTP_USER === undefined) !== (env.SMTP_PASSWORD === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_PASSWORD'],
        message: 'SMTP_USER and SMTP_PASSWORD must be set together',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export interface EnvIssue {
  variable: string;
  message: string;
}

export class EnvValidationError extends Error {
  readonly issues: readonly EnvIssue[];

  constructor(issues: readonly EnvIssue[]) {
    super(
      `Invalid environment configuration:\n${issues
        .map((issue) => `  - ${issue.variable}: ${issue.message}`)
        .join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/** Parses and validates a raw environment. Empty strings count as "not set". */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value !== '') cleaned[key] = value;
  }
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => ({
        variable: issue.path.join('.') || '(environment)',
        message: issue.message,
      })),
    );
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated environment, parsed once per process. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

export function resetEnvCacheForTests(): void {
  cached = undefined;
}
