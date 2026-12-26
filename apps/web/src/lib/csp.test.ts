import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';

describe('buildCsp', () => {
  const production = buildCsp('abc123', { isDevelopment: false });
  const development = buildCsp('abc123', { isDevelopment: true });

  it('forbids framing, plugins and foreign base URIs', () => {
    expect(production).toContain("frame-ancestors 'none'");
    expect(production).toContain("object-src 'none'");
    expect(production).toContain("base-uri 'self'");
    expect(production).toContain("form-action 'self'");
  });

  it('restricts scripts to the nonce and never allows unsafe-inline scripts', () => {
    expect(production).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    const scriptDirective = production
      .split('; ')
      .find((directive) => directive.startsWith('script-src'));
    expect(scriptDirective).not.toContain('unsafe-inline');
    expect(scriptDirective).not.toContain('unsafe-eval');
  });

  it('only allows unsafe-eval in development', () => {
    expect(development).toContain("'unsafe-eval'");
    expect(production).not.toContain("'unsafe-eval'");
  });

  it('only upgrades insecure requests outside development', () => {
    expect(production).toContain('upgrade-insecure-requests');
    expect(development).not.toContain('upgrade-insecure-requests');
  });

  it('does not allow remote origins', () => {
    expect(production).not.toMatch(/https?:\/\//);
    expect(production).not.toContain('*');
  });
});
