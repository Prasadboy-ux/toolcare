import { describe, expect, it } from 'vitest';
import { en } from './en';
import { t, type MessageKey } from './index';

describe('message catalog', () => {
  it('has no empty messages', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), key).not.toBe('');
    }
  });

  it('never claims compliance or accreditation (docs: Do not claim compliance)', () => {
    const banned = /\b(compliant|compliance guaranteed|certified|accredited|guarantee[sd]?)\b/i;
    for (const [key, value] of Object.entries(en)) {
      expect(banned.test(value), `${key}: ${value}`).toBe(false);
    }
  });

  it('returns a message by key', () => {
    expect(t('app.name')).toBe('ToolCare');
  });

  it('interpolates parameters and leaves unknown placeholders alone', () => {
    const catalog = en as Record<string, string>;
    catalog['test.greeting'] = 'Hello {name}, {missing}';
    try {
      expect(t('test.greeting' as MessageKey, { name: 'Ada' })).toBe('Hello Ada, {missing}');
    } finally {
      delete catalog['test.greeting'];
    }
  });
});
