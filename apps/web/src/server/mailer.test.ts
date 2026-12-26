import { describe, expect, it } from 'vitest';
import { renderEmailTemplate } from './mailer';

describe('mailer template rendering', () => {
  it('escapes HTML characters in heading, body, and URLs', () => {
    const out = renderEmailTemplate({
      companyName: 'A & B <Co>',
      heading: 'Hello <script>',
      bodyLines: ['Line "1" & \'2\''],
      actionLabel: 'Open >',
      actionUrl: 'https://example.com/reset?a=1&b=2',
    });
    expect(out.text).toContain('Hello <script>');
    expect(out.html).toContain('Hello &lt;script&gt;');
    expect(out.html).toContain('A &amp; B &lt;Co&gt;');
    expect(out.html).toContain('Open &gt;');
    expect(out.html).not.toContain('<script>');
  });
});
