// Puts the shared header, footer and drawings around each page in src/pages.
// Edit files in src/, then run:  node build.js
const fs = require('fs');
const read = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
const layout = read('layout.html'), drawings = read('drawings.svg.html');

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
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#ic-${n}"/></svg>`;
const more = (href, text, cls = '') => `<a class="more${cls}" href="${href}">${text}${ic('arrow')}</a>`;
const two = n => String(n).padStart(2, '0'), count = p => `${p.courses.length} courses`;
const summary = p => count(p) + (priced(p) ? `, from ${naira(cheapest(p))}` : '');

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

// Home page: figures worked out from the course list, so they are always true.
const all = PROGS.flatMap(p => p.courses), lengths = all.map(c => c.length).filter(Boolean).sort((a, b) => days(a) - days(b));
const figures = [[PROGS.length, 'Programmes to choose from'], [all.length, 'Hands-on courses'], [naira(Math.min(...PROGS.filter(priced).map(cheapest))), 'Lowest course fee'], [lengths[0], 'Shortest course'], [lengths.at(-1), 'Longest course']]
  .map(([n, t]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('');
const starter = PROGS[0].courses[0], starterFacts = `<dl class="mini"><div><dt>Length</dt><dd>${starter.length || 'Ask us'}</dd></div><div><dt>Fee</dt><dd>${starter.fee ? naira(starter.fee) : 'Ask us'}</dd></div></dl>`;

// Home page: "In focus" shows the photos marked home: true in js/photos.js. The first is the large one.
const PHOTOS = (w => { new Function('window', fs.readFileSync(__dirname + '/js/photos.js', 'utf8'))(w); return w.PHOTOS; })({});
const CATS = { opening: 'Opening ceremony', workspace: 'Workspace' };
const [lead, ...rest] = PHOTOS.gallery.filter(p => p.home);
const shot = p => `<span class="ph"><img src="${p.src}" alt="" loading="lazy">${p.video ? `<i>${ic('play')}</i>` : ''}</span>`;
const focus = `<a class="lead" href="gallery.html#${lead.cat}">${shot(lead)}<span class="tx"><b class="chip">${CATS[lead.cat]}</b><strong>${esc(lead.caption)}</strong><span>${esc(lead.text || '')}</span><em class="more">See the pictures${ic('arrow')}</em></span></a>
    <div class="cards">${rest.slice(0, 4).map(p => `<a href="gallery.html#${p.cat}">${shot(p)}<span class="tx"><strong>${esc(p.caption)}</strong><b class="chip">${p.video ? 'Video' : CATS[p.cat]}</b></span></a>`).join('')}</div>`;

// Services people can book: everything about them comes from src/services.json. An empty price says that we confirm it.
const SERVICES = JSON.parse(read('services.json')), spacesList = SERVICES.filter(s => s.group === 'space'), jobsList = SERVICES.filter(s => s.group === 'job');
const bookLink = s => `services.html?service=${s.id}#book`, price = s => s.price ? `<span class="price">${esc(s.price)}</span>` : '';
const spaces = spacesList.map(s => `<a href="${bookLink(s)}"><img src="assets/photos/${s.photo}" alt="" loading="lazy" style="object-position:${s.pos}"><span class="label"><strong>${esc(s.name)}</strong><span>${esc(s.about)}</span>${price(s)}<em class="more">Book the ${esc(s.name.toLowerCase())}${ic('arrow')}</em></span></a>`).join('');
const jobs = jobsList.map(s => `<a${s.dark ? ' class="dark"' : ''} href="${bookLink(s)}" style="--c:${s.colour}"><svg aria-hidden="true"><use href="#i-${s.icon}"/></svg><strong>${esc(s.name)}</strong><span>${esc(s.about)}</span>${price(s)}<em class="more">Ask for this${ic('arrow')}</em></a>`).join('');
const serviceOptions = '<option value="">Choose a service</option>' + [['Spaces', spacesList], ['Jobs we do for you', jobsList]].map(([t, list]) => `<optgroup label="${t}">${list.map(s => `<option value="${s.id}" data-group="${s.group}">${esc(s.name)}</option>`).join('')}</optgroup>`).join('');

const options = `<optgroup label="Our services">${SERVICES.map(s => `<option>${esc(s.name)}</option>`).join('')}</optgroup>` + PROGS.map(p => `<optgroup label="${esc(p.name)}"><option value="${esc(p.name)}">${esc(p.short)}: help me choose</option>${p.courses.map(c => `<option>${esc(title(c))}</option>`).join('')}</optgroup>`).join('');

const jump = `<nav class="jump" aria-label="Programmes">${PROGS.map(p => `<a href="#${p.id}" style="--c:${p.colour}"${p.dark ? ' class="dark"' : ''}>${esc(p.short)}</a>`).join('')}</nav>`;

// About page: the people in src/team.json. Photos go in assets/team/. about is a list of paragraphs. Until a name is filled in, the card shows a placeholder.
const TEAM = JSON.parse(read('team.json'));
const team = '<div class="team">' + TEAM.map(p => `<article>
    <div class="face">${p.photo ? `<img src="assets/team/${p.photo}" alt="${esc(p.name)}" loading="lazy">` : '<svg viewBox="0 0 200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle cx="100" cy="88" r="42"/><path d="M18 220q0-78 82-78t82 78z"/></svg>'}</div>
    <div><h3>${esc(p.name || 'Name to come')}</h3><p class="role">${esc(p.role || 'Role')}</p>${[].concat(p.about || []).map(t => `<p>${esc(t)}</p>`).join('')}</div>
  </article>`).join('') + '</div>';

// ---- Menus ----
const PORTAL_HOME = 'portal/index.html', MAPS = 'https://maps.app.goo.gl/7LVnufTxiTp5wtKM7';
const NAV = [
  { key: 'about', label: 'About', cols: [
    ['The hub', [['About us', 'about.html'], ['Meet the management', 'about.html#management'], ['Training, media, innovation', 'about.html#pillars'], ['Company details', 'about.html#company'], ['Privacy notice', 'privacy.html']]],
    ['Look around', [['Facilities', 'facilities.html'], ['Opening ceremony', 'gallery.html#opening'], ['Workspace pictures', 'gallery.html#workspace']]],
    ['Find us', [['Contact and enquiries', 'contact.html'], ['Map and directions', 'contact.html#map'], ['Call 0814 582 4216', 'tel:+2348145824216']]]],
    card: ['workspace-01.webp', 'Inside the hub', 'Tour the workspace, studio and training room.', 'facilities.html'] },
  { key: 'services', label: 'Services', cols: [
    ['Book a space', spacesList.map(s => [esc(s.name), bookLink(s)])],
    ['Hire our team', jobsList.slice(0, 4).map(s => [esc(s.name), bookLink(s)])], ['More we do', jobsList.slice(4).map(s => [esc(s.name), bookLink(s)])]],
    note: ['Book in three steps', 'Fill in the form, press send in WhatsApp, and we confirm the price and time.', 'Book a service', 'services.html#book'] },
  { key: 'programmes', label: 'Programmes', wide: ['Programmes', PROGS.map(p => [esc(p.name), `programmes.html#${p.id}`, p.courses.length, p.colour])], cols: [
    ['Choosing', [['All programmes', 'programmes.html'], ['Fees and start dates', 'admissions.html#fees'], ['Help me choose', 'contact.html']]],
    ['Learning tools', [['CBT practice test', 'cbt.html'], ['Student portal', PORTAL_HOME], ['Check a certificate', 'verify.html']]]] },
  { key: 'admissions', label: 'Admissions', cols: [
    ['How to join', [['Four steps to register', 'admissions.html#steps'], ['Fees and start dates', 'admissions.html#fees'], ['Free for students', 'admissions.html#free'], ['Questions people ask', 'admissions.html#questions']]],
    ['Next step', [['Send an enquiry', 'contact.html#enquire'], ['Visit the hub', 'contact.html#map'], ['Register a child', 'programmes.html#p-kids']]]],
    note: ['Join a course in four steps', 'Send a message, choose your course, come and see us, and start.', 'Send an enquiry', 'contact.html#enquire'] },
  { key: 'facilities', label: 'Facilities' }, { key: 'gallery', label: 'Gallery' }, { key: 'cbt', label: 'CBT practice' }];
const a = ([t, href, n, c]) => `<a href="${href}">${c ? `<span><i style="--c:${c}"></i>${t}</span>` : t}${n ? `<small>${n} courses</small>` : ''}</a>`;
const col = ([t, links], cls = '') => `<div class="col${cls}"><p>${t}</p>${links.map(a).join('')}</div>`;
const mega = m => `<div class="mega" id="m-${m.key}"><div class="wrap">${m.wide ? col(m.wide, ' wide') : ''}${m.cols.map(c => col(c)).join('')}${
  m.card ? `<a class="mcard" href="${m.card[3]}"><img src="assets/photos/${m.card[0]}" alt="" loading="lazy"><strong>${m.card[1]}</strong><span>${m.card[2]}</span></a>` : ''}${
  m.note ? `<div class="mnote"><strong>${m.note[0]}</strong><span>${m.note[1]}</span><a class="btn gold" href="${m.note[3]}">${m.note[2]}</a></div>` : ''}</div></div>`;
const nav = name => '<ul>' + NAV.map(m => `<li${m.cols ? ' class="has"' : ''}><a href="${m.key}.html"${m.key === name ? ' aria-current="page"' : ''}>${m.label}</a>${
  m.cols ? `<button aria-expanded="false" aria-controls="m-${m.key}" aria-label="${m.label} menu">${ic('down')}</button>${mega(m)}` : ''}</li>`).join('') + '</ul>';
const menu = name => NAV.filter(m => m.cols).map(m => `<details><summary>${m.label}</summary><div>${[...(m.wide ? [m.wide] : []), ...m.cols].map(c => col(c)).join('')}</div></details>`).join('') +
  [...NAV.filter(m => !m.cols).map(m => [m.label, m.key]), ['Contact', 'contact'], ['Student and staff portal', 'portal/index']].map(([t, k]) => `<a href="${k}.html"${k === name ? ' aria-current="page"' : ''}>${t}</a>`).join('');

// ---- Search: src/finder.json lists the places people look for; every course is added to it ----
const FIND = JSON.parse(read('finder.json')).map(f => ({ t: f.title, k: f.kind, u: f.url, w: f.who, x: f.words || '' }));
for (const s of SERVICES) FIND.push({ t: s.name, k: s.group === 'space' ? 'Space to book' : 'Service', u: bookLink(s), w: ['client'], x: `${s.words} book hire ${s.about}` });
for (const p of PROGS) {
  const kids = p.id === 'p-kids', who = kids ? ['parent'] : ['new'];
  FIND.push({ t: p.name, k: `Programme, ${summary(p)}`, u: `programmes.html#${p.id}`, w: who, x: p.about });
  for (const c of p.courses) FIND.push({ t: title(c), k: ['Course', c.length, c.fee && naira(c.fee)].filter(Boolean).join(', '), u: `programmes.html#${p.id}`, w: who, x: `${c.name} ${p.name}` });
}
fs.writeFileSync(__dirname + '/js/search-data.js', '// Made by build.js from src/finder.json, src/services.json and src/courses.json. Do not edit.\nwindow.FIND = ' + JSON.stringify(FIND) + ';\n');
const found = f => `<li><a href="${f.u}"><span>${esc(f.t)}<small>${esc(f.k)}</small></span>${ic('arrow')}</a></li>`;
const finder = FIND.slice(0, 6).map(found).join('');

// ---- Inner pages: banner and side menu, from the settings on the first line of each page ----
const SIDES = { about: ['About the hub', [['About us', 'about'], ['Facilities', 'facilities'], ['Gallery', 'gallery'], ['Contact', 'contact'], ['Privacy notice', 'privacy']]],
  study: ['Study with us', [['Programmes', 'programmes'], ['Admissions and fees', 'admissions'], ['CBT practice', 'cbt'], ['Contact', 'contact']]] };
const banner = m => !m.h1 ? '' : `<section class="banner${m.cutout ? ' cut' : ''}${m.dark ? ' dark' : ''}" style="--c:${m.c}"><div class="wrap">
  <div><nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">${m.crumb}</span></nav>
  <p class="eyebrow">${m.eyebrow}</p><h1>${m.h1}</h1><p class="lede">${m.lede}</p>${m.jump ? jump : ''}</div>${m.photo ? `<img src="assets/${m.photo}" alt="" style="object-position:${m.pos || '50% 30%'}">` : ''}</div>${m.strip ? `<svg class="strip" viewBox="0 58 720 282" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><use href="#${m.strip}"/></svg>` : ''}</section>\n`;
const aside = (m, name, body) => {
  if (!m.side) return body;
  // anything above <!--inner--> runs the full width of the page, without the side menu
  if (body.includes('<!--inner-->')) { const [top, rest] = body.split('<!--inner-->'); return top + aside(m, name, rest.trim()); }
  const [t, links] = SIDES[m.side], here = [...body.matchAll(/<section[^>]*\bid="([\w-]+)"[^>]*>[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/g)];
  return `<div class="inner"><div class="wrap"><aside class="side"><nav aria-label="${t}"><p>${t}</p>${links.map(([x, k]) => `<a href="${k}.html"${k === name ? ' aria-current="page"' : ''}>${x}</a>`).join('')}</nav>${
    here.length > 1 ? `<nav class="toc" aria-label="On this page"><p>On this page</p>${here.map(([, id, h], i) => `<a href="#${id}"><b>${i + 1}</b>${h}</a>`).join('')}</nav>` : ''}</aside>
<div class="stack">
${body}
</div></div></div>`;
};
const FILL = { spaces, jobs, serviceOptions, team, fees, programmes, panels, figures, starterFacts, focus, finder, options, arrow: ic('arrow'), courseCount: all.length };

for (const file of fs.readdirSync(__dirname + '/src/pages')) {
  const name = file.replace('.html', '');
  let body = read('pages/' + file);
  const meta = JSON.parse(body.match(/^<!--(\{.*?\})-->/s)[1]);
  const fill = t => t.replace(/\{\{part:([\w-]+)\}\}/g, (_, p) => read(`parts/${p}.html`)).replace(/\{\{(\w+)\}\}/g, (whole, k) => FILL[k] ?? whole);
  body = fill(banner(meta)) + aside(meta, name, fill(body.replace(/^<!--.*?-->\s*/s, '')).trim());
  let page = fill(layout)
    .replaceAll('{{title}}', meta.title).replaceAll('{{description}}', meta.description)
    .replace('{{nav}}', () => nav(name)).replace('{{menu}}', () => menu(name))
    .replace('{{head}}', () => head(name, meta))
    .replace('{{drawings}}', () => name === 'gallery' || /href="#[ias]-/.test(body) ? drawings : '').replace('{{body}}', () => body);
  // The 404 page is shown at any address, so its links must start from the top of the site.
  if (name === '404') page = page.replace(/ (href|src)="(?![a-z]+:|#|\/)/g, ' $1="/');
  if (/\{\{/.test(page)) throw new Error(`${file} still has an unfilled {{...}}`);
  fs.writeFileSync(`${__dirname}/${file}`, page);
  console.log('built', file);
}

// Portal pages: one small shell each, js/portal.js does the rest.
const PORTAL = { 'index': ['signin'], 'account': ['account'], 'reset': ['reset'], 'student/index': ['student', 'student'], 'teacher/index': ['teacher', 'teacher'],
  'staff/index': ['staff', 'staff'], 'staff/bookings': ['bookings', 'staff'], 'staff/people': ['directory', 'staff'], 'work': ['mywork'], 'requests': ['requests'], 'request': ['request'], 'certificate': ['certificate'], 'admin/staff': ['team', 'admin'], 'admin/reports': ['reports', 'admin'],
  'admin/index': ['admin', 'admin'], 'admin/bookings': ['bookings', 'admin'], 'admin/people': ['people', 'admin'], 'admin/new': ['new', 'admin'], 'admin/person': ['person', 'admin'], 'admin/activity': ['activity', 'admin'],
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
<script src="${up}js/portal-bookings.js"></script>
<script src="${up}js/portal-staff.js"></script>
<script src="${up}js/portal-safety.js"></script>
</body>
</html>
`);
}
console.log('built portal');
