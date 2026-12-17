import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import QRCode from 'qrcode';
import { ESCAPE_TRAPS } from '../server/escape-traps.js';

const destination = resolve('../qr');
const archive = resolve('output/escape-trap-qr');
await mkdir(destination, { recursive: true });
await mkdir(archive, { recursive: true });
for (const { filename, token } of ESCAPE_TRAPS) {
  if (token) {
    await QRCode.toFile(resolve(destination, filename), token, { type: 'png', errorCorrectionLevel: 'H', margin: 4, scale: 16 });
  }
  // Preserve the original 23 images, including their empty payloads.
  await copyFile(resolve(destination, filename), resolve(archive, filename));
}
console.log('Created 24.png and 25.png in ../qr and archived all 25 cards in output/escape-trap-qr');
