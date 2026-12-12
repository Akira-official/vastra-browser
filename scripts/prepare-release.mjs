// Collects a built Windows release into public_html/releases/ so the site
// upload carries the update feed electron-updater reads:
//   latest.yml, Vastra-Setup-<v>.exe, Vastra-Setup-<v>.exe.blockmap, policy.json
// The site's download buttons link to the same installer in releases/.
// Run after `electron-builder --win`.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const outDir = path.join(root, 'dist-installer');
const releases = path.join(root, 'public_html', 'releases');
const exe = `Vastra-Setup-${version}.exe`;

fs.mkdirSync(releases, { recursive: true });

const required = [exe, `${exe}.blockmap`, 'latest.yml'];
for (const name of required) {
  const from = path.join(outDir, name);
  if (!fs.existsSync(from)) throw new Error(`Missing build output: ${from}`);
  fs.copyFileSync(from, path.join(releases, name));
}

// Older installers come off the site (180 MB each), but their .blockmap files
// stay: electron-updater compares the installed version's blockmap with the
// new one to download only the changed blocks.
for (const name of fs.readdirSync(releases)) {
  if (/^Vastra-Setup-.+\.exe$/.test(name) && name !== exe) fs.unlinkSync(path.join(releases, name));
}

// Keep the previous policy (minimumVersion / remote flags) unless none exists.
const policyPath = path.join(releases, 'policy.json');
if (!fs.existsSync(policyPath)) {
  fs.writeFileSync(policyPath, JSON.stringify({ minimumVersion: null, flags: { googleChromeSurface: true } }, null, 2) + '\n');
}

// Linux builds come from WSL/Linux; if they were copied in for this version
// (AppImage, .deb, latest-linux.yml), list them too and drop older ones.
const appimage = `Vastra-${version}.AppImage`;
const deb = `vastra-browser_${version}_amd64.deb`;
const bytes = (name) => (fs.existsSync(path.join(releases, name)) ? fs.statSync(path.join(releases, name)).size : 0);
const hasLinux = bytes(appimage) > 0 && fs.existsSync(path.join(releases, 'latest-linux.yml'));
if (hasLinux) {
  for (const name of fs.readdirSync(releases)) {
    const old = (/^Vastra-.+\.AppImage$/.test(name) && name !== appimage) || (/^vastra-browser_.+\.deb$/.test(name) && name !== deb);
    if (old) fs.unlinkSync(path.join(releases, name));
  }
}

// A small manifest the website reads for its download buttons and version tag.
const size = fs.statSync(path.join(outDir, exe)).size;
fs.writeFileSync(path.join(releases, 'manifest.json'), JSON.stringify({
  version,
  released: new Date().toISOString().slice(0, 10),
  windows: { file: `releases/${exe}`, bytes: size },
  ...(hasLinux && {
    linux: {
      appimage: `releases/${appimage}`, appimageBytes: bytes(appimage),
      ...(bytes(deb) && { deb: `releases/${deb}`, debBytes: bytes(deb) }),
    },
  }),
}, null, 2) + '\n');

console.log(`Release ${version} staged in public_html/releases (${(size / 1048576).toFixed(1)} MB installer).`);
