// Office only: create accounts, edit people, reset passwords, suspend and restore.
// Every action first checks that the caller is an active admin.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false, autoRefreshToken: false } });

// Students without an email sign in with their student ID, stored as this address. It can never receive mail.
const idEmail = (no: string) => `${no.toLowerCase()}@students.portal.invalid`;

// Easy to read aloud: no 0/O, 1/l/I.
function tempPassword() {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  while (out.length < 12) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0];
    if (n < 248) out += set[n % 31];
  }
  return out.replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');
}

class UserError extends Error {}
function check(error: { message: string } | null) {
  if (!error) return;
  const m = error.message;
  if (m.startsWith('USER: ')) throw new UserError(m.slice(6));
  if (/already.*registered|already exists/i.test(m)) throw new UserError('That email already has an account.');
  if (/phone_check/.test(m)) throw new UserError('Check the phone number. Use digits only, for example 0803 000 0000.');
  if (/guardians|relationship/.test(m)) throw new UserError('Fill in the guardian\'s name, relationship and phone number.');
  if (/full_name/.test(m)) throw new UserError('Enter the person\'s full name.');
  if (/date_of_birth|date\/time/.test(m)) throw new UserError('Check the date of birth.');
  throw new Error(m);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed.' });
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return reply(401, { error: 'Please sign in again.' });
    const actor = who.user.id;
    // The token was checked just above, so the level written inside it can be trusted.
    const aal = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal ?? 'aal1';
    const { data: state, error: stateError } = await admin.rpc('admin_state', { p_uid: actor, p_aal: aal });
    check(stateError);
    if (state === 'code' || state === 'setup') return reply(403, { error: 'Sign in again with your second code.' });
    if (state !== 'ok') return reply(403, { error: 'Only the office can do this.' });

    const body = await req.json().catch(() => ({}));
    const p = body.person ?? {};

    if (body.action === 'create') {
      if (!['student', 'teacher', 'staff', 'admin'].includes(p.role)) throw new UserError('Choose student, teacher, staff or admin.');
      const email = String(p.email ?? '').trim().toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Check the email address.');
      if (email.endsWith('.invalid')) throw new UserError('Check the email address.');
      if (!email && p.role !== 'student') throw new UserError('Teachers, staff and admins need an email address.');
      let studentNo: string | null = null;
      if (p.role === 'student') {
        const { data, error } = await admin.rpc('next_student_no');
        check(error);
        studentNo = data as string;
      }
      const password = tempPassword();
      const { data: made, error } = await admin.auth.admin.createUser({
        email: email || idEmail(studentNo!), password, email_confirm: true,
      });
      check(error);
      const id = made.user!.id;
      const { error: dbError } = await admin.rpc('people_create',
        { p_actor: actor, p_uid: id, p_student_no: studentNo, p: { ...p, email } });
      if (dbError) {
        await admin.auth.admin.deleteUser(id); // leave nothing half made
        check(dbError);
      }
      return reply(200, { id, student_no: studentNo, sign_in: email || studentNo, password });
    }

    const id = String(body.id ?? '');
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new UserError('That person was not found.');

    if (body.action === 'update') {
      const { error } = await admin.rpc('people_update', { p_actor: actor, p_uid: id, p });
      check(error);
      return reply(200, { ok: true });
    }
    if (body.action === 'reset') {
      if (id === actor) throw new UserError('Change your own password on the My account page.');
      // Lock first, so the old password stops being useful even if the next step fails.
      const { error } = await admin.rpc('people_password_event', { p_actor: actor, p_uid: id, p_must_change: true });
      check(error);
      const password = tempPassword();
      const { error: e2 } = await admin.auth.admin.updateUserById(id, { password });
      check(e2);
      return reply(200, { password });
    }
    if (body.action === 'status') {
      if (!['active', 'suspended', 'left'].includes(body.status)) throw new UserError('Unknown status.');
      const { error } = await admin.rpc('people_set_status', { p_actor: actor, p_uid: id, p_status: body.status });
      check(error);
      const { error: e2 } = await admin.auth.admin.updateUserById(id,
        { ban_duration: body.status === 'active' ? 'none' : '876000h' });
      check(e2);
      return reply(200, { ok: true });
    }
    if (body.action === 'remove_code') {
      if (id === actor) throw new UserError('Change your own code on the My account page.');
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
      check(error);
      if (!data!.factors.length) throw new UserError('They have not set up a second code.');
      for (const f of data!.factors) check((await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id })).error);
      check((await admin.rpc('people_code_removed', { p_actor: actor, p_uid: id })).error);
      return reply(200, { ok: true });
    }
    throw new UserError('Unknown action.');
  } catch (e) {
    if (e instanceof UserError) return reply(400, { error: e.message });
    console.error(e);
    return reply(500, { error: 'Something went wrong on our side. Please try again.' });
  }
});
