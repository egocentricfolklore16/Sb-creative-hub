// Checks stage 10 (online payments): the database rules and the real "paystack" function, with a pretend Paystack.
// Runs in a throwaway database in memory. It never connects to the real portal or to Paystack. Needs Node 22.13 or newer.
// Run:  npm install --no-save @electric-sql/pglite   then   node supabase/test-payments.mjs
import fs from 'node:fs';
import { createHmac } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
const { PGlite } = await import(process.env.PGLITE || '@electric-sql/pglite');
const dir = new URL('./', import.meta.url), db = new PGlite(), read = f => fs.readFileSync(new URL(f, dir), 'utf8');
let bad = 0, n = 0; const t = (m, ok, x = '') => { n++; if (!ok) { bad++; console.log('FAIL', m, JSON.stringify(x)?.slice(0, 300)); } };
await db.exec(read('test-staff.mjs').match(/await db\.exec\(`(create role anon;[\s\S]*?)`\);/)[1]); // the same stand-in for Supabase
for (const f of ['stage1_people', 'stage2_school', 'stage3_teaching', 'stage3_teaching_score_upsert', 'stage4_fees', 'stage4_repeat_payment', 'stage5_cbt', 'stage6_second_code', 'stage7_fixes', 'stage8_bookings', 'stage9_staff']) await db.exec(read(`migrations/${f}.sql`));
await db.exec("insert into public.bookings(ref,service,name,phone) values ('SB-OLDREF','Before stage 10','Visitor','0800 000 0001')");
await db.exec(read('run-stage10.sql'));
try { await db.exec(read('run-stage10.sql')); t('running it twice is refused', false); } catch (e) { t('running it twice is refused', /ALREADY DONE/.test(e.message), e.message); await db.exec('rollback'); }
await db.exec(read('course-prices.sql'));

const sql = async (q, v) => (await db.query(q, v)).rows, P = {};
for (const role of ['admin', 'staff', 'student']) {
  P[role] = (await sql('insert into auth.users(email) values ($1) returning id', [role + '@example.com']))[0].id;
  await sql('select public.people_create(null, $1, $2, $3)', [P[role], role === 'student' ? 'SBC-2026-1' : null, { role, full_name: 'Test ' + role, email: role + '@example.com', phone: '0800 000 0000', address: '1 Test Street', ...(role === 'student' ? { date_of_birth: '2000-01-01' } : {}) }]);
  await sql('update public.profiles set must_change_password = false where id = $1', [P[role]]);
}
const as = async (who, q, v) => {
  try { return await db.transaction(async x => { await x.query("select set_config('request.jwt.claims', $1, true)", [P[who] ? JSON.stringify({ sub: P[who], aal: 'aal1' }) : '']); await x.exec(`set local role ${P[who] ? 'authenticated' : who}`); const r = await x.query(q, v); return { rows: r.rows, n: r.affectedRows }; }); }
  catch (e) { return { error: e.message, rows: [], n: 0 }; }
};

// ---- the real function, loaded with pretend parts ----
const KEY = 'sk_test_' + 'x'.repeat(20), env = { SUPABASE_URL: 'http://db', SUPABASE_SECRET_KEYS: '{"default":"k"}', MY_PAYSTACK_KEY: KEY };
let handler, sent = [], bank = {}, down = false; console.error = () => {};
globalThis.Deno = { env: { get: k => env[k], toObject: () => env }, serve: f => { handler = f; } };
globalThis.__client = () => ({ rpc: async (name, args) => {
  const keys = Object.keys(args), r = await as('service_role', `select to_jsonb(x) j from public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(',')}) x`, Object.values(args));
  return r.error ? { data: null, error: { message: r.error } } : { data: r.rows[0]?.j ?? null, error: null }; } });
globalThis.fetch = async (url, o = {}) => {
  if (down) return new Response('oops', { status: 503 });
  sent.push({ url, o }); const path = new URL(url).pathname;
  if (o.headers.Authorization !== `Bearer ${KEY}`) return Response.json({ status: false }, { status: 401 });
  if (path === '/transaction/initialize') { const b = JSON.parse(o.body); bank[b.reference] = { reference: b.reference, amount: b.amount, currency: b.currency, status: 'abandoned', channel: 'card', domain: 'test' }; return Response.json({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc' } }); }
  const d = bank[path.split('/').pop()]; return d ? Response.json({ status: true, data: d }) : Response.json({ status: false, message: 'not found' }, { status: 404 });
};
const code = stripTypeScriptTypes(read('functions/paystack/index.ts')).replace(/import \{ createClient \}.*\n/, 'const createClient = globalThis.__client;\n');
await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const post = async (body, headers = {}) => { const r = await handler(new Request('http://f/', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })); return { code: r.status, ...await r.json() }; };
const who = { name: 'Ada Obi', email: 'Ada@Example.com', phone: '0803 000 0000' }, start = (x, h) => post({ action: 'start', ...who, ...x }, h), last = () => JSON.parse(sent.filter(s => s.o.body).at(-1).o.body);
const hook = (event, data, key = KEY) => { const raw = JSON.stringify({ event, data }); return post(raw, { 'x-paystack-signature': createHmac('sha512', key).update(raw).digest('hex') }); };
const row = async ref => (await sql('select * from online_payments where reference=$1', [ref]))[0];
const course = 'it-starter-package', fee = 5000000;

// ---- courses
t('every priced course is on sale at its price', (await sql('select count(*)::int n from pay_items where on_sale'))[0].n === JSON.parse(read('../src/courses.json')).flatMap(p => p.courses).filter(c => c.fee).length);
let r = await start({ item: course, amount: fee }, { origin: 'https://sbcreativehub.com' }), a = last();
t('a course payment opens Paystack', r.code === 200 && r.url === 'https://checkout.paystack.com/abc' && a.amount === fee && a.currency === 'NGN' && a.callback_url === 'https://sbcreativehub.com/pay.html' && a.email === 'ada@example.com', [r, a]);
r = await start({ item: course, amount: 100 }); t('a visitor cannot choose the price', r.code === 400 && /price has changed/.test(r.error), r);
r = await start({ item: 'nothing-here', amount: 100 }); t('an unknown course is refused', r.code === 400, r);
for (const [k, v] of [['email', 'nope'], ['phone', 'abc'], ['name', ' ']]) { r = await start({ item: course, amount: fee, [k]: v }); t('bad ' + k + ' is refused', r.code === 400, r); }
await start({ item: course, amount: fee }, { origin: 'https://evil.example' }); t('people are only sent back to our own site', last().callback_url === 'https://sbcreativehub.com/pay.html');
r = await post({ action: 'check', reference: a.reference }); t('not paid yet', r.status === 'unpaid' && (await row(a.reference)).status === 'started', r);
r = await hook('charge.success', { ...bank[a.reference], status: 'success' }, 'sk_test_wrong'); t('a forged message is refused', r.code === 401 && (await row(a.reference)).status === 'started', r);
r = await post('{"event":"charge.success"}', { 'x-paystack-signature': '' }); t('so is an unsigned one', r.code === 401, r);
r = await hook('charge.failed', bank[a.reference]); t('a failed charge changes nothing', r.code === 200 && (await row(a.reference)).status === 'started', r);
bank[a.reference].status = 'success'; r = await hook('charge.success', bank[a.reference]); let o = await row(a.reference); t('a signed message marks it paid', r.code === 200 && o.status === 'paid' && +o.paid_amount === fee && o.is_test, [r, o]);
r = await hook('charge.success', bank[a.reference]); t('hearing it twice changes nothing', r.code === 200 && (await row(a.reference)).paid_at.getTime() === o.paid_at.getTime());
r = await post({ action: 'check', reference: a.reference }); t('the customer sees it was paid', r.status === 'paid' && r.course && r.amount === fee && !('email' in r) && !('name' in r), r);
r = await hook('charge.success', { reference: 'another-shop-1', amount: 1, currency: 'NGN', channel: 'card', domain: 'live' }); t("another shop's payment is ignored", r.code === 200, r);
r = await post({ action: 'check', reference: 'x' }); t('a wrong reference is refused', r.code === 400, r);
await start({ item: course, amount: fee }); let ref = last().reference; Object.assign(bank[ref], { status: 'success', amount: 100 }); r = await post({ action: 'check', reference: ref }); t('paying too little is flagged', r.status === 'review' && /less/.test((await row(ref)).note), r);
await start({ item: course, amount: fee }); ref = last().reference; Object.assign(bank[ref], { status: 'success', currency: 'USD' }); await post({ action: 'check', reference: ref }); t('so is another currency', (await row(ref)).status === 'review');
down = true; r = await start({ item: course, amount: fee }); t('Paystack being down gives a plain message', r.code === 500 && /not working/.test(r.error) && !/sk_/.test(JSON.stringify(r)), r); down = false;

// ---- bookings
const book = async ref => { const x = await as('anon', "insert into bookings(ref,service,on_date,start_time,hours,name,phone) values ($1,'Podcast studio',current_date+3,'10:00',2,'Visitor','0800 000 '||floor(random()*8999+1000))", [ref]); t('visitor books ' + ref, !x.error, x); };
const look = async ref => (await as('anon', 'select * from booking_to_pay($1)', [ref])).rows[0], price = (who, ref, amount, more = '') => as(who, `update bookings set amount=$2${more} where ref=$1 returning *`, [ref, amount]);
await book('SB-AAAAAA'); o = await look(' sb-aaaaaa'); t('a customer can look up their booking, without private details', o.service === 'Podcast studio' && o.amount === null && !o.paid && Object.keys(o).length === 7, o);
r = await start({ booking: 'SB-AAAAAA', amount: 1000000 }); t('no price, no payment', r.code === 400 && /not confirmed/.test(r.error), r);
r = await as('anon', "insert into bookings(ref,service,name,phone,amount) values ('SB-CHEAPX','Studio','Visitor','0800 000 0009',10000)"); t('a visitor cannot set a price', /denied/.test(r.error), r);
r = await price('staff', 'SB-AAAAAA', 1000000); t('front desk staff cannot either', /Only an admin/.test(r.error), r);
r = await as('admin', 'update bookings set paid_at=now()'); t('an admin cannot mark it paid by hand', /denied/.test(r.error), r);
r = await price('admin', 'SB-AAAAAA', 1500000); t('a price on a request that is not accepted stays hidden', !r.error && (await look('SB-AAAAAA')).amount === null, r);
r = await price('admin', 'SB-AAAAAA', 1000000, ", status='accepted'"); t('an admin accepts it at a price', r.rows[0]?.status === 'accepted' && r.rows[0].handled_by === P.admin, r); t('and the customer sees it', +(await look('SB-AAAAAA')).amount === 1000000);
r = await start({ booking: 'sb-aaaaaa', amount: 1000000 }); ref = last().reference; await start({ booking: 'SB-AAAAAA', amount: 1000000 }); const second = last().reference; t('they can pay it', r.code === 200 && last().amount === 1000000, r);
bank[ref].status = bank[second].status = 'success'; r = await post({ action: 'check', reference: ref }); t('and it is marked paid', r.status === 'paid' && !r.course && (await look('SB-AAAAAA')).paid, r); t('without losing who accepted it', (await sql("select handled_by from bookings where ref='SB-AAAAAA'"))[0].handled_by === P.admin);
await hook('charge.success', bank[second]); o = await row(second); t('paying twice is flagged for a refund', o.status === 'review' && /already paid/.test(o.note), o);
r = await start({ booking: 'SB-AAAAAA', amount: 1000000 }); t('a paid booking cannot be paid again', /already been paid/.test(r.error), r); r = await price('admin', 'SB-AAAAAA', 2000000); t('or repriced', /already been paid/.test(r.error), r);
await book('SB-BBBBBB'); await price('admin', 'SB-BBBBBB', 1000000, ", status='accepted'"); await start({ booking: 'SB-BBBBBB', amount: 1000000 }); ref = last().reference; await price('admin', 'SB-BBBBBB', 3000000); bank[ref].status = 'success'; await post({ action: 'check', reference: ref }); t('a price changed halfway is flagged', /price was changed/.test((await row(ref)).note) && !(await look('SB-BBBBBB')).paid);
r = await as('staff', "update bookings set status='done' where ref='SB-AAAAAA' returning status"); t('staff can still handle bookings', r.rows[0]?.status === 'done', r);

// ---- who can reach what
for (const w of ['anon', 'staff', 'student', 'service_role']) { r = await as(w, 'select * from online_payments'); t(`${w} cannot read online payments`, r.error || !r.rows.length, r); }
t('admins can', (await as('admin', 'select * from online_payments')).rows.length > 3);
r = await as('admin', 'update online_payments set handled=true where reference=$1 returning handled', [a.reference]); t('and tick them off', r.rows[0]?.handled, r); r = await as('admin', "update online_payments set status='paid'"); t('but not change them', /denied/.test(r.error), r);
for (const w of ['anon', 'student', 'staff', 'admin']) { for (const q of [`select pay_start('{}'::jsonb)`, "select pay_finish('x',1,'NGN','card',true)", 'select * from pay_items', 'select private.check_booking()']) { r = await as(w, q); t(`${w} cannot run: ${q}`, r.error, r); } }
for (let i = 0; i < 12; i++) r = await start({ item: course, amount: fee }); t('a flood is stopped', /Too many tries/.test(r.error), r);

// ---- the go-live script
const clear = read('go-live/clear-test-data.sql').replace("unlock text := 'locked'", "unlock text := 'clear test data'").replace(/test_emails text\[\] := array\[[\s\S]*?\]/, "test_emails text[] := array['staff@example.com','student@example.com']").replace('real_admins text[] := array[]::text[]', "real_admins text[] := array['admin@example.com','admin2@example.com']");
P.admin2 = (await sql("insert into auth.users(email) values ('admin2@example.com') returning id"))[0].id; await sql('select public.people_create(null, $1, null, $2)', [P.admin2, { role: 'admin', full_name: 'Test Two', email: 'admin2@example.com', phone: '0800 000 0000', address: '1 Test Street' }]); await sql('update profiles set must_change_password=false');
await sql("insert into auth.mfa_factors values ($1,'verified'),($2,'verified')", [P.admin, P.admin2]); await db.exec("set request.jwt.claims = ''");
await sql('update online_payments set is_test=false where reference=$1', [a.reference]); try { await db.exec(clear); t('it refuses once real money has come in', false); } catch (e) { t('it refuses once real money has come in', /Real money/.test(e.message), e.message); }
await sql('update online_payments set is_test=true'); try { await db.exec(clear); t('it clears test payments', (await sql('select (select count(*) from online_payments)+(select count(*) from bookings) n'))[0].n == 0 && (await sql('select count(*) n from pay_items'))[0].n > 0); } catch (e) { t('it clears test payments', false, e.message); }
console.log(bad ? `${bad} of ${n} FAILED` : `ALL ${n} PASSED`); process.exit(bad ? 1 : 0);
