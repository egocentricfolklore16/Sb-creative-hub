// Puts the shared header, footer and drawings around each page in src/pages.
// Edit files in src/, then run:  node build.js
const fs = require('fs');
const read = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const layout = read('layout.html'), drawings = read('drawings.svg.html');
const NAV = [['about', 'About'], ['programmes', 'Programmes'], ['admissions', 'Admissions'], ['facilities', 'Facilities'], ['gallery', 'Gallery'], ['cbt', 'CBT practice'], ['contact', 'Contact']];

const site = JSON.parse(read('site.json')), domain = site.domain && 'https://' + site.domain.replace(/^https?:\/\/|\/$/g, '');
const head = (name, m) => name === '404' ? '<meta name="robots" content="noindex">\n' : [['og:site_name', 'SB Creative Hub'], ['og:type', 'website'], ['og:title', m.title], ['og:description', m.description],
  ...(domain ? [['og:url', `${domain}/${name === 'index' ? '' : name}`], ['og:image', domain + '/assets/share.jpg'], ['og:image:width', '1200'], ['og:image:height', '630'], ['twitter:card', 'summary_large_image']] : [])]
  .map(([k, v]) => `<meta ${k.startsWith('og') ? 'property' : 'name'}="${k}" content="${v}">\n`).join('') + (domain ? `<link rel="canonical" href="${domain}/${name === 'index' ? '' : name}">\n` : '');

// Fees table: fill in src/fees.json. An empty value shows an "Ask us" link.
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fees = '<table><thead><tr><th>Programme</th><th>Length</th><th>Fee</th><th>Next start</th></tr></thead><tbody>' +
  JSON.parse(read('fees.json')).map(r => {
    const cell = (label, v) => `<td data-l="${label}">${v ? esc(v) : `<a href="contact.html?about=${encodeURIComponent(r.programme)}" aria-label="Ask us: ${label.toLowerCase()} for ${esc(r.programme)}">Ask us</a>`}</td>`;
    return `<tr><th scope="row"><a href="programmes.html#${r.link}">${esc(r.programme)}</a></th>${cell('Length', r.duration)}${cell('Fee', r.fee)}${cell('Next start', r.starts)}</tr>`;
  }).join('') + '</tbody></table>';

for (const file of fs.readdirSync(__dirname + '/src/pages')) {
  const name = file.replace('.html', '');
  let body = read('pages/' + file);
  const meta = JSON.parse(body.match(/^<!--(\{.*?\})-->/s)[1]);
  body = body.replace(/^<!--.*?-->\s*/s, '').replace(/\{\{part:([\w-]+)\}\}/g, (_, p) => read(`parts/${p}.html`)).replace('{{fees}}', () => fees);
  const nav = list => list.map(([k, t]) => `<a href="${k}.html"${k === name ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  let page = layout
    .replaceAll('{{title}}', meta.title).replaceAll('{{description}}', meta.description)
    .replaceAll('{{nav}}', nav(NAV.slice(0, -1))).replaceAll('{{menu}}', nav([['index', 'Home'], ...NAV, ['portal/index', 'Student and staff portal']]))
    .replace('{{head}}', () => head(name, meta))
    .replace('{{drawings}}', () => drawings).replace('{{body}}', () => body);
  // The 404 page is shown at any address, so its links must start from the top of the site.
  if (name === '404') page = page.replace(/ (href|src)="(?![a-z]+:|#|\/)/g, ' $1="/');
  fs.writeFileSync(`${__dirname}/${file}`, page);
  console.log('built', file);
}

// Portal pages: one small shell each, js/portal.js does the rest.
const PORTAL = { 'index': ['signin'], 'account': ['account'], 'reset': ['reset'], 'student/index': ['student', 'student'], 'teacher/index': ['teacher', 'teacher'],
  'admin/index': ['admin', 'admin'], 'admin/people': ['people', 'admin'], 'admin/new': ['new', 'admin'], 'admin/person': ['person', 'admin'], 'admin/activity': ['activity', 'admin'],
  'timetable': ['timetable'], 'calendar': ['calendar'], 'class': ['class'], 'assignments': ['work', 'student'], 'results': ['myresults', 'student'], 'marking': ['marking', 'teacher'], 'assignment': ['assignment'], 'fees': ['myfees', 'student'], 'receipt': ['receipt'], 'cbt': ['mycbt', 'student'], 'sit': ['sit', 'student'], 'cbt-result': ['cbtresult'], 'tests': ['tests'], 'test': ['test'], 'questions': ['bank'], 'admin/fees': ['fees', 'admin'], 'admin/account': ['ledger', 'admin'], 'admin/courses': ['courses', 'admin'], 'admin/classes': ['classes', 'admin'], 'admin/class': ['adminclass', 'admin'], 'admin/announcements': ['announcements', 'admin'] };
for (const [file, [page, role]] of Object.entries(PORTAL)) {
  const up = '../'.repeat(file.split('/').length);
  fs.mkdirSync(require('path').dirname(`${__dirname}/portal/${file}`), { recursive: true });
  fs.writeFileSync(`${__dirname}/portal/${file}.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>Portal | SB Creative Hub</title>
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}css/portal.css">
</head>
<body data-page="${page}"${role ? ` data-role="${role}"` : ''}${site.emailReset ? ' data-email-reset="1"' : ''}>
<noscript>Please turn on JavaScript to use the portal.</noscript>
<p class="loading" role="status">Loading your portal</p>
<script src="${up}js/vendor/supabase.js"></script>
<script src="${up}js/portal.js"></script>
<script src="${up}js/portal-school.js"></script>
<script src="${up}js/portal-teach.js"></script>
<script src="${up}js/portal-fees.js"></script>
<script src="${up}js/portal-cbt.js"></script>
<script src="${up}js/portal-safety.js"></script>
</body>
</html>
`);
}
console.log('built portal');
