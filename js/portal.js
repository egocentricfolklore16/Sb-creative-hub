// SB Creative Hub portal. Each page sets <body data-page="...">.
// The key below is the public one. What a person can see is decided in the database, not here.
const URL_ = 'https://ucahgvjnblbnykimaxet.supabase.co';
const KEY = 'sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const ROOT = new URL('../', document.currentScript.src).href;
const P = ROOT + 'portal/';
const page = document.body.dataset.page;
const EMAIL_RESET = document.body.dataset.emailReset === '1';   // set in src/site.json
const $ = (s, el = document) => el.querySelector(s);

// Stay signed in only if the person ticks the box; otherwise the session ends with the tab.
const keep = () => { try { return localStorage.getItem('sbc-keep') === '1'; } catch { return false; } };
const store = {
  getItem: k => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem: (k, v) => { (keep() ? localStorage : sessionStorage).setItem(k, v); (keep() ? sessionStorage : localStorage).removeItem(k); },
  removeItem: k => { sessionStorage.removeItem(k); localStorage.removeItem(k); },
};
const db = supabase.createClient(URL_, KEY, { auth: { storage: store, storageKey: 'sbc-portal', detectSessionInUrl: false } });

// html`` escapes every value, so names and addresses can never run as code.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join('') : String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + esc(vals[i - 1]) + p));
const put = (el, safe) => { el.innerHTML = safe.s; };

const date = d => d ? new Date(d.length === 10 ? d + 'T12:00+01:00' : d).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' }) : '';
const when = d => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const first = n => n.trim().split(/\s+/)[0];
const ask = r => {
  if (!r.error) return r.data;
  const { code, message = '' } = r.error;
  throw new Error(message.startsWith('USER: ') ? message.slice(6) : code === '23505' ? 'That already exists.' : code === '23503' ? 'This is still being used somewhere else, so it cannot be removed.'
    : /^(23|22)/.test(code) ? 'Please check what you entered and try again.' : code === '42501' || code === 'PGRST116' ? 'You are not allowed to do this.' : 'We could not reach the portal. Check your internet and try again.');
};
const idEmail = s => /@/.test(s) ? s : `${s.toLowerCase().replace(/\s/g, '')}@students.portal.invalid`;

async function call(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return data;
  let m; try { m = (await error.context.json()).error; } catch {}
  throw new Error(m || 'We could not reach the portal. Check your internet and try again.');
}
// Runs a form: blocks double clicks, shows errors beside the form.
function onSubmit(form, run) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('button:not([type=button])', form), m = $('.msg', form);
    m.className = 'msg'; m.textContent = ''; b.disabled = true;
    try { const ok = await run(Object.fromEntries(new FormData(form)), form); if (ok) { m.className = 'msg ok'; m.textContent = ok; } }
    catch (x) { m.textContent = x.message; }
    b.disabled = false;
  });
}
const homeFor = roles => P + (roles.includes('admin') ? 'admin/' : roles.includes('staff') ? 'staff/' : roles.includes('teacher') ? 'teacher/' : 'student/');

async function whoAmI() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  const p = ask(await db.from('profiles').select('id,full_name,status,must_change_password,user_roles(role)').eq('id', session.user.id).maybeSingle());
  if (!p || p.status !== 'active') { await db.auth.signOut({ scope: 'local' }); throw new Error('This account is not active. Please contact the office.'); }
  const roles = p.user_roles.map(r => r.role);
  // Office accounts may need a second code. The database refuses office records until it is typed.
  const code = roles.includes('admin') || roles.includes('staff') ? ask(await db.rpc('my_code_state')) : 'ok';
  return { ...p, roles, code, email: session.user.email };
}

const passwordFields = html`
  <label>Current password <input name="current" type="password" autocomplete="current-password" required></label>
  <label>New password <small>At least 10 characters. Three random words work well.</small><input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label>
  <label>New password again <input name="again" type="password" autocomplete="new-password" required></label>
  <p class="msg" role="alert"></p>`;
async function changePassword(f, email) {
  if (f.password !== f.again) throw new Error('The two new passwords do not match.');
  await call('change-password', { current: f.current, password: f.password });
  ask(await db.auth.signInWithPassword({ email, password: f.password }));
}

/* ---------- sign in ---------- */
function signShell(inner) {
  put(document.body, html`<div class="sign"><figure role="img" aria-label="The SB Creative Hub team"></figure><main class="in"><a href="${ROOT}index.html"><img src="${ROOT}assets/logo-dark.png" width="1128" height="423" alt="SB Creative Hub website"></a>${inner}</main></div>`);
}
function signIn(note = '') {
  signShell(html`<h1>Sign in</h1><p>For students, teachers and staff.</p>
    <form><label>Email or student ID <input name="who" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
    <label class="tick"><input type="checkbox" name="keep"> Keep me signed in on this device. Leave this off on a shared computer.</label>
    <p class="msg" role="alert">${note}</p><button class="btn">Sign in</button></form>
    <p>${EMAIL_RESET ? html`<a href="${P}reset.html">Forgotten your password?</a>` : html`Forgotten your password? Ask the office for a new one on <a href="tel:+2348145824216">0814 582 4216</a>.`}</p><p><a href="${ROOT}privacy.html">How we look after your information</a></p>`);
  onSubmit($('form'), async f => {
    localStorage.setItem('sbc-keep', f.keep ? '1' : '0');
    const { error } = await db.auth.signInWithPassword({ email: idEmail(f.who.trim()), password: f.password });
    if (error) throw new Error(
      error.code === 'invalid_credentials' ? 'That sign-in did not match. Check your email or student ID, and your password.'
      : error.code === 'user_banned' ? 'This account is not active. Please contact the office.'
      : error.status === 429 ? 'Too many tries. Wait a few minutes and try again.'
      : 'We could not reach the portal. Check your internet and try again.');
    await enter();
  });
}
function firstPassword(me) {
  signShell(html`<h1>Choose your own password</h1><p>Hello ${first(me.full_name)}. The office gave you a temporary password. Replace it to continue.</p>
    <form><input type="text" autocomplete="username" value="${me.email}" hidden>${passwordFields}<button class="btn">Save and continue</button></form>
    <p><button class="out" type="button">Sign out</button></p>`);
  onSubmit($('form'), async f => { await changePassword(f, me.email); location.href = homeFor(me.roles); });
  $('.out').onclick = leave;
}
async function enter() {
  const me = await whoAmI();
  if (!me) return signIn();
  if (me.code === 'code') return askCode(); // first, because changing the password needs the second code too
  if (me.must_change_password) return firstPassword(me);
  if (me.code === 'setup') return setUpCode(me, true);
  location.replace(homeFor(me.roles));
}
// Empty the page first, and never show one the browser kept in memory: Back must not bring a record up again on a shared computer.
async function leave() { document.body.replaceChildren(); await db.auth.signOut({ scope: 'local' }); location.href = P; }
addEventListener('pageshow', e => { if (e.persisted) { document.body.replaceChildren(); location.reload(); } });

/* ---------- pages after signing in ---------- */
const NAV = {
  student: [['student', 'Home', 'student/'], ['work', 'Assignments', 'assignments.html'], ['myresults', 'Results', 'results.html'], ['mycbt', 'CBT', 'cbt.html'], ['timetable', 'Timetable', 'timetable.html'], ['myfees', 'Fees', 'fees.html'], ['calendar', 'Calendar', 'calendar.html'], ['requests', 'Help desk', 'requests.html']],
  teacher: [['teacher', 'Home', 'teacher/'], ['marking', 'Marking', 'marking.html'], ['tests', 'CBT', 'tests.html'], ['timetable', 'Timetable', 'timetable.html'], ['calendar', 'Calendar', 'calendar.html'], ['mywork', 'My work', 'work.html'], ['requests', 'Help desk', 'requests.html']],
  staff: [['staff', 'Home', 'staff/'], ['requests', 'Help desk', 'requests.html'], ['bookings', 'Bookings', 'staff/bookings.html'], ['directory', 'People', 'staff/people.html'], ['mywork', 'My work', 'work.html'], ['timetable', 'Timetable', 'timetable.html'], ['calendar', 'Calendar', 'calendar.html']],
  admin: [['admin', 'Home', 'admin/'], ['requests', 'Help desk', 'requests.html'], ['bookings', 'Bookings', 'admin/bookings.html'], ['people', 'People', 'admin/people.html'], ['team', 'Staff', 'admin/staff.html'], ['classes', 'Classes', 'admin/classes.html'], ['courses', 'Courses', 'admin/courses.html'], ['tests', 'CBT', 'tests.html'], ['fees', 'Fees', 'admin/fees.html'], ['announcements', 'Announcements', 'admin/announcements.html'], ['calendar', 'Calendar', 'calendar.html'], ['reports', 'Reports', 'admin/reports.html'], ['activity', 'Activity', 'admin/activity.html']],
};
const COLOR = { student: 'var(--sky)', teacher: 'var(--rose)', staff: 'var(--coral)', admin: 'var(--sun)' };

function shell(me, title, intro, body, right = '') {
  const role = document.body.dataset.role || (me.roles.includes('admin') ? 'admin' : me.roles[0]);
  document.body.style.setProperty('--c', COLOR[role]); document.body.classList.toggle('office', role === 'admin');
  document.title = `${title} | SB Creative Hub portal`;
  const at = { request: 'requests', certificate: { student: 'myresults', admin: 'classes' }[role], sit: 'mycbt', cbtresult: role === 'student' ? 'mycbt' : 'tests', test: 'tests', bank: 'tests', ledger: 'fees', receipt: role === 'admin' ? 'fees' : 'myfees', person: 'people', new: 'people', adminclass: 'classes', class: role === 'admin' ? 'classes' : role, assignment: { student: 'work', teacher: 'marking', admin: 'classes' }[role] }[page] || page;
  put(document.body, html`<header><div class="wrap"><a href="${homeFor(me.roles)}"><img src="${ROOT}assets/logo-dark.png" width="1128" height="423" alt="Portal home"></a>
    <nav aria-label="Portal">${[...NAV[role], ['account', 'My account', 'account.html']].map(([k, t, u]) => html`<a href="${P + u}"${k === at ? new Safe(' aria-current="page"') : ''}>${t}</a>`)}</nav>
    <button class="out" type="button">Sign out</button></div></header>
    <main><div class="band"><div class="wrap"><div><h1>${title}</h1>${intro ? html`<p>${intro}</p>` : ''}</div>${right}</div></div>${body}</main>`);
  $('.out').onclick = leave;
  const nav = $('nav'), on = $('[aria-current]', nav); if (on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - 40;
}
const row = (k, v) => v ? html`<dt>${k}</dt><dd>${v}</dd>` : '';
const ROLE = { student: 'Student', teacher: 'Teacher', staff: 'Staff', admin: 'Admin' };
const statusTag = p => p.status !== 'active' ? html`<span class="tag bad">${p.status === 'left' ? 'Left' : 'Suspended'}</span>`
  : p.must_change_password ? html`<span class="tag">Not signed in yet</span>` : html`<span class="tag good">Active</span>`;
const PEOPLE = 'id,full_name,status,must_change_password,created_at,user_roles(role),students(student_no,joined_on,status),profile_private(email,phone,address,date_of_birth)';

const pages = {
  async account(me) {
    const d = ask(await db.from('profile_private').select('*').eq('profile_id', me.id).single());
    shell(me, 'My account', '', html`<section class="wrap two"><div><h2>My details</h2><dl>${row('Name', me.full_name)}${row('Email', d.email)}${row('Date of birth', date(d.date_of_birth))}${row('Address', d.address)}</dl>
      <form id="phone"><label>Phone number <input name="phone" type="tel" autocomplete="tel" value="${d.phone}" pattern="[0-9+\\(\\) \\-]{7,20}" title="Digits only, for example 0803 000 0000"></label><p class="msg" role="status"></p><div><button class="btn">Save phone number</button></div></form>
      <p style="margin-top:20px">If anything else is wrong, ask the office to correct it.</p></div>
      <div><h2>Change password</h2><form id="pw"><input type="text" autocomplete="username" value="${me.email}" hidden>${passwordFields}<div><button class="btn">Change password</button></div></form></div></section>`);
    onSubmit($('#phone'), async f => { ask(await db.from('profile_private').update({ phone: f.phone.trim() || null }).eq('profile_id', me.id).select('phone').single()); return 'Saved.'; });
    onSubmit($('#pw'), async (f, form) => { await changePassword(f, me.email); if (me.roles.includes('admin') || me.roles.includes('staff')) { location.href = P; return; } form.reset(); return 'Password changed. Other devices have been signed out.'; });
  },

  /* ---------- office ---------- */
  async admin(me) {
    const all = await every(() => db.from('user_roles').select('role,profiles!inner(status)').eq('profiles.status', 'active').order('profile_id').order('role'));
    const n = r => all.filter(x => x.role === r).length;
    shell(me, `Hello, ${first(me.full_name)}`, '', html`<section class="wrap"><h2 style="margin-bottom:20px">Active accounts</h2><div class="stats four">${[['student', 'Students'], ['teacher', 'Teachers'], ['staff', 'Staff'], ['admin', 'Admins']].map(([r, t]) => html`<a href="people.html#${r}" style="--c:${new Safe(COLOR[r])}"><b>${n(r)}</b>${t}</a>`)}</div></section>
      <section class="wrap" style="padding-top:0"><h2>Latest activity</h2><div id="log"></div></section>`, html`<a class="btn" href="new.html">Register someone</a>`);
    await activity($('#log'), 6);
  },
  async activity(me) {
    shell(me, 'Activity', 'Every change to people, classes and announcements. Nobody can edit or delete this list from the portal.', html`<section class="wrap"><div id="log"></div></section>`);
    await activity($('#log'), 200);
  },
  async people(me) {
    const all = await every(() => db.from('profiles').select(PEOPLE).order('full_name').order('id'));
    shell(me, 'People', '', html`<section class="wrap"><div class="tools"><div class="tabs" role="group" aria-label="Show">${[['student', 'Students'], ['teacher', 'Teachers'], ['staff', 'Staff'], ['admin', 'Admins']].map(([r, t]) => html`<button type="button" data-r="${r}">${t}</button>`)}</div>
      <label>Search <input type="search" placeholder="Name, student ID or phone"></label></div><div id="list"></div></section>`, html`<a class="btn" href="new.html">Register someone</a>`);
    let role = location.hash.slice(1); if (!ROLE[role]) role = 'student';
    const draw = () => {
      const q = $('[type=search]').value.trim().toLowerCase();
      document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === role));
      const list = all.filter(p => p.user_roles.some(r => r.role === role) && [p.full_name, p.students?.student_no, p.profile_private?.phone, p.profile_private?.email].join(' ').toLowerCase().includes(q));
      put($('#list'), list.length ? html`<table><thead><tr><th>Name</th>${role === 'student' ? html`<th>Student ID</th>` : ''}<th>Phone</th><th>Account</th></tr></thead><tbody>${list.map(p => html`<tr><th scope="row"><a href="person.html?id=${p.id}">${p.full_name}</a></th>${role === 'student' ? html`<td data-l="ID">${p.students?.student_no}</td>` : ''}<td data-l="Phone">${p.profile_private?.phone || 'None'}</td><td>${statusTag(p)}</td></tr>`)}</tbody></table>`
        : html`<p class="empty">${q ? 'Nobody matches that search.' : `No ${role === 'staff' ? 'staff' : role + 's'} yet.`}</p>`);
    };
    $('[type=search]').oninput = draw;
    $('.tabs').onclick = e => { if (e.target.dataset.r) { role = e.target.dataset.r; history.replaceState(null, '', '#' + role); draw(); } };
    draw();
  },
  async new(me) {
    shell(me, 'Register someone', '', html`<section class="wrap"><form style="margin-top:0"><label>They are a <select name="role"><option value="student">Student</option><option value="teacher">Teacher</option><option value="staff">Staff</option><option value="admin">Admin</option></select><small id="can"></small></label>
      ${personFields({}, true)}<p class="msg" role="alert"></p><div><button class="btn">Create account</button></div></form></section>`);
    const form = $('form'); if (location.hash === '#staff') form.role.value = 'staff';
    const CAN = { student: '', teacher: 'Teachers see only the classes you give them.', staff: 'Front desk: help desk, bookings, today\'s classes and phone numbers. They cannot see fees, results, addresses or dates of birth.', admin: 'Admins see and change everything, including fees.' };
    const say = () => { $('#can').textContent = CAN[form.role.value]; }; form.role.addEventListener('change', say); say();
    bindPerson(form);
    onSubmit(form, async f => {
      const r = await call('people', { action: 'create', person: person(f) });
      slip(form, f.full_name, r.sign_in, r.password, html`<a class="btn line" href="person.html?id=${r.id}">Open their record</a><a class="btn line" href="new.html">Register another</a>`);
    });
  },
  async person(me) {
    const id = new URLSearchParams(location.search).get('id') || '';
    const p = /^[0-9a-f-]{36}$/.test(id) && ask(await db.from('profiles').select(PEOPLE).eq('id', id).maybeSingle());
    if (!p) return shell(me, 'Not found', '', html`<section class="wrap"><p>That person is not in the portal. <a href="people.html">Back to people</a></p></section>`);
    const g = p.students ? ask(await db.from('guardians').select('*').eq('student_id', id).limit(1).maybeSingle()) : null;
    const mine = p.students ? ask(await db.from('enrolments').select('status,classes(id,name,courses(title))').eq('student_id', id)) : [];
    const d = p.profile_private, self = id === me.id, off = p.status !== 'active';
    shell(me, p.full_name, `${p.user_roles.map(r => ROLE[r.role]).join(', ')}${p.students ? ' · ' + p.students.student_no : ''}`, html`<section class="wrap two"><div><h2>Details</h2>
      <form id="edit">${personFields({ ...p, ...d, guardian: g, role: p.students ? 'student' : 'staff' })}<p class="msg" role="status"></p><div><button class="btn">Save changes</button></div></form></div>
      <div><h2>Account</h2><dl>${row('Signs in with', d.email || p.students?.student_no)}${row('Account', statusTag(p))}${row('Created', date(p.created_at))}${row('Consent recorded', date(g?.consent_given_at))}</dl>
      ${self ? html`<p class="empty">This is your own account. Change your password on <a href="../account.html">My account</a>.</p>` : html`<form id="reset"><p class="msg" role="alert"></p><div class="acts"><button class="btn line"${off ? new Safe(' hidden') : ''}>Give a new password</button><button type="button" class="btn ${off ? '' : 'warn'}" id="status">${off ? 'Restore account' : 'Suspend account'}</button></div></form>`}
      ${p.students ? html`<h2 style="margin-top:44px">Classes</h2>${mine.length ? html`<dl>${mine.map(e => html`<dt>${{ active: 'In class', completed: 'Completed', withdrawn: 'Withdrawn' }[e.status]}</dt><dd><a href="class.html?id=${e.classes.id}">${e.classes.courses.title}, ${e.classes.name}</a></dd>`)}</dl>` : html`<p class="empty">Not in a class yet. Add them from the <a href="classes.html">Classes</a> page.</p>`}` : ''}
      <h2 style="margin-top:44px">Activity</h2><div id="log"></div></div></section>`);
    bindPerson($('#edit'));
    onSubmit($('#edit'), async f => { await call('people', { action: 'update', id, person: person(f) }); p.full_name = $('h1').textContent = f.full_name; await activity($('#log'), 20, id); return 'Saved.'; });
    if (!self) {
      onSubmit($('#reset'), async () => {
        if (!confirm(`Give ${p.full_name} a new temporary password? Their current one will stop working.`)) return;
        const r = await call('people', { action: 'reset', id });
        slip($('#reset'), p.full_name, d.email || p.students.student_no, r.password, '');
      });
      $('#status').onclick = async e => {
        if (!confirm(off ? `Let ${p.full_name} sign in again?` : `Suspend ${p.full_name}? They will be locked out straight away. Their records are kept.`)) return;
        e.target.disabled = true;
        try { await call('people', { action: 'status', id, status: off ? 'active' : 'suspended' }); location.reload(); }
        catch (x) { $('#reset .msg').textContent = x.message; e.target.disabled = false; }
      };
    }
    await activity($('#log'), 20, id);
  },
};

function personFields(p, isNew) {
  const g = p.guardian || {};
  return html`<label>Full name <input name="full_name" value="${p.full_name}" autocomplete="off" required minlength="2" maxlength="120"></label>
    ${isNew ? html`<label>Email <small data-if="student">If they have no email, leave this empty and they will sign in with their student ID.</small><input name="email" type="email" autocomplete="off"></label>` : ''}
    <div class="pair"><label>Phone number <input name="phone" type="tel" value="${p.phone}" autocomplete="off"></label>
    <label data-if="student">Date of birth <input name="date_of_birth" type="date" value="${p.date_of_birth}"></label></div>
    <label>Address <input name="address" value="${p.address}" maxlength="300" autocomplete="off"></label>
    ${p.students ? html`<label>Student status <select name="student_status">${[['active', 'Current student'], ['graduated', 'Graduated'], ['withdrawn', 'Withdrawn']].map(([v, t]) => html`<option value="${v}"${v === p.students.status ? new Safe(' selected') : ''}>${t}</option>`)}</select></label>` : ''}
    <fieldset data-if="student"><legend>Parent or guardian</legend><small>Required for students under 18.</small>
    <label>Name <input name="g_name" value="${g.name}" autocomplete="off"></label>
    <div class="pair"><label>Relationship <input name="g_relationship" value="${g.relationship}" placeholder="Mother, uncle..." autocomplete="off"></label><label>Phone number <input name="g_phone" type="tel" value="${g.phone}" autocomplete="off"></label></div>
    <label class="tick"><input type="checkbox" name="g_consent"${g.consent_given_at ? new Safe(' checked') : ''}> They agreed to us keeping this student's records for their training.</label></fieldset>
    ${isNew ? '' : html`<input type="hidden" name="role" value="${p.role}">`}`;
}
function bindPerson(form) {
  const sync = () => {
    const student = form.role.value === 'student';
    form.querySelectorAll('[data-if=student]').forEach(el => { el.hidden = !student; });
    form.date_of_birth.required = student;
    if (form.email) form.email.required = !student;
    const d = form.date_of_birth.value, limit = new Date(); limit.setFullYear(limit.getFullYear() - 18);
    const minor = student && !!d && new Date(d) > limit, any = student && !!form.g_name.value.trim();
    ['g_name', 'g_relationship', 'g_phone'].forEach(n => { form[n].required = minor || any; });
    form.g_consent.required = minor;
  };
  form.addEventListener('input', sync); sync();
  // A different guardian has to agree for themselves, so the old tick does not carry over.
  form.g_name.addEventListener('change', () => { if (form.g_name.defaultValue && form.g_name.value.trim() !== form.g_name.defaultValue.trim()) { form.g_consent.checked = false; sync(); } });
}
const person = f => ({ role: f.role, full_name: f.full_name, email: f.email, phone: f.phone, address: f.address, student_status: f.student_status,
  date_of_birth: f.role === 'student' ? f.date_of_birth : '', guardian: f.role === 'student' ? { name: f.g_name, relationship: f.g_relationship, phone: f.g_phone, consent: !!f.g_consent } : null });

// Shown once. The password is not saved anywhere we can read it again.
function slip(el, name, user, password, more) {
  const box = document.createElement('div'); box.className = 'slip'; box.tabIndex = -1;
  put(box, html`<h2>Sign-in details for ${name}</h2><dl><dt>Sign in with</dt><dd class="code">${user}</dd><dt>Temporary password</dt><dd class="code">${password}</dd></dl><p>Print or write this down now. It is shown only once. They will choose their own password when they first sign in.</p><div class="acts"><button class="btn" type="button">Print</button>${more}</div>`);
  el.replaceWith(box); box.focus(); $('button', box).onclick = () => print();
}

const FIELD = { full_name: 'name', phone: 'phone number', address: 'address', date_of_birth: 'date of birth', status: 'status', email: 'email', name: 'guardian name', relationship: 'guardian relationship', consent_given_at: 'consent', consent_recorded_by: null, photo_path: 'photo' };
function describe(x, names) {
  const cls = c => names[(x.after || x.before)?.class_id || c] || 'a class', v = { ...x.before, ...x.after };
  const S = { enrolments: () => x.action === 'insert' ? `Added to ${cls()}` : ({ active: 'Returned to', completed: 'Completed', withdrawn: 'Withdrawn from' }[v.status]) + ' ' + cls(),
    class_teachers: () => (x.action === 'insert' ? 'Assigned to teach ' : 'Removed from ') + cls(),
    class_sessions: () => (x.action === 'delete' ? 'Deleted a session of ' : x.after.cancelled ? 'Cancelled a session of ' : 'Changed a session of ') + cls(),
    announcements: () => ({ insert: 'Posted', update: 'Changed', delete: 'Deleted' }[x.action]) + ' an announcement' + (v.title ? `: ${v.title}` : ''),
    calendar_events: () => ({ insert: 'Added', update: 'Changed', delete: 'Deleted' }[x.action]) + ' a calendar date' + (v.title ? `: ${v.title}` : ''),
    bookings: () => 'paid_at' in x.after ? 'A booking was paid for online' : 'amount' in x.after && !x.before.status ? `Set the price of a booking to ${x.after.amount ? naira(x.after.amount) : 'nothing'}` : x.before.status ? `Changed a booking from ${x.before.status} to ${x.after.status}` : 'Changed the note on a booking',
    classes: () => x.action === 'insert' ? `Created class ${cls(v.id)}` : `Changed class ${cls(x.subject_id)}`,
    courses: () => x.action === 'insert' ? `Added course ${v.title}` : `Changed course ${names[x.subject_id] || ''}`,
    programmes: () => x.action === 'insert' ? `Added programme ${v.name}` : `Changed programme ${names[x.subject_id] || ''}` };
  Object.assign(S, {
    attendance: () => `Changed attendance from ${x.before.status} to ${x.after.status}`,
    materials: () => `${x.action === 'insert' ? 'Added' : 'Removed'} material: ${v.title}`,
    assignments: () => ({ insert: 'Set', update: 'Changed', delete: 'Deleted' }[x.action]) + ` an assignment for ${cls()}` + (v.title ? `: ${v.title}` : ''),
    submission_marks: () => x.action === 'delete' ? `Removed the mark for ${x.after.title}, to allow a new version` : `Changed a returned mark for ${x.after.title} from ${x.before.score} to ${x.after.score}`,
    assessments: () => (x.action === 'insert' ? 'Added' : x.action === 'delete' ? 'Deleted' : x.after.published_at ? 'Published' : 'Changed') + ` results for ${cls()}` + (v.title ? `: ${v.title}` : ''),
    cbt_questions: () => x.action === 'insert' ? `Wrote a practice question: ${v.question.slice(0, 80)}` : x.action === 'delete' ? `Deleted a practice question: ${v.question.slice(0, 80)}` : 'retired' in x.after ? (x.after.retired ? 'Retired a practice question' : 'Brought back a practice question') : 'Changed a practice question',
    cbt_tests: () => x.action === 'insert' ? `Created test: ${v.title}` : x.action === 'delete' ? `Deleted test: ${v.title}` : 'published' in x.after ? (x.after.published ? 'Opened' : 'Closed') + ' a test ' + (x.after.class_id ? `for ${cls()}` : 'for all students') : 'Changed test settings',
    charges: () => x.action === 'insert' ? `Added fee: ${v.description}, ${naira(v.amount)}` : `Cancelled fee: ${v.description}, ${naira(v.amount)}. Reason: ${v.cancel_reason}`,
    payments: () => x.action === 'insert' ? `Recorded payment ${v.receipt_no}, ${naira(v.amount)}` : `Cancelled payment ${v.receipt_no}, ${naira(v.amount)}. Reason: ${v.cancel_reason}`,
    scores: () => `Changed the published score for ${x.after.title} from ${x.before?.score ?? 'none'} to ${x.after.score}. Reason: ${x.after.reason}`,
  });
  Object.assign(S, {
    leave_requests: () => ({ approved: 'Approved leave', declined: 'Declined leave', cancelled: 'Cancelled their leave' }[x.after.status] || 'Changed a leave request'),
    work_hours: () => 'Corrected their working hours', student_notes: () => 'Removed a progress note',
    payment_notices: () => `Did not accept a payment notice. Reason: ${x.after.note}`,
    certificates: () => x.action === 'insert' ? `Gave a certificate for ${v.course_title}, ${v.code}` : `Withdrew a certificate. Reason: ${v.revoke_reason}`,
  });
  if (S[x.table_name]) return S[x.table_name]();
  if (x.action === 'password_reset') return 'Gave a new temporary password';
  if (x.action === 'code_removed') return 'Removed the second sign-in code';
  if (x.action === 'backup') return 'Downloaded a copy of all records';
  if (x.action === 'password_changed') return 'Changed their own password';
  if (x.action === 'insert') return { profiles: 'Created the account', user_roles: `Gave the ${x.after.role} role`, students: `Issued student ID ${x.after.student_no}`, guardians: 'Added a guardian' }[x.table_name];
  if (x.table_name === 'profiles' && x.after?.status) return { active: 'Restored the account', suspended: 'Suspended the account', left: 'Marked as left' }[x.after.status];
  if (x.action === 'delete') return 'Removed a record';
  const ch = Object.keys(x.after || {}).filter(k => FIELD[k]);
  return 'Changed ' + (ch.map(k => ['status', 'full_name', 'phone', 'address'].includes(k) && x.before[k] ? `${FIELD[k]} from "${x.before[k]}" to "${x.after[k] ?? 'empty'}"` : FIELD[k]).join(', ') || 'a record');
}
async function activity(el, limit, subject) {
  let q = db.from('activity_log').select('*').order('id', { ascending: false }).limit(limit);
  if (subject) q = q.eq('subject_id', subject);
  const [log, names, classes, courses, progs] = await Promise.all([q.then(ask), every(() => db.from('profiles').select('id,full_name').order('id')), db.from('classes').select('id,name,courses(title)').then(ask), db.from('courses').select('id,title').then(ask), db.from('programmes').select('id,name').then(ask)]);
  const things = Object.fromEntries([...classes.map(c => [c.id, `${c.courses.title}, ${c.name}`]), ...courses.map(c => [c.id, c.title]), ...progs.map(p => [p.id, p.name])]);
  const n = Object.fromEntries(names.map(p => [p.id, p.full_name]));
  put(el, log.length ? html`<table style="margin-top:20px"><thead><tr><th>When</th><th>What</th>${subject ? '' : html`<th>About</th>`}<th>By</th></tr></thead><tbody>${log.map(x => html`<tr><td>${when(x.at)}</td><td>${describe(x, things)}</td>${subject ? '' : html`<td data-l="Account">${n[x.subject_id] || '-'}</td>`}<td data-l="By">${n[x.actor_id] || 'Setup'}</td></tr>`)}</tbody></table>` : html`<p class="empty">Nothing yet.</p>`);
}

async function start() {
  try {
    if (page === 'signin') return await enter();
    if (page === 'reset') return resetPage();
    const me = await whoAmI();
    if (!me || me.must_change_password || me.code !== 'ok') return location.replace(P);
    const need = document.body.dataset.role;
    if (need && !me.roles.includes(need)) return location.replace(homeFor(me.roles));
    await pages[page](me);
  } catch (x) {
    console.error(x);
    signIn(/not active/.test(x.message) ? x.message : 'We could not load the portal. Check your internet and try again.');
  }
}
