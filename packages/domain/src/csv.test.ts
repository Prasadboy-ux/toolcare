import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from './csv';

describe('CSV encoding and formula neutralization', () => {
  it('handles nulls, quotes, commas and newlines per RFC 4180', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('neutralizes spreadsheet formula prefixes', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCell('+123')).toBe("'+123");
    expect(csvCell('-456')).toBe("'-456");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('\tfoo')).toBe("'\tfoo");
    expect(csvCell('\rbar')).toBe('"\'\rbar"');
  });

  it('builds CRLF-terminated CSV output', () => {
    expect(
      buildCsv(
        ['Code', 'Note'],
        [
          ['DEMO-1', '=1+1'],
          ['DEMO-2', 'ok, fine'],
        ],
      ),
    ).toBe('Code,Note\r\nDEMO-1,\'=1+1\r\nDEMO-2,"ok, fine"\r\n');
  });
});
