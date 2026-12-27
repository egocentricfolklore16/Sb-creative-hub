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

// Courses: everything about them comes from src/courses.json. A fee of 0 or an empty length shows an "Ask us" link.
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const PROGS = JSON.parse(read('courses.json')), naira = n => '₦' + n.toLocaleString('en-NG'), title = c => c.name.replace(/ \(.*\)$/, '');
const link = about => `contact.html?about=${encodeURIComponent(about)}`;
const cell = (label, v, about) => `<td data-l="${label}">${v ? esc(v) : `<a href="${link(about)}" aria-label="Ask us: ${label.toLowerCase()} for ${esc(about)}">Ask us</a>`}</td>`;
const cheapest = p => Math.min(...p.courses.filter(c => c.fee).map(c => c.fee)), priced = p => p.courses.some(c => c.fee);
const range = (list, show) => !list.length ? '' : list[0] === list.at(-1) ? show(list[0]) : `${show(list[0])} to ${show(list.at(-1))}`;
const days = t => parseFloat(t) * (/week/.test(t) ? 7 : 30);
const feeRange = p => range(p.courses.filter(c => c.fee).map(c => c.fee).sort((a, b) => a - b), naira);
const lengthRange = p => range(p.courses.map(c => c.length).filter(Boolean).sort((a, b) => days(a) - days(b)), t => t).replace(/^(\S+) months? to (?=\S+ months)/, '$1 to ');

const fees = '<table><thead><tr><th>Programme</th><th>Length</th><th>Fee per course</th><th>Next start</th></tr></thead><tbody>' + PROGS.map(p =>
  `<tr><th scope="row"><a href="programmes.html#${p.id}">${esc(p.name)}</a></th>${cell('Length', lengthRange(p), p.name)}${cell('Fee per course', feeRange(p), p.name)}${cell('Next start', p.starts, p.name)}</tr>`).join('') + '</tbody></table>';

const courseName = c => { const more = c.name.slice(title(c).length + 2, -1); return `<a href="${link(title(c))}">${esc(title(c))}</a>${more ? `<small>${esc(more)}</small>` : ''}`; };
const offer = p => priced(p)
  ? `<table><thead><tr><th>Course</th><th>Length</th><th>Fee</th></tr></thead><tbody>${p.courses.map(c => `<tr><th scope="row">${courseName(c)}</th>${cell('Length', c.length, title(c))}${cell('Fee', c.fee && naira(c.fee), title(c))}</tr>`).join('')}</tbody></table>`
  : `<ul>${p.courses.map(c => `<li>${courseName(c)}</li>`).join('')}</ul><p>Pick a course to ask us about its length and fee.</p>`;
const programmes = PROGS.map(p => `<section class="prog${p.dark ? ' dark' : ''}" id="${p.id}" style="--c:${p.colour}">
  <div class="txt">
    <h2>${esc(p.name)}</h2>
    <p>${esc(p.about)}</p>
    <h3>A good fit if</h3>
    <ul>${p.fits.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
    <a class="btn" href="${link(p.name)}">${esc(p.ask)}</a>
  </div>
  <div class="offer"><h3>${priced(p) ? 'Courses and fees' : 'Courses'}</h3>${offer(p)}</div>
  <svg class="pic" viewBox="0 0 640 380" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><use href="#a-${p.drawing}"/></svg>
</section>`).join('\n');

const panels = '<div class="panels" id="panels">' + PROGS.map((p, i) => `
    <article class="panel${p.dark ? ' dark' : ''}${i ? '' : ' on'}" style="--c:${p.colour}">
      <h3><button aria-expanded="${!i}" aria-controls="b-${p.drawing}"><svg aria-hidden="true"><use href="#i-${p.icon}"/></svg><span>${esc(p.short)}</span></button></h3>
      <div class="body" id="b-${p.drawing}"><div class="in">
        <p class="name" aria-hidden="true">${esc(p.short)}</p>
        <p>${esc(p.about)} <strong>${p.courses.length} courses${priced(p) ? `, from ${naira(cheapest(p))}` : ''}.</strong></p>
        <a class="btn" href="programmes.html#${p.id}">See the courses</a>
        <svg class="art" viewBox="0 0 640 380" aria-hidden="true"><use href="#a-${p.drawing}"/></svg>
      </div></div>
    </article>`).join('') + '\n  </div>';
const options = PROGS.map(p => `<optgroup label="${esc(p.name)}"><option value="${esc(p.name)}">${esc(p.short)}: help me choose</option>${p.courses.map(c => `<option>${esc(title(c))}</option>`).join('')}</optgroup>`).join('');
const jump = PROGS.map(p => `<a href="#${p.id}">${esc(p.short)}</a>`).join('');
const FILL = { fees, programmes, panels, options, jump, courseCount: PROGS.reduce((n, p) => n + p.courses.length, 0) };

for (const file of fs.readdirSync(__dirname + '/src/pages')) {
  const name = file.replace('.html', '');
  let body = read('pages/' + file);
  const meta = JSON.parse(body.match(/^<!--(\{.*?\})-->/s)[1]);
  body = body.replace(/^<!--.*?-->\s*/s, '').replace(/\{\{part:([\w-]+)\}\}/g, (_, p) => read(`parts/${p}.html`)).replace(/\{\{(\w+)\}\}/g, (all, k) => FILL[k] ?? all);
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
