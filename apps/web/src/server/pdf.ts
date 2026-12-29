/**
 * Deterministic, dependency-free PDF 1.4 text document writer for controlled calibration
 * certificates (ISO/IEC 17025:2017 clause 7.8). Produces valid PDF bytes with a catalog,
 * page tree, Helvetica text streams and an accurate cross-reference table.
 *
 * No PDF data is fabricated: every line rendered here comes from the caller's verified snapshot.
 */

export interface PdfLine {
  readonly text: string;
  readonly bold?: boolean;
  readonly size?: number;
  readonly gapBefore?: number;
}

export interface PdfDocumentSpec {
  readonly title: string;
  readonly producer: string;
  readonly lines: readonly PdfLine[];
  readonly creationDate?: string | Date;
}

function formatPdfCreationDate(value?: string | Date): string {
  const parsed =
    value instanceof Date ? value : typeof value === 'string' ? new Date(value) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const iso = safe.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return iso.replace(/[-:]/g, '').replace('T', '');
}

const PAGE_WIDTH = 595.28; // A4 in points
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 48;
const TOP_Y = 800;
const BOTTOM_Y = 60;
const BASE_SIZE = 9;

/** WinAnsi-safe, printable ASCII text normalization (avoids broken glyphs in base-14 fonts). */
export function normalizePdfText(input: string): string {
  return input
    .replace(/[\u00b5\u03bc]/g, 'u')
    .replace(/[\u00b1]/g, '+/-')
    .replace(/[\u00b0]/g, ' deg')
    .replace(/[\u0394]/g, 'Delta ')
    .replace(/[\u2264]/g, '<=')
    .replace(/[\u2265]/g, '>=')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\x20-\x7e]/g, '?');
}

function escapePdfText(input: string): string {
  return normalizePdfText(input).replace(/([\\()])/g, '\\$1');
}

function wrapText(text: string, maxChars: number): string[] {
  const normalized = normalizePdfText(text);
  if (normalized.length <= maxChars) return [normalized];
  const words = normalized.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PositionedText {
  readonly x: number;
  readonly y: number;
  readonly font: 'F1' | 'F2';
  readonly size: number;
  readonly text: string;
}

export function renderPdfDocument(spec: PdfDocumentSpec): Buffer {
  if (spec.lines.length === 0) {
    throw new Error('PDF document requires at least one line.');
  }
  const estimatedLines: { text: string; font: 'F1' | 'F2'; size: number; gapBefore: number }[] = [];
  for (const line of spec.lines) {
    const size = line.size ?? BASE_SIZE;
    const maxChars = Math.max(20, Math.floor((PAGE_WIDTH - 2 * MARGIN_X) / (size * 0.5)));
    const wrapped = wrapText(line.text, maxChars);
    wrapped.forEach((text, index) => {
      estimatedLines.push({
        text,
        font: line.bold ? 'F2' : 'F1',
        size,
        gapBefore: index === 0 ? (line.gapBefore ?? 0) : 2,
      });
    });
  }

  // Paginate: each page has a top header and bottom footer.
  const pages: PositionedText[][] = [];
  let currentPage: PositionedText[] = [];
  let y = TOP_Y;
  for (const line of estimatedLines) {
    if (y - line.gapBefore - line.size < BOTTOM_Y) {
      pages.push(currentPage);
      currentPage = [];
      y = TOP_Y;
    }
    y -= line.gapBefore + line.size;
    currentPage.push({ x: MARGIN_X, y, font: line.font, size: line.size, text: line.text });
  }
  pages.push(currentPage);

  const objects: string[] = [];
  const addObject = (content: string): number => {
    objects.push(content);
    return objects.length;
  };

  const fontRegular = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBold = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pagesObjectId = addObject(''); // placeholder, filled after page objects exist

  const pageObjectIds: number[] = [];
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex] ?? [];
    const streamOps: string[] = ['BT'];
    streamOps.push(
      `/F2 8 Tf 1 0 0 1 ${MARGIN_X} ${PAGE_HEIGHT - 34} Tm (${escapePdfText(spec.producer)}) Tj`,
    );
    streamOps.push(
      `/F1 7 Tf 1 0 0 1 ${MARGIN_X} ${PAGE_HEIGHT - 46} Tm (${escapePdfText(spec.title)}) Tj`,
    );
    for (const item of page) {
      streamOps.push(
        `/${item.font} ${item.size} Tf 1 0 0 1 ${item.x} ${item.y.toFixed(2)} Tm (${escapePdfText(item.text)}) Tj`,
      );
    }
    streamOps.push(
      `/F1 7 Tf 1 0 0 1 ${MARGIN_X} ${BOTTOM_Y - 18} Tm (Page ${pageIndex + 1} of ${pages.length}) Tj`,
    );
    streamOps.push('ET');
    const stream = streamOps.join('\n');
    const contentId = addObject(
      `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesObjectId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageObjectIds.push(pageId);
  }

  const kids = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  objects[pagesObjectId - 1] = `<< /Type /Pages /Kids [${kids}] /Count ${pageObjectIds.length} >>`;

  const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesObjectId} 0 R >>`);
  const creation = formatPdfCreationDate(spec.creationDate);
  const infoId = addObject(
    `<< /Title (${escapePdfText(spec.title)}) /Producer (${escapePdfText(spec.producer)}) ` +
      `/CreationDate (D:${creation}) >>`,
  );

  let result = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(result, 'binary'));
    result += `${i + 1} 0 obj\n${objects[i] ?? ''}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(result, 'binary');
  result += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    result += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  result +=
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(result, 'binary');
}
