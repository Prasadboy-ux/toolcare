/**
 * Prepares web-sized brand images from the original PNG logos in assets/logo/.
 * The artwork is NOT redrawn or recoloured: the script only crops the white margin using a pixel
 * bounding box (off-white edge pixels defeated sharp's trim()) and downsizes for delivery.
 * Originals stay untouched. Re-run with: pnpm brand:prepare
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const outDir = path.resolve(import.meta.dirname, '../src/assets/brand');

const WHITE_CUTOFF = 238;
const PADDING_PX = 16;

const jobs = [
  {
    input: path.join(repoRoot, 'assets/logo/ToolCare Precision Equipment Logo.png'),
    output: path.join(outDir, 'toolcare-logo.png'),
    maxWidth: 960,
  },
  {
    input: path.join(repoRoot, 'assets/logo/Blue Gear Caliper Quality Badge.png'),
    output: path.join(outDir, 'toolcare-mark.png'),
    maxWidth: 512,
  },
];

async function cropWhiteMargins(inputPath) {
  const { data, info } = await sharp(inputPath)
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (Math.min(r, g, b) < WHITE_CUTOFF) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) {
    throw new Error(`No non-white artwork pixels found in ${inputPath}`);
  }

  const left = Math.max(0, minX - PADDING_PX);
  const top = Math.max(0, minY - PADDING_PX);
  const right = Math.min(width - 1, maxX + PADDING_PX);
  const bottom = Math.min(height - 1, maxY + PADDING_PX);

  return sharp(data, { raw: { width, height, channels } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .toBuffer({ resolveWithObject: true });
}

await mkdir(outDir, { recursive: true });

for (const job of jobs) {
  const cropped = await cropWhiteMargins(job.input);
  const info = await sharp(cropped.data, {
    raw: {
      width: cropped.info.width,
      height: cropped.info.height,
      channels: cropped.info.channels,
    },
  })
    .resize({ width: job.maxWidth, withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: false })
    .toFile(job.output);
  console.log(
    `${path.basename(job.output)}: ${info.width}x${info.height} (ratio ${(info.width / info.height).toFixed(2)}:1), ${info.size} bytes`,
  );
}
