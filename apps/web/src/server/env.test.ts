import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from './env';

const MFA_KEY = Buffer.alloc(32, 7).toString('base64');

function validEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'development',
    APP_URL: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://toolcare_app:s3cret@127.0.0.1:5432/toolcare',
    SESSION_SECRET: 'a'.repeat(40),
    MFA_ENCRYPTION_KEY: MFA_KEY,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_FROM: 'toolcare@example.com',
    STORAGE_PATH: '.local/storage',
    COMPANY_NAME: 'Demo Manufacturing Co',
    ...overrides,
  };
}

function issuesFor(env: Record<string, string | undefined>): string[] {
  try {
    parseEnv(env);
    return [];
  } catch (error) {
    if (error instanceof EnvValidationError) return error.issues.map((issue) => issue.variable);
    throw error;
  }
}

describe('parseEnv', () => {
  it('accepts a valid environment and applies defaults', () => {
    const env = parseEnv(validEnv());
    expect(env.APP_TIME_ZONE).toBe('Asia/Jakarta');
    expect(env.SESSION_IDLE_MINUTES).toBe(30);
    expect(env.SESSION_ABSOLUTE_HOURS).toBe(12);
    expect(env.REAUTH_WINDOW_MINUTES).toBe(5);
    expect(env.UPLOAD_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.TRUSTED_PROXY_HOPS).toBe(1);
    expect(env.ENABLE_SCHEDULER).toBe(true);
  });

  it('treats empty strings as not set', () => {
    expect(parseEnv(validEnv({ SMTP_USER: '', LOG_LEVEL: '' })).LOG_LEVEL).toBe('info');
  });

  it.each([
    'APP_URL',
    'DATABASE_URL',
    'SESSION_SECRET',
    'MFA_ENCRYPTION_KEY',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_FROM',
    'STORAGE_PATH',
    'COMPANY_NAME',
  ])('requires %s', (name) => {
    expect(issuesFor(validEnv({ [name]: undefined }))).toContain(name);
  });

  it('reports every problem at once', () => {
    const issues = issuesFor(validEnv({ SMTP_PORT: 'abc', COMPANY_NAME: undefined }));
    expect(issues).toEqual(expect.arrayContaining(['SMTP_PORT', 'COMPANY_NAME']));
  });

  it('rejects placeholder secrets copied from .env.example', () => {
    expect(
      issuesFor(
        validEnv({ SESSION_SECRET: 'replace-with-a-random-secret-of-at-least-32-characters' }),
      ),
    ).toContain('SESSION_SECRET');
    expect(
      issuesFor(
        validEnv({ DATABASE_URL: 'postgresql://u:replace-with-app-password@127.0.0.1:5432/x' }),
      ),
    ).toContain('DATABASE_URL');
  });

  it('rejects a short session secret and a bad MFA key', () => {
    expect(issuesFor(validEnv({ SESSION_SECRET: 'short' }))).toContain('SESSION_SECRET');
    expect(
      issuesFor(validEnv({ MFA_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') })),
    ).toContain('MFA_ENCRYPTION_KEY');
    expect(issuesFor(validEnv({ MFA_ENCRYPTION_KEY: 'not base64 !!' }))).toContain(
      'MFA_ENCRYPTION_KEY',
    );
  });

  it('rejects a non-PostgreSQL database URL', () => {
    expect(issuesFor(validEnv({ DATABASE_URL: 'mysql://x:y@host/db' }))).toContain('DATABASE_URL');
  });

  it('rejects an unknown time zone', () => {
    expect(issuesFor(validEnv({ APP_TIME_ZONE: 'Mars/Olympus' }))).toContain('APP_TIME_ZONE');
  });

  it('requires https and high-entropy distinct secrets in production', () => {
    const strongSession = '9fK2mP7qR4sT8vW1xY3zB6cD0eF5gH2jK4L';
    const strongMfaKey = Buffer.from(
      Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256),
    ).toString('base64');

    const issues = issuesFor(validEnv({ NODE_ENV: 'production' }));
    expect(issues).toContain('APP_URL');
    expect(issues).toContain('SESSION_SECRET');
    expect(issues).toContain('MFA_ENCRYPTION_KEY');

    expect(
      issuesFor(
        validEnv({
          NODE_ENV: 'production',
          APP_URL: 'https://toolcare.example.com',
          SESSION_SECRET: strongSession,
          MFA_ENCRYPTION_KEY: strongMfaKey,
        }),
      ),
    ).toEqual([]);
  });

  it('rejects weak patterns, duplicate keys, and accepts valid rotation secrets (F-024)', () => {
    const strongSession = '9fK2mP7qR4sT8vW1xY3zB6cD0eF5gH2jK4L';
    const prevSession = '3mN8pQ2rS5tV9wX1yZ4aB7cE0fG6hJ2kL8P';
    const strongMfaKey = Buffer.from(
      Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256),
    ).toString('base64');
    const prevMfaKey = Buffer.from(
      Array.from({ length: 32 }, (_, i) => (i * 11 + 17) % 256),
    ).toString('base64');

    expect(
      issuesFor(
        validEnv({
          SESSION_SECRET: MFA_KEY,
          MFA_ENCRYPTION_KEY: MFA_KEY,
        }),
      ),
    ).toContain('MFA_ENCRYPTION_KEY');

    expect(
      issuesFor(
        validEnv({
          NODE_ENV: 'production',
          APP_URL: 'https://toolcare.example.com',
          SESSION_SECRET: 'changeme-production-session-secret-0123456789',
          MFA_ENCRYPTION_KEY: strongMfaKey,
        }),
      ),
    ).toContain('SESSION_SECRET');

    expect(
      issuesFor(
        validEnv({
          SESSION_SECRET: strongSession,
          SESSION_SECRET_PREVIOUS: strongSession,
          MFA_ENCRYPTION_KEY: strongMfaKey,
          MFA_ENCRYPTION_KEY_PREVIOUS: strongMfaKey,
        }),
      ),
    ).toEqual(expect.arrayContaining(['SESSION_SECRET_PREVIOUS', 'MFA_ENCRYPTION_KEY_PREVIOUS']));

    const rotated = parseEnv(
      validEnv({
        NODE_ENV: 'production',
        APP_URL: 'https://toolcare.example.com',
        SESSION_SECRET: strongSession,
        SESSION_SECRET_PREVIOUS: prevSession,
        MFA_ENCRYPTION_KEY: strongMfaKey,
        MFA_ENCRYPTION_KEY_PREVIOUS: prevMfaKey,
      }),
    );
    expect(rotated.SESSION_SECRET_PREVIOUS).toBe(prevSession);
    expect(rotated.MFA_ENCRYPTION_KEY_PREVIOUS).toBe(prevMfaKey);
  });

  it('rejects an idle timeout longer than the absolute timeout', () => {
    expect(
      issuesFor(validEnv({ SESSION_IDLE_MINUTES: '800', SESSION_ABSOLUTE_HOURS: '12' })),
    ).toContain('SESSION_IDLE_MINUTES');
  });

  it('requires SMTP credentials as a pair', () => {
    expect(issuesFor(validEnv({ SMTP_USER: 'mailer' }))).toContain('SMTP_PASSWORD');
    expect(issuesFor(validEnv({ SMTP_USER: 'mailer', SMTP_PASSWORD: 'pw' }))).toEqual([]);
  });

  it('validates proxy trust and scheduler boolean flags', () => {
    const trusted = parseEnv(
      validEnv({ TRUST_PROXY: 'true', TRUSTED_PROXY_HOPS: '2', ENABLE_SCHEDULER: 'false' }),
    );
    expect(trusted.TRUST_PROXY).toBe(true);
    expect(trusted.TRUSTED_PROXY_HOPS).toBe(2);
    expect(trusted.ENABLE_SCHEDULER).toBe(false);
    expect(issuesFor(validEnv({ TRUST_PROXY: 'yes' }))).toContain('TRUST_PROXY');
    expect(issuesFor(validEnv({ TRUSTED_PROXY_HOPS: '0' }))).toContain('TRUSTED_PROXY_HOPS');
  });

  it('never includes secret values in the error message', () => {
    const secret = 'super-secret-value-that-must-not-leak-0123456789';
    try {
      parseEnv(validEnv({ SESSION_SECRET: secret, MFA_ENCRYPTION_KEY: secret, SMTP_PORT: 'x' }));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as Error).message).not.toContain(secret);
    }
  });
});
