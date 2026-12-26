import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';

/**
 * Structured JSON logger (T1.5). Sensitive keys are redacted wherever they appear up to three
 * levels deep (SEC-12, AUDIT_LOG_DESIGN section 8). Redaction is a safety net: callers must still
 * avoid passing secrets to the logger in the first place.
 */

const SENSITIVE_KEYS = [
  'password',
  'newPassword',
  'currentPassword',
  'oldPassword',
  'passwordHash',
  'password_hash',
  'token',
  'accessToken',
  'refreshToken',
  'sessionToken',
  'resetToken',
  'activationToken',
  'csrfToken',
  'sessionId',
  'session_id',
  'sessionSecret',
  'secret',
  'mfaSecret',
  'mfa_secret',
  'mfaSecretEncrypted',
  'totp',
  'totpCode',
  'mfaCode',
  'recoveryCode',
  'recoveryCodes',
  'apiKey',
  'authorization',
  'cookie',
  'setCookie',
  'set-cookie',
  'certificateContent',
  'fileContent',
  'fileBuffer',
] as const;

function pathFor(key: string, depth: number): string {
  const wildcards = '*.'.repeat(depth);
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return `${wildcards}${key}`;
  // Keys such as "set-cookie" need bracket syntax: ["set-cookie"] or *["set-cookie"].
  return `${wildcards.replace(/\.$/, '')}["${key}"]`;
}

export const REDACT_PATHS: string[] = SENSITIVE_KEYS.flatMap((key) =>
  [0, 1, 2].map((depth) => pathFor(key, depth)),
);

export const REDACTED = '[REDACTED]';

export interface CreateLoggerOptions {
  level?: string;
  destination?: DestinationStream;
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const config: LoggerOptions = {
    level: options.level ?? 'info',
    base: { service: 'toolcare-web' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    redact: { paths: REDACT_PATHS, censor: REDACTED },
  };
  return options.destination ? pino(config, options.destination) : pino(config);
}

let shared: Logger | undefined;

/** Process-wide logger, configured from validated environment settings. */
export function getLogger(): Logger {
  shared ??= createLogger({ level: process.env.LOG_LEVEL ?? 'info' });
  return shared;
}
