// Checks the stage 9 rules (staff, help desk, tasks, hours, leave, payment notices, certificates, notes) as every role.
// Runs all the migrations in a throwaway database in memory. It never connects to the real portal.
// Run:  npm install --no-save @electric-sql/pglite   then   node supabase/test-staff.mjs
import fs from 'node:fs';
const { PGlite } = await import(process.env.PGLITE || '@electric-sql/pglite');
const dir = new URL('./', import.meta.url), db = new PGlite();
let bad = 0, n = 0; const t = (m, ok, x = '') => { n++; if (!ok) { bad++; console.log('FAIL', m, JSON.stringify(x)?.slice(0, 300)); } };
// the parts of Supabase the migrations lean on
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage; grant usage on schema auth, storage, public to anon, authenticated, service_role;
create table auth.users(id uuid primary key default gen_random_uuid(), email text unique); create table auth.mfa_factors(user_id uuid, status text); create table auth.sessions(id uuid, user_id uuid);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text); alter table storage.objects enable row level security; grant all on storage.objects to authenticated;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $$;`);
for (const f of ['stage1_people', 'stage2_school', 'stage3_teaching', 'stage3_teaching_score_upsert', 'stage4_fees', 'stage4_repeat_payment', 'stage5_cbt', 'stage6_second_code', 'stage7_fixes', 'stage8_bookings', 'stage9_staff'])
  try { await db.exec(fs.readFileSync(new URL(`migrations/${f}.sql`, dir), 'utf8')); } catch (e) { console.log('FAILED to run', f, e.message, e.position || '', e.where || ''); process.exit(1); }

const sql = async (q, v) => (await db.query(q, v)).rows;
const P = {}, make = async (key, role, extra = {}) => {
  const id = P[key] = (await sql('insert into auth.users(email) values ($1) returning id', [key + '@example.com']))[0].id;
  await sql('select public.people_create(null, $1, $2, $3)', [id, role === 'student' ? 'SBC-2026-' + key : null, { role, full_name: 'Test ' + key, email: key + '@example.com', phone: '0800 000 0000', address: '1 Test Street', ...extra }]);
  await sql('update public.profiles set must_change_password = false where id = $1', [id]);
};
await make('admin', 'admin'); await make('admin2', 'admin'); await make('staff', 'staff'); await make('staff2', 'staff'); await make('teacher', 'teacher'); await make('teacher2', 'teacher');
await make('ada', 'student', { date_of_birth: '2003-05-10' }); await make('ben', 'student', { date_of_birth: '2014-05-10', guardian: { name: 'Test Guardian', relationship: 'Mother', phone: '0800 000 0009', consent: true } });
// one query as one person: { rows } or { error }
const as = async (who, q, v, aal = 'aal1') => {
  try { return await db.transaction(async x => { await x.query("select set_config('request.jwt.claims', $1, true)", [who ? JSON.stringify({ sub: P[who], aal }) : '']); await x.exec(`set local role ${who ? 'authenticated' : 'anon'}`); const r = await x.query(q, v); return { rows: r.rows, n: r.affectedRows }; }); }
  catch (e) { return { error: e.message, rows: [], n: 0 }; }
};
const yes = async (m, who, q, v) => { const r = await as(who, q, v); t(m, !r.error, r); return r.rows[0]; };
const no = async (m, who, q, v, why) => { const r = await as(who, q, v); t(m, r.error ? !why || why.test(r.error) : r.n === 0 && !r.rows.length, r); };
const count = async (who, table, aal) => { const r = await as(who, `select count(*)::int n from ${table}`, [], aal); return r.error ? 0 : r.rows[0].n; };

const prog = (await yes('admin adds a programme', 'admin', "insert into programmes(name) values ('Design') returning id")).id, course = (await yes('and a course', 'admin', "insert into courses(programme_id,title) values ($1,'Graphics') returning id", [prog])).id;
const cls = (await yes('and a class', 'admin', "insert into classes(course_id,name,starts_on,ends_on) values ($1,'Group A','2026-01-01','2027-12-01') returning id", [course])).id;
await yes('teacher assigned', 'admin', 'insert into class_teachers values ($1,$2)', [cls, P.teacher]);
const en = (await yes('student enrolled', 'admin', 'select enrol_student($1,$2,5000000,null) id', [cls, P.ada])).id;
await as(null, "insert into bookings(ref,service,name,phone) values ('SB-ABCDEF','Studio','Visitor','0800 000 0001')");

// ---- staff: what the front desk can and cannot reach
t('staff see students, classes and bookings', await count('staff', 'students') === 2 && await count('staff', 'classes') === 1 && await count('staff', 'bookings') === 1 && await count('staff', 'enrolments') === 1);
t('staff see only their own private details', await count('staff', 'profile_private') === 1);
for (const x of ['guardians', 'charges', 'payments', 'activity_log', 'scores', 'assessments', 'submissions', 'cbt_questions', 'cbt_attempts', 'payment_notices', 'certificates', 'student_notes']) t(`staff cannot read ${x}`, await count('staff', x) === 0);
t('staff see only their own role', await count('staff', 'user_roles') === 1);
let r = await as('staff', 'select * from front_desk_list()'); t('the front desk list has people and the guardian phone', r.rows.length === 4 && r.rows.some(x => x.guardian_phone === '0800 000 0009') && !('address' in r.rows[0]) && !('date_of_birth' in r.rows[0]), r);
for (const w of ['teacher', 'ada']) t(`${w} gets an empty front desk list`, (await as(w, 'select * from front_desk_list()')).rows.length === 0);
await no('a visitor cannot call it', null, 'select * from front_desk_list()', [], /denied/);
r = await as('staff', "update bookings set status='accepted' returning handled_by"); t('staff accept a booking, under their own name', r.rows[0]?.handled_by === P.staff, r);
for (const w of ['teacher', 'ada']) t(`${w} cannot read bookings`, await count(w, 'bookings') === 0);
for (const [m, q, v] of [['make themselves admin', "insert into user_roles values ($1,'admin')", [P.staff]], ['record a payment', "insert into payments(student_id,amount,method) values ($1,100,'cash')", [P.ada]], ['add a class', "insert into classes(course_id,name,starts_on,ends_on) values ($1,'X1','2026-01-01','2026-02-01')", [course]],
  ['enrol a student', 'insert into enrolments(class_id,student_id) values ($1,$2)', [cls, P.ben]], ['post an announcement', "insert into announcements(title,body,audience) values ('Hey','Hey','everyone')", []], ['issue a certificate', 'select issue_certificate($1)', [en]], ['change a student', "update students set status='withdrawn' where profile_id=$1", [P.ada]], ['take a backup', 'select record_backup()', []]]) await no('staff cannot ' + m, 'staff', q, v);
await yes('admin posts to staff', 'admin', "insert into announcements(title,body,audience) values ('Staff news','Meeting','staff')");
t('only staff and admins read it', await count('staff', 'announcements') === 1 && await count('teacher', 'announcements') === 0 && await count('ada', 'announcements') === 0);

// ---- second code
await sql("insert into auth.mfa_factors values ($1,'verified')", [P.staff2]);
t('staff with a second code see nothing on the password alone', await count('staff2', 'students') === 0 && await count('staff2', 'bookings') === 0 && (await as('staff2', 'select * from front_desk_list()')).rows.length === 0 && (await as('staff2', 'select my_code_state() s')).rows[0].s === 'code');
t('and everything with it', await count('staff2', 'students', 'aal2') === 2);

// ---- tasks
const task = (await yes('admin gives staff a task', 'admin', "insert into tasks(title,assigned_to) values ('Call parents',$1) returning id", [P.staff])).id;
await no('nobody gives a task to a student', 'admin', "insert into tasks(title,assigned_to) values ('Bad',$1)", [P.ada], /active teacher or staff/);
await no('staff cannot give others a task', 'staff', "insert into tasks(title,assigned_to) values ('Bad',$1)", [P.teacher]);
await no('students cannot add tasks', 'ada', "insert into tasks(title,assigned_to) values ('Bad',$1)", [P.ada]);
r = await as('staff', "update tasks set status='done' where id=$1 returning done_at", [task]); t('staff finish it', !!r.rows[0]?.done_at, r);
await no('but cannot reword it', 'staff', "update tasks set title='Easier' where id=$1", [task], /Only the office/); await no('or delete it', 'staff', 'delete from tasks where id=$1', [task]);
const own = (await yes('staff note their own task', 'staff', "insert into tasks(title,assigned_to) values ('Mine',$1) returning id", [P.staff])).id;
await yes('and may reword it', 'staff', "update tasks set title='Mine 2' where id=$1 returning id", [own]); await no('but not hand it to someone else', 'staff', 'update tasks set assigned_to=$2 where id=$1', [own, P.teacher]);
t('teachers do not see it', await count('teacher', 'tasks') === 0);

// ---- hours
await no('cannot leave before arriving', 'staff', 'select sign_work(true)', [], /not signed in/); await yes('staff arrive', 'staff', 'select sign_work(false)'); await no('only once', 'staff', 'select sign_work(false)', [], /already/);
await sql("update work_hours set came_in = came_in - interval '1 minute'"); await yes('staff leave', 'staff', 'select sign_work(true)'); await yes('and come back', 'staff', 'select sign_work(false)');
await no('students have no hours', 'ada', 'select sign_work(false)'); await no('nobody types their own hours', 'staff', "update work_hours set came_in = now() - interval '5 hours'"); await no('or adds a day', 'staff', "insert into work_hours(profile_id,day) values ($1,'2026-01-01')", [P.staff]);
await yes('admin corrects them', 'admin', "update work_hours set came_in = came_in - interval '1 hour' returning id"); t('which is logged', (await sql("select 1 from activity_log where table_name='work_hours' and actor_id=$1", [P.admin])).length === 1);
t('colleagues do not see hours', await count('teacher', 'work_hours') === 0);

// ---- leave
const L = "insert into leave_requests(kind,starts_on,ends_on) values ('annual', current_date + $1::int, current_date + $2::int) returning id";
const leave = (await yes('teacher asks for leave', 'teacher', L, [10, 12])).id;
await no('not twice for the same days', 'teacher', L, [12, 14], /already asked/); await no('students cannot ask', 'ada', L, [1, 2]); await no('cannot start approved', 'teacher', "insert into leave_requests(kind,starts_on,ends_on,status) values ('annual',current_date+40,current_date+41,'approved')");
await no('cannot approve their own', 'teacher', "update leave_requests set status='approved' where id=$1", [leave], /Someone else/); await no('staff cannot approve it', 'staff', "update leave_requests set status='approved' where id=$1", [leave]);
r = await as('admin', "update leave_requests set status='approved' where id=$1 returning decided_by_name", [leave]); t('admin approves', r.rows[0]?.decided_by_name === 'Test admin', r);
await yes('teacher cancels before it starts', 'teacher', "update leave_requests set status='cancelled' where id=$1 returning id", [leave]); await no('admin cannot revive it', 'admin', "update leave_requests set status='approved' where id=$1", [leave], /cancelled/);

// ---- help desk
const q1 = crypto.randomUUID(), askIt = [q1, 'fees', 'My receipt', 'I need my receipt'];
await yes('student asks', 'ada', 'select ask_office($1,$2,$3,$4)', askIt); await yes('sending twice is harmless', 'ada', 'select ask_office($1,$2,$3,$4)', askIt); t('and saves once', await count('ada', 'help_requests') === 1 && await count('ada', 'help_messages') === 1);
t('other students and teachers do not see it', await count('ben', 'help_requests') === 0 && await count('ben', 'help_messages') === 0 && await count('teacher', 'help_requests') === 0 && await count('teacher', 'help_messages') === 0);
await no('others cannot reply', 'ben', "insert into help_messages(request_id,body) values ($1,'hi')", [q1]); await no('teachers cannot reply to a student', 'teacher', "insert into help_messages(request_id,body) values ($1,'hi')", [q1]);
r = await as('staff', "insert into help_messages(request_id,body) values ($1,'Here it is') returning from_office, author_name", [q1]); t('staff reply as the office', r.rows[0]?.from_office === true && r.rows[0].author_name === 'Test staff', r);
t('it shows as answered', (await sql('select status from help_requests'))[0].status === 'answered'); await no('student cannot close or flag', 'ada', "update help_requests set status='closed'"); await no('or fake an office reply', 'ada', "insert into help_messages(request_id,body,from_office) values ($1,'x',true)", [q1]);
await yes('student writes back', 'ada', "insert into help_messages(request_id,body) values ($1,'Thanks')", [q1]); t('it opens again', (await sql('select status from help_requests'))[0].status === 'open');
await yes('staff close it', 'staff', "update help_requests set status='closed' returning id"); await no('no replies after that', 'ada', "insert into help_messages(request_id,body) values ($1,'More')", [q1], /closed/);
await no('messages cannot be edited', 'staff', "update help_messages set body='x'"); await no('or deleted', 'admin', 'delete from help_messages');
for (let i = 0; i < 7; i++) await as('ada', 'select ask_office($1,$2,$3,$4)', [crypto.randomUUID(), 'other', 'More', 'More']); await no('a flood is stopped', 'ada', 'select ask_office($1,$2,$3,$4)', [crypto.randomUUID(), 'other', 'More', 'More'], /several requests/);

// ---- payment notices
const N = "insert into payment_notices(amount,method,reference,paid_on) values (2000000,'transfer',$1,current_date - 1) returning id";
const pay = (await yes('student says they paid', 'ada', N, ['REF-001'])).id; await no('teachers cannot', 'teacher', N, ['REF-009']); await no('cannot confirm their own', 'ada', 'select confirm_notice($1)', [pay]); await no('or set it', 'ada', "update payment_notices set status='confirmed'");
await no('staff cannot confirm', 'staff', 'select confirm_notice($1)', [pay]); t('it does not change the balance yet', (await as('ada', 'select balance from student_balances')).rows[0].balance == 5000000); await no('admin cannot skip the receipt', 'admin', "update payment_notices set status='confirmed' where id=$1", [pay], /Confirm it or decline/);
await yes('admin confirms', 'admin', 'select confirm_notice($1)', [pay]); r = await as('ada', 'select receipt_no, received_by_name from payments'); t('which makes a receipt', /^RCP-/.test(r.rows[0]?.receipt_no) && r.rows[0].received_by_name === 'Test admin', r); t('and lowers the balance', (await as('ada', 'select balance from student_balances')).rows[0].balance == 3000000);
await no('not twice', 'admin', 'select confirm_notice($1)', [pay], /already dealt/); const dup = (await yes('same reference again', 'ada', N, ['ref-001 '])).id; await no('is caught', 'admin', 'select confirm_notice($1)', [dup], /already on receipt/);
await no('declining needs a reason', 'admin', "update payment_notices set status='declined' where id=$1", [dup], /Tell the student/); await yes('admin declines', 'admin', "update payment_notices set status='declined', note='Sent twice' where id=$1 returning id", [dup]); t('other students see nothing', await count('ben', 'payment_notices') === 0);
const F = "insert into storage.objects values ('payment-proofs',$1)"; await yes('student adds a proof', 'ada', F, [P.ada + '/a.jpg']); await no('not in another folder', 'ada', F, [P.ben + '/a.jpg']); t('only they and admins open it', await count('ada', 'storage.objects') === 1 && await count('admin', 'storage.objects') === 1 && await count('ben', 'storage.objects') === 0 && await count('staff', 'storage.objects') === 0 && await count('teacher', 'storage.objects') === 0);

// ---- certificates
await no('no certificate before completing', 'admin', 'select issue_certificate($1)', [en], /completed first/); await yes('student completes', 'admin', "update enrolments set status='completed' where id=$1 returning id", [en]); await no('students and teachers cannot issue', 'teacher', 'select issue_certificate($1)', [en]);
await yes('admin issues', 'admin', 'select issue_certificate($1)', [en]); await no('only one', 'admin', 'select issue_certificate($1)', [en], /already have/); const code = (await as('ada', 'select code from certificates')).rows[0]?.code; t('student sees it, others do not', /^[0-9A-F]{4}(-[0-9A-F]{4}){2}$/.test(code) && await count('ben', 'certificates') === 0, code);
r = await as(null, 'select * from verify_certificate($1)', [code.toLowerCase().replace(/-/g, ' ')]); t('anyone with the code can check it', r.rows[0]?.valid === true && Object.keys(r.rows[0]).length === 4, r); for (const x of ['', '%', code.slice(0, 6)]) t('a wrong code finds nothing: ' + x, (await as(null, 'select * from verify_certificate($1)', [x])).rows.length === 0); await no('visitors cannot list them', null, 'select * from certificates');
await no('withdrawing needs a reason', 'admin', "update certificates set revoke_reason=''", [], /reason/); await yes('admin withdraws', 'admin', "update certificates set revoke_reason='Wrong name' returning id"); t('and the check says so', (await as(null, 'select * from verify_certificate($1)', [code])).rows[0].valid === false); await yes('a new one can follow', 'admin', 'select issue_certificate($1)', [en]);

// ---- progress notes
const O = "insert into student_notes(class_id,student_id,body) values ($1,$2,'Doing well') returning id"; await yes('class teacher writes a note', 'teacher', O, [cls, P.ada]); await no('not about someone outside the class', 'teacher', O, [cls, P.ben], /not in the class/); await no('other teachers cannot', 'teacher2', O, [cls, P.ada]);
t('student, staff and other teachers cannot read it', await count('ada', 'student_notes') === 0 && await count('staff', 'student_notes') === 0 && await count('teacher2', 'student_notes') === 0 && await count('admin', 'student_notes') === 1);

// ---- suspended people and visitors
await sql("update profiles set status='suspended' where id=$1", [P.staff]); for (const x of ['students', 'bookings', 'tasks', 'work_hours', 'help_requests']) t('suspended staff lose ' + x, await count('staff', x) === 0);
for (const x of ['tasks', 'work_hours', 'leave_requests', 'help_requests', 'help_messages', 'payment_notices', 'certificates', 'student_notes']) await no('visitors cannot read ' + x, null, `select * from ${x}`, [], /denied/);

// ---- the go-live script still clears everything
await sql('delete from storage.objects'); await sql("insert into auth.mfa_factors values ($1,'verified'),($2,'verified')", [P.admin, P.admin2]);
const clear = fs.readFileSync(new URL('go-live/clear-test-data.sql', dir), 'utf8').replace("unlock text := 'locked'", "unlock text := 'clear test data'").replace(/test_emails text\[\] := array\[[\s\S]*?\]/, "test_emails text[] := array['staff@example.com','staff2@example.com','teacher@example.com','teacher2@example.com','ada@example.com','ben@example.com']").replace('array[]::text[]', "array['admin@example.com','admin2@example.com']");
await db.exec("set request.jwt.claims = ''"); try { await db.exec(clear); t('test data clears', (await sql('select (select count(*) from students) + (select count(*) from tasks) + (select count(*) from certificates) + (select count(*) from help_messages) n'))[0].n == 0 && (await sql('select 1 from profiles')).length === 2); } catch (e) { t('test data clears', false, e.message); }
console.log(bad ? `${bad} of ${n} FAILED` : `ALL ${n} PASSED`); process.exit(bad ? 1 : 0);
