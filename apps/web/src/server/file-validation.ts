import { createHash } from 'node:crypto';
import path from 'node:path';

/**
 * File validation for calibration & maintenance certificates (FILE_STORAGE_DESIGN.md §2, AC-CRT-01/02/05).
 * Validates strictly by magic bytes (never trusting client MIME type or extension alone), enforces
 * size limits, rejects SVG/HTML/XML/executables/archives, and computes SHA-256 digests.
 */

export type AllowedMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

export interface ValidatedUpload {
  readonly originalFilename: string;
  readonly mimeType: AllowedMimeType;
  readonly extension: 'pdf' | 'jpg' | 'png';
  readonly sizeBytes: number;
  readonly sha256: string;
}

export type UploadValidationResult =
  | { readonly ok: true; readonly value: ValidatedUpload }
  | {
      readonly ok: false;
      readonly reason:
        | 'EMPTY_FILE'
        | 'FILE_TOO_LARGE'
        | 'DISALLOWED_EXTENSION'
        | 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES';
    };

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ALLOWED_EXTENSIONS = new Map<string, AllowedMimeType>([
  ['.pdf', 'application/pdf'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
]);

function detectMimeByMagicBytes(data: Buffer): AllowedMimeType | null {
  if (data.length >= PDF_MAGIC.length && data.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    return 'application/pdf';
  }
  if (data.length >= JPEG_MAGIC.length && data.subarray(0, JPEG_MAGIC.length).equals(JPEG_MAGIC)) {
    return 'image/jpeg';
  }
  if (data.length >= PNG_MAGIC.length && data.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    return 'image/png';
  }
  return null;
}

/** Strips directory paths, control characters, and quotes while keeping a readable filename. */
export function sanitizeOriginalFilename(raw: string): string {
  const base = path.basename(raw.replace(/\\/g, '/'));
  let stripped = '';
  for (const ch of base) {
    const code = ch.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || '"<>|:*?'.includes(ch)) {
      stripped += '_';
    } else {
      stripped += ch;
    }
  }
  const cleaned = stripped.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'certificate.bin';
  return cleaned.slice(0, 255);
}

/** Formats a safe Content-Disposition attachment header value. */
export function attachmentContentDisposition(filename: string): string {
  const safe = sanitizeOriginalFilename(filename)
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/"/g, '_');
  const encoded = encodeURIComponent(sanitizeOriginalFilename(filename));
  return `attachment; filename="${safe}"; filename*=UTF-8''${encoded}`;
}

const LEGACY_MIME_ALIASES: Readonly<Record<string, AllowedMimeType>> = {
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
};

function normalizeDeclaredMime(raw: string): string {
  const lower = raw.split(';')[0]!.trim().toLowerCase();
  return LEGACY_MIME_ALIASES[lower] ?? lower;
}

export function validateCertificateUpload(input: {
  readonly rawFilename: string;
  readonly bytes: Buffer;
  readonly maxBytes: number;
  readonly declaredMimeType?: string | null;
}): UploadValidationResult {
  if (input.bytes.length === 0) {
    return { ok: false, reason: 'EMPTY_FILE' };
  }
  if (input.bytes.length > input.maxBytes) {
    return { ok: false, reason: 'FILE_TOO_LARGE' };
  }

  const originalFilename = sanitizeOriginalFilename(input.rawFilename);
  const ext = path.extname(originalFilename).toLowerCase();
  const expectedMime = ALLOWED_EXTENSIONS.get(ext);
  if (!expectedMime) {
    return { ok: false, reason: 'DISALLOWED_EXTENSION' };
  }

  const detectedMime = detectMimeByMagicBytes(input.bytes);
  if (!detectedMime || detectedMime !== expectedMime) {
    return { ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' };
  }

  // Reject HTML/SVG declarations even if disguised.
  const headText = input.bytes
    .subarray(0, Math.min(input.bytes.length, 256))
    .toString('utf8')
    .toLowerCase();
  if (
    headText.includes('<svg') ||
    headText.includes('<!doctype html') ||
    headText.includes('<html')
  ) {
    return { ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' };
  }

  if (
    input.declaredMimeType &&
    normalizeDeclaredMime(input.declaredMimeType) !== 'application/octet-stream' &&
    normalizeDeclaredMime(input.declaredMimeType) !== detectedMime
  ) {
    return { ok: false, reason: 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES' };
  }

  const extension: 'pdf' | 'jpg' | 'png' =
    detectedMime === 'application/pdf' ? 'pdf' : detectedMime === 'image/jpeg' ? 'jpg' : 'png';
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');

  return {
    ok: true,
    value: {
      originalFilename,
      mimeType: detectedMime,
      extension,
      sizeBytes: input.bytes.length,
      sha256,
    },
  };
}
