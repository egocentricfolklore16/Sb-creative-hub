// Teaching: attendance, materials, assignments, marking, results, profile photos.
// Uses helpers from portal.js and portal-school.js.
const MB = 1048576;
const n2 = x => String(+(+x).toFixed(2));
const pct = x => x == null ? 'None yet' : Math.round(x) + '%';
const stamp = d => `${dayName(d)}, ${clock(d)}`;
const courseOf = c => `${c.courses.title}, ${c.name}`;

// The server returns at most 1000 rows at a time, so long lists are read in pieces.
async function every(make) { const out = []; for (let i = 0; ; i += 1000) { const r = ask(await make().range(i, i + 999)); out.push(...r); if (r.length < 1000) return out; } }

/* ---------- files ---------- */
async function sendFile(bucket, folder, file) {
  if (file.size > 20 * MB) throw new Error('That file is bigger than 20 MB. Put it on Google Drive or YouTube and add the link instead.');
  const ext = (file.name.match(/\.[a-z0-9]{1,8}$/i) || [''])[0].toLowerCase(), path = `${folder}/${crypto.randomUUID()}${ext}`;
  const { error } = await db.storage.from(bucket).upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) { console.error(error); const refused = String(error.statusCode) === '403' || /row-level security/i.test(error.message); throw Object.assign(new Error(refused ? 'You are not allowed to add a file here.' : 'The file did not upload. Check your internet and try again.'), { refused }); }
  return { file_path: path, file_name: file.name.slice(-200) };
}
const fileButton = (bucket, x) => x.file_path ? html`<button type="button" class="out" data-file="${bucket}" data-path="${x.file_path}" data-name="${x.file_name}">Download ${x.file_name}</button>` : '';
const webLink = u => u ? html`<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)}</a>` : '';
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-file]'); if (!b) return;
  b.disabled = true;
  const { data, error } = await db.storage.from(b.dataset.file).createSignedUrl(b.dataset.path, 60, { download: b.dataset.name });
  b.disabled = false;
  if (error) alert('That file could not be opened. Please try again.'); else location.href = data.signedUrl;
});
async function photoUrls(people) {
  const paths = people.map(p => p.photo_path).filter(Boolean); if (!paths.length) return {};
  const { data } = await db.storage.from('photos').createSignedUrls(paths, 3600);
  return Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
}
const face = (p, urls) => urls[p.photo_path] ? html`<img class="face" src="${urls[p.photo_path]}" alt="" width="44" height="44">` : html`<span class="face" aria-hidden="true">${p.full_name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('')}</span>`;

/* ---------- sums ---------- */
const ATT = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused' };
// Late counts as attended. Excused sessions are left out.
function attendancePct(rows) { const c = rows.filter(r => r.status !== 'excused'); return c.length ? 100 * c.filter(r => r.status !== 'absent').length / c.length : null; }
// Each result counts by its weight. Results without a score for this student are left out.
function average(list) { let s = 0, w = 0; for (const x of list) { s += x.score / x.max_score * x.weight; w += +x.weight; } return w ? 100 * s / w : null; }

const getStudents = async id => ask(await db.from('enrolments').select('student_id,status,students(student_no,profiles(full_name,photo_path))').eq('class_id', id).neq('status', 'withdrawn'))
  .map(e => ({ id: e.student_id, no: e.students.student_no, ...e.students.profiles })).sort((a, b) => a.full_name.localeCompare(b.full_name));

/* ---------- assignments as a student sees them ---------- */
const WORK = '*,classes(name,courses(title)),submissions(id,submitted_at,submission_marks(score,returned_at))';
const mine = a => a.submissions[0], markOf = a => mine(a)?.submission_marks;
function workTag(a) {
  const s = mine(a), m = markOf(a);
  if (m) return html`<span class="tag good">${n2(m.score)} of ${n2(a.max_score)}</span>`;
  if (s) return html`<span class="tag">${s.submitted_at > a.due_at ? 'Handed in late' : 'Handed in'}</span>`;
  return new Date(a.due_at) < Date.now() ? html`<span class="tag bad">Overdue</span>` : html`<span class="tag k-holiday">To do</span>`;
}
const workCards = (list, showClass) => list.length ? html`<div class="cards">${list.map(a => html`<a href="${P}assignment.html?id=${a.id}"><h3>${a.title}</h3>${showClass ? html`<p>${courseOf(a.classes)}</p>` : ''}<p class="meta">Due ${stamp(a.due_at)}</p>${workTag(a)}</a>`)}</div>` : html`<p class="empty">No assignments yet.</p>`;
// Work this student can still hand in: classes they completed or left are over. Next due first, then the latest overdue.
async function toDo(list) {
  const now = new Set(ask(await db.from('enrolments').select('class_id').eq('status', 'active')).map(e => e.class_id)), late = a => new Date(a.due_at) < Date.now();
  const open = list.filter(a => !mine(a) && now.has(a.class_id)).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  return [...open.filter(a => !late(a)), ...open.filter(late).reverse()];
}
async function dueSoon() {
  const list = (await toDo(ask(await db.from('assignments').select(WORK)))).slice(0, 4);
  return list.length ? html`<h2>Work to hand in</h2>${workCards(list, true)}<div class="gap"></div>` : '';
}
// Work from students who left the class is not waiting: their teacher can no longer see or mark it.
const waiting = async () => (await every(() => db.from('submissions').select('id,submitted_at,assignments!inner(id,title,due_at,classes(name,courses(title))),students(profiles(full_name)),submission_marks(returned_at)').order('submitted_at').order('id'))).filter(s => s.students?.profiles && !s.submission_marks?.returned_at);
async function toMark() { const n = (await waiting()).length; return n ? html`<a class="next" style="display:block;text-decoration:none" href="${P}marking.html"><p>Waiting for you</p><h2>${n} ${n === 1 ? 'piece' : 'pieces'} of work to mark</h2></a>` : ''; }

/* ---------- results as a student sees them ---------- */
async function myResults(me, only) {
  const [classes, att, scores] = await Promise.all([db.from('classes').select('id,name,courses(title)').order('starts_on').then(ask),
    every(() => db.from('attendance').select('status,class_sessions!inner(class_id,starts_at)').eq('student_id', me.id).eq('class_sessions.cancelled', false).order('session_id')),
    db.from('scores').select('score,comment,assessments!inner(title,max_score,weight,published_at,class_id)').eq('student_id', me.id).then(ask)]);
  const shown = classes.filter(c => !only || c.id === only);
  return shown.length ? shown.map(c => {
    const a = att.filter(x => x.class_sessions.class_id === c.id), s = scores.filter(x => x.assessments.class_id === c.id).map(x => ({ ...x.assessments, ...x })).sort((x, y) => y.published_at.localeCompare(x.published_at));
    const missed = a.filter(x => x.status !== 'present').sort((x, y) => y.class_sessions.starts_at.localeCompare(x.class_sessions.starts_at));
    return html`<div class="prog"><h2>${only ? 'My results' : courseOf(c)}</h2><div><div class="nums"><div><b>${pct(average(s))}</b>Overall result</div><div><b>${pct(attendancePct(a))}</b>Attendance</div></div>
      ${s.length ? html`<dl>${s.map(x => html`<dt>${x.title}</dt><dd>${n2(x.score)} of ${n2(x.max_score)}${x.comment ? html`<small style="display:block">${x.comment}</small>` : ''}</dd>`)}</dl>` : html`<p class="empty">No results published yet.</p>`}
      ${missed.length ? html`<details><summary>Late and missed sessions (${missed.length})</summary><dl>${missed.map(x => html`<dt>${dayName(x.class_sessions.starts_at)}</dt><dd>${ATT[x.status]}</dd>`)}</dl></details>` : ''}</div></div>`; }) : html`<p class="empty">You are not in a class yet.</p>`;
}

/* ---------- one class, in tabs ---------- */
const workForm = (a = {}) => html`<label>Title <input name="title" value="${a.title}" required minlength="2" maxlength="140"></label><label>What should they do? <textarea name="instructions" rows="6" required maxlength="8000">${a.instructions}</textarea></label>
  <div class="three"><label>Due date <input type="date" name="day" value="${a.due_at && isoDay(a.due_at)}" required></label><label>Time <input type="time" name="time" value="${a.due_at ? clock(a.due_at) : '18:00'}" required></label><label>Marked out of <input type="number" name="max_score" min="1" max="1000" step="any" value="${n2(a.max_score || 100)}" required></label></div>
  <label class="tick"><input type="checkbox" name="published"${attr(a.published ?? true, 'checked')}> Students can see it</label>`;
const workValues = f => ({ title: f.title.trim(), instructions: f.instructions.trim(), due_at: lagos(f.day, f.time), max_score: +f.max_score, published: !!f.published });

const tabs = {
  async attendance(c, me) {
    const [students, sessions, all] = await Promise.all([getStudents(c.id), db.from('class_sessions').select('*').eq('class_id', c.id).eq('cancelled', false).lte('starts_at', new Date(Date.now() + 18e5).toISOString()).order('starts_at', { ascending: false }).limit(200).then(ask),
      every(() => db.from('attendance').select('session_id,student_id,status,class_sessions!inner(class_id)').eq('class_sessions.class_id', c.id).eq('class_sessions.cancelled', false).order('session_id').order('student_id'))]);
    const urls = await photoUrls(students), done = new Set(all.map(a => a.session_id));
    if (!students.length) return [html`<p class="empty">No students in this class yet.</p>`];
    if (!sessions.length) return [html`<p class="empty">You can mark the register from 30 minutes before the first session starts.</p>`];
    const pick = sessions.find(s => s.id === tabs.session) || sessions[0];
    const was = Object.fromEntries(all.filter(a => a.session_id === pick.id).map(a => [a.student_id, a.status]));
    return [html`<div class="two"><form id="register"><label>Session <select name="session">${opts(sessions.map(s => [s.id, `${stamp(s.starts_at)}${done.has(s.id) ? ' (done)' : ''}`]), pick.id)}</select></label>
      <div><button type="button" class="btn line" id="allhere">Mark everyone present</button></div>
      ${students.map(s => html`<fieldset class="reg"><legend>${face(s, urls)}<span>${s.full_name}</span></legend>${Object.entries(ATT).map(([v, t]) => html`<label><input type="radio" name="a_${s.id}" value="${v}"${attr(was[s.id] === v, 'checked')}><span>${t}</span></label>`)}</fieldset>`)}
      ${msg}<div class="stick"><button class="btn">Save register</button></div></form>
      <div><h2>Attendance so far</h2><dl class="people">${students.map(s => html`<dt>${s.full_name}</dt><dd>${pct(attendancePct(all.filter(a => a.student_id === s.id)))}</dd>`)}</dl><p class="meta" style="margin-top:12px">Late counts as attended. Excused sessions are not counted.</p></div></div>`, () => {
      const form = $('#register');
      form.session.onchange = () => { if (![...form.querySelectorAll('[type=radio]')].some(changed) || confirm('This register is not saved. Leave it?')) { tabs.session = form.session.value; redraw(me).catch(x => alert(x.message)); } else form.session.value = pick.id; };
      $('#allhere').onclick = () => form.querySelectorAll('[value=present]').forEach(r => { r.checked = true; });
      onSubmit(form, async f => {
        const rows = students.filter(s => f['a_' + s.id]).map(s => ({ session_id: pick.id, student_id: s.id, status: f['a_' + s.id] }));
        if (!rows.length) throw new Error('Mark at least one student first.');
        ask(await db.from('attendance').upsert(rows, { onConflict: 'session_id,student_id' }));
        const left = students.length - rows.length;
        await redraw(me, left ? `Saved. ${left} not marked yet` : 'Register saved');
      });
    }];
  },
  async materials(c, me, run) {
    const list = ask(await db.from('materials').select('*').eq('class_id', c.id).order('created_at', { ascending: false }));
    const items = list.length ? html`<div class="news">${list.map(m => html`<article><h3>${m.title}</h3><p class="meta">Added ${date(isoDay(m.created_at))}</p><p>${fileButton('materials', m)}${webLink(m.link)}</p>${run ? html`<button type="button" class="out" data-rm="${m.id}">Remove</button>` : ''}</article>`)}</div>` : html`<p class="empty">No materials yet.</p>`;
    return [run ? html`<div class="two"><div>${items}</div><div><h2>Add material</h2><form id="mat"><label>Title <input name="title" required minlength="2" maxlength="140"></label><label>File <small>Up to 20 MB: notes, slides, pictures.</small><input type="file" name="file"></label><label>Or a link <small>For videos, use a YouTube or Google Drive link that starts with https://.</small><input type="url" name="link" pattern="https://.*"></label>${msg}<div><button class="btn">Add material</button></div></form></div></div>` : items, () => {
      if (!run) return;
      onSubmit($('#mat'), async f => {
        const hasFile = f.file.size > 0, link = f.link.trim();
        if (hasFile === !!link) throw new Error('Add either a file or a link.');
        const up = hasFile ? await sendFile('materials', c.id, f.file) : { link };
        const tidy = () => hasFile && db.storage.from('materials').remove([up.file_path]);
        try { if (!await addOnce($('#mat'), 'materials', { class_id: c.id, title: f.title.trim(), ...up })) await tidy(); } catch (x) { await tidy(); throw x; }
        await redraw(me, 'Material added');
      });
      document.querySelectorAll('[data-rm]').forEach(b => { b.onclick = async () => {
        const m = list.find(x => x.id === b.dataset.rm); if (!confirm(`Remove "${m.title}"? Students will no longer be able to open it.`)) return;
        try { ask(await db.from('materials').delete().eq('id', m.id)); if (m.file_path) await db.storage.from('materials').remove([m.file_path]); await redraw(me, 'Removed'); } catch (x) { alert(x.message); }
      }; });
    }];
  },
  async assignments(c, me, run) {
    if (!run) return [workCards(ask(await db.from('assignments').select(WORK).eq('class_id', c.id).order('due_at', { ascending: false })))];
    const [rows, here] = await Promise.all([db.from('assignments').select('*,submissions(student_id,submission_marks(returned_at))').eq('class_id', c.id).order('due_at', { ascending: false }).then(ask), getStudents(c.id)]);
    const list = rows.map(a => ({ ...a, submissions: a.submissions.filter(s => here.some(p => p.id === s.student_id)) }));
    return [html`<div class="two"><div>${list.length ? html`<div class="cards" style="margin-top:0">${list.map(a => { const left = a.submissions.filter(s => !s.submission_marks?.returned_at).length; return html`<a href="${P}assignment.html?id=${a.id}"><h3>${a.title}</h3><p class="meta">Due ${stamp(a.due_at)}</p><p>${a.submissions.length} handed in</p>${a.published ? '' : html`<span class="tag">Hidden from students</span>`} ${left ? html`<span class="tag k-holiday">${left} to mark</span>` : ''}</a>`; })}</div>` : html`<p class="empty">No assignments yet.</p>`}</div>
      <div><h2>Set an assignment</h2><form id="set">${workForm()}${msg}<div><button class="btn">Create assignment</button></div></form></div></div>`, () => onSubmit($('#set'), async (f, form) => {
      const v = workValues(f); if (new Date(v.due_at) < Date.now()) throw new Error('The due date is in the past.');
      await addOnce(form, 'assignments', { class_id: c.id, ...v }); await redraw(me, 'Assignment created');
    })];
  },
  async results(c, me, run) {
    if (!run) return [html`${await myResults(me, c.id)}`];
    const [students, list, att] = await Promise.all([getStudents(c.id), db.from('assessments').select('*,scores(student_id,score,comment)').eq('class_id', c.id).order('created_at', { ascending: false }).then(ask),
      every(() => db.from('attendance').select('student_id,status,class_sessions!inner(class_id)').eq('class_sessions.class_id', c.id).eq('class_sessions.cancelled', false).order('session_id').order('student_id'))]);
    const sheet = a => { const by_ = Object.fromEntries(a.scores.map(s => [s.student_id, s])), live = !!a.published_at;
      return html`<details class="sheet"${attr(!live, 'open')}><summary>${a.title} <span class="tag ${live ? 'good' : ''}">${live ? 'Published ' + date(isoDay(a.published_at)) : 'Draft, hidden from students'}</span></summary><p class="meta">Out of ${n2(a.max_score)}. Counts ${n2(a.weight)}${+a.weight === 1 ? ' time' : ' times'}.</p>
      ${live ? students.map(s => { const x = by_[s.id]; return html`<details class="slot"><summary>${s.full_name}: ${x ? n2(x.score) : 'no score'}</summary><form data-change="${a.id}" data-student="${s.id}"><div class="pair"><label>Score <input type="number" name="score" min="0" max="${n2(a.max_score)}" step="any" value="${x && n2(x.score)}" required></label><label>Comment <input name="comment" value="${x?.comment}" maxlength="1000"></label></div><label>Why are you changing it? <small>Kept in the office activity log.</small><input name="reason" required minlength="3" maxlength="300"></label>${msg}<div><button class="btn">Change score</button></div></form></details>`; })
      : html`<form data-sheet="${a.id}"><table><thead><tr><th>Student</th><th>Score</th><th>Comment</th></tr></thead><tbody>${students.map(s => html`<tr><th scope="row">${s.full_name}</th><td><input type="number" name="s_${s.id}" min="0" max="${n2(a.max_score)}" step="any" value="${by_[s.id] && n2(by_[s.id].score)}" aria-label="Score for ${s.full_name}"></td><td><input name="c_${s.id}" value="${by_[s.id]?.comment}" maxlength="1000" aria-label="Comment for ${s.full_name}" placeholder="Comment (optional)"></td></tr>`)}</tbody></table>${msg}<div class="acts"><button class="btn">Save draft</button><button type="button" class="btn line" data-publish="${a.id}">Save and publish</button>${a.scores.length ? '' : del('assessments', { id: a.id }, 'Delete it', `Delete "${a.title}"?`)}</div></form>`}</details>`; };
    const pub = list.filter(a => a.published_at);
    return [html`<div class="two wide"><div><h2>Results</h2>${list.length ? list.map(sheet) : html`<p class="empty">No results yet. Add a test, project or exam to start.</p>`}</div>
      <div><h2>Add a test or project</h2><form data-t="assessments"><input type="hidden" name="class_id" value="${c.id}"><label>Name <input name="title" required minlength="2" maxlength="140" placeholder="First test"></label><div class="pair"><label>Marked out of <input type="number" name="max_score" min="1" max="1000" step="any" value="100" required></label><label>Counts how many times? <input type="number" name="weight" min="0.25" max="100" step="any" value="1" required></label></div><p class="meta">Use 2 if an exam should count twice as much as a test.</p>${msg}<div><button class="btn">Add</button></div></form>
      <h2 class="gap">Class so far</h2><p class="meta">Published results only.</p><table><thead><tr><th>Student</th><th>Overall</th><th>Attendance</th></tr></thead><tbody>${students.map(s => html`<tr><th scope="row">${s.full_name}</th><td data-l="Overall">${pct(average(pub.flatMap(a => a.scores.filter(x => x.student_id === s.id).map(x => ({ ...a, score: x.score })))))}</td><td data-l="Attendance">${pct(attendancePct(att.filter(x => x.student_id === s.id)))}</td></tr>`)}</tbody></table></div></div>`, () => {
      const save = async (form, f) => {
        const id = form.dataset.sheet, rows = [], gone = [];
        for (const s of students) { const v = f['s_' + s.id].trim(), note = f['c_' + s.id].trim(); if (v !== '') rows.push({ assessment_id: id, student_id: s.id, score: +v, comment: note || null }); else { if (note) throw new Error(`Enter a score for ${s.full_name}, or clear the comment.`); if (list.find(a => a.id === id).scores.some(x => x.student_id === s.id)) gone.push(s.id); } }
        if (rows.length) ask(await db.from('scores').upsert(rows, { onConflict: 'assessment_id,student_id' }));
        if (gone.length) ask(await db.from('scores').delete().eq('assessment_id', id).in('student_id', gone));
        return rows.length;
      };
      document.querySelectorAll('[data-sheet]').forEach(form => {
        onSubmit(form, async f => { await save(form, f); await redraw(me, 'Draft saved'); });
        $('[data-publish]', form).onclick = async e => {
          if (!form.reportValidity()) return;
          const f = Object.fromEntries(new FormData(form)), empty = students.filter(s => f['s_' + s.id].trim() === '').length, m = $('.msg', form);
          if (!confirm(`${empty ? `${empty} ${empty === 1 ? 'student has' : 'students have'} no score. ` : ''}Publish these results? Each student will see their own score. After this, changing a score needs a reason.`)) return;
          e.target.disabled = true; m.textContent = '';
          try { await save(form, f); ask(await db.from('assessments').update({ published_at: new Date().toISOString() }).eq('id', form.dataset.sheet).select('id').single()); await redraw(me, 'Results published'); }
          catch (x) { m.textContent = x.message; e.target.disabled = false; }
        };
      });
      document.querySelectorAll('[data-change]').forEach(form => onSubmit(form, async f => {
        ask(await db.from('scores').upsert({ assessment_id: form.dataset.change, student_id: form.dataset.student, score: +f.score, comment: f.comment.trim() || null, change_reason: f.reason.trim() }, { onConflict: 'assessment_id,student_id' }));
        await redraw(me, 'Score changed');
      }));
    }];
  },
};

Object.assign(pages, {
  async class(me) {
    const c = await getClass();
    if (!c) return shell(me, 'Not found', '', html`<section class="wrap"><p>You are not in this class, or it does not exist. <a href="${homeFor(me.roles)}">Back to home</a></p></section>`);
    const run = me.roles.includes('admin') || c.class_teachers.some(t => t.teacher_id === me.id);
    const names = [['overview', 'Overview'], ...(run ? [['attendance', 'Attendance']] : []), ['materials', 'Materials'], ['assignments', 'Assignments'], ['results', 'Results'], ...(run ? [['notes', 'Notes']] : [])];
    const at = names.some(n => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
    const [body, wire] = at === 'overview' ? await overview(c, me, run) : await tabs[at](c, me, run);
    shell(me, c.courses.title, c.name, html`<section class="wrap"><div class="tabs">${names.map(([k, t]) => html`<a href="#${k}"${attr(k === at, 'aria-current="page"')}>${t}</a>`)}</div>${body}</section>`);
    const bar = $('.tabs'), on = $('[aria-current]', bar); document.fonts.ready.then(() => { bar.scrollLeft = on.offsetLeft - bar.offsetLeft - 40; });
    bindSaves(me, { class_sessions: sessionShape, announcements: (v, id) => id ? v : { ...v, audience: 'class', class_id: c.id } });
    wire?.();
    $('.tabs').onclick = e => { if (e.target.closest('a:not([aria-current])') && !mayLeave()) e.preventDefault(); };
    window.onhashchange = () => { tabs.session = null; pages.class(me).catch(x => alert(x.message)); };
  },
  async work(me) {
    const list = ask(await db.from('assignments').select(WORK).order('due_at', { ascending: false })), todo = await toDo(list), rest = list.filter(mine);
    shell(me, 'Assignments', '', html`<section class="wrap two"><div><h2>To hand in</h2>${todo.length ? workCards(todo, true) : html`<p class="empty">Nothing to hand in.</p>`}</div><div><h2>Handed in</h2>${rest.length ? workCards(rest, true) : html`<p class="empty">Nothing yet.</p>`}</div></section>`);
  },
  async myresults(me) { shell(me, 'Results', 'Your published results and attendance.', html`<section class="wrap">${await myResults(me)}</section>`); },
  async marking(me) {
    const list = await waiting();
    shell(me, 'Marking', 'Oldest first.', html`<section class="wrap">${list.length ? html`<table><thead><tr><th>Student</th><th>Assignment</th><th>Handed in</th><th></th></tr></thead><tbody>${list.map(s => html`<tr><th scope="row"><a href="assignment.html?id=${s.assignments.id}#s-${s.id}">${s.students.profiles.full_name}</a></th><td>${s.assignments.title}<br><span class="meta">${courseOf(s.assignments.classes)}</span></td><td>${stamp(s.submitted_at)}</td><td>${s.submitted_at > s.assignments.due_at ? html`<span class="tag bad">Late</span> ` : ''}${s.submission_marks ? html`<span class="tag">Marked, not returned</span>` : ''}</td></tr>`)}</tbody></table>` : html`<p class="empty">Nothing to mark. Well done.</p>`}</section>`);
  },
  async assignment(me) {
    const id = new URLSearchParams(location.search).get('id') || '';
    const a = /^[0-9a-f-]{36}$/.test(id) ? ask(await db.from('assignments').select('*,classes(id,name,status,courses(title))').eq('id', id).maybeSingle()) : null;
    if (!a) return shell(me, 'Not found', '', html`<section class="wrap"><p>That assignment does not exist, or it is not for your class. <a href="${homeFor(me.roles)}">Back to home</a></p></section>`);
    const subs = ask(await db.from('submissions').select('*,submission_marks(*)').eq('assignment_id', id));
    const intro = `${courseOf(a.classes)}. Due ${stamp(a.due_at)}.`;
    const handed = s => html`${s.note ? html`<p class="body">${s.note}</p>` : ''}<p>${fileButton('submissions', s)}</p><p>${webLink(s.link)}</p>`;
    if (me.roles.includes('student')) {
      const s = subs[0], m = s?.submission_marks, open = !!ask(await db.from('enrolments').select('id').eq('class_id', a.class_id).eq('student_id', me.id).eq('status', 'active').maybeSingle());
      shell(me, a.title, intro, html`<section class="wrap two"><div><h2>What to do</h2><p class="body" style="margin-top:12px">${a.instructions}</p></div><div>
        ${m ? html`<div class="slip" style="margin-top:0"><p style="margin:0">Your mark</p><h2 class="big">${n2(m.score)} of ${n2(a.max_score)}</h2>${m.feedback ? html`<p class="body">${m.feedback}</p>` : ''}</div>` : ''}
        ${s ? html`<h2 class="${m ? 'gap' : ''}">What you handed in</h2><p class="meta">${stamp(s.submitted_at)}${s.submitted_at > a.due_at ? ', after the due date' : ''}</p>${handed(s)}` : ''}
        ${m ? '' : !open ? html`<p class="empty">You are no longer in this class, so you cannot hand in work for it.</p>` : html`${s ? html`<details class="add"><summary>Hand in a new version</summary>` : html`<h2>Hand in your work</h2>${new Date(a.due_at) < Date.now() ? html`<p class="msg" style="margin-top:14px">The due date has passed. You can still hand in, and it will show as late.</p>` : ''}`}<form id="hand"><label>Your answer or a note <textarea name="note" rows="5" maxlength="8000">${s?.note}</textarea></label><label>File <small>Up to 20 MB.${s?.file_path ? ' Leave empty to keep the file you sent.' : ''}</small><input type="file" name="file"></label><label>Link <small>For large files or videos. Make sure your teacher can open it.</small><input type="url" name="link" value="${s?.link}" pattern="https://.*"></label>${msg}<div><button class="btn">${s ? 'Send new version' : 'Hand in'}</button></div></form>${s ? html`</details>` : ''}`}</div></section>`);
      if ($('#hand')) onSubmit($('#hand'), async f => {
        const v = { note: f.note.trim() || null, link: f.link.trim() || null }, hasFile = f.file.size > 0;
        if (!v.note && !v.link && !hasFile && !s?.file_path) throw new Error('Write something, or add a file or a link.');
        const no = s ? 'Your teacher has already started marking this, so it cannot be changed.' : 'You can no longer hand in work for this class. Ask your teacher or the office.';
        if (hasFile) Object.assign(v, await sendFile('submissions', `${id}/${me.id}`, f.file).catch(x => { throw x.refused ? new Error(no) : x; }));
        const r = s ? await db.from('submissions').update(v).eq('id', s.id).select('id').single() : await db.from('submissions').insert({ assignment_id: id, ...v });
        const spare = r.error ? hasFile && v.file_path : hasFile && s?.file_path; // tidy the file nobody needs
        if (spare) await db.storage.from('submissions').remove([spare]);
        if (r.error?.code === '42501' || r.error?.code === 'PGRST116') throw new Error(no);
        ask(r); await redraw(me, 'Handed in');
      });
      return;
    }
    const students = await getStudents(a.classes.id), get = sid => subs.find(s => s.student_id === sid), missing = students.filter(s => !get(s.id));
    const tag = m => m?.returned_at ? html`<span class="tag good">${n2(m.score)} of ${n2(a.max_score)}</span>` : m ? html`<span class="tag">Marked, not returned</span>` : html`<span class="tag k-holiday">To mark</span>`;
    shell(me, a.title, intro, html`<section class="wrap two wide"><div><h2>Handed in (${students.length - missing.length})</h2>${students.length > missing.length ? students.filter(s => get(s.id)).map(p => { const s = get(p.id), m = s.submission_marks; return html`<details class="sheet" id="s-${s.id}"${attr(location.hash === '#s-' + s.id, 'open')}><summary>${p.full_name} <span data-tag>${tag(m)}</span>${s.submitted_at > a.due_at ? html` <span class="tag bad">Late</span>` : ''}</summary><p class="meta">${stamp(s.submitted_at)}</p>${handed(s)}
        <form data-mark="${s.id}"><label>Mark out of ${n2(a.max_score)} <input type="number" name="score" min="0" max="${n2(a.max_score)}" step="any" value="${m && n2(m.score)}" required></label><label>Feedback <textarea name="feedback" rows="4" maxlength="4000">${m?.feedback}</textarea></label>${m?.returned_at ? '' : html`<label class="tick"><input type="checkbox" name="back" checked> Return it now, so the student can see the mark</label>`}${msg}<div class="acts"><button class="btn">Save mark</button>${m ? del('submission_marks', { submission_id: s.id }, 'Let them hand in again', 'Remove this mark so the student can hand in a new version?') : ''}</div></form></details>`; }) : html`<p class="empty">Nobody has handed in yet.</p>`}
      ${missing.length ? html`<h2 class="gap">Not handed in (${missing.length})</h2><dl class="people">${missing.map(s => html`<dt>${s.full_name}</dt><dd>${s.no}</dd>`)}</dl>` : ''}</div>
      <div><h2>The assignment</h2><p class="body" style="margin-top:12px">${a.instructions}</p>${a.published ? '' : html`<p><span class="tag">Hidden from students</span></p>`}<details class="add"><summary>Change the assignment</summary><form id="edit">${workForm(a)}${msg}<div class="acts"><button class="btn">Save assignment</button>${subs.length ? '' : html`<button type="button" class="out" id="bin">Delete it</button>`}</div></form></details><p><a href="class.html?id=${a.classes.id}#assignments">All assignments for this class</a></p></div></section>`);
    bindSaves(me);
    onSubmit($('#edit'), async f => { ask(await db.from('assignments').update(workValues(f)).eq('id', id).select('id').single()); await redraw(me, 'Saved'); });
    if ($('#bin')) $('#bin').onclick = async () => { if (!confirm(`Delete "${a.title}"?`)) return; try { ask(await db.from('assignments').delete().eq('id', id)); location.href = `class.html?id=${a.classes.id}#assignments`; } catch (x) { alert(x.message); } };
    // Saving one mark leaves the other open forms alone.
    document.querySelectorAll('[data-mark]').forEach(form => onSubmit(form, async f => {
      const s = subs.find(x => x.id === form.dataset.mark), old = s.submission_marks, returned_at = old?.returned_at || (f.back ? new Date().toISOString() : null);
      if (!old) { const n = ask(await db.from('submissions').select('submitted_at').eq('id', s.id).maybeSingle()); if (n?.submitted_at !== s.submitted_at) throw new Error('The student has sent a new version. Reload this page to see it before you mark.'); }
      const row = { submission_id: s.id, score: +f.score, feedback: f.feedback.trim() || null, returned_at };
      ask(await db.from('submission_marks').upsert(row, { onConflict: 'submission_id' })); s.submission_marks = row;
      put($('[data-tag]', form.closest('details')), tag(row));
      return returned_at ? 'Saved. The student can see it.' : 'Saved. The student cannot see it yet.';
    }));
    $('details.sheet[open]')?.scrollIntoView();
  },
});

async function overview(c, me, run) {
  const [sessions, posts, students, files] = await Promise.all([upcoming(60, c.id), news(50, c.id), run ? getStudents(c.id) : [], null]);
  const urls = await photoUrls(students);
  return [html`<div class="two"><div><h2>Timetable</h2>${c.status === 'cancelled' ? html`<p class="empty">This class was cancelled.</p>` : sessionList(sessions, run && (me.roles.includes('admin') ? 'admin' : 'teacher'))}</div><div>
    <h2>About this class</h2>${c.courses.description ? html`<p class="body" style="margin-top:12px">${c.courses.description}</p>` : ''}<dl>${row(c.class_teachers.length > 1 ? 'Teachers' : 'Teacher', teachersOf(c))}${row('Dates', span(c.starts_on, c.ends_on))}${row('Room', c.room)}${row('Length', c.courses.duration)}${c.status !== 'open' ? row('Status', classTag(c)) : ''}</dl>
    ${run ? html`<h2 class="gap">Students (${students.length})</h2>${students.length ? html`<ul class="faces">${students.map(s => html`<li>${face(s, urls)}<span>${s.full_name}<small>${s.no}</small></span></li>`)}</ul>` : html`<p class="empty">No students yet.</p>`}` : ''}
    <h2 class="gap">Class announcements</h2>${run ? html`<details class="add"><summary>Write one</summary><form data-t="announcements"><label>Title <input name="title" required minlength="2" maxlength="140"></label><label>Message <textarea name="body" rows="5" required maxlength="4000"></textarea></label>${msg}<div><button class="btn">Send to this class</button></div></form></details>` : ''}${newsList(posts, me, a => run && (a.author_id === me.id || me.roles.includes('admin')))}</div></div>`];
}

/* ---------- profile photo ---------- */
async function squarePhoto(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be opened. Try a JPG or PNG photo.'); });
  const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 480;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 4, s, s, 0, 0, 480, 480);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .86));
}
const accountPage = pages.account, personPage = pages.person;
pages.account = async me => {
  await accountPage(me);
  const p = ask(await db.from('profiles').select('full_name,photo_path').eq('id', me.id).single()), box = document.createElement('div');
  put(box, html`<div class="photo">${face(p, await photoUrls([p]))}<form><label>Your photo <small>Only the office and your own teachers or students can see it.</small><input type="file" name="file" accept="image/*" required></label>${msg}<div class="acts"><button class="btn line">Save photo</button>${p.photo_path ? html`<button type="button" class="out" id="nophoto">Remove photo</button>` : ''}</div></form></div>`);
  $('main section>div').prepend(box);
  const set = async path => { ask(await db.from('profiles').update({ photo_path: path }).eq('id', me.id).select('id').single()); if (p.photo_path) await db.storage.from('photos').remove([p.photo_path]); await redraw(me, 'Saved'); };
  onSubmit($('form', box), async f => {
    const path = `${me.id}/${crypto.randomUUID()}.jpg`, { error } = await db.storage.from('photos').upload(path, await squarePhoto(f.file), { contentType: 'image/jpeg' });
    if (error) throw new Error('The photo did not upload. Check your internet and try again.');
    await set(path);
  });
  if ($('#nophoto')) $('#nophoto').onclick = () => set(null).catch(x => alert(x.message));
};
pages.person = async me => {
  await personPage(me);
  const id = new URLSearchParams(location.search).get('id'), p = /^[0-9a-f-]{36}$/.test(id) && ask(await db.from('profiles').select('full_name,photo_path').eq('id', id).maybeSingle());
  if (p?.photo_path) { const s = document.createElement('div'); s.className = 'photo'; put(s, face(p, await photoUrls([p]))); $('.band .wrap').prepend(s); }
};
