import { describe, expect, it } from 'vitest';
import {
  attachmentContentDisposition,
  sanitizeOriginalFilename,
  validateCertificateUpload,
} from './file-validation';

const VALID_PDF = Buffer.from('%PDF-1.7\n%demo certificate\n%%EOF');
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

describe('certificate file validation (AC-CRT-01, AC-CRT-02, AC-CRT-05)', () => {
  it('accepts valid PDF, JPEG, and PNG files and computes SHA-256', () => {
    const pdf = validateCertificateUpload({
      rawFilename: 'cal-cert.pdf',
      bytes: VALID_PDF,
      maxBytes: 1024,
      declaredMimeType: 'application/pdf',
    });
    expect(pdf.ok).toBe(true);
    if (pdf.ok) {
      expect(pdf.value.mimeType).toBe('application/pdf');
      expect(pdf.value.extension).toBe('pdf');
      expect(pdf.value.sha256).toMatch(/^[0-9a-f]{64}$/);
    }

    expect(
      validateCertificateUpload({
        rawFilename: 'photo.jpg',
        bytes: VALID_JPEG,
        maxBytes: 1024,
      }).ok,
    ).toBe(true);

    expect(
      validateCertificateUpload({
        rawFilename: 'scan.png',
        bytes: VALID_PNG,
        maxBytes: 1024,
      }).ok,
    ).toBe(true);

    // Legacy Windows MIME aliases should pass when magic bytes match.
    const pjpeg = validateCertificateUpload({
      rawFilename: 'photo.jpeg',
      bytes: VALID_JPEG,
      maxBytes: 1024,
      declaredMimeType: 'image/pjpeg',
    });
    expect(pjpeg.ok).toBe(true);
    if (pjpeg.ok) expect(pjpeg.value.mimeType).toBe('image/jpeg');

    const xpng = validateCertificateUpload({
      rawFilename: 'scan.png',
      bytes: VALID_PNG,
      maxBytes: 1024,
      declaredMimeType: 'image/x-png',
    });
    expect(xpng.ok).toBe(true);
    if (xpng.ok) expect(xpng.value.mimeType).toBe('image/png');
  });

  it('rejects empty files and oversized files', () => {
    expect(
      validateCertificateUpload({ rawFilename: 'a.pdf', bytes: Buffer.alloc(0), maxBytes: 1024 }),
    ).toEqual({ ok: false, reason: 'EMPTY_FILE' });

    expect(
      validateCertificateUpload({ rawFilename: 'a.pdf', bytes: VALID_PDF, maxBytes: 5 }),
    ).toEqual({ ok: false, reason: 'FILE_TOO_LARGE' });
  });

  it('rejects SVG, HTML, executables, and mismatched magic bytes', () => {
    expect(
      validateCertificateUpload({
        rawFilename: 'xss.svg',
        bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        maxBytes: 1024,
      }),
    ).toEqual({ ok: false, reason: 'DISALLOWED_EXTENSION' });

    expect(
      validateCertificateUpload({
        rawFilename: 'evil.html',
        bytes: Buffer.from('<!doctype html><script>alert(1)</script>'),
        maxBytes: 1024,
      }),
    ).toEqual({ ok: false, reason: 'DISALLOWED_EXTENSION' });

    // HTML disguised with .pdf extension.
    expect(
      validateCertificateUpload({
        rawFilename: 'fake.pdf',
        bytes: Buffer.from('<html><script>alert(1)</script></html>'),
        maxBytes: 1024,
      }),
    ).toEqual({ ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' });

    // PNG bytes with .pdf extension.
    expect(
      validateCertificateUpload({
        rawFilename: 'wrong.pdf',
        bytes: VALID_PNG,
        maxBytes: 1024,
      }),
    ).toEqual({ ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' });

    // Valid PDF bytes with wrong declared MIME type.
    expect(
      validateCertificateUpload({
        rawFilename: 'cert.pdf',
        bytes: VALID_PDF,
        maxBytes: 1024,
        declaredMimeType: 'text/html',
      }),
    ).toEqual({ ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' });
  });

  it('sanitizes filenames and builds safe attachment headers', () => {
    expect(sanitizeOriginalFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeOriginalFilename('..\\win\\cert"1.pdf')).toBe('cert_1.pdf');
    expect(attachmentContentDisposition('my "cert".pdf')).toContain(
      'attachment; filename="my _cert_.pdf"',
    );
  });
});
