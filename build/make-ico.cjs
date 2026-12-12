// Build a multi-resolution Windows ICO from build/icon.png using png-to-ico.
// Sizes match Windows recommended icon stack so the app stays crisp at
// taskbar (16/24), desktop (32/48), and large views (64/128/256).
const fs = require('node:fs');
const path = require('node:path');
const pngToIco = require('png-to-ico').default;

const src = path.join(__dirname, 'icon.png');
const out = path.join(__dirname, 'icon.ico');

pngToIco(src, { resize: true, sizes: [16, 24, 32, 48, 64, 128, 256] })
  .then((buf) => {
    fs.writeFileSync(out, buf);
    console.log('wrote', out, buf.length, 'bytes (multi-resolution: 16/24/32/48/64/128/256)');
  })
  .catch((err) => {
    console.error('ICO generation failed:', err.message || err);
    process.exit(1);
  });
