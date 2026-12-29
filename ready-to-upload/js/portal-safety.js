// Second sign-in code for the office, password reset by email, and the records download. Loaded last.
const codeField = html`<label>6-digit code <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" title="The 6 digits shown in your authenticator app" required></label>`;
async function verifyCode(factorId, code) {
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
  if (error) throw new Error(error.status === 429 ? 'Too many tries. Wait a few minutes and try again.' : /mfa|totp|factor/i.test(error.code || '') || error.status === 422 ? 'That code did not match. Wait for the next code and try again. If it keeps failing, set your phone\'s clock to automatic.' : 'We could not reach the portal. Check your internet and try again.');
}
const factors = async () => { const { data, error } = await db.auth.mfa.listFactors(); if (error) throw new Error('We could not reach the portal. Check your internet and try again.'); return data.all; };

function askCode() {
  signShell(html`<h1>Enter your code</h1><p>Open your authenticator app and type the code for SB Creative Hub.</p>
    <form>${codeField}<p class="msg" role="alert"></p><button class="btn">Continue</button></form>
    <p>Lost your phone? Ask another admin to remove your second code.</p><p><button class="out" type="button">Sign out</button></p>`);
  $('.out').onclick = leave; $('[name=code]').focus();
  onSubmit($('form'), async f => { const mine = (await factors()).find(x => x.status === 'verified'); if (mine) await verifyCode(mine.id, f.code); await enter(); });
}
async function setUpCode(me, must) {
  for (const old of await factors()) if (old.status !== 'verified') await db.auth.mfa.unenroll({ factorId: old.id });
  const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', issuer: 'SB Creative Hub', friendlyName: 'Phone ' + new Date().toISOString() });
  if (error) throw new Error('We could not start the set-up. Check your internet and try again.');
  signShell(html`<h1>Set up your second code</h1><p>Office accounts can look up every student, so a password alone is not enough.</p>
    <ol class="how"><li>Install an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li><li>In the app, add an account and scan this square.</li><li>Type the 6 digits the app shows.</li></ol>
    <img class="qr" src="${data.totp.qr_code}" width="200" height="200" alt="Square to scan with your authenticator app">
    <details><summary>I cannot scan it</summary><p>Type this key into the app instead:</p><p class="code">${data.totp.secret.replace(/(.{4})/g, '$1 ')}</p></details>
    <form>${codeField}<p class="msg" role="alert"></p><button class="btn">Finish</button></form>
    <p><button class="out" type="button">${must ? 'Sign out' : 'Not now'}</button></p>`);
  $('.out').onclick = must ? leave : () => { location.href = P + 'account.html'; };
  onSubmit($('form'), async f => { await verifyCode(data.id, f.code); location.href = must ? homeFor(me.roles) : P + 'account.html'; });
}

/* ---------- forgotten password ---------- */
function resetPage() {
  const token = new URLSearchParams(location.search).get('token_hash');
  if (!token) {
    if (!EMAIL_RESET) return signIn();
    signShell(html`<h1>Forgotten your password?</h1><p>Type the email address you sign in with. We will send you a link to choose a new password.</p>
      <form><label>Email <input name="email" type="email" autocomplete="username" required></label><p class="msg" role="alert"></p><button class="btn">Send the link</button></form>
      <p>If you sign in with a student ID, ask the office for a new password on <a href="tel:+2348145824216">0814 582 4216</a>.</p><p><a href="${P}">Back to sign in</a></p>`);
    return onSubmit($('form'), async (f, form) => {
      const { error } = await db.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: P + 'reset.html' });
      if (error) throw new Error(error.status === 429 ? 'Too many tries. Wait an hour, or ask the office for a new password.' : 'We could not send the email. Try again, or ask the office for a new password.');
      form.reset(); return 'If that address has an account, a link is on its way. Check your spam folder too.';
    });
  }
  signShell(html`<h1>Choose a new password</h1><form><label>New password <small>At least 10 characters. Three random words work well.</small><input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label>
    <label>New password again <input name="again" type="password" autocomplete="new-password" required></label><div id="second"></div><p class="msg" role="alert"></p><button class="btn">Save and sign in</button></form><p><a href="${P}">Back to sign in</a></p>`);
  let used = false;
  // The link is only used up when the form is sent, so email scanners that open links cannot spoil it.
  onSubmit($('form'), async f => {
    if (f.password !== f.again) throw new Error('The two new passwords do not match.');
    if (!used) {
      const { error } = await db.auth.verifyOtp({ type: 'recovery', token_hash: token });
      if (error) throw new Error(error.status >= 500 || !error.status ? 'We could not reach the portal. Check your internet and try again.' : 'This link has expired or was already used. Ask for a new one.');
      used = true; history.replaceState(null, '', location.pathname);
    }
    if (await db.rpc('my_code_state').then(ask) === 'code') {
      if (!f.code) { put($('#second'), codeField); $('#second input').focus(); throw new Error('Now type the code from your authenticator app.'); }
      await verifyCode((await factors()).find(x => x.status === 'verified').id, f.code);
    }
    const { error } = await db.auth.updateUser({ password: f.password });
    if (error && error.code !== 'same_password') throw new Error('That password was not accepted. Try a longer or less common one.');
    ask(await db.rpc('password_from_email')); location.replace(P);
  });
}

/* ---------- additions to existing pages ---------- */
const accountBefore = pages.account, personBefore = pages.person, activityBefore = pages.activity;
pages.account = async me => {
  await accountBefore(me);
  if (!isDesk(me)) return;
  const has = (await factors()).find(x => x.status === 'verified'), box = document.createElement('div');
  put(box, html`<h2 style="margin-top:44px">Second sign-in code</h2><p style="margin-top:12px">${has ? 'On. You type a code from your phone each time you sign in.' : 'Off. With it on, someone who learns your password still cannot get in.'}</p><form><p class="msg" role="alert"></p><div><button class="btn line">${has ? 'Move it to a new phone' : 'Set it up'}</button></div></form>`);
  $('main section>div:last-child').append(box);
  onSubmit($('form', box), async () => {
    if (has) { if (!confirm('Remove the code from your old phone and set up a new one now?')) return; const { error } = await db.auth.mfa.unenroll({ factorId: has.id }); if (error) throw new Error('That did not work. Sign out, sign in again and retry.'); }
    await setUpCode(me, false);
  });
};
pages.person = async me => {
  await personBefore(me);
  const id = new URLSearchParams(location.search).get('id'), form = $('#reset');
  if (!form || !ask(await db.from('user_roles').select('role').eq('profile_id', id).in('role', ['admin', 'staff'])).length) return;
  $('.acts', form).insertAdjacentHTML('beforeend', '<button type="button" class="btn line" id="nocode">Remove their second code</button>');
  $('#nocode').onclick = async e => {
    if (!confirm('Only do this if you are sure it is really them, for example face to face. They will set up a new code. Continue?')) return;
    e.target.disabled = true; const m = $('.msg', form); m.className = 'msg';
    try { await call('people', { action: 'remove_code', id }); m.className = 'msg ok'; m.textContent = 'Second code removed.'; await activity($('#log'), 20, id); } catch (x) { m.textContent = x.message; }
    e.target.disabled = false;
  };
};
// Every table, with the columns that put it in a fixed order.
const TABLES = { profiles: 'id', profile_private: 'profile_id', user_roles: 'profile_id,role', students: 'profile_id', guardians: 'id', programmes: 'id', courses: 'id', classes: 'id', class_teachers: 'class_id,teacher_id', enrolments: 'id', class_sessions: 'id', attendance: 'session_id,student_id', announcements: 'id', calendar_events: 'id',
  materials: 'id', assignments: 'id', submissions: 'id', submission_marks: 'submission_id', assessments: 'id', scores: 'assessment_id,student_id', charges: 'id', payments: 'id', cbt_questions: 'id', cbt_tests: 'id', cbt_test_questions: 'test_id,question_id', cbt_attempts: 'id', cbt_answers: 'attempt_id,question_id', activity_log: 'id', bookings: 'id',
  tasks: 'id', work_hours: 'id', leave_requests: 'id', help_requests: 'id', help_messages: 'id', payment_notices: 'id', certificates: 'id', student_notes: 'id', online_payments: 'id' };
const STAGE = { bookings: ['bookings'], tasks: ['tasks', 'work_hours', 'leave_requests', 'help_requests', 'help_messages', 'payment_notices', 'certificates', 'student_notes'], online_payments: ['online_payments'] }; // added by stages 8 to 10: skipped until those have been run
async function allRecords() {
  const tables = {};
  const missing = (await Promise.all(Object.entries(STAGE).map(async ([t, all]) => isOff(await db.from(t).select('id').limit(1)) ? all : []))).flat();
  const todo = Object.entries(TABLES).filter(([t]) => !missing.includes(t));
  while (todo.length) await Promise.all(todo.splice(0, 7).map(async ([t, keys]) => { tables[t] = await every(() => keys.split(',').reduce((q, k) => q.order(k), db.from(t).select('*'))); }));
  return { made_at: new Date().toISOString(), note: 'All portal records. Uploaded files and passwords are not included.', tables };
}
pages.activity = async me => {
  await activityBefore(me);
  $('.band .wrap').insertAdjacentHTML('beforeend', '<button class="btn" type="button" id="copy">Download all records</button>');
  $('#copy').onclick = async e => {
    if (!confirm('This file will hold every student\'s details, including children. Keep it somewhere only the office can open. Download it now?')) return;
    const b = e.target; b.disabled = true; b.textContent = 'Collecting records...';
    try {
      ask(await db.rpc('record_backup'));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await allRecords())], { type: 'application/json' }));
      a.download = `sb-creative-hub-records-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    } catch (x) { alert(x.message); }
    b.disabled = false; b.textContent = 'Download all records';
  };
};
start();
