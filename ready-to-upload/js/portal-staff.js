// Staff portal, and the parts that join the portals together: help desk, tasks, working hours, leave,
// payment notices, certificates, progress notes and reports. Uses helpers from the other portal files.
const isOff = r => ['PGRST205', 'PGRST202'].includes(r.error?.code); // stage9_staff.sql has not been run yet
const soft = async q => { const r = await q; return isOff(r) ? null : ask(r); };
const isAdmin = me => me.roles.includes('admin'), isDesk = me => isAdmin(me) || me.roles.includes('staff'), isWorker = me => me.roles.includes('teacher') || me.roles.includes('staff');
const howMany = async q => (await q).count || 0; // for the small reminders only
const countOf = t => db.from(t).select('id', { count: 'exact', head: true });
const byName = (a, b) => a.full_name.localeCompare(b.full_name);
const card = (href, text, n) => n ? html`<a class="owe" href="${P + href}"><span>${text}</span><b>${n}</b></a>` : '';
// Pages that need the new tables say so, instead of failing, until the office has switched them on.
const needs = (title, run) => async me => {
  if (await soft(db.from('tasks').select('id').limit(1))) return run(me);
  shell(me, title, '', html`<section class="wrap"><p class="empty">This part is not switched on yet. Run stage9_staff.sql in Supabase first.</p></section>`);
};
// Buttons that change one thing, then redraw. do_ gets the button.
function onPress(me, sel, note, do_) {
  document.querySelectorAll(sel).forEach(b => { b.onclick = async () => {
    b.disabled = true;
    try { if (await do_(b) !== false) return await redraw(me, note); } catch (x) { alert(x.message); }
    b.disabled = false;
  }; });
}
const hashTabs = (names, at) => html`<div class="tabs">${names.map(([k, t]) => html`<a href="#${k}"${attr(k === at, 'aria-current="page"')}>${t}</a>`)}</div>`;
const lagosHour = () => +new Date().toLocaleString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false });

/* ---------- working hours ---------- */
const mins = h => h.left_at ? Math.round((new Date(h.left_at) - new Date(h.came_in)) / 6e4) : 0;
const hrs = m => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
const hoursToday = me => soft(db.from('work_hours').select('*').eq('profile_id', me.id).eq('day', today()).maybeSingle());
const clockCard = h => html`<div class="next"><p>Work today</p><h2>${!h ? 'You have not signed in for work' : h.left_at ? `${clock(h.came_in)} to ${clock(h.left_at)}` : `Here since ${clock(h.came_in)}`}</h2>
  <button type="button" class="btn" id="clock" data-leaving="${h && !h.left_at ? 1 : ''}">${!h ? 'I have arrived' : h.left_at ? 'I am back' : 'I am leaving'}</button></div>`;
const bindClock = me => onPress(me, '#clock', 'Saved', async b => { if (b.dataset.leaving && !confirm('Sign out of work for today?')) return false; ask(await db.rpc('sign_work', { p_leaving: !!b.dataset.leaving })); });

/* ---------- tasks ---------- */
const lateTask = t => t.status !== 'done' && t.due_on && t.due_on < today();
const sortTasks = l => l.sort((a, b) => (a.due_on || '9999').localeCompare(b.due_on || '9999') || a.created_at.localeCompare(b.created_at));
const taskRows = (list, me, names) => list.length ? html`<div class="ledger">${list.map(t => html`<div><p><span>${t.title}</span>${lateTask(t) ? html`<span class="tag bad">Late</span>` : t.status === 'doing' ? html`<span class="tag k-term">Started</span>` : t.status === 'done' ? html`<span class="tag good">Done</span>` : ''}</p>
  <p class="meta">${[names && names[t.assigned_to], t.status === 'done' ? `Done ${date(isoDay(t.done_at))}` : t.due_on && `By ${date(t.due_on)}`, t.created_by !== me.id && `From ${t.created_by_name}`].filter(Boolean).join('. ')}</p>${t.details ? html`<p class="meta body">${t.details}</p>` : ''}
  <div class="acts mini">${t.assigned_to === me.id ? { todo: [['doing', 'Start'], ['done', 'Done']], doing: [['done', 'Done']], done: [['todo', 'Not done yet']] }[t.status].map(([s, x]) => html`<button type="button" class="out" data-task="${t.id}" data-to="${s}">${x}</button>`) : ''}${isAdmin(me) || t.created_by === me.id ? del('tasks', { id: t.id }, 'Remove', `Remove "${t.title}"?`) : ''}</div></div>`)}</div>` : html`<p class="empty">No tasks.</p>`;
const bindTasks = me => onPress(me, '[data-task]', 'Saved', async b => { ask(await db.from('tasks').update({ status: b.dataset.to }).eq('id', b.dataset.task).select('id').single()); });
const taskForm = people => html`<form data-t="tasks">${Array.isArray(people) ? html`<label>Who is it for? <select name="assigned_to" required><option value="">Choose a person</option>${opts(people.map(p => [p.id, p.full_name]))}</select></label>` : html`<input type="hidden" name="assigned_to" value="${people}">`}
  <label>What needs doing? <input name="title" required minlength="2" maxlength="140"></label><label>Details <small>Optional</small><textarea name="details" rows="3" maxlength="2000"></textarea></label><label>Finish by <small>Optional</small><input type="date" name="due_on"></label>${msg}<div><button class="btn">Add task</button></div></form>`;

/* ---------- leave ---------- */
const LEAVE = { annual: 'Holiday', sick: 'Sick', family: 'Family', other: 'Other' }, LEAVE_AT = { pending: 'Waiting', approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled' };
const leaveTag = l => html`<span class="tag ${l.status === 'approved' ? 'good' : l.status === 'declined' ? 'bad' : l.status === 'pending' ? 'k-holiday' : ''}">${LEAVE_AT[l.status]}</span>`;
const leaveRow = (l, names, extra = '') => html`<div><p><span>${names ? `${names[l.profile_id]}: ` : ''}${LEAVE[l.kind]}, ${span(l.starts_on, l.ends_on)}</span>${leaveTag(l)}</p>${l.reason ? html`<p class="meta body">${l.reason}</p>` : ''}${l.decided_by_name ? html`<p class="meta">${LEAVE_AT[l.status]} by ${l.decided_by_name}${l.note ? `: ${l.note}` : ''}</p>` : ''}${extra}</div>`;

/* ---------- help desk ---------- */
const TOPIC = { fees: 'Fees and payments', classes: 'Classes and timetable', account: 'My account', documents: 'Letters and certificates', other: 'Something else' };
const HELP = { open: 'Waiting for the office', answered: 'Answered', closed: 'Closed' };
const helpTag = (q, desk) => html`<span class="tag ${q.status === 'open' ? 'k-holiday' : q.status === 'answered' ? 'good' : ''}">${desk && q.status === 'open' ? 'Needs a reply' : HELP[q.status]}</span>${desk && q.for_admin && q.status !== 'closed' ? html` <span class="tag bad">For an admin</span>` : ''}`;
const helpCards = (list, desk) => html`<div class="cards">${list.map(q => html`<a href="${P}request.html?id=${q.id}"><h3>${q.subject}</h3><p class="meta">${desk ? `${q.person_name}. ` : ''}${TOPIC[q.topic]}, ${when(q.updated_at)}</p>${helpTag(q, desk)}</a>`)}</div>`;

/* ---------- spreadsheets ---------- */
function download(name, head, rows) {
  // A cell that starts like a formula gets a quote mark, so a spreadsheet never runs what somebody typed. Phone numbers are left alone.
  const cell = v => { let s = String(v ?? ''); if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s()-]*$)/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `sb-creative-hub-${name}-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
const dayPair = (q, label = 'Show') => html`<form id="when"><div class="pair"><label>From <input type="date" name="from" value="${q.from}" max="${today()}" required></label><label>To <input type="date" name="to" value="${q.to}" max="${today()}" required></label></div>${msg}<div><button class="btn line">${label}</button></div></form>`;
const bindDays = (me, q) => onSubmit($('#when'), async f => { if (f.to < f.from) throw new Error('The last date must be after the first date.'); Object.assign(q, { from: f.from, to: f.to }); await redraw(me); });
const monthSoFar = () => ({ from: today().slice(0, 8) + '01', to: today() });
const workers = async () => { const seen = new Map(); for (const r of await every(() => db.from('user_roles').select('role,profiles!inner(id,full_name,status)').in('role', ['teacher', 'staff']).order('profile_id').order('role'))) seen.set(r.profiles.id, { ...r.profiles, role: r.role }); return [...seen.values()].sort(byName); };

/* ---------- the office side of "My staff" ---------- */
const team = {
  async today(me, people) {
    const [hours, leave] = await Promise.all([db.from('work_hours').select('*').eq('day', today()).then(ask), db.from('leave_requests').select('profile_id').eq('status', 'approved').lte('starts_on', today()).gte('ends_on', today()).then(ask)]);
    const state = p => { const h = hours.find(x => x.profile_id === p.id); return h ? h.left_at ? html`<span class="tag">${clock(h.came_in)} to ${clock(h.left_at)}</span>` : html`<span class="tag good">Here since ${clock(h.came_in)}</span>` : leave.some(l => l.profile_id === p.id) ? html`<span class="tag k-term">On leave</span>` : html`<span class="tag">Not signed in</span>`; };
    return [html`<h2>${dayName(Date.now())}</h2>${people.length ? html`<table style="margin-top:20px"><thead><tr><th>Name</th><th>Role</th><th>Today</th></tr></thead><tbody>${people.map(p => html`<tr><th scope="row"><a href="person.html?id=${p.id}">${p.full_name}</a></th><td>${ROLE[p.role]}</td><td>${state(p)}</td></tr>`)}</tbody></table>` : html`<p class="empty">No staff or teachers yet. <a href="new.html">Register someone</a>.</p>`}`];
  },
  async tasks(me, people, names) {
    const list = sortTasks(await every(() => db.from('tasks').select('*').order('created_at', { ascending: false }).order('id'))), open = list.filter(t => t.status !== 'done'), done = list.filter(t => t.status === 'done').sort((a, b) => b.done_at.localeCompare(a.done_at)).slice(0, 50);
    return [html`<div class="two"><div><h2>Still to do (${open.length})</h2>${taskRows(open, me, names)}${done.length ? html`<details class="add"><summary>Finished lately (${done.length})</summary>${taskRows(done, me, names)}</details>` : ''}</div><div><h2>Give someone a task</h2>${taskForm(people)}</div></div>`, () => bindSaves(me)];
  },
  async leave(me, people, names) {
    const list = await every(() => db.from('leave_requests').select('*').order('starts_on', { ascending: false }).order('id')), wait = list.filter(l => l.status === 'pending').reverse(), rest = list.filter(l => l.status !== 'pending').slice(0, 100);
    return [html`<div class="two"><div><h2>To decide (${wait.length})</h2>${wait.length ? html`<div class="ledger">${wait.map(l => leaveRow(l, names, html`<form data-leave="${l.id}"><label>Note to them <small>Needed if you decline.</small><input name="note" maxlength="500"></label>${msg}<div class="acts"><button class="btn" value="approved">Approve</button><button class="btn line" value="declined">Decline</button></div></form>`))}</div>` : html`<p class="empty">Nothing to decide.</p>`}</div><div><h2>Decided</h2>${rest.length ? html`<div class="ledger">${rest.map(l => leaveRow(l, names))}</div>` : html`<p class="empty">Nothing yet.</p>`}</div></div>`, () => {
      document.querySelectorAll('[data-leave]').forEach(form => {
        form.addEventListener('submit', e => { form.dataset.to = e.submitter?.value || 'approved'; }, true);
        onSubmit(form, async f => {
          const note = f.note.trim(), status = form.dataset.to;
          if (status === 'declined' && note.length < 3) throw new Error('Tell them why it is declined.');
          if (!confirm(`${status === 'approved' ? 'Approve' : 'Decline'} this leave?`)) return;
          ask(await db.from('leave_requests').update({ status, note: note || null }).eq('id', form.dataset.leave).select('id').single()); await redraw(me, LEAVE_AT[status]);
        });
      });
    }];
  },
  async hours(me, people, names) {
    const q = team.q ||= monthSoFar(), rows = await every(() => db.from('work_hours').select('*').gte('day', q.from).lte('day', q.to).order('day', { ascending: false }).order('id')), who = Object.entries(by(rows, r => r.profile_id)).map(([id, l]) => ({ id, l, full_name: names[id] })).sort(byName);
    return [html`<div class="two wide"><div>${who.length ? who.map(w => html`<details class="sheet"><summary>${w.full_name} <span class="tag">${hrs(w.l.reduce((s, h) => s + mins(h), 0))} in ${w.l.length} ${w.l.length === 1 ? 'day' : 'days'}</span></summary>${w.l.map(h => html`<details class="slot"><summary>${date(h.day)}: ${clock(h.came_in)} to ${h.left_at ? clock(h.left_at) : 'no leaving time'}</summary><form data-hours="${h.id}" data-day="${h.day}"><div class="pair"><label>Arrived <input type="time" name="a" value="${clock(h.came_in)}" required></label><label>Left <input type="time" name="b" value="${h.left_at && clock(h.left_at)}"></label></div>${msg}<div><button class="btn">Correct it</button></div></form></details>`)}</details>`) : html`<p class="empty">No hours between these dates.</p>`}</div>
      <div><h2>Dates</h2>${dayPair(q)}<p class="meta gap-s">People press a button when they arrive and leave. It does not prove where they were. A day without a leaving time counts as 0 hours until you add one.</p>${rows.length ? html`<div class="gap-s"><button type="button" class="btn" id="sheet">Download as a spreadsheet</button></div>` : ''}</div></div>`, () => {
      bindDays(me, q);
      document.querySelectorAll('[data-hours]').forEach(form => onSubmit(form, async f => {
        if (f.b && f.b <= f.a) throw new Error('The leaving time must be after the arriving time.');
        ask(await db.from('work_hours').update({ came_in: lagos(form.dataset.day, f.a), left_at: f.b ? lagos(form.dataset.day, f.b) : null }).eq('id', form.dataset.hours).select('id').single()); await redraw(me, 'Corrected');
      }));
      if ($('#sheet')) $('#sheet').onclick = () => download('hours', ['Name', 'Date', 'Arrived', 'Left', 'Hours'], who.flatMap(w => w.l.map(h => [w.full_name, h.day, clock(h.came_in), h.left_at ? clock(h.left_at) : '', (mins(h) / 60).toFixed(2)])));
    }];
  },
};

Object.assign(pages, {
  /* ---------- staff ---------- */
  staff: needs('Staff', async me => {
    const [h, tasks, sessions, posts, dates, help, asks] = await Promise.all([hoursToday(me), db.from('tasks').select('*').eq('assigned_to', me.id).neq('status', 'done').then(ask),
      db.from('class_sessions').select('*,classes!inner(name,status,courses(title),class_teachers(profiles(full_name)))').eq('classes.status', 'open').gte('starts_at', lagos(today(), '00:00')).lte('starts_at', lagos(today(), '23:59')).order('starts_at').then(ask),
      news(5), events(4), howMany(countOf('help_requests').eq('status', 'open')), howMany(countOf('bookings').eq('status', 'new'))]);
    shell(me, `Good ${lagosHour() < 12 ? 'morning' : lagosHour() < 17 ? 'afternoon' : 'evening'}, ${first(me.full_name)}`, '', html`<section class="wrap two"><div>${clockCard(h)}${card('requests.html', 'Help desk: needs a reply', help)}${card('staff/bookings.html', 'New booking requests', asks)}
      <h2>Classes today</h2>${sessions.length ? html`<div class="day">${sessions.map(s => html`<div class="slot${s.cancelled ? ' off' : ''}"><b>${clock(s.starts_at)} to ${clock(s.ends_at)}</b><span>${s.classes.courses.title}, ${s.classes.name}. ${s.cancelled ? 'Cancelled' : s.room || 'Room to be confirmed'}<br><span class="meta">${teachersOf(s.classes)}</span></span></div>`)}</div>` : html`<p class="empty">No classes today.</p>`}</div>
      <div><h2>My tasks</h2>${taskRows(sortTasks(tasks), me)}<h2 class="gap">Announcements</h2>${newsList(posts, me, () => false)}<h2 class="gap">Coming up</h2>${eventList(dates)}</div></section>`);
    bindClock(me); bindTasks(me); bindSaves(me);
  }),
  directory: needs('People', async me => {
    const all = (await every(() => db.rpc('front_desk_list').order('id').order('role'))).sort(byName); let role = 'student';
    shell(me, 'People', 'Phone numbers for calls about classes. Please do not pass them on.', html`<section class="wrap"><div class="tools"><div class="tabs" role="group" aria-label="Show"><button type="button" data-r="student">Students</button><button type="button" data-r="teacher">Teachers</button></div><label>Search <input type="search" placeholder="Name, student ID or phone"></label></div><div id="list"></div></section>`);
    const tel = p => p ? html`<a href="tel:${p.replace(/[^\d+]/g, '')}">${p}</a>` : 'None', AT = { graduated: 'Graduated', withdrawn: 'Withdrawn', suspended: 'Suspended', left: 'Left' };
    const draw = () => {
      const q = $('[type=search]').value.trim().toLowerCase(), kids = role === 'student';
      document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === role));
      const list = all.filter(p => p.role === role && [p.full_name, p.student_no, p.phone, p.guardian_name, p.guardian_phone].join(' ').toLowerCase().includes(q));
      put($('#list'), list.length ? html`<table><thead><tr><th>Name</th>${kids ? html`<th>Student ID</th>` : ''}<th>Phone</th>${kids ? html`<th>Parent or guardian</th>` : ''}</tr></thead><tbody>${list.map(p => html`<tr><th scope="row"><b>${p.full_name}</b>${AT[p.status] ? html` <span class="tag">${AT[p.status]}</span>` : ''}</th>${kids ? html`<td data-l="ID">${p.student_no}</td>` : ''}<td data-l="Phone">${tel(p.phone)}</td>${kids ? html`<td data-l="Guardian">${p.guardian_name ? html`${p.guardian_name}, ${p.guardian_relationship}<br>${tel(p.guardian_phone)}` : 'None'}</td>` : ''}</tr>`)}</tbody></table>` : html`<p class="empty">${q ? 'Nobody matches that search.' : 'Nobody here yet.'}</p>`);
    };
    $('[type=search]').oninput = draw; $('.tabs').onclick = e => { if (e.target.dataset.r) { role = e.target.dataset.r; draw(); } }; draw();
  }),
  /* ---------- staff and teachers ---------- */
  mywork: needs('My work', async me => {
    if (!isWorker(me)) return location.replace(homeFor(me.roles));
    const [h, tasks, leave, hours] = await Promise.all([hoursToday(me), db.from('tasks').select('*').eq('assigned_to', me.id).order('created_at', { ascending: false }).limit(200).then(ask), db.from('leave_requests').select('*').eq('profile_id', me.id).order('starts_on', { ascending: false }).limit(30).then(ask), db.from('work_hours').select('*').eq('profile_id', me.id).gte('day', monthSoFar().from).order('day', { ascending: false }).then(ask)]);
    const open = sortTasks(tasks.filter(t => t.status !== 'done')), done = tasks.filter(t => t.status === 'done').slice(0, 20);
    shell(me, 'My work', '', html`<section class="wrap two"><div>${clockCard(h)}<h2>My tasks</h2>${taskRows(open, me)}${done.length ? html`<details class="add"><summary>Done (${done.length})</summary>${taskRows(done, me)}</details>` : ''}<details class="add"><summary>Add a task for myself</summary>${taskForm(me.id)}</details></div>
      <div><h2>My leave</h2>${leave.length ? html`<div class="ledger">${leave.map(l => leaveRow(l, null, l.status === 'pending' || (l.status === 'approved' && l.starts_on > today()) ? html`<button type="button" class="out" data-cancel-leave="${l.id}">Cancel this request</button>` : ''))}</div>` : html`<p class="empty">You have not asked for leave.</p>`}
        <details class="add"><summary>Ask for leave</summary><form data-t="leave_requests"><label>What kind? <select name="kind">${opts(Object.entries(LEAVE))}</select></label><div class="pair"><label>First day <input type="date" name="starts_on" required></label><label>Last day <input type="date" name="ends_on" required></label></div><label>Reason <small>Optional. Only admins can read it.</small><textarea name="reason" rows="3" maxlength="1000"></textarea></label>${msg}<div><button class="btn">Send request</button></div></form></details>
        <h2 class="gap">My hours this month</h2>${hours.length ? html`<p class="meta">${hrs(hours.reduce((s, x) => s + mins(x), 0))} so far</p><dl>${hours.map(x => html`<dt>${date(x.day)}</dt><dd>${clock(x.came_in)} to ${x.left_at ? clock(x.left_at) : x.day === today() ? 'now' : html`no leaving time. Ask an admin to add it.`}</dd>`)}</dl>` : html`<p class="empty">No hours yet this month.</p>`}</div></section>`);
    bindClock(me); bindTasks(me);
    bindSaves(me, { leave_requests: v => { if (v.ends_on < v.starts_on) throw new Error('The last day must be after the first day.'); return v; } });
    onPress(me, '[data-cancel-leave]', 'Cancelled', async b => { if (!confirm('Cancel this leave request?')) return false; ask(await db.from('leave_requests').update({ status: 'cancelled' }).eq('id', b.dataset.cancelLeave).select('id').single()); });
  }),
  /* ---------- help desk, for everyone ---------- */
  requests: needs('Help desk', async me => {
    const list = ask(await db.from('help_requests').select('*').order('updated_at', { ascending: false }).limit(500));
    if (!isDesk(me)) {
      shell(me, 'Help desk', 'Ask the office a question. Everyone in the office can read it, so whoever is free can answer.', html`<section class="wrap two"><div><h2>Ask the office</h2><form id="ask"><label>What is it about? <select name="topic">${opts(Object.entries(TOPIC))}</select></label><label>In a few words <input name="subject" required minlength="2" maxlength="140"></label><label>Your question <textarea name="body" rows="6" required maxlength="4000"></textarea></label>${msg}<div><button class="btn">Send to the office</button></div></form><p class="meta gap-s">Urgent? Call <a href="tel:+2348145824216">0814 582 4216</a>.</p></div>
        <div><h2>My questions</h2>${list.length ? helpCards(list) : html`<p class="empty">You have not asked anything yet.</p>`}</div></section>`);
      return onSubmit($('#ask'), async (f, form) => { const id = form.dataset.key ||= crypto.randomUUID(); ask(await db.rpc('ask_office', { p_id: id, p_topic: f.topic, p_subject: f.subject, p_body: f.body })); location.href = `request.html?id=${id}`; });
    }
    const SHOW = { open: ['Needs a reply', q => q.status === 'open'], admin: ['For an admin', q => q.for_admin && q.status !== 'closed'], answered: ['Answered', q => q.status === 'answered'], closed: ['Closed', q => q.status === 'closed'] };
    let show = SHOW[location.hash.slice(1)] ? location.hash.slice(1) : 'open';
    shell(me, 'Help desk', 'Questions from students and teachers.', html`<section class="wrap"><div class="tabs" role="group" aria-label="Show">${Object.entries(SHOW).map(([k, [t, f]]) => html`<button type="button" data-k="${k}">${t} (${list.filter(f).length})</button>`)}</div><div id="list"></div></section>`);
    const draw = () => { document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === show)); const l = list.filter(SHOW[show][1]); if (show === 'open') l.reverse(); put($('#list'), l.length ? helpCards(l, true) : html`<p class="empty">Nothing here.</p>`); };
    $('.tabs').onclick = e => { if (e.target.dataset.k) { show = e.target.dataset.k; history.replaceState(null, '', '#' + show); draw(); } }; draw();
  }),
  request: needs('Help desk', async me => {
    const id = idIn(), q = id && ask(await db.from('help_requests').select('*').eq('id', id).maybeSingle()), desk = isDesk(me);
    if (!q) return shell(me, 'Not found', '', html`<section class="wrap"><p>That question does not exist, or it is not yours. <a href="requests.html">Back to the help desk</a></p></section>`);
    const list = await every(() => db.from('help_messages').select('*').eq('request_id', id).order('created_at').order('id'));
    shell(me, q.subject, `${desk ? `${q.person_name}. ` : ''}${TOPIC[q.topic]}`, html`<section class="wrap two wide"><div><p>${helpTag(q, desk)}</p><ol class="talk">${list.map(m => html`<li class="${m.from_office ? 'office' : ''}"><p class="meta"><b>${m.author_id === me.id ? 'You' : m.author_name}</b>${m.from_office ? ', the office' : ''}. ${when(m.created_at)}</p><p class="body">${m.body}</p></li>`)}</ol>
      ${q.status === 'closed' ? html`<p class="empty">This question is closed.${desk ? '' : html` <a href="requests.html">Ask a new one</a>.`}</p>` : html`<form id="reply"><label>${desk ? 'Reply' : 'Add to your question'} <textarea name="body" rows="5" required maxlength="4000"></textarea></label>${msg}<div><button class="btn">Send</button></div></form>`}</div>
      <div>${desk ? html`<h2>Manage</h2><div class="acts gap-s">${q.status === 'closed' ? html`<button type="button" class="btn line" data-set='{"status":"answered"}'>Open it again</button>` : html`<button type="button" class="btn line" data-set='{"status":"closed","for_admin":false}'>Close it</button><button type="button" class="btn line" data-set='{"for_admin":${!q.for_admin}}'>${q.for_admin ? 'Does not need an admin' : 'Pass to an admin'}</button>`}</div>${isAdmin(me) ? html`<p class="gap-s"><a href="admin/person.html?id=${q.profile_id}">Open ${q.person_name}'s record</a></p>` : ''}` : ''}<p class="gap-s"><a href="requests.html">Back to the help desk</a></p></div></section>`);
    if ($('#reply')) onSubmit($('#reply'), async (f, form) => { await addOnce(form, 'help_messages', { request_id: id, body: f.body.trim() }); await redraw(me, 'Sent'); });
    onPress(me, '[data-set]', 'Saved', async b => { ask(await db.from('help_requests').update(JSON.parse(b.dataset.set)).eq('id', id).select('id').single()); });
  }),
  /* ---------- certificates ---------- */
  certificate: needs('Certificate', async me => {
    const id = idIn(), c = id && ask(await db.from('certificates').select('*').eq('id', id).maybeSingle()), admin = isAdmin(me);
    if (!c) return shell(me, 'Not found', '', html`<section class="wrap"><p>That certificate does not exist, or it is not yours. <a href="${homeFor(me.roles)}">Back to home</a></p></section>`);
    shell(me, 'Certificate', c.course_title, html`<section class="wrap"><article class="slip cert${c.revoked_at ? ' void' : ''}"><img src="${ROOT}assets/logo-dark.png" width="1128" height="423" alt="SB Creative Hub Ltd.">${c.revoked_at ? html`<p class="stamp">Withdrawn on ${date(isoDay(c.revoked_at))}: ${c.revoke_reason}</p>` : ''}
      <p>This is to certify that</p><h2 class="big">${c.student_name}</h2><p>has completed the course</p><h3>${c.course_title}</h3><p>${date(c.issued_on)}</p><div class="sig"><span>Signature</span><span>SB Creative Hub Ltd. RC 9258838</span></div>
      <p class="meta">Certificate code <b>${c.code}</b>. Check it at ${ROOT.replace(/^https?:\/\//, '')}verify.html</p></article>
      <div class="acts gap-s">${c.revoked_at ? '' : html`<button type="button" class="btn" id="print">Print or save as PDF</button>`}<a class="btn line" href="${ROOT}verify.html?code=${c.code}">See what an employer sees</a></div>
      ${admin && !c.revoked_at ? html`<details class="add gap-s"><summary>Withdraw this certificate</summary><form id="revoke"><label>Why? <small>The student can see this. It cannot be undone, but you can give a new certificate.</small><input name="reason" required minlength="3" maxlength="300"></label>${msg}<div><button class="btn warn">Withdraw</button></div></form></details>` : ''}</section>`);
    document.title = `Certificate ${c.student_name}`;
    if ($('#print')) $('#print').onclick = () => print();
    if ($('#revoke')) onSubmit($('#revoke'), async f => { ask(await db.from('certificates').update({ revoke_reason: f.reason.trim() }).eq('id', id).select('id').single()); await redraw(me, 'Withdrawn'); });
  }),
  /* ---------- office ---------- */
  team: needs('Staff', async me => {
    const people = await workers(), names = Object.fromEntries(people.map(p => [p.id, p.full_name])), tabsHere = [['today', 'Today'], ['tasks', 'Tasks'], ['leave', 'Leave'], ['hours', 'Hours']];
    const at = tabsHere.some(t => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'today', [body, wire] = await team[at](me, people.filter(p => at === 'hours' || at === 'leave' || p.status === 'active'), names);
    shell(me, 'Staff', 'Staff and teachers: who is here, tasks, leave and hours.', html`<section class="wrap">${hashTabs(tabsHere, at)}${body}</section>`, html`<a class="btn" href="new.html#staff">Register someone</a>`);
    wire?.(); window.onhashchange = () => pages.team(me).catch(x => alert(x.message));
  }),
  async reports(me) {
    const q = pages.reports.q ||= monthSoFar(), from = lagos(q.from, '00:00'), to = lagos(q.to, '23:59');
    const [classes, att, students] = await Promise.all([every(() => db.from('classes').select(CLASS).order('starts_on', { ascending: false }).order('id')), every(() => db.from('attendance').select('session_id,student_id,status,class_sessions!inner(class_id,starts_at)').eq('class_sessions.cancelled', false).gte('class_sessions.starts_at', from).lte('class_sessions.starts_at', to).order('session_id').order('student_id')),
      every(() => db.from('students').select('profile_id,student_no,joined_on,status,profiles(full_name)').order('profile_id'))]);
    const by_ = by(att, a => a.class_sessions.class_id), who = Object.fromEntries(students.map(s => [s.profile_id, s])), open = classes.filter(c => c.status === 'open' || by_[c.id]);
    const missing = Object.entries(by(att, a => a.student_id)).map(([id, l]) => ({ id, p: attendancePct(l), n: l.length })).filter(x => x.p != null && x.p < 75 && x.n >= 3).sort((a, b) => a.p - b.p);
    shell(me, 'Reports', 'Attendance between two dates, and spreadsheets to download.', html`<section class="wrap two wide"><div><h2>Classes</h2>${open.length ? html`<table style="margin-top:20px"><thead><tr><th>Class</th><th>Students</th><th>Attendance</th></tr></thead><tbody>${open.map(c => html`<tr><th scope="row"><a href="class.html?id=${c.id}">${c.courses.title}</a><br>${c.name}</th><td data-l="Students">${learners(c)} of ${c.capacity}</td><td data-l="Attendance">${pct(attendancePct(by_[c.id] || []))}</td></tr>`)}</tbody></table>` : html`<p class="empty">No open classes.</p>`}
      <h2 class="gap">Missing a lot of classes</h2><p class="meta">Under 75% attendance, from at least 3 sessions.</p>${missing.length ? html`<dl class="people">${missing.map(x => html`<dt><a href="person.html?id=${x.id}">${who[x.id].profiles.full_name}</a><small>${who[x.id].student_no}</small></dt><dd class="amt">${pct(x.p)}<small>of ${x.n} sessions</small></dd>`)}</dl>` : html`<p class="empty">Nobody.</p>`}</div>
      <div><h2>Dates</h2>${dayPair(q)}<h2 class="gap">Spreadsheets</h2><p class="meta">They open in Excel or Google Sheets. They hold personal details, so keep them private.</p><div class="acts gap-s"><button type="button" class="btn line" data-csv="students">Students</button><button type="button" class="btn line" data-csv="attendance">Attendance, these dates</button><button type="button" class="btn line" data-csv="payments">Payments, these dates</button><button type="button" class="btn line" data-csv="balances">Who owes</button></div><p class="msg" id="csvmsg" role="alert"></p></div></section>`);
    bindDays(me, q);
    const id = i => [who[i]?.profiles.full_name, who[i]?.student_no], N = k => k / 100, cls = Object.fromEntries(classes.map(c => [c.id, courseOf(c)]));
    const CSV = {
      students: async () => { const priv = Object.fromEntries((await every(() => db.from('profile_private').select('profile_id,phone,email').order('profile_id'))).map(p => [p.profile_id, p])); return [['Name', 'Student ID', 'Status', 'Joined', 'Phone', 'Email', 'Classes'], students.map(s => [...id(s.profile_id), s.status, s.joined_on, priv[s.profile_id]?.phone, priv[s.profile_id]?.email, classes.filter(c => c.enrolments.some(e => e.student_id === s.profile_id && e.status !== 'withdrawn')).map(c => cls[c.id]).join('; ')])]; },
      attendance: async () => [['Date', 'Class', 'Name', 'Student ID', 'Attendance'], [...att].sort((a, b) => a.class_sessions.starts_at.localeCompare(b.class_sessions.starts_at)).map(a => [isoDay(a.class_sessions.starts_at), cls[a.class_sessions.class_id], ...id(a.student_id), ATT[a.status]])],
      payments: async () => [['Date', 'Receipt', 'Name', 'Student ID', 'Naira', 'Method', 'Reference', 'Received by', 'Cancelled'], (await every(() => db.from('payments').select('*').gte('paid_on', q.from).lte('paid_on', q.to).order('paid_on').order('id'))).map(p => [p.paid_on, p.receipt_no, ...id(p.student_id), N(p.amount), METHOD[p.method], p.reference, p.received_by_name, p.cancelled_at ? p.cancel_reason : ''])],
      balances: async () => [['Name', 'Student ID', 'Total fees', 'Paid', 'Left to pay', 'Overdue'], (await unpaid()).list.filter(b => b.balance > 0).map(b => [...id(b.student_id), N(b.charged), N(b.paid), N(b.balance), N(b.overdue)])],
    };
    document.querySelectorAll('[data-csv]').forEach(b => { b.onclick = async () => { b.disabled = true; $('#csvmsg').textContent = ''; try { const [head, rows] = await CSV[b.dataset.csv](); if (!rows.length) throw new Error('There is nothing to download for that yet.'); download(b.dataset.csv, head, rows); } catch (x) { $('#csvmsg').textContent = x.message; } b.disabled = false; }; });
  },
});

/* ---------- progress notes: a tab on each class, for its teachers and admins ---------- */
tabs.notes = async (c, me) => {
  const [students, list] = await Promise.all([getStudents(c.id), soft(db.from('student_notes').select('*').eq('class_id', c.id).order('created_at', { ascending: false }).limit(500))]);
  if (!list) return [html`<p class="empty">Progress notes are not switched on yet. Run stage9_staff.sql in Supabase first.</p>`];
  const name = Object.fromEntries(students.map(s => [s.id, s.full_name]));
  return [html`<div class="two"><div><h2>Progress notes</h2>${list.length ? html`<div class="news">${list.map(n => html`<article><h3>${name[n.student_id] || 'A student who left'}</h3><p class="meta">${n.author_name}, ${date(isoDay(n.created_at))}</p><p class="body">${n.body}</p>${n.author_id === me.id || isAdmin(me) ? del('student_notes', { id: n.id }, 'Remove', 'Remove this note?') : ''}</article>`)}</div>` : html`<p class="empty">No notes yet.</p>`}</div>
    <div><h2>Write a note</h2><p class="meta">Teachers of this class and admins can read notes. Students cannot see them here, but a student or guardian can ask the office for their records, so keep to facts.</p>${students.length ? html`<form data-t="student_notes"><input type="hidden" name="class_id" value="${c.id}"><label>Student <select name="student_id" required><option value="">Choose a student</option>${opts(students.map(s => [s.id, s.full_name]))}</select></label><label>Note <textarea name="body" rows="5" required minlength="2" maxlength="2000"></textarea></label>${msg}<div><button class="btn">Save note</button></div></form>` : html`<p class="empty">No students in this class yet.</p>`}</div></div>`];
};

/* ---------- additions to existing pages ---------- */
const add = (where, piece) => { const s = document.createElement('section'); s.className = 'wrap'; s.style.paddingTop = 0; put(s, piece); $('main').append(s); return where ? where(s) : s; };
const wrapPage = (name, after) => { const before = pages[name]; pages[name] = async me => { await before(me); await after(me); }; };
const answered = async me => card('requests.html', 'The office answered you', await howMany(countOf('help_requests').eq('profile_id', me.id).eq('status', 'answered')));
const onTop = (...cards) => $('main section>div')?.insertAdjacentHTML('afterbegin', cards.join(''));

wrapPage('student', async me => onTop(await answered(me)));
wrapPage('teacher', async me => {
  const [note, todo, h] = await Promise.all([answered(me), howMany(countOf('tasks').eq('assigned_to', me.id).neq('status', 'done')), soft(db.from('work_hours').select('*').eq('profile_id', me.id).eq('day', today()).limit(1))]);
  if (!h) return;
  onTop(clockCard(h[0]), note, card('work.html', 'Tasks to do', todo)); bindClock(me);
});
wrapPage('admin', async me => {
  const [help, leave, paid] = await Promise.all([howMany(countOf('help_requests').eq('status', 'open')), howMany(countOf('leave_requests').eq('status', 'pending')), howMany(countOf('payment_notices').eq('status', 'new'))]);
  $('main section').insertAdjacentHTML('afterbegin', [card('admin/fees.html', 'Payments to confirm', paid), card('requests.html', 'Help desk: needs a reply', help), card('admin/staff.html#leave', 'Leave to decide', leave)].join(''));
});

// A student tells the office about a transfer; an admin checks the bank and confirms it, which makes the receipt.
const NOTICE = { new: ['The office is checking', 'k-holiday'], confirmed: ['Confirmed', 'good'], declined: ['Not accepted', 'bad'] };
wrapPage('myfees', async me => {
  const list = await soft(db.from('payment_notices').select('*').order('created_at', { ascending: false }).limit(30)); if (!list) return;
  add(null, html`<div class="two"><div><h2>Paid by transfer or POS?</h2><p class="meta">Tell the office here. Your balance changes once they have seen the money.</p><form id="paid">${moneyBox('amount', 'Amount you paid', 0)}<label>How did you pay? <select name="method">${opts([['transfer', 'Bank transfer'], ['pos', 'POS']])}</select></label><label>Reference <small>From your bank receipt or POS slip.</small><input name="reference" required minlength="3" maxlength="120" autocomplete="off"></label><label>Date paid <input type="date" name="paid_on" value="${today()}" max="${today()}" required></label>
    <label>Picture or PDF of the receipt <small>Optional, up to 5 MB.</small><input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${msg}<div><button class="btn">Tell the office</button></div></form></div>
    <div><h2>What you told us</h2>${list.length ? html`<div class="ledger">${list.map(n => html`<div><p><span>${date(n.paid_on)}, ${METHOD[n.method]}</span><b>${naira(n.amount)}</b></p><p class="meta">${n.reference} <span class="tag ${NOTICE[n.status][1]}">${NOTICE[n.status][0]}</span>${n.status === 'declined' ? ` ${n.note}` : ''}</p>${fileButton('payment-proofs', n)}</div>`)}</div>` : html`<p class="empty">Nothing yet.</p>`}</div></div>`);
  onSubmit($('#paid'), async (f, form) => {
    const amount = kobo(f.amount), has = f.file.size > 0;
    if (has && f.file.size > 5 * MB) throw new Error('That file is bigger than 5 MB. Try a screenshot instead.');
    if (has && !/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.file.type)) throw new Error('Add a JPG, PNG or PDF file.');
    const up = has ? await sendFile('payment-proofs', me.id, f.file) : {}, tidy = () => has && db.storage.from('payment-proofs').remove([up.file_path]);
    try { if (!await addOnce(form, 'payment_notices', { amount, method: f.method, reference: f.reference.trim(), paid_on: f.paid_on, ...up })) await tidy(); } catch (x) { await tidy(); throw x; }
    await redraw(me, 'Sent to the office');
  });
});
wrapPage('fees', async me => {
  const list = await soft(db.from('payment_notices').select('*,students(student_no,profiles(full_name))').eq('status', 'new').order('created_at')); if (!list?.length) return;
  const s = add(null, html`<h2>Payments to confirm (${list.length})</h2><p class="meta">Students say they paid these. Check that the money is in the bank before you confirm.</p><div class="ledger">${list.map(n => html`<div><p><span><a href="account.html?id=${n.student_id}">${n.students.profiles.full_name}</a>, ${n.students.student_no}</span><b>${naira(n.amount)}</b></p><p class="meta">${date(n.paid_on)}, ${METHOD[n.method]}. Reference ${n.reference}</p>${fileButton('payment-proofs', n)}
    <div class="acts mini"><button type="button" class="btn" data-yes="${n.id}">The money is in. Make a receipt</button></div><details><summary>Decline it</summary><form data-no="${n.id}"><label>Why? <small>The student can see this.</small><input name="note" required minlength="3" maxlength="300"></label>${msg}<div><button class="btn warn">Decline</button></div></form></details></div>`)}</div>`);
  s.style.paddingTop = ''; s.style.paddingBottom = 0; $('main .band').after(s);
  onPress(me, '[data-yes]', 'Confirmed. The receipt is ready', async b => { const n = list.find(x => x.id === b.dataset.yes); if (!confirm(`Confirm ${naira(n.amount)} from ${n.students.profiles.full_name}?`)) return false; ask(await db.rpc('confirm_notice', { p_id: n.id })); });
  document.querySelectorAll('[data-no]').forEach(form => onSubmit(form, async f => { ask(await db.from('payment_notices').update({ status: 'declined', note: f.note.trim() }).eq('id', form.dataset.no).select('id').single()); await redraw(me, 'Declined'); }));
});

wrapPage('myresults', async me => {
  const list = await soft(db.from('certificates').select('*').is('revoked_at', null).order('issued_on', { ascending: false })); if (!list?.length) return;
  add(null, html`<h2>My certificates</h2><div class="cards">${list.map(c => html`<a href="certificate.html?id=${c.id}"><h3>${c.course_title}</h3><p class="meta">Given ${date(c.issued_on)}. Code ${c.code}</p></a>`)}</div>`);
});
wrapPage('adminclass', async me => {
  const c = await getClass(), done = c?.enrolments.filter(e => e.status === 'completed'); if (!done?.length) return;
  const [list, who] = await Promise.all([soft(db.from('certificates').select('*').in('enrolment_id', done.map(e => e.id)).is('revoked_at', null)), getStudents(c.id)]); if (!list) return;
  add(null, html`<h2>Certificates</h2><p class="meta">For students marked as completed. Check the spelling of the name first, because it is printed as it is now.</p><dl class="people">${done.map(e => { const x = list.find(y => y.enrolment_id === e.id); return html`<dt>${who.find(s => s.id === e.student_id)?.full_name}</dt><dd>${x ? html`<a href="${P}certificate.html?id=${x.id}">${x.code}</a>` : html`<button type="button" class="btn line" data-give="${e.id}">Give certificate</button>`}</dd>`; })}</dl>`);
  onPress(me, '[data-give]', 'Certificate given', async b => { ask(await db.rpc('issue_certificate', { p_enrolment: b.dataset.give })); });
});
