// Makes the folder to put online:  node release.js
// It rebuilds the pages, copies only the public files into "ready-to-upload", checks them, and lists what is still missing.
// It does not send anything anywhere.
const fs = require('fs'), path = require('path');
require('./build.js');
const OUT = path.join(__dirname, 'ready-to-upload'), site = JSON.parse(fs.readFileSync(__dirname + '/src/site.json', 'utf8'));
const API = 'https://ucahgvjnblbnykimaxet.supabase.co', domain = site.domain.replace(/^https?:\/\/|\/$/g, '');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
const pages = fs.readdirSync(__dirname + '/src/pages');
for (const f of pages) fs.copyFileSync(path.join(__dirname, f), path.join(OUT, f));
for (const d of ['assets', 'css', 'js', 'portal']) fs.cpSync(path.join(__dirname, d), path.join(OUT, d), { recursive: true, filter: f => path.basename(f) !== 'Gna0F3toTpXbrdd7i2F5pg.mp4' }); // the full-size original of hub-film.mp4, which no page uses

fs.writeFileSync(OUT + '/_headers', `/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${API}; font-src 'self'; media-src 'self'; connect-src 'self' ${API}; frame-src https://maps.google.com https://www.google.com; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
/assets/*
  Cache-Control: public, max-age=86400
/portal/*
  X-Robots-Tag: noindex
`);
fs.writeFileSync(OUT + '/robots.txt', `User-agent: *\nAllow: /\n${domain ? `Sitemap: https://${domain}/sitemap.xml\n` : ''}`);
if (domain) fs.writeFileSync(OUT + '/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  pages.filter(f => f !== '404.html').map(f => `<url><loc>https://${domain}/${f === 'index.html' ? '' : f.replace('.html', '')}</loc></url>`).join('\n') + '\n</urlset>\n');

// ---- checks ----
const wrong = [], files = fs.readdirSync(OUT, { recursive: true }).map(String).filter(f => fs.statSync(path.join(OUT, f)).isFile());
const secrets = fs.existsSync(__dirname + '/supabase/test-accounts.json') ? JSON.stringify(JSON.parse(fs.readFileSync(__dirname + '/supabase/test-accounts.json', 'utf8'))).match(/"password":"[^"]+/g).map(s => s.slice(12)) : [];
let links = 0;
for (const f of files) {
  if (!fs.statSync(path.join(OUT, f)).size) wrong.push(`${f} is empty`);
  if (fs.statSync(path.join(OUT, f)).size > 25 * 1048576) wrong.push(`${f} is over 25 MB`);
  if (/(^|[\\/])\.|\.md$|supabase[\\/]|test-/.test(f)) wrong.push(`${f} should not be public`);
  if (!/\.(html|js|css)$/.test(f)) continue;
  const text = fs.readFileSync(path.join(OUT, f), 'utf8');
  if (!f.includes('vendor') && /localhost|127\.0\.0\.1|example\.com|sb_secret|service_role/.test(text)) wrong.push(`${f} mentions a test or private address`);
  if (secrets.some(s => text.includes(s))) wrong.push(`${f} contains a test password`);
  if (f.endsWith('.html')) for (const [, u] of text.matchAll(/(?:href|src|poster)="([^"]+)"/g)) {
    if (/^(https?:|tel:|mailto:|data:|#)/.test(u) || u === '/') continue;
    links++; const [file, hash] = u.replace(/&amp;/g, '&').split('?')[0].split('#'), hashOnly = u.split('#')[1], at = path.join(OUT, path.dirname(f), file);
    if (!fs.existsSync(at)) { wrong.push(`${f} links to missing ${u}`); continue; }
    if (hashOnly && file.endsWith('.html') && !fs.readFileSync(at, 'utf8').includes(`id="${hashOnly}"`)) wrong.push(`${f} links to a missing part: ${u}`);
  }
}
// The photo list is typed by hand, so check that every file in it exists.
for (const [, u] of fs.readFileSync(path.join(OUT, 'js/photos.js'), 'utf8').matchAll(/['"](assets\/[^'"]+\.\w+)['"]/g)) if (!fs.existsSync(path.join(OUT, u))) wrong.push(`js/photos.js lists missing ${u}`);
const progs = JSON.parse(fs.readFileSync(__dirname + '/src/courses.json', 'utf8'));
const team = JSON.parse(fs.readFileSync(__dirname + '/src/team.json', 'utf8'));
const must = [team.some(p => !p.name || !p.role || !p.photo) && 'Management names, roles and photos (src/team.json)', !domain && 'Web address (domain in src/site.json)', !site.privacyApproved && 'Privacy notice checked by a lawyer (privacyApproved in src/site.json)'].filter(Boolean);
const nice = [progs.some(p => !p.starts || p.courses.some(c => !c.fee || !c.length)) && 'Some fees, lengths or start dates still say "Ask us" (src/courses.json)', !site.emailReset && 'Password reset by email is off. The office gives new passwords (emailReset in src/site.json)'].filter(Boolean);
console.log(`\n${files.length} files, ${(files.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0) / 1048576).toFixed(1)} MB, ${links} links checked`);
console.log(wrong.length ? 'PROBLEMS:\n- ' + wrong.join('\n- ') : 'No problems in the files.');
console.log(must.length ? 'NOT READY. Still needed before going online:\n- ' + must.join('\n- ') : wrong.length ? 'NOT READY. Fix the problems above first.' : 'Ready to upload.'); if (nice.length) console.log('Can wait:\n- ' + nice.join('\n- '));
if (wrong.length) process.exitCode = 1;
