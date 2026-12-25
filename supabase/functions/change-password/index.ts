// Anyone signed in: change their own password. Also ends the "temporary password" state.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const url = Deno.env.get('SUPABASE_URL')!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'], opts);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed.' });
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return reply(401, { error: 'Please sign in again.' });
    const { data: state, error } = await admin.rpc('account_state', { p_uid: who.user.id });
    if (error) throw error;
    if (state?.status !== 'active') return reply(403, { error: 'This account is not active. Please contact the office.' });

    // An account with a second code must have typed it, or a stolen password alone could lock the owner out.
    // The token was checked just above, so the level written inside it can be trusted.
    const aal = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal ?? 'aal1';
    if (aal !== 'aal2') {
      const { data: f, error: fe } = await admin.auth.admin.mfa.listFactors({ userId: who.user.id });
      if (fe) throw fe;
      if (f.factors.some((x) => x.status === 'verified')) return reply(403, { error: 'Sign in again with your second code.' });
    }

    const { current, password } = await req.json().catch(() => ({}));
    if (typeof current !== 'string' || typeof password !== 'string') return reply(400, { error: 'Fill in both passwords.' });
    if (password.length < 10) return reply(400, { error: 'Use at least 10 characters.' });
    if (password.length > 72) return reply(400, { error: 'Use 72 characters or fewer.' });
    if (password === current) return reply(400, { error: 'Choose a password different from the current one.' });

    // Prove they know the current password, not just that a device was left signed in.
    const visitor = createClient(url, JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')!)['default'], opts);
    const { error: wrong } = await visitor.auth.signInWithPassword({ email: who.user.email!, password: current });
    if (wrong) return reply(400, { error: wrong.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'The current password is not right.' });

    const { error: e1 } = await admin.auth.admin.updateUserById(who.user.id, { password });
    if (e1) return reply(400, { error: 'That password was not accepted. Try a longer or less common one.' });
    let e2;
    for (let i = 0; i < 3; i++) {
      ({ error: e2 } = await admin.rpc('people_password_event', { p_actor: who.user.id, p_uid: who.user.id, p_must_change: false }));
      if (!e2) break;
    }
    if (e2) {
      console.error(e2);
      return reply(500, { error: 'Your new password is saved, but one step did not finish. Sign out, then sign in with the new password.' });
    }
    return reply(200, { ok: true });
  } catch (e) {
    console.error(e);
    return reply(500, { error: 'Something went wrong on our side. Please try again.' });
  }
});
