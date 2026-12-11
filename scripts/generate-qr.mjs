import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const SITE_URL = 'https://litrave.netlify.app';
const SIZE = 1400;
const LOGO_RATIO = 0.26; // keep under ~30% for scan reliability with ECC H

const outDir = path.join(root, 'public', 'assets');
const exportDir = path.join(root, 'exports');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(exportDir, { recursive: true });

async function makeCircularMascot(sourcePath, diameter) {
  const resized = await sharp(sourcePath)
    .resize(diameter, diameter, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = resized;
  const r = diameter / 2;
  const cx = r;
  const cy = r;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) {
        data[i + 3] = 0;
      }
    }
  }

  // Soft amber ring behind / around the badge
  const ring = Buffer.from(
    `<svg width="${diameter}" height="${diameter}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${r}" cy="${r}" r="${r - 2}" fill="#070504" stroke="#e85d04" stroke-width="10"/>
      <circle cx="${r}" cy="${r}" r="${r - 18}" fill="none" stroke="#f5a623" stroke-width="3" opacity="0.7"/>
    </svg>`,
  );

  const face = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();

  const inset = Math.round(diameter * 0.08);
  return sharp(ring)
    .composite([
      {
        input: await sharp(face)
          .resize(diameter - inset * 2, diameter - inset * 2)
          .png()
          .toBuffer(),
        top: inset,
        left: inset,
      },
    ])
    .png()
    .toBuffer();
}

async function buildQr(dark, light) {
  return QRCode.toBuffer(SITE_URL, {
    errorCorrectionLevel: 'H',
    type: 'png',
    margin: 2,
    width: SIZE,
    color: { dark, light },
  });
}

async function main() {
  const mascotCandidates = [
    path.join(root, 'assets', 'qr-mascot-center.jpg'),
    path.join(root, 'public', 'assets', 'neon-doodle-face.png'),
    path.join(root, 'public', 'assets', 'stayreal-staylit-logo.png'),
  ].filter((p) => fs.existsSync(p));

  if (!mascotCandidates.length) {
    throw new Error('No mascot image found');
  }

  const logoSize = Math.round(SIZE * LOGO_RATIO);
  const badge = await makeCircularMascot(mascotCandidates[0], logoSize);

  // Brand QR: charcoal modules on warm parchment
  const qrLight = await buildQr('#160e08', '#fff2d6');
  const qrBranded = await sharp(qrLight)
    .composite([
      {
        input: badge,
        top: Math.round((SIZE - logoSize) / 2),
        left: Math.round((SIZE - logoSize) / 2),
      },
    ])
    .png()
    .toBuffer();

  const qrPath = path.join(outDir, 'qr-litrave.png');
  await sharp(qrBranded).png().toFile(qrPath);

  // Dark fire variant
  const qrDark = await buildQr('#f5a623', '#070504');
  const qrDarkBranded = await sharp(qrDark)
    .composite([
      {
        input: badge,
        top: Math.round((SIZE - logoSize) / 2),
        left: Math.round((SIZE - logoSize) / 2),
      },
    ])
    .png()
    .toBuffer();
  const qrDarkPath = path.join(outDir, 'qr-litrave-dark.png');
  await sharp(qrDarkBranded).png().toFile(qrDarkPath);

  // Print card: black field + wordmark + QR + caption
  const cardW = 1080;
  const cardH = 1620;
  const qrOnCard = 720;
  const qrForCard = await sharp(qrBranded).resize(qrOnCard, qrOnCard).png().toBuffer();

  let wordmarkInput = null;
  const wordmarkPath = path.join(root, 'assets', 'lit-rave-wordmark-transparent.png');
  if (fs.existsSync(wordmarkPath)) {
    wordmarkInput = await sharp(wordmarkPath)
      .resize({ width: 820, withoutEnlargement: true })
      .png()
      .toBuffer();
  }

  const caption = Buffer.from(
    `<svg width="${cardW}" height="120" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="42" text-anchor="middle" font-family="Arial Black, Helvetica, sans-serif" font-size="28" fill="#f5a623" letter-spacing="6">STRIKE ONCE</text>
      <text x="50%" y="88" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="#ebe4dc" letter-spacing="3">litrave.netlify.app</text>
    </svg>`,
  );

  const layers = [
    {
      input: qrForCard,
      top: Math.round(cardH * 0.38),
      left: Math.round((cardW - qrOnCard) / 2),
    },
    {
      input: caption,
      top: cardH - 160,
      left: 0,
    },
  ];

  if (wordmarkInput) {
    const meta = await sharp(wordmarkInput).metadata();
    layers.unshift({
      input: wordmarkInput,
      top: 90,
      left: Math.round((cardW - (meta.width || 820)) / 2),
    });
  }

  const cardPath = path.join(exportDir, 'lit-rave-qr-card.png');
  await sharp({
    create: {
      width: cardW,
      height: cardH,
      channels: 3,
      background: '#070504',
    },
  })
    .composite(layers)
    .png()
    .toFile(cardPath);

  // Also drop a copy of the primary QR into exports for easy grab
  await sharp(qrBranded).png().toFile(path.join(exportDir, 'lit-rave-qr.png'));
  await sharp(qrDarkBranded).png().toFile(path.join(exportDir, 'lit-rave-qr-dark.png'));

  console.log(
    JSON.stringify(
      {
        url: SITE_URL,
        qr: qrPath,
        qrDark: qrDarkPath,
        card: cardPath,
        mascot: mascotCandidates[0],
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
