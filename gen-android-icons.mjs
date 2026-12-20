// Generates the 1024px source PNGs that @capacitor/assets turns into Android launcher icons.
import fs from 'fs';
import sharp from 'sharp';

fs.mkdirSync('assets', { recursive: true });

const wrap = (inner) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${inner}</svg>`);
const person = '<circle cx="50" cy="38" r="26" fill="white"/><rect x="44" y="60" width="12" height="22" fill="#bfdbfe"/>';

const out = (name, buf) => sharp(buf, { density: 1200 }).resize(1024, 1024).png().toFile(`assets/${name}.png`);

await out('icon-only', wrap(`<rect width="100" height="100" rx="20" fill="#3b82f6"/>${person}`));
await out('icon-background', wrap('<rect width="100" height="100" fill="#3b82f6"/>'));
await out('icon-foreground', wrap(`<g transform="translate(15 15) scale(0.7)">${person}</g>`));
console.log('icons ok');
