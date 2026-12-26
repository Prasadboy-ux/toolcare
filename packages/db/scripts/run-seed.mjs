import { readdirSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const pkgRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(pkgRoot, '../..');
const pnpmDir = path.join(repoRoot, 'node_modules/.pnpm');
const esbuildPkg = readdirSync(pnpmDir).find((entry) => entry.startsWith('esbuild@'));
if (!esbuildPkg) throw new Error('esbuild not found in node_modules/.pnpm');
const { build } = await import(
  pathToFileURL(path.join(pnpmDir, esbuildPkg, 'node_modules/esbuild/lib/main.js')).href
);

const outDir = path.join(pkgRoot, '.seed-out');
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'seed.mjs');

await build({
  entryPoints: [path.join(pkgRoot, 'src/seed.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: outFile,
  external: ['@node-rs/argon2', 'pg', 'dotenv', '@prisma/adapter-pg', '@prisma/client'],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

await import(pathToFileURL(outFile).href);
