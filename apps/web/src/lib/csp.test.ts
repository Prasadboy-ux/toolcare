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

  it('never allows unsafe-eval in any environment', () => {
    expect(production).not.toContain("'unsafe-eval'");
    expect(development).not.toContain("'unsafe-eval'");
  });

  it('nonces inline style elements and confines unsafe-inline to style attributes', () => {
    expect(production).toContain("style-src-elem 'self' 'nonce-abc123'");
    expect(production).toContain("style-src-attr 'unsafe-inline'");
    expect(production).not.toContain("style-src 'self' 'unsafe-inline'");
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
