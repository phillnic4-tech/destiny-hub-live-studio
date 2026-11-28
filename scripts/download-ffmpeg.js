// Downloads an LGPL FFmpeg build for Windows and keeps only ffmpeg.exe in bin/.
// It is used by DestinyHub ONLY as an AAC audio encoder when the system has no built-in AAC encoder.
// LGPL build (no x264/GPL parts). Run in CI on Windows: npm run download-ffmpeg
const https = require('https'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const get = (url, opts = {}) => new Promise((resolve, reject) => {
  https.get(url, { headers: { 'User-Agent': 'destinyhub-build', Accept: 'application/vnd.github+json' }, ...opts }, res => {
    if ([301, 302, 303, 307, 308].includes(res.statusCode)) return resolve(get(new URL(res.headers.location, url).href, opts));
    if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
    const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve(Buffer.concat(chunks)));
  }).on('error', reject);
});
(async () => {
  const bin = path.join(__dirname, '..', 'bin'); fs.mkdirSync(bin, { recursive: true });
  if (fs.existsSync(path.join(bin, 'ffmpeg.exe'))) { console.log('ffmpeg.exe already present.'); return; }
  const rel = JSON.parse((await get('https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest')).toString());
  const asset = rel.assets.find(a => /^ffmpeg-n[\d.]+-latest-win64-lgpl-[\d.]+\.zip$/.test(a.name));
  if (!asset) throw new Error('No LGPL win64 FFmpeg build found in the release.');
  console.log('Downloading', asset.name); const zip = path.join(bin, 'ffmpeg.zip'); fs.writeFileSync(zip, await get(asset.browser_download_url, { headers: { 'User-Agent': 'destinyhub-build' } }));
  const tmp = path.join(bin, 'tmp'); fs.rmSync(tmp, { recursive: true, force: true });
  execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Path '${zip}' -DestinationPath '${tmp}' -Force`], { stdio: 'inherit' });
  const exe = (function find(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (e.name === 'ffmpeg.exe') return p; } return null; })(tmp);
  if (!exe) throw new Error('ffmpeg.exe not found in archive.'); fs.copyFileSync(exe, path.join(bin, 'ffmpeg.exe')); fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(zip, { force: true });
  console.log('ffmpeg.exe ready.');
})().catch(e => { console.error(e.message); process.exit(1); });
