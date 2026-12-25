// CBT: question bank, timed tests, marking. Uses helpers from the other portal files.
// A test is started, saved and marked on the server. Answers are not sent here until it is handed in.
const LETTER = 'ABCDE';
const rpc = async (name, args) => ask(await db.rpc(name, args));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const share = a => Math.round(100 * a.score / a.total) + '%';
const forWhom = t => t.classes ? courseOf(t.classes) : 'All students';
const office = me => me.roles.includes('admin'), staff = me => office(me) || me.roles.includes('teacher');
const cut = (s, n = 110) => s.length > n ? s.slice(0, n).trimEnd() + '...' : s;

const questionForm = (subjects, q = {}) => html`<form data-q="${q.id}"><label>Subject <small>Use the same name each time, so questions stay grouped.</small><input name="subject" list="subjects" value="${q.subject}" required minlength="2" maxlength="80" autocomplete="off"></label>
  <label>Question <textarea name="question" rows="3" required minlength="3" maxlength="3000">${q.question}</textarea></label>
  <fieldset class="opts"><legend>Answers <small>Tick the correct one. Leave spare boxes empty.</small></legend>${[...LETTER].map((l, i) => html`<div><input type="radio" name="correct" value="${i + 1}" required aria-label="${l} is correct"${attr(q.correct_option === i + 1, 'checked')}><b>${l}</b><input name="o${i}" value="${q.options?.[i]}" maxlength="500" aria-label="Answer ${l}"${attr(i < 2, 'required')}></div>`)}</fieldset>
  <label>Explanation <small>Optional. Students see it after they hand in.</small><textarea name="explanation" rows="2" maxlength="2000">${q.explanation}</textarea></label>${msg}<div class="acts"><button class="btn">${q.id ? 'Save question' : 'Add question'}</button>${q.id ? html`<button type="button" class="out" data-retire="${q.id}" data-to="${!q.retired}">${q.retired ? 'Use it again' : 'Retire it'}</button><button type="button" class="out" data-bin="${q.id}">Delete it</button>` : ''}</div></form>`;
function questionValues(f) {
  const all = [0, 1, 2, 3, 4].map(i => f['o' + i].trim()), options = all.filter(Boolean);
  if (all.slice(0, options.length).some(x => !x)) throw new Error('Fill the answers in order, with no empty box in between.');
  if (+f.correct > options.length) throw new Error('The answer you ticked is empty.');
  if (new Set(options.map(x => x.toLowerCase())).size < options.length) throw new Error('Two of the answers are the same.');
  return { subject: f.subject.trim(), question: f.question.trim(), options, correct_option: +f.correct, explanation: f.explanation.trim() || null };
}
const testForm = (me, classes, t = {}, started) => html`<form id="test"><label>Test name <input name="title" value="${t.title}" required minlength="2" maxlength="140"></label>
  <label>Who is it for? <select name="class_id"${attr(!office(me), 'required')}${attr(started, 'disabled')}>${office(me) ? opts([['', 'All students']], t.class_id || '') : ''}${opts(classes.map(c => [c.id, courseOf(c)]), t.class_id)}</select></label>
  <div class="pair"><label>Minutes allowed <input type="number" name="minutes" min="1" max="240" value="${t.minutes || 30}" required${attr(started, 'disabled')}></label><label>Tries for each student <input type="number" name="attempts_allowed" min="1" max="50" value="${t.attempts_allowed || 1}" required></label></div>
  <label class="tick"><input type="checkbox" name="shuffle"${attr(t.shuffle ?? true, 'checked')}> Mix the order of the questions for each student</label>${msg}<div class="acts"><button class="btn">${t.id ? 'Save settings' : 'Create test'}</button>${t.id && !started ? html`<button type="button" class="out" id="bin">Delete test</button>` : ''}</div></form>`;
const testValues = (f, started) => ({ title: f.title.trim(), attempts_allowed: +f.attempts_allowed, shuffle: !!f.shuffle, ...(started ? {} : { class_id: f.class_id || null, minutes: +f.minutes }) });
const myClassList = async me => ask(await db.from('classes').select('id,name,status,courses(title),class_teachers(teacher_id)').eq('status', 'open').order('starts_on')).filter(c => office(me) || c.class_teachers.some(t => t.teacher_id === me.id));
const TEST = '*,classes(name,courses(title))';
const taker = a => a.students?.profiles?.full_name || 'Former student'; // teachers cannot see people who left the class

Object.assign(pages, {
  /* ---------- student ---------- */
  async mycbt(me) {
    await rpc('close_cbt_attempts');
    const list = ask(await db.from('cbt_tests').select(TEST + ',cbt_attempts(*)').order('created_at', { ascending: false }));
    const writing = t => t.cbt_attempts.some(a => !a.submitted_at);
    list.sort((a, b) => writing(b) - writing(a));
    const card = t => { const tries = t.cbt_attempts.sort((a, b) => b.started_at.localeCompare(a.started_at)), open = tries.some(a => !a.submitted_at), left = t.attempts_allowed - tries.length;
      return html`<article class="testcard"><h2>${t.title}</h2><p>${forWhom(t)}</p><p class="meta">${plural(t.question_count, 'question')}, ${plural(t.minutes, 'minute')}. ${!t.published ? 'This test is closed.' : left > 0 ? `${plural(left, 'try', 'tries')} left.` : 'No tries left.'}</p>
        ${open ? html`<a class="btn" href="sit.html?id=${t.id}">Continue test</a>` : t.published && left > 0 ? html`<a class="btn" href="sit.html?id=${t.id}">${tries.length ? 'Try again' : 'Open test'}</a>` : ''}
        ${tries.some(a => a.submitted_at) ? html`<dl class="people">${tries.filter(a => a.submitted_at).map(a => html`<dt><a href="cbt-result.html?id=${a.id}">${when(a.started_at)}</a></dt><dd>${a.score} of ${a.total}, ${share(a)}</dd>`)}</dl>` : ''}</article>`; };
    shell(me, 'CBT practice', 'Timed tests, marked as soon as you hand in.', html`<section class="wrap">${list.length ? html`<div class="tests">${list.map(card)}</div>` : html`<p class="empty">No tests yet. They will show here when your teacher opens one.</p>`}</section>`);
  },
  async sit(me) {
    await rpc('close_cbt_attempts'); // a try whose time ran out is marked first, so opening this page never starts a new one
    const id = idIn(), t = id && ask(await db.from('cbt_tests').select(TEST + ',cbt_attempts(submitted_at)').eq('id', id).maybeSingle());
    if (!t) return shell(me, 'Not found', '', html`<section class="wrap"><p>That test is not open to you. <a href="cbt.html">Back to CBT practice</a></p></section>`);
    if (t.cbt_attempts.some(a => !a.submitted_at)) return sitting(await rpc('start_cbt_attempt', { p_test: id }));
    if (t.cbt_attempts.length >= t.attempts_allowed) return location.replace(P + 'cbt.html'); // no tries left: show the results
    shell(me, t.title, forWhom(t), html`<section class="wrap"><div class="ready"><h2>Before you start</h2><ul><li>You will have <b>${plural(t.minutes, 'minute')}</b> for <b>${plural(t.question_count, 'question')}</b>.</li><li>The clock starts when you press the button. It keeps running if you close the page.</li><li>Your answers save as you go. If your phone goes off, open the test again and continue.</li><li>When the time ends, the test is handed in for you.</li></ul><form>${msg}<div class="acts"><button class="btn">Start the clock</button><a class="btn line" href="cbt.html">Not now</a></div></form></div></section>`);
    onSubmit($('main form'), async () => sitting(await rpc('start_cbt_attempt', { p_test: id })));
  },
  async cbtresult(me) {
    const id = idIn(), r = id && await rpc('review_cbt_attempt', { p_attempt: id }), mine = !staff(me);
    if (!r) return shell(me, 'Not found', '', html`<section class="wrap"><p>That result is not available. <a href="${mine ? 'cbt.html' : 'tests.html'}">Back to CBT</a></p></section>`);
    shell(me, r.title, mine ? '' : r.student, html`<section class="wrap"><div class="nums three-up"><div><b>${share(r)}</b>Score</div><div><b>${r.score} of ${r.total}</b>Correct answers</div><div><b>${Math.max(1, Math.round((new Date(r.submitted_at) - new Date(r.started_at)) / 6e4))}</b>Minutes used</div></div>
      <ol class="review">${r.questions.map(q => html`<li><p class="body">${q.question}</p><p class="mark ${q.chosen === q.correct ? 'yes' : 'no'}">${q.chosen === q.correct ? 'Correct' : q.chosen ? 'Wrong' : 'Not answered'}</p><ul>${q.options.map((o, i) => html`<li class="${i + 1 === q.correct ? 'right' : i + 1 === q.chosen ? 'wrong' : ''}"><b>${LETTER[i]}</b><span>${o}${i + 1 === q.correct ? html`<small>Correct answer</small>` : ''}${i + 1 === q.chosen && q.chosen !== q.correct ? html`<small>${mine ? 'Your answer' : 'Their answer'}</small>` : ''}</span></li>`)}</ul>${q.explanation ? html`<p class="why body">${q.explanation}</p>` : ''}</li>`)}</ol>
      <a class="btn" href="${mine ? 'cbt.html' : `test.html?id=${r.test_id}`}">${mine ? 'Back to CBT practice' : 'Back to the test'}</a></section>`);
  },
  /* ---------- teachers and office ---------- */
  async tests(me) {
    if (!staff(me)) return location.replace(P + 'cbt.html');
    const [list, classes] = await Promise.all([db.from('cbt_tests').select(TEST + ',cbt_attempts(submitted_at)').order('created_at', { ascending: false }).then(ask), myClassList(me)]);
    shell(me, 'CBT tests', '', html`<section class="wrap two"><div><h2>Tests</h2>${list.length ? html`<div class="cards">${list.map(t => html`<a href="test.html?id=${t.id}"><h3>${t.title}</h3><p>${forWhom(t)}</p><p class="meta">${plural(t.question_count, 'question')}, ${plural(t.minutes, 'minute')}, taken ${plural(t.cbt_attempts.length, 'time')}</p><span class="tag ${t.published ? 'good' : ''}">${t.published ? 'Open to students' : 'Closed'}</span></a>`)}</div>` : html`<p class="empty">No tests yet.</p>`}</div>
      <div><h2>Create a test</h2>${office(me) || classes.length ? testForm(me, classes) : html`<p class="empty">You need a class before you can create a test. Ask the office.</p>`}</div></section>`, html`<a class="btn" href="questions.html">Question bank</a>`);
    if ($('#test')) onSubmit($('#test'), async f => { const r = ask(await db.from('cbt_tests').insert(testValues(f)).select('id').single()); location.href = `test.html?id=${r.id}`; });
  },
  async test(me) {
    if (!staff(me)) return location.replace(P + 'cbt.html');
    await rpc('close_cbt_attempts');
    const id = idIn(), t = id && ask(await db.from('cbt_tests').select(TEST).eq('id', id).maybeSingle());
    if (!t) return shell(me, 'Not found', '', html`<section class="wrap"><p>That test does not exist, or it is for another class. <a href="tests.html">Back to tests</a></p></section>`);
    const [classes, chosen, bank, tries, answers] = await Promise.all([myClassList(me), db.from('cbt_test_questions').select('question_id,position,cbt_questions(*)').eq('test_id', id).order('position').then(ask), every(() => db.from('cbt_questions').select('*').eq('retired', false).order('subject').order('created_at').order('id')),
      every(() => db.from('cbt_attempts').select('*,students(student_no,profiles(full_name))').eq('test_id', id).order('started_at').order('id')), every(() => db.from('cbt_answers').select('question_id,is_correct,cbt_attempts!inner(test_id,submitted_at)').eq('cbt_attempts.test_id', id).not('cbt_attempts.submitted_at', 'is', null).order('attempt_id').order('question_id'))]);
    if (t.classes && !classes.some(c => c.id === t.class_id)) classes.push({ id: t.class_id, ...t.classes });
    bank.push(...chosen.map(q => q.cbt_questions).filter(q => q.retired)); // still in this test, so it must be possible to untick it
    const started = tries.length > 0, picked = new Set(chosen.map(q => q.question_id)), done = tries.filter(a => a.submitted_at), people = Object.values(by(tries, a => a.student_id)).sort((a, b) => taker(a[0]).localeCompare(taker(b[0])));
    const right = q => answers.filter(a => a.question_id === q && a.is_correct).length, hard = chosen.map(q => ({ ...q.cbt_questions, right: right(q.question_id) })).sort((a, b) => a.right - b.right);
    shell(me, t.title, `${forWhom(t)}. ${plural(t.question_count, 'question')}, ${plural(t.minutes, 'minute')}.`, html`<section class="wrap two wide"><div>
      ${started ? html`<h2>Results</h2><div class="nums gap-s"><div><b>${done.length ? Math.round(done.reduce((s, a) => s + 100 * a.score / a.total, 0) / done.length) + '%' : 'None yet'}</b>Average score</div><div><b>${people.length}</b>${people.length === 1 ? 'Student' : 'Students'} took it</div></div>
        <table class="gap-s"><thead><tr><th>Student</th><th>Best</th><th>Tries</th></tr></thead><tbody>${people.map(l => { const d = l.filter(a => a.submitted_at), best = d.reduce((m, a) => !m || a.score > m.score ? a : m, null); return html`<tr><th scope="row">${taker(l[0])}</th><td data-l="Best">${best ? `${best.score} of ${best.total}, ${share(best)}` : '-'}</td><td>${l.map(a => a.submitted_at ? html`<a href="cbt-result.html?id=${a.id}">${when(a.started_at)}</a><br>` : html`<span class="tag k-holiday">Writing now</span>`)}</td></tr>`; })}</tbody></table>
        ${done.length ? html`<h2 class="gap">Hardest questions first</h2><dl class="people">${hard.map(q => html`<dt>${cut(q.question)}</dt><dd>${Math.round(100 * q.right / done.length)}% right</dd>`)}</dl>` : ''}`
      : html`<h2>Questions (<span id="n">${picked.size}</span> chosen)</h2>${bank.length ? html`<form id="pick"><label>Show <select id="subject"><option value="">All subjects</option>${opts([...new Set(bank.map(q => q.subject))].map(s => [s, s]))}</select></label><div class="picks">${bank.map(q => html`<label class="tick" data-s="${q.subject}"><input type="checkbox" value="${q.id}"${attr(picked.has(q.id), 'checked')}><span>${cut(q.question, 160)}<small>${q.retired ? 'Retired. ' : ''}${q.subject}. Answer: ${cut(q.options[q.correct_option - 1], 60)}</small></span></label>`)}</div>${msg}<div class="stick"><button class="btn">Save questions</button></div></form>` : html`<p class="empty">The question bank is empty. <a href="questions.html">Write some questions</a> first.</p>`}`}</div>
      <div><h2>${t.published ? 'Open to students' : 'Closed'}</h2><form id="open"><p class="meta">${t.published ? 'Closing it stops new tries. Anyone writing now can finish.' : 'Students cannot see this test yet.'}</p>${msg}<div><button class="btn${t.published ? ' line' : ''}">${t.published ? 'Close the test' : 'Open to students'}</button></div></form>
      <h2 class="gap">Settings</h2>${started ? html`<p class="meta" style="margin-top:12px">Students have started, so the class, time and questions are fixed.</p>` : ''}${testForm(me, classes, t, started)}</div></section>`, html`<a class="btn" href="questions.html">Question bank</a>`);
    onSubmit($('#open'), async () => {
      if ($('#pick') && !t.published && [...document.querySelectorAll('.picks input')].some(b => b.checked !== picked.has(b.value))) throw new Error('Save your question choices first.');
      ask(await db.from('cbt_tests').update({ published: !t.published }).eq('id', id).select('id').single()); await redraw(me, t.published ? 'Closed' : 'Open to students');
    });
    onSubmit($('#test'), async f => { ask(await db.from('cbt_tests').update(testValues(f, started)).eq('id', id).select('id').single()); await redraw(me, 'Saved'); });
    if ($('#bin')) $('#bin').onclick = async () => { if (!confirm(`Delete "${t.title}"? The questions stay in the bank.`)) return; try { ask(await db.from('cbt_tests').delete().eq('id', id)); location.href = 'tests.html'; } catch (x) { alert(x.message); } };
    if (!$('#pick')) return;
    const boxes = [...document.querySelectorAll('.picks input')];
    $('#subject').onchange = e => document.querySelectorAll('.picks label').forEach(l => { l.hidden = e.target.value && l.dataset.s !== e.target.value; });
    $('.picks').onchange = () => { $('#n').textContent = boxes.filter(b => b.checked).length; };
    onSubmit($('#pick'), async () => {
      const add = boxes.filter(b => b.checked && !picked.has(b.value)).map((b, i) => ({ test_id: id, question_id: b.value, position: Math.max(0, ...chosen.map(q => q.position)) + i + 1 })), gone = boxes.filter(b => !b.checked && picked.has(b.value)).map(b => b.value);
      if (add.length) ask(await db.from('cbt_test_questions').insert(add));
      if (gone.length) ask(await db.from('cbt_test_questions').delete().eq('test_id', id).in('question_id', gone));
      await redraw(me, 'Questions saved');
    });
  },
  async bank(me) {
    if (!staff(me)) return location.replace(P + 'cbt.html');
    const list = await every(() => db.from('cbt_questions').select('*').order('subject').order('created_at', { ascending: false }).order('id')), subjects = [...new Set(list.map(q => q.subject))];
    const can = q => office(me) || q.created_by === me.id, last = pages.bank.last || {};
    shell(me, 'Question bank', 'Questions can be used in more than one test.', html`<section class="wrap two wide"><div><h2>Questions (<span id="n">${list.length}</span>)</h2><form class="pair" id="find" role="search"><label>Subject <select name="s"><option value="">All subjects</option>${opts(subjects.map(s => [s, s]))}</select></label><label>Find <input type="search" name="q" placeholder="Words in the question"></label></form>
      <div class="bank">${list.map(q => html`<details class="sheet" data-s="${q.subject}" data-q="${(q.question + ' ' + q.options.join(' ')).toLowerCase()}"><summary>${cut(q.question)} ${q.retired ? html`<span class="tag">Retired</span>` : ''}<small>${q.subject}</small></summary>${can(q) ? questionForm(subjects, q) : html`<p class="body">${q.question}</p><ol type="A">${q.options.map((o, i) => html`<li>${o}${i + 1 === q.correct_option ? html` <span class="tag good">Correct</span>` : ''}</li>`)}</ol>${q.explanation ? html`<p class="meta">${q.explanation}</p>` : ''}`}</details>`)}</div>${list.length ? '' : html`<p class="empty">No questions yet.</p>`}</div>
      <div><h2>Add a question</h2><datalist id="subjects">${subjects.map(s => html`<option value="${s}"></option>`)}</datalist>${questionForm(subjects, { subject: last.subject })}</div></section>`, html`<a class="btn" href="tests.html">CBT tests</a>`);
    const f = $('#find'), sift = () => { let n = 0; document.querySelectorAll('.bank details').forEach(d => { d.hidden = (f.s.value && d.dataset.s !== f.s.value) || !d.dataset.q.includes(f.q.value.trim().toLowerCase()); if (!d.hidden) n++; }); $('#n').textContent = n; };
    f.oninput = sift; f.onsubmit = e => e.preventDefault();
    document.querySelectorAll('form[data-q]').forEach(form => onSubmit(form, async v => {
      const row = questionValues(v), id = form.dataset.q;
      ask(id ? await db.from('cbt_questions').update(row).eq('id', id).select('id').single() : await db.from('cbt_questions').insert(row));
      if (!id) pages.bank.last = row; await redraw(me, id ? 'Saved' : 'Question added');
    }));
    const act = (sel, run) => document.querySelectorAll(sel).forEach(b => { b.onclick = async () => { b.disabled = true; try { await run(b); } catch (x) { $('.msg', b.closest('form')).textContent = x.message; } b.disabled = false; }; });
    act('[data-retire]', async b => { ask(await db.from('cbt_questions').update({ retired: b.dataset.to === 'true' }).eq('id', b.dataset.retire).select('id').single()); await redraw(me, 'Saved'); });
    act('[data-bin]', async b => { if (!confirm('Delete this question?')) return; const r = await db.from('cbt_questions').delete().eq('id', b.dataset.bin); if (r.error?.code === '23503') throw new Error('This question is in a test, so it cannot be deleted. Retire it instead.'); ask(r); await redraw(me, 'Deleted'); });
  },
});

/* ---------- the test screen ---------- */
function sitting(s) {
  const qs = s.questions, chosen = Object.fromEntries(qs.filter(q => q.chosen).map(q => [q.id, q.chosen])), unsent = new Map();
  const end = Date.now() + s.seconds_left * 1000;
  let at = Math.max(0, qs.findIndex(q => !q.chosen)), busy = false, finishing = false, over = false;
  document.title = s.title;
  put(document.body, html`<div class="sit"><header><div class="wrap"><h1>${s.title}</h1><p class="clock" role="timer"></p><button type="button" class="btn" id="hand">Hand in</button></div></header>
    <main class="wrap"><section id="q" tabindex="-1"></section><nav aria-label="Questions" class="grid">${qs.map((q, i) => html`<button type="button" data-go="${i}">${i + 1}</button>`)}</nav></main><p id="net" role="status"></p></div>`);
  const draw = focus => {
    const q = qs[at];
    put($('#q'), html`<p class="meta">Question ${at + 1} of ${qs.length}</p><fieldset><legend class="body">${q.question}</legend>${q.options.map((o, i) => html`<label><input type="radio" name="a" value="${i + 1}"${attr(chosen[q.id] === i + 1, 'checked')}><b>${LETTER[i]}</b><span>${o}</span></label>`)}</fieldset><div class="acts"><button type="button" class="btn line" data-go="${at - 1}"${attr(!at, 'disabled')}>Previous</button><button type="button" class="btn" data-go="${at + 1}"${attr(at === qs.length - 1, 'disabled')}>Next</button></div>`);
    document.querySelectorAll('.grid button').forEach((b, i) => { b.className = chosen[qs[i].id] ? 'done' : ''; b.ariaLabel = `Question ${i + 1}, ${chosen[qs[i].id] ? 'answered' : 'not answered'}`; i === at ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
    if (focus) $('#q').focus({ preventScroll: true });
  };
  const net = t => { $('#net').textContent = t; };
  // One at a time, so the last choice always wins. A failed save is tried again every few seconds.
  const send = async () => {
    if (busy || over) return; busy = true;
    while (unsent.size && !over) {
      const [q, o] = unsent.entries().next().value, { error } = await db.rpc('save_cbt_answer', { p_attempt: s.attempt, p_question: q, p_option: o });
      if (error && !finishing) { console.error(error); if (/USER:/.test(error.message)) { busy = false; return finish(); } net('Not saved yet. Check your internet. You can keep answering.'); break; }
      if (error) break;
      if (unsent.get(q) === o) unsent.delete(q);
    }
    if (!unsent.size) net('');
    busy = false;
  };
  const choose = o => { const q = qs[at]; if (over || finishing || o > q.options.length) return; chosen[q.id] = o; unsent.delete(q.id); unsent.set(q.id, o); draw(); $(`#q input[value="${o}"]`).focus({ preventScroll: true }); send(); };
  const go = i => { if (i >= 0 && i < qs.length) { at = i; draw(true); scrollTo(0, 0); } };
  const finish = async () => {
    if (finishing) return; finishing = true; $('#hand').disabled = true;
    for (;;) {
      net('Handing in your test...');
      const { error } = await db.rpc('submit_cbt_attempt', { p_attempt: s.attempt, p_answers: chosen });
      if (!error) { over = true; clearInterval(tick); clearInterval(retry); return location.replace(`${P}cbt-result.html?id=${s.attempt}`); }
      console.error(error);
      if (error.code === '42501') { over = true; clearInterval(tick); clearInterval(retry); return net('This account cannot hand in the test. Please contact the office.'); }
      net('Could not hand in yet. Keep this page open. Trying again.'); await new Promise(r => setTimeout(r, 4000));
    }
  };
  const time = () => { const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)), c = $('.clock'), h = Math.floor(left / 3600), two = n => String(n).padStart(2, '0'); c.textContent = (h ? h + ':' : '') + two(Math.floor(left % 3600 / 60)) + ':' + two(left % 60); c.classList.toggle('low', left <= 60); if (!left) finish(); };
  document.onclick = e => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); };
  $('#q').onchange = e => choose(+e.target.value);
  document.onkeydown = e => { if (e.ctrlKey || e.metaKey || e.altKey || finishing) return; const k = e.key.toUpperCase(), i = LETTER.indexOf(k); if (k.length !== 1) return; if (i >= 0) choose(i + 1); else if (k === 'N') go(at + 1); else if (k === 'P') go(at - 1); };
  $('#hand').onclick = () => { const left = qs.filter(q => !chosen[q.id]).length; if (confirm(`${left ? `${plural(left, 'question is', 'questions are')} not answered. ` : ''}Hand in your test now? You cannot change it after this.`)) finish(); };
  // Coming back after the phone slept. This only reads: start_cbt_attempt would begin a new try if this one has ended.
  document.onvisibilitychange = async () => { if (document.hidden || finishing) return; time(); send(); const { data } = await db.from('cbt_attempts').select('submitted_at').eq('id', s.attempt).maybeSingle(); if (data?.submitted_at) finish(); };
  const tick = setInterval(time, 500), retry = setInterval(send, 5000);
  draw(); time();
}
