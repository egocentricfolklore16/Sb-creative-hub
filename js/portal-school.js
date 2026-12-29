// School setup: programmes, courses, classes, enrolment, timetable, announcements, calendar.
// Loaded after portal.js and uses its helpers. All times are Nigerian time, wherever the person is.
const TZ = 'Africa/Lagos';
const fmt = o => d => new Date(d).toLocaleString('en-GB', { timeZone: TZ, ...o });
const clock = fmt({ hour: '2-digit', minute: '2-digit' }), dayName = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const isoDay = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const lagos = (day, time) => new Date(`${day}T${time}:00+01:00`).toISOString();
const today = () => isoDay(Date.now());
const span = (a, b) => a === b ? date(a) : `${date(a)} to ${date(b)}`;
const by = (list, key) => list.reduce((m, x) => ((m[key(x)] ??= []).push(x), m), {});
const attr = (on, s) => on ? new Safe(' ' + s) : '';
const opts = (list, value) => list.map(([v, t]) => html`<option value="${v}"${attr(v === value, 'selected')}>${t}</option>`);
const CLASS = 'id,name,room,starts_on,ends_on,capacity,status,course_id,courses(title,description,duration),class_teachers(teacher_id,profiles(full_name)),enrolments(id,status,student_id)';
const CLASS_STATUS = [['open', 'Open'], ['finished', 'Finished'], ['cancelled', 'Cancelled']];
const teachersOf = c => c.class_teachers.map(t => t.profiles?.full_name).filter(Boolean).join(', ') || 'Not assigned yet';
const learners = c => c.enrolments.filter(e => e.status === 'active').length;
const classTag = c => html`<span class="tag ${c.status === 'open' ? 'good' : c.status === 'cancelled' ? 'bad' : ''}">${CLASS_STATUS.find(s => s[0] === c.status)[1]}</span>`;

const changed = i => i.type === 'radio' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue;
const mayLeave = () => ![...document.querySelectorAll('form[data-sheet] input, #register input')].some(changed) || confirm('You have typed something that is not saved. Leave it?');
// Adds a row once: the form keeps one id, so pressing again after a lost connection cannot add it twice. False means it was already there.
async function addOnce(form, table, row) {
  const id = form.dataset.key ||= crypto.randomUUID(), r = await db.from(table).insert({ id, ...row });
  if (!r.error) return true;
  if (r.error.code === '23505' && ask(await db.from(table).select('id').eq('id', id).maybeSingle())) return false;
  return ask(r);
}
// Redraw the current page after a change, keeping the scroll position.
async function redraw(me, note) {
  const y = scrollY, typed = [...document.querySelectorAll('form[data-sheet] input')].filter(changed).map(i => [i.form.dataset.sheet, i.name, i.value]);
  try { await pages[page](me); }
  catch (x) { if (!note) throw x; console.error(x); throw new Error(`${note}. The page could not refresh, so reload it before you do anything else.`); }
  // Scores typed into another sheet but not saved yet are put back.
  for (const [sheet, name, value] of typed) { const i = document.querySelector(`form[data-sheet="${sheet}"]`)?.elements[name]; if (i) i.value = value; }
  scrollTo(0, y);
  if (note) { const t = document.createElement('p'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = note; document.body.append(t); setTimeout(() => t.remove(), 3500); }
}
// <form data-t="table" data-id="..."> saves its fields to that table. <button data-del="table"> removes a row.
function bindSaves(me, shape = {}) {
  document.querySelectorAll('form[data-t]').forEach(form => onSubmit(form, async f => {
    const { t, id } = form.dataset;
    let v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim() === '' ? null : x.trim()]));
    form.querySelectorAll('input[type=checkbox]').forEach(c => { v[c.name] = c.checked; });
    if (shape[t]) v = shape[t](v, id);
    if (id) ask(await db.from(t).update(v).eq('id', id).select('id').single());
    else if (t === 'class_teachers') ask(await db.from(t).insert(v)); // has no id of its own
    else await addOnce(form, t, v);
    await redraw(me, 'Saved');
  }));
  document.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => {
    if (!confirm(b.dataset.ask)) return;
    b.disabled = true;
    try { ask(await db.from(b.dataset.del).delete().match(JSON.parse(b.dataset.match))); await redraw(me, 'Removed'); }
    catch (x) { alert(x.message); b.disabled = false; }
  }; });
}
const del = (table, match, label, question) => html`<button type="button" class="out" data-del="${table}" data-match="${JSON.stringify(match)}" data-ask="${question}">${label}</button>`;
const msg = html`<p class="msg" role="alert"></p>`;

const sessionList = (list, edit) => {
  const days = Object.entries(by(list, s => isoDay(s.starts_at)));
  return days.length ? html`<div class="days">${days.map(([, ss]) => html`<div class="day"><h3>${dayName(ss[0].starts_at)}</h3>${ss.map(s => html`<div class="slot${s.cancelled ? ' off' : ''}"><b>${clock(s.starts_at)} to ${clock(s.ends_at)}</b>
    <span>${s.classes ? html`${s.classes.courses?.title}, ${s.classes.name}. ` : ''}${s.cancelled ? 'Cancelled' : s.room || 'Room to be confirmed'}${s.online_link && !s.cancelled ? html` · <a href="${s.online_link}" target="_blank" rel="noopener noreferrer">Join online</a>` : ''}</span>
    ${edit ? html`<details><summary>Change</summary><form data-t="class_sessions" data-id="${s.id}"><div class="three"><label>Date <input type="date" name="day" value="${isoDay(s.starts_at)}" required></label><label>Starts <input type="time" name="from" value="${clock(s.starts_at)}" required></label><label>Ends <input type="time" name="to" value="${clock(s.ends_at)}" required></label></div>
      <label>Room <input name="room" value="${s.room}" maxlength="80"></label><label>Online link <small>Starts with https://. Leave empty if the class is in person.</small><input type="url" name="online_link" value="${s.online_link}" pattern="https://.*"></label>
      <label class="tick"><input type="checkbox" name="cancelled"${attr(s.cancelled, 'checked')}> This session is cancelled</label>${msg}<div class="acts"><button class="btn">Save session</button>${edit === 'admin' ? del('class_sessions', { id: s.id }, 'Delete it', 'Delete this session from the timetable? If the class was going to happen, cancel it instead so students can see.') : ''}</div></form></details>` : ''}</div>`)}</div>`)}</div>`
    : html`<p class="empty">Nothing on the timetable yet.</p>`;
};
const sessionShape = v => { const { day, from, to, ...rest } = v; if (to <= from) throw new Error('The end time must be after the start time.'); return { ...rest, starts_at: lagos(day, from), ends_at: lagos(day, to) }; };
const upcoming = async (limit, cls) => { let q = db.from('class_sessions').select(cls ? '*' : '*,classes!inner(name,status,courses(title))').gte('ends_at', new Date().toISOString()).order('starts_at').limit(limit); q = cls ? q.eq('class_id', cls) : q.eq('classes.status', 'open'); return ask(await q); };

const AUD = { everyone: 'Everyone', students: 'All students', teachers: 'All teachers', staff: 'All staff' };
const newsList = (list, me, canEdit) => list.length ? html`<div class="news">${list.map(a => html`<article><h3>${a.title}</h3><p class="meta">${date(isoDay(a.publish_at))} · ${a.audience === 'class' ? `${a.classes?.courses?.title}, ${a.classes?.name}` : AUD[a.audience]}${new Date(a.publish_at) > Date.now() + 6e4 ? ' · Not shown yet' : a.expires_at && new Date(a.expires_at) < Date.now() ? ' · Expired' : ''}</p><p class="body">${a.body}</p>
  ${canEdit(a) ? html`<details><summary>Change</summary><form data-t="announcements" data-id="${a.id}"><label>Title <input name="title" value="${a.title}" required minlength="2" maxlength="140"></label><label>Message <textarea name="body" rows="5" required maxlength="4000">${a.body}</textarea></label>${msg}<div class="acts"><button class="btn">Save</button>${del('announcements', { id: a.id }, 'Delete it', 'Delete this announcement? People will no longer see it.')}</div></form></details>` : ''}</article>`)}</div>`
  : html`<p class="empty">No announcements at the moment.</p>`;
const news = async (limit, cls) => { let q = db.from('announcements').select('*,classes(name,courses(title))').order('publish_at', { ascending: false }).limit(limit); if (cls) q = q.eq('class_id', cls); return ask(await q); };

const KIND = { term: 'Term dates', holiday: 'Holiday', event: 'Event' };
const eventList = (list, edit) => list.length ? html`<div class="days">${Object.entries(by(list, e => new Date(e.starts_on + 'T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))).map(([m, es]) => html`<div class="day"><h3>${m}</h3>${es.map(e => html`<div class="slot"><b>${span(e.starts_on, e.ends_on)}</b><span>${e.title} <span class="tag k-${e.type}">${KIND[e.type]}</span></span>${edit ? html`<details><summary>Change</summary>${eventForm(e)}</details>` : ''}</div>`)}</div>`)}</div>` : html`<p class="empty">No dates yet.</p>`;
const eventForm = (e = {}) => html`<form data-t="calendar_events"${e.id ? html` data-id="${e.id}"` : ''}><label>What is it? <input name="title" value="${e.title}" required minlength="2" maxlength="140"></label><label>Type <select name="type">${opts(Object.entries(KIND), e.type)}</select></label>
  <div class="pair"><label>First day <input type="date" name="starts_on" value="${e.starts_on}" required></label><label>Last day <small>Leave empty if it is one day.</small><input type="date" name="ends_on" value="${e.ends_on}"></label></div>${msg}<div class="acts"><button class="btn">${e.id ? 'Save' : 'Add to calendar'}</button>${e.id ? del('calendar_events', { id: e.id }, 'Delete it', 'Delete this date from the calendar?') : ''}</div></form>`;
const events = async n => ask(await db.from('calendar_events').select('*').gte('ends_on', today()).order('starts_on').limit(n));

const classCards = (list, base) => list.length ? html`<div class="cards">${list.map(c => html`<a href="${P + base}class.html?id=${c.id}"><h3>${c.courses?.title}</h3><p>${c.name}</p><p class="meta">${span(c.starts_on, c.ends_on)}</p>${c.status !== 'open' ? classTag(c) : ''}</a>`)}</div>` : '';
const nextUp = s => s ? html`<div class="next"><p>Next class</p><h2>${s.classes.courses.title}</h2><p>${dayName(s.starts_at)}, ${clock(s.starts_at)} to ${clock(s.ends_at)}. ${s.room || ''}</p>${s.online_link ? html`<a class="btn" href="${s.online_link}" target="_blank" rel="noopener noreferrer">Join online</a>` : ''}</div>` : '';

const classForm = (courses, c = {}) => html`<form data-t="classes"${c.id ? html` data-id="${c.id}"` : ''}><label>Course <select name="course_id" required><option value="">Choose a course</option>${opts(courses.map(x => [x.id, x.title]), c.course_id)}</select></label>
  <label>Class name <small>So people can tell groups apart, for example "January morning group".</small><input name="name" value="${c.name}" required minlength="2" maxlength="120"></label>
  <div class="pair"><label>First day <input type="date" name="starts_on" value="${c.starts_on}" required></label><label>Last day <input type="date" name="ends_on" value="${c.ends_on}" required></label>
  <label>Room <input name="room" value="${c.room}" maxlength="80"></label><label>Most students allowed <input type="number" name="capacity" min="1" max="500" value="${c.capacity || 20}" required></label></div>
  ${c.id ? html`<label>Status <select name="status">${opts(CLASS_STATUS, c.status)}</select></label>` : ''}${msg}<div><button class="btn">${c.id ? 'Save class' : 'Create class'}</button></div></form>`;
const classShape = v => { if (v.ends_on < v.starts_on) throw new Error('The last day must be after the first day.'); return v; };
const getClass = async () => { const id = new URLSearchParams(location.search).get('id') || ''; return /^[0-9a-f-]{36}$/.test(id) ? ask(await db.from('classes').select(CLASS).eq('id', id).maybeSingle()) : null; };

Object.assign(pages, {
  async student(me) {
    const [money, due, s, classes, sessions, posts, dates] = await Promise.all([feeCard(me), dueSoon(), db.from('students').select('*').eq('profile_id', me.id).single().then(ask), db.from('classes').select(CLASS).order('starts_on').then(ask), upcoming(10), news(5), events(4)]);
    shell(me, `Hello, ${first(me.full_name)}`, `Student ID ${s.student_no}`, html`<section class="wrap two"><div>${nextUp(sessions.find(x => !x.cancelled))}${money}${due}<h2>My classes</h2>${classCards(classes, '') || html`<p class="empty">You are not in a class yet. The office will add you when your class is ready.</p>`}
      <h2 class="gap">Coming up</h2>${eventList(dates)}</div><div><h2>Announcements</h2>${newsList(posts, me, () => false)}</div></section>`);
  },
  async teacher(me) {
    const [work, classes, sessions, posts, dates] = await Promise.all([toMark(), db.from('classes').select(CLASS).order('starts_on').then(ask), upcoming(10), news(5), events(4)]);
    shell(me, `Hello, ${first(me.full_name)}`, '', html`<section class="wrap two"><div>${work}${nextUp(sessions.find(x => !x.cancelled))}<h2>My classes</h2>${classCards(classes, '') || html`<p class="empty">You have no classes yet. The office will assign them to you.</p>`}
      <h2 class="gap">Coming up</h2>${eventList(dates)}</div><div><h2>Announcements</h2>${newsList(posts, me, () => false)}</div></section>`);
  },
  async timetable(me) {
    shell(me, 'Timetable', 'Times are Nigerian time.', html`<section class="wrap">${sessionList(await upcoming(60))}</section>`);
  },
  async calendar(me) {
    const admin = me.roles.includes('admin');
    shell(me, 'Calendar', 'Term dates, holidays and events.', html`<section class="wrap two"><div>${eventList(await events(200), admin)}</div>${admin ? html`<div><h2>Add a date</h2>${eventForm()}</div>` : ''}</section>`);
    bindSaves(me, { calendar_events: v => { v.ends_on ??= v.starts_on; if (v.ends_on < v.starts_on) throw new Error('The last day must be after the first day.'); return v; } });
  },
  /* ---------- office ---------- */
  async courses(me) {
    const list = ask(await db.from('programmes').select('*,courses(*)').order('position').order('title', { referencedTable: 'courses' }));
    const courseForm = (p, c = {}) => html`<form data-t="courses"${c.id ? html` data-id="${c.id}"` : ''}><input type="hidden" name="programme_id" value="${p.id}"><label>Course name <input name="title" value="${c.title}" required minlength="2" maxlength="120"></label><label>What students will learn <textarea name="description" rows="3" maxlength="2000">${c.description}</textarea></label>
      <div class="pair"><label>Length <small>For example, 3 months.</small><input name="duration" value="${c.duration}" maxlength="60"></label>${moneyBox('standard_fee', 'Usual fee', c.standard_fee, 'Filled in when you add a student to a class.', false)}</div>${c.id ? html`<label class="tick"><input type="checkbox" name="active"${attr(c.active, 'checked')}> We offer this course</label>` : ''}${msg}<div><button class="btn">${c.id ? 'Save course' : 'Add course'}</button></div></form>`;
    shell(me, 'Courses', 'Each programme holds the courses students can take. A class is one group taking a course.', html`<section class="wrap">${list.map(p => html`<div class="prog"><h2>${p.name}${p.active ? '' : ' (not offered)'}</h2><div>${p.courses.map(c => html`<details><summary>${c.title}${c.active ? '' : ' (not offered)'}<small>${[c.duration, c.standard_fee && naira(c.standard_fee)].filter(Boolean).join(' · ')}</small></summary>${courseForm(p, c)}</details>`)}
      <details class="add"><summary>Add a course</summary>${courseForm(p)}</details><details class="add"><summary>Change this programme</summary><form data-t="programmes" data-id="${p.id}"><label>Programme name <input name="name" value="${p.name}" required minlength="2" maxlength="120"></label><label class="tick"><input type="checkbox" name="active"${attr(p.active, 'checked')}> We offer this programme</label>${msg}<div><button class="btn">Save programme</button></div></form></details></div></div>`)}
      <details class="add"><summary>Add a programme</summary><form data-t="programmes"><label>Programme name <input name="name" required minlength="2" maxlength="120"></label><input type="hidden" name="position" value="${list.length + 1}">${msg}<div><button class="btn">Add programme</button></div></form></details></section>`);
    bindSaves(me, { courses: v => ({ ...v, standard_fee: v.standard_fee ? kobo(v.standard_fee) : null }) });
  },
  async classes(me) {
    const [list, courses] = await Promise.all([db.from('classes').select(CLASS).order('starts_on', { ascending: false }).then(ask), db.from('courses').select('id,title').eq('active', true).order('title').then(ask)]);
    shell(me, 'Classes', '', html`<section class="wrap">${list.length ? html`<table><thead><tr><th>Class</th><th>Teacher</th><th>Dates</th><th>Students</th><th>Status</th></tr></thead><tbody>${list.map(c => html`<tr><th scope="row"><a href="class.html?id=${c.id}">${c.courses.title}</a><br>${c.name}</th><td data-l="Teacher">${teachersOf(c)}</td><td>${span(c.starts_on, c.ends_on)}</td><td data-l="Students">${learners(c)} of ${c.capacity}</td><td>${classTag(c)}</td></tr>`)}</tbody></table>` : html`<p class="empty">No classes yet.</p>`}
      <details class="add"${attr(!list.length, 'open')}><summary>Create a class</summary>${courses.length ? classForm(courses) : html`<p class="empty">Add a course first, on the <a href="courses.html">Courses</a> page.</p>`}</details></section>`);
    bindSaves(me, { classes: classShape });
  },
  async adminclass(me) {
    const c = await getClass();
    if (!c) return shell(me, 'Not found', '', html`<section class="wrap"><p>That class does not exist. <a href="classes.html">Back to classes</a></p></section>`);
    const [courses, staff, students, sessions] = await Promise.all([db.from('courses').select('id,title,standard_fee').order('title').then(ask), db.from('user_roles').select('profiles!inner(id,full_name,status)').eq('role', 'teacher').eq('profiles.status', 'active').then(ask),
      every(() => db.from('students').select('profile_id,student_no,status,profiles(full_name,status)').order('profile_id')), db.from('class_sessions').select('*').eq('class_id', c.id).order('starts_at').then(ask)]);
    const sorted = students.sort((a, b) => a.profiles.full_name.localeCompare(b.profiles.full_name)), info = Object.fromEntries(students.map(s => [s.profile_id, s]));
    const inClass = c.enrolments.filter(e => e.status !== 'withdrawn'), out = sorted.filter(s => s.status === 'active' && s.profiles.status === 'active' && !inClass.some(e => e.student_id === s.profile_id));
    const free = staff.map(s => s.profiles).filter(p => !c.class_teachers.some(t => t.teacher_id === p.id));
    shell(me, c.courses.title, `${c.name} · ${learners(c)} of ${c.capacity} students`, html`<section class="wrap two"><div><h2>Students</h2>
      ${inClass.length ? html`<dl class="people">${inClass.map(e => html`<dt><a href="person.html?id=${e.student_id}">${info[e.student_id].profiles.full_name}</a><small>${info[e.student_id].student_no}</small></dt><dd><select data-enrol="${e.id}" data-was="${e.status}" aria-label="Status of ${info[e.student_id].profiles.full_name}">${opts([['active', 'In class'], ['completed', 'Completed'], ['withdrawn', 'Withdrawn']], e.status)}</select></dd>`)}</dl>` : html`<p class="empty">No students yet.</p>`}
      ${c.status === 'open' ? html`<form id="enrol"><label>Add a student <select name="student" required><option value="">Choose a student</option>${opts(out.map(s => [s.profile_id, `${s.profiles.full_name} (${s.student_no})`]))}</select></label>${enrolFee()}${msg}<div><button class="btn">Add to class</button></div></form>` : ''}
      <h2 class="gap">Teachers</h2>${c.class_teachers.length ? html`<dl class="people">${c.class_teachers.map(t => html`<dt>${t.profiles.full_name}</dt><dd>${del('class_teachers', { class_id: c.id, teacher_id: t.teacher_id }, 'Remove', `Remove ${t.profiles.full_name} from this class? They will no longer see it.`)}</dd>`)}</dl>` : html`<p class="empty">No teacher yet.</p>`}
      ${free.length ? html`<form data-t="class_teachers"><input type="hidden" name="class_id" value="${c.id}"><label>Add a teacher <select name="teacher_id" required><option value="">Choose a teacher</option>${opts(free.map(p => [p.id, p.full_name]))}</select></label>${msg}<div><button class="btn">Add teacher</button></div></form>` : ''}
      <h2 class="gap">Class details</h2>${classForm(courses, c)}</div>
      <div><h2>Timetable</h2><details class="add"${attr(!sessions.length, 'open')}><summary>Add weekly sessions</summary><form id="weekly"><fieldset class="week"><legend>Days</legend>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => html`<label><input type="checkbox" name="d${(i + 1) % 7}"><span>${d}</span></label>`)}</fieldset>
        <div class="pair"><label>Starts <input type="time" name="from" required></label><label>Ends <input type="time" name="to" required></label><label>First week from <input type="date" name="a" value="${c.starts_on}" required></label><label>Until <input type="date" name="b" value="${c.ends_on}" required></label></div><label>Room <input name="room" value="${c.room}" maxlength="80"></label>
        <label class="tick"><input type="checkbox" name="skip" checked> Skip days marked as holidays in the calendar</label>${msg}<div><button class="btn">Add sessions</button></div></form></details>${sessionList(sessions, 'admin')}</div></section>`, html`<a class="btn" href="../class.html?id=${c.id}#attendance">Attendance, work and results</a>`);
    bindSaves(me, { classes: classShape, class_sessions: sessionShape });
    if ($('#enrol')) $('#enrol').fee.value = plain(courses.find(x => x.id === c.course_id)?.standard_fee);
    if ($('#enrol')) onSubmit($('#enrol'), async f => {
      ask(await db.rpc('enrol_student', { p_class: c.id, p_student: f.student, p_fee: f.fee.trim() ? kobo(f.fee) : null, p_due: f.due || null })); // someone who left can come back
      await redraw(me, 'Added to the class');
    });
    document.querySelectorAll('[data-enrol]').forEach(s => { s.onchange = async () => {
      if (s.value === 'withdrawn' && !confirm('Withdraw this student? They will no longer see the class. Their record is kept. Their fee also stays, so cancel it on their fees page if they should not pay.')) { s.value = s.dataset.was; return; }
      try { ask(await db.from('enrolments').update({ status: s.value }).eq('id', s.dataset.enrol).select('id').single()); await redraw(me, 'Saved'); } catch (x) { alert(x.message); s.value = s.dataset.was; }
    }; });
    onSubmit($('#weekly'), async f => {
      if (f.to <= f.from) throw new Error('The end time must be after the start time.');
      if (f.b < f.a) throw new Error('The last date must be after the first date.');
      const off = f.skip ? ask(await db.from('calendar_events').select('starts_on,ends_on').eq('type', 'holiday')) : [], rows = [];
      for (let d = new Date(f.a + 'T12:00Z'); d.toISOString().slice(0, 10) <= f.b && rows.length <= 300; d.setUTCDate(d.getUTCDate() + 1)) {
        const day = d.toISOString().slice(0, 10);
        if (f['d' + d.getUTCDay()] && !off.some(h => h.starts_on <= day && h.ends_on >= day)) rows.push({ class_id: c.id, starts_at: lagos(day, f.from), ends_at: lagos(day, f.to), room: f.room.trim() || null });
      }
      if (!rows.length) throw new Error('Choose at least one day that falls between those dates.');
      if (rows.length > 300) throw new Error('That is more than 300 sessions. Choose a shorter period.');
      const added = ask(await db.from('class_sessions').upsert(rows, { onConflict: 'class_id,starts_at', ignoreDuplicates: true }).select('id'));
      await redraw(me, `${added.length} sessions added`);
    });
  },
  async announcements(me) {
    const [list, classes] = await Promise.all([news(100), db.from('classes').select('id,name,courses(title)').eq('status', 'open').then(ask)]);
    shell(me, 'Announcements', '', html`<section class="wrap two"><div><h2>Write one</h2><form data-t="announcements"><label>Who is it for? <select name="to">${opts(Object.entries(AUD))}${classes.length ? html`<optgroup label="One class">${opts(classes.map(c => [c.id, `${c.courses.title}, ${c.name}`]))}</optgroup>` : ''}</select></label><label>Title <input name="title" required minlength="2" maxlength="140"></label><label>Message <textarea name="body" rows="6" required maxlength="4000"></textarea></label>
      <div class="pair"><label>Show from <small>Leave empty to show it now.</small><input type="date" name="from"></label><label>Hide after <small>Leave empty to keep it.</small><input type="date" name="until"></label></div>${msg}<div><button class="btn">Post announcement</button></div></form></div><div><h2>Posted</h2>${newsList(list, me, () => true)}</div></section>`);
    bindSaves(me, { announcements: ({ to, from, until, ...v }) => {
      if (!to) return v; // editing an existing one
      if (from && until && until < from) throw new Error('"Hide after" must be later than "Show from".');
      if (until && until < today()) throw new Error('"Hide after" is in the past.');
      return { ...v, audience: AUD[to] ? to : 'class', class_id: AUD[to] ? null : to, ...(from && from > today() ? { publish_at: lagos(from, '00:00') } : {}), expires_at: until ? lagos(until, '23:59') : null };
    } });
  },
});
