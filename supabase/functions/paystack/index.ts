// Online payments. Three jobs: start a payment, check one, and listen to Paystack (the webhook).
// The secret key stays in Supabase, under Edge Functions, Secrets, as PAYSTACK_SECRET_KEY. Never put it in the website.
// Deploy with "Verify JWT" OFF: visitors have no account, and Paystack proves itself with a signature instead.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false, autoRefreshToken: false } });

// Uses PAYSTACK_SECRET_KEY, or any other secret with PAYSTACK in its name that holds a secret key.
const SECRET = [Deno.env.get('PAYSTACK_SECRET_KEY'), ...Object.entries(Deno.env.toObject()).filter(([k]) => /paystack/i.test(k)).map(([, v]) => v)]
  .map((v) => (v ?? '').trim()).find((v) => /^sk_(live|test)_/.test(v)) ?? '';

// Where Paystack sends people back to. A secret called SITE_URL can add one more address, for example a temporary one.
const HOME = 'https://sbcreativehub.com';
const SITES = [HOME, 'https://www.sbcreativehub.com', 'http://localhost:4173', 'http://127.0.0.1:4173', (Deno.env.get('SITE_URL') ?? '').trim().replace(/\/$/, '')].filter(Boolean);

class UserError extends Error {}
const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw error.message.startsWith('USER: ') ? new UserError(error.message.slice(6)) : new Error(error.message);
  return data;
};

async function paystack(path: string, body?: unknown) {
  const r = await fetch('https://api.paystack.co' + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.status) throw new Error(`Paystack ${path.split('/')[2]} ${r.status}: ${j.message ?? ''}`);
  return j.data;
}
// d is a transaction exactly as Paystack describes it.
const finish = async (d: { reference: string; amount: number; currency: string; channel: string; domain: string }) =>
  must(await admin.rpc('pay_finish', { p_reference: d.reference, p_amount: d.amount, p_currency: d.currency, p_channel: d.channel, p_test: d.domain === 'test' }));

async function signed(raw: string, given: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-512' }, false, ['verify']);
  if (!/^[0-9a-f]{128}$/i.test(given)) return false;
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(given.match(/../g)!, (h) => parseInt(h, 16)), new TextEncoder().encode(raw));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed.' });
  try {
    if (!SECRET) throw new Error('No Paystack secret key. Add PAYSTACK_SECRET_KEY under Edge Functions, Secrets.');
    const raw = await req.text(), signature = req.headers.get('x-paystack-signature');

    // Paystack telling us about a payment, even if the customer closed the page.
    if (signature !== null) {
      if (!await signed(raw, signature)) return reply(401, { error: 'Bad signature.' });
      const e = JSON.parse(raw);
      if (e.event === 'charge.success') await finish(e.data); // an unknown reference is ignored
      return reply(200, { ok: true });
    }

    let body; try { body = JSON.parse(raw); } catch { throw new UserError('Please try again.'); }
    if (body?.action === 'start') {
      const reference = 'SBP-' + [...crypto.getRandomValues(new Uint8Array(12))].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
      const text = (v: unknown) => String(v ?? '').trim();
      const o = must(await admin.rpc('pay_start', { p: { reference, name: text(body.name), email: text(body.email), phone: text(body.phone), amount: Number.isSafeInteger(body.amount) ? body.amount : 0,
        ...(body.booking ? { booking: text(body.booking) } : { item: text(body.item) }) } }));
      const from = req.headers.get('origin') ?? '';
      const d = await paystack('/transaction/initialize', { email: o.email, amount: o.amount, currency: 'NGN', reference,
        callback_url: `${SITES.includes(from) ? from : HOME}/pay.html`,
        metadata: { custom_fields: [['Paying for', 'item', o.description], ['Name', 'name', o.name], ['Phone', 'phone', o.phone]].map(([display_name, variable_name, value]) => ({ display_name, variable_name, value })) } });
      return reply(200, { url: d.authorization_url });
    }
    if (body?.action === 'check') {
      const ref = String(body.reference ?? '');
      if (!/^SBP-[0-9A-F]{24}$/.test(ref)) throw new UserError('That payment reference is not one of ours.');
      const d = await paystack('/transaction/verify/' + ref);
      if (d.status !== 'success') return reply(200, { status: ['failed', 'abandoned', 'reversed'].includes(d.status) ? 'unpaid' : 'waiting' });
      const done = await finish(d);
      return done ? reply(200, done) : reply(404, { error: 'That payment reference is not one of ours.' });
    }
    throw new UserError('Please try again.');
  } catch (e) {
    if (e instanceof UserError) return reply(400, { error: e.message });
    console.error((e as Error).message);
    return reply(500, { error: 'Online payment is not working just now. You have not been charged by this step. Please try again, or call 0814 582 4216.' });
  }
});
