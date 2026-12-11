import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'public', 'assets');

async function optimizeJpeg(name, width) {
  const src = path.join(dir, name);
  if (!fs.existsSync(src)) return;
  const base = name.replace(/\.(jpe?g|png)$/i, '');
  const jpgOut = path.join(dir, `${base}.jpg`);
  const webpOut = path.join(dir, `${base}.webp`);
  const before = fs.statSync(src).size;
  const buf = await fs.promises.readFile(src);

  await sharp(buf)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality: 72, mozjpeg: true, progressive: true })
    .toFile(jpgOut + '.tmp');
  await sharp(buf)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 70 })
    .toFile(webpOut);

  fs.renameSync(jpgOut + '.tmp', jpgOut);
  const after = fs.statSync(jpgOut).size;
  console.log(
    `${name}: jpg ${(after / 1024).toFixed(0)}KB, webp ${(fs.statSync(webpOut).size / 1024).toFixed(0)}KB (was ${(before / 1024).toFixed(0)}KB)`,
  );
}

async function optimizePng(name, width) {
  const src = path.join(dir, name);
  if (!fs.existsSync(src)) return;
  const base = name.replace(/\.png$/i, '');
  const webpOut = path.join(dir, `${base}.webp`);
  const pngOut = path.join(dir, name);

  await sharp(src)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 78, alphaQuality: 85 })
    .toFile(webpOut);

  await sharp(src)
    .resize({ width, withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: true, quality: 80 })
    .toFile(pngOut + '.tmp');
  fs.renameSync(pngOut + '.tmp', pngOut);

  console.log(
    `${name}: png ${(fs.statSync(pngOut).size / 1024).toFixed(0)}KB, webp ${(fs.statSync(webpOut).size / 1024).toFixed(0)}KB`,
  );
}

await optimizeJpeg('portal-hanging-man.jpg', 900);
await optimizeJpeg('silhouette-backlit.jpg', 800);
await optimizePng('neon-doodle-face.png', 480);
console.log('done');
