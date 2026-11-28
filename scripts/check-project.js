// Project self-check: syntax, IDs, dead buttons, OBS independence.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '..'); const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const fail = m => { console.error('CHECK FAILED: ' + m); process.exit(1); };
const jsFiles = ['main.js', 'preload.js', 'preload-output.js', 'rtmp.js', 'streamer.js', 'output.js', ...fs.readdirSync(path.join(root, 'engine')).filter(f => f.endsWith('.js')).map(f => 'engine/' + f), 'scripts/download-kjv.js', 'scripts/download-ffmpeg.js'];
jsFiles.forEach(f => { const r = cp.spawnSync(process.execPath, ['--check', path.join(root, f)]); if (r.status !== 0) fail(`syntax error in ${f}\n${r.stderr}`); });
const html = read('index.html'); const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const code = fs.readdirSync(path.join(root, 'engine')).filter(f => f.endsWith('.js')).map(f => read('engine/' + f)).join('\n');
const refs = [...code.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]); const missing = [...new Set(refs)].filter(i => !ids.has(i)); if (missing.length) fail('script references missing element IDs: ' + missing.join(', '));
const buttons = [...html.matchAll(/<button[^>]*\sid="([^"]+)"/g)].map(m => m[1]); const dead = buttons.filter(b => !new RegExp(`\\$\\('${b}'\\)`).test(code)); if (dead.length) fail('buttons with no handler code: ' + dead.join(', '));
const pkg = JSON.parse(read('package.json')); if (Object.keys(pkg.dependencies || {}).some(d => /obs/i.test(d))) fail('OBS dependency present.');
if (/obs-websocket|require\(['"]obs/i.test(read('main.js') + read('preload.js') + code)) fail('OBS runtime integration present.');
for (const f of ['index.html', 'output.html']) if (!/Content-Security-Policy/.test(read(f))) fail(f + ' has no CSP.');
console.log(`Project checks passed: ${jsFiles.length} files parse, ${new Set(refs).size} element IDs resolve, ${buttons.length} buttons wired, no OBS dependency.`);
