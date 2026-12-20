// Builds every app icon from assets/source-icon.png (the Family Tree artwork).
//  - assets/icon-only|icon-foreground|icon-background.png  -> @capacitor/assets -> Android launcher icons
//  - public/icons/icon-<size>.png, public/favicon.png     -> PWA / browser icons
import fs from 'fs';
import sharp from 'sharp';

const SRC = 'assets/source-icon.png';
const GREEN = { r: 4, g: 88, b: 27, alpha: 1 }; // artwork background, used behind the adaptive icon

// 1. Read the artwork and flood-fill the white corners from the edges so they become transparent.
const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const isBg = (i) => data[i] > 232 && data[i + 1] > 232 && data[i + 2] > 232;
const seen = new Uint8Array(W * H);
const stack = [];
for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
while (stack.length) {
  const p = stack.pop();
  if (seen[p] || !isBg(p * 4)) continue;
  seen[p] = 1;
  const x = p % W;
  if (x > 0) stack.push(p - 1);
  if (x < W - 1) stack.push(p + 1);
  if (p >= W) stack.push(p - W);
  if (p < W * (H - 1)) stack.push(p + W);
}
for (let p = 0; p < W * H; p++) if (seen[p]) data[p * 4 + 3] = 0;

// 2. Crop to the artwork, then soften the cut edge a little so it is not jagged.
let minX = W, minY = H, maxX = 0, maxY = 0;
for (let p = 0; p < W * H; p++) {
  if (seen[p]) continue;
  const x = p % W, y = (p / W) | 0;
  if (x < minX) minX = x;
  if (x > maxX) maxX = x;
  if (y < minY) minY = y;
  if (y > maxY) maxY = y;
}
const side = Math.max(maxX - minX + 1, maxY - minY + 1);
const cut = await sharp(data, { raw: { width: W, height: H, channels: 4 } })
  .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
  .resize(side, side, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

const art = (size) => sharp(cut).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
const onTransparent = async (size, artSize) =>
  sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await art(artSize), gravity: 'centre' }])
    .png()
    .toBuffer();

fs.mkdirSync('assets', { recursive: true });
fs.mkdirSync('public/icons', { recursive: true });

// 3. Android launcher sources (1024px). The adaptive foreground keeps the art inside the ~66% safe zone.
fs.writeFileSync('assets/icon-only.png', await art(1024));
fs.writeFileSync('assets/icon-foreground.png', await onTransparent(1024, 700));
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: GREEN } }).png().toFile('assets/icon-background.png');

// 4. PWA / browser icons
for (const size of [72, 96, 128, 144, 152, 192, 384, 512]) {
  fs.writeFileSync(`public/icons/icon-${size}.png`, await art(size));
}
// Maskable icon: full-bleed green with the art kept inside the safe zone
const maskable = await sharp({ create: { width: 512, height: 512, channels: 4, background: GREEN } })
  .composite([{ input: await art(360), gravity: 'centre' }])
  .png()
  .toBuffer();
fs.writeFileSync('public/icons/icon-maskable-512.png', maskable);
fs.writeFileSync('public/icons/apple-touch-icon.png', await sharp({ create: { width: 180, height: 180, channels: 4, background: GREEN } })
  .composite([{ input: await art(150), gravity: 'centre' }]).png().toBuffer());
fs.writeFileSync('public/favicon.png', await art(64));
console.log('icons ok');
