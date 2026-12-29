import { describe, expect, it } from 'vitest';
import { sha256Hex } from './crypto';
import { normalizePdfText, renderPdfDocument } from './pdf';

describe('deterministic PDF generation (F-014)', () => {
  it('produces byte-for-byte identical PDF 1.4 buffers when creationDate is fixed', () => {
    const spec = {
      title: 'Calibration Certificate CERT-2026-0001',
      producer: 'ToolCare ISO/IEC 17025 Certificate Engine',
      creationDate: '2026-12-29T10:15:30.000Z',
      lines: [
        { text: 'CERTIFICATE OF CALIBRATION', bold: true, size: 12 },
        { text: 'Measurement: 10.00 mm ± 0.02 mm @ 20 °C (µm ≤ 20)' },
        { text: 'Decision Rule: ILAC G8:09/2019 Guard Band', gapBefore: 6 },
      ],
    } as const;

    const first = renderPdfDocument(spec);
    const second = renderPdfDocument(spec);

    expect(first.equals(second)).toBe(true);
    expect(sha256Hex(first.toString('binary'))).toBe(sha256Hex(second.toString('binary')));

    const ascii = first.toString('latin1');
    expect(ascii.startsWith('%PDF-1.4\n')).toBe(true);
    expect(ascii).toContain('/CreationDate (D:20261229101530Z)');
    expect(ascii).toContain('xref\n');
    expect(ascii.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('normalizes special metrology symbols to printable WinAnsi ASCII', () => {
    expect(normalizePdfText('20 °C ± 0.5 µm Δ ≤ ≥ — “ok”')).toBe(
      '20  degC +/- 0.5 um Delta  <= >= - "ok"',
    );
  });
});
