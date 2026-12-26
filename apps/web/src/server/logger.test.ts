import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { REDACTED, createLogger } from './logger';

function capture(): { lines: () => Record<string, unknown>[]; stream: Writable } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString('utf8'));
      callback();
    },
  });
  return {
    stream,
    lines: () =>
      chunks
        .join('')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

const SECRET = 'do-not-log-this-value';

describe('logger', () => {
  it('writes structured JSON with level label, ISO time and service name', () => {
    const { stream, lines } = capture();
    createLogger({ level: 'info', destination: stream }).info({ requestId: 'r1' }, 'hello');
    const [line] = lines();
    expect(line).toMatchObject({
      level: 'info',
      msg: 'hello',
      requestId: 'r1',
      service: 'toolcare-web',
    });
    expect(String(line?.time)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('respects the configured level', () => {
    const { stream, lines } = capture();
    createLogger({ level: 'warn', destination: stream }).info('ignored');
    expect(lines()).toHaveLength(0);
  });

  const sensitiveKeys = [
    'password',
    'newPassword',
    'currentPassword',
    'passwordHash',
    'password_hash',
    'token',
    'sessionToken',
    'resetToken',
    'activationToken',
    'sessionId',
    'secret',
    'mfaSecret',
    'mfaSecretEncrypted',
    'totpCode',
    'recoveryCodes',
    'apiKey',
    'authorization',
    'cookie',
    'set-cookie',
    'certificateContent',
    'fileContent',
  ];

  it.each(sensitiveKeys)('redacts %s at the top level and when nested', (key) => {
    const { stream, lines } = capture();
    const logger = createLogger({ level: 'info', destination: stream });
    logger.info({ [key]: SECRET }, 'top');
    logger.info({ body: { [key]: SECRET } }, 'one level');
    logger.info({ req: { headers: { [key]: SECRET } } }, 'two levels');

    const output = JSON.stringify(lines());
    expect(output).not.toContain(SECRET);
    expect(output).toContain(REDACTED);
    expect(lines()).toHaveLength(3);
  });

  it('keeps non-sensitive fields readable', () => {
    const { stream, lines } = capture();
    createLogger({ level: 'info', destination: stream }).info(
      { user: { id: 'u1', email: 'a@example.com', password: SECRET } },
      'login',
    );
    expect(lines()[0]).toMatchObject({
      user: { id: 'u1', email: 'a@example.com', password: REDACTED },
    });
  });
});
