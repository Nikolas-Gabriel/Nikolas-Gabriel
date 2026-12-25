import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = resolve(root, 'profile/cards');
const files = (await readdir(directory)).filter(name => name.endsWith('.svg'));
if (!files.length) throw new Error('No SVG cards found. Run npm run render.');
const readme = await readFile(resolve(root, 'README.md'), 'utf8');
for (const file of files) {
  const svg = await readFile(resolve(directory, file), 'utf8');
  if (!svg.includes('@font-face') || !svg.includes('prefers-reduced-motion')) {
    throw new Error(`Missing embedded font or reduced-motion support in ${file}`);
  }
  const metadata = await sharp(Buffer.from(svg), { failOn: 'error' }).metadata();
  if (metadata.format !== 'svg' || !metadata.width || !metadata.height) {
    throw new Error(`Invalid SVG: ${file}`);
  }
  const counterpart = file.replace(/-(light|dark)\.svg$/, (_, mode) => mode === 'light' ? '-dark.svg' : '-light.svg');
  if (!files.includes(counterpart)) throw new Error(`Missing theme counterpart for ${file}`);
}
for (const match of readme.matchAll(/profile\/cards\/([^"\s]+\.svg)/g)) {
  if (!files.includes(match[1])) throw new Error(`README references missing card ${match[1]}`);
}
console.log(`Validated ${files.length} SVG files and README references.`);
