// Pay online (pay.html). This page never decides a price: the payment function charges what the office has saved, or refuses.
{
  const API = 'https://ucahgvjnblbnykimaxet.supabase.co', KEY = 'sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp'; // the public key
  const at = s => document.querySelector(s), form = at('#pay-form'), sum = at('#y-sum'), go = at('#y-go'), error = at('#y-error'), done = at('#pay-done');
  const money = k => '₦' + (k / 100).toLocaleString('en-NG', { minimumFractionDigits: k % 100 ? 2 : 0 });
  const OFFLINE = 'We could not connect. Check your internet and try again, or call 0814 582 4216.';
  const el = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text }, more);
  const say = (kind, title, lines = []) => { sum.className = 'verdict ' + kind; sum.replaceChildren(...(title ? [el('h3', title), ...lines.map(l => el('p', l))] : [])); };
  const post = async (path, body) => {
    const r = await fetch(API + path, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error(OFFLINE); });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.error || 'Online payment is not available just now. Please call 0814 582 4216.');
    return j;
  };
  let due = 0, looked = ''; // what is about to be paid, in kobo, and the booking it belongs to
  const booking = () => form.kind.value === 'booking';
  const clean = () => { const c = form.booking.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^SB(?=.{6}$)/, ''); return c.length === 6 ? 'SB-' + c : ''; };
  const ready = k => { due = k; go.textContent = k ? `Pay ${money(k)} with Paystack` : 'Continue to Paystack'; };

  function course() {
    const o = form.item.selectedOptions[0], k = +o.dataset.kobo || 0;
    ready(k); k ? say('', o.textContent.replace(/, ₦[\d,]+$/, ''), [`Full course fee: ${money(k)}`]) : say('');
  }
  async function find() {
    const ref = clean(); ready(0); looked = '';
    if (!ref) return say('no', 'That reference is not complete', ['It looks like SB-ABC234. It was shown when you sent your request, and it is in your WhatsApp message.']);
    form.booking.value = ref; say('', 'Looking for your booking');
    let b; try { [b] = await post('/rest/v1/rpc/booking_to_pay', { p_ref: ref }); } catch (x) { if (booking() && clean() === ref) say('no', 'We could not check it just now', [x.message]); return; }
    if (!booking() || clean() !== ref) return; // they have moved on to something else
    if (!b) return say('no', 'We have no booking with that reference', ['Check each letter and number. If it is right, call us on 0814 582 4216.']);
    const day = b.on_date && new Date(b.on_date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const what = [b.service, [day, b.start_time?.slice(0, 5), b.hours && `${b.hours} hour${b.hours > 1 ? 's' : ''}`].filter(Boolean).join(', ')].filter(Boolean);
    if (b.paid) return say('yes', 'This booking is already paid', what);
    if (b.status === 'declined' || b.status === 'done') return say('no', 'This booking is closed', ['Call us on 0814 582 4216 if you think that is wrong.']);
    if (!b.amount) return say('', 'We have not confirmed the price yet', [...what, 'We will tell you on WhatsApp. You can pay here after that.']);
    looked = ref; ready(b.amount); say('yes', `${money(b.amount)} to pay`, what);
  }
  function kind() {
    document.querySelectorAll('[data-kind]').forEach(x => x.hidden = (x.dataset.kind === 'booking') !== booking());
    form.item.required = !booking(); form.booking.required = booking(); error.textContent = '';
    if (!booking()) course(); else { ready(0); say(''); if (clean()) find(); }
  }
  form.addEventListener('change', e => { if (e.target.name === 'kind') kind(); if (e.target === form.item) course(); });
  form.booking.addEventListener('input', () => { looked = ''; ready(0); say(''); });
  form.booking.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
  at('#y-find').onclick = find;

  form.addEventListener('submit', async e => {
    e.preventDefault(); error.textContent = '';
    if (booking() && looked !== clean()) await find();
    if (!due) { (booking() ? form.booking : form.item).focus(); error.textContent = booking() ? 'There is nothing to pay on that reference yet.' : 'Choose a course first.'; return; }
    const label = go.textContent; go.disabled = true; go.textContent = 'Opening Paystack';
    try {
      const { url } = await post('/functions/v1/paystack', { action: 'start', amount: due, name: form.name.value.trim(), email: form.email.value.trim(), phone: form.phone.value.trim(), ...(booking() ? { booking: looked } : { item: form.item.value }) });
      if (!/^https:\/\/[a-z.-]*paystack\.(com|co)\//.test(url)) throw new Error(OFFLINE);
      location.href = url;
    } catch (x) { error.textContent = x.message; go.disabled = false; go.textContent = label; }
  });
  addEventListener('pageshow', e => { if (e.persisted) { go.disabled = false; kind(); } }); // back from Paystack without paying

  // ---- back from Paystack ----
  const given = new URLSearchParams(location.search), paid = given.get('reference') || given.get('trxref');
  const show = (title, lines, acts) => {
    const box = el('div', '', { className: 'acts' }); box.append(...acts);
    done.replaceChildren(el('h2', title), ...lines.map(l => el('p', l)), box); form.hidden = true; done.hidden = false; done.focus({ preventScroll: true });
  };
  const again = () => el('button', 'Check again', { className: 'btn', type: 'button', onclick: () => check() });
  const retry = () => el('a', 'Go back and pay', { className: 'btn', href: 'pay.html' });
  async function check(tries = 4) {
    show('Checking your payment', ['This takes a few seconds. Please keep this page open.'], []);
    let r; try { r = await post('/functions/v1/paystack', { action: 'check', reference: paid }); }
    catch (x) { return show('We could not check your payment', [x.message, `Do not pay again until we have checked. Your payment reference is ${paid}.`], [again()]); }
    if (r.status === 'waiting' && tries > 1) { await new Promise(w => setTimeout(w, 4000)); return check(tries - 1); }
    if (r.status === 'waiting') return show('Your payment is still being processed', [`Do not pay again. Your payment reference is ${paid}.`], [again()]);
    if (r.status === 'unpaid') return show('This payment did not go through', ['Nothing was paid with this reference. If your bank shows a debit, call us on 0814 582 4216 before you try again.', `Payment reference: ${paid}`], [retry()]);
    const text = `Hello SB Creative Hub, I have paid ${money(r.amount)} for ${r.description}. Payment reference: ${paid}`;
    const tell = el('a', 'Tell us on WhatsApp', { className: 'btn', href: `https://wa.me/2348145824216?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' });
    const print_ = el('button', 'Print this page', { className: 'btn white', type: 'button', onclick: () => print() });
    if (r.status === 'review') return show('We received your payment', [`${money(r.amount)} for ${r.description}. Something does not match our records, so our office will look at it. Please send us a message.`, `Payment reference: ${paid}`], [tell, print_]);
    show('Payment received. Thank you', [...(r.test ? ['This was a test. No real money was taken.'] : []), `${money(r.amount)} for ${r.description}.`, `Payment reference: ${paid}`, r.course ? 'Send us a message so that we can register you and agree your start date.' : 'Your booking is confirmed and paid.'], [tell, print_]);
  }
  if (paid) check();
  else {
    if (given.has('booking')) { form.kind.value = 'booking'; form.booking.value = given.get('booking'); }
    else if (given.get('item') && [...form.item.options].some(o => o.value === given.get('item'))) form.item.value = given.get('item');
    kind();
  }
}
