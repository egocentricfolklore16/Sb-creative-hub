// Booking requests sent from the website. Uses helpers from the other portal files.
const BOOKING = { new: 'New', accepted: 'Accepted', declined: 'Declined', done: 'Done' };
const waNumber = p => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? '234' + d.slice(1) : d; };
const bookedFor = b => [b.on_date && date(b.on_date), b.start_time?.slice(0, 5), b.hours && `${b.hours} hour${b.hours > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'No date given';
// Stage 10 adds a price and a paid date. Until it has been run, bookings work as before.
const payHere = b => `https://sbcreativehub.com/pay.html?booking=${b.ref}`;
const reply = b => `https://wa.me/${waNumber(b.phone)}?text=${encodeURIComponent(`Hello ${first(b.name)}, this is SB Creative Hub about your request ${b.ref} (${b.service}, ${bookedFor(b)}). ${b.status === 'accepted' ? (b.paid_at ? 'It is confirmed and paid. Thank you.' : b.amount ? `It is confirmed. The price is ${naira(b.amount)}. You can pay online here: ${payHere(b)}` : 'It is confirmed.') : b.status === 'declined' ? 'Sorry, we cannot do this one.' : ''}`.trim())}`;

pages.bookings = async me => {
  const r = await db.from('bookings').select('*').order('created_at', { ascending: false }).limit(500);
  if (r.error?.code === 'PGRST205') return shell(me, 'Bookings', '', html`<section class="wrap"><p class="empty">Bookings are not switched on yet. Run stage8_bookings.sql in Supabase first. Until then, requests arrive on WhatsApp only.</p></section>`);
  const all = ask(r), office = me.roles.includes('admin'); let show = 'new';
  const canPrice = b => office && 'amount' in b && !b.paid_at && ['new', 'accepted'].includes(b.status);
  shell(me, 'Bookings', 'Requests from the website. Accept or decline one, then tell the person on WhatsApp.', html`<section class="wrap"><div class="tabs" role="group" aria-label="Show">${Object.entries(BOOKING).map(([k, t]) => html`<button type="button" data-k="${k}">${t} (<span></span>)</button>`)}</div><p class="msg" role="alert"></p><div class="ledger" id="list"></div></section>`);
  const draw = () => {
    document.querySelectorAll('.tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.k === show); $('span', b).textContent = all.filter(x => x.status === b.dataset.k).length; });
    const list = all.filter(b => b.status === show);
    if (show === 'accepted') list.sort((a, b) => (a.on_date || '9999').localeCompare(b.on_date || '9999') || (a.start_time || '').localeCompare(b.start_time || '')); // soonest first
    put($('#list'), list.length ? html`${list.map(b => html`<div data-id="${b.id}"><p><span>${b.service}${b.paid_at ? html` <span class="tag good">Paid ${naira(b.amount)}</span>` : b.amount ? html` <span class="tag">${naira(b.amount)}, not paid yet</span>` : ''}</span><b>${bookedFor(b)}</b></p>
      <p class="meta">${b.name}, <a href="tel:${b.phone}">${b.phone}</a>. ${b.ref}, sent ${when(b.created_at)}</p>${b.details ? html`<p class="meta body">${b.details}</p>` : ''}
      ${canPrice(b) ? html`<form data-price class="price">${moneyBox('amount', b.status === 'new' ? 'Price, then accept' : 'Price', b.amount, b.status === 'new' ? 'The customer can pay online once you accept.' : 'The customer can pay this online.')}${msg}<div><button class="btn">${b.status === 'new' ? 'Accept at this price' : b.amount ? 'Change the price' : 'Save the price'}</button></div></form>` : ''}
      <div class="acts" style="margin-top:12px">${{ new: [['accepted', canPrice(b) ? 'Accept without a price' : 'Accept'], ['declined', 'Decline']], accepted: [['done', 'Mark as done'], ['declined', 'Decline']], declined: [['new', 'Move back to new']], done: [['accepted', 'Move back to accepted']] }[b.status].map(([s, t], i) => html`<button type="button" class="btn${i || canPrice(b) || b.status === 'declined' || b.status === 'done' ? ' line' : ''}" data-to="${s}">${t}</button>`)}<a class="btn line" href="${reply(b)}" target="_blank" rel="noopener">Reply on WhatsApp</a></div></div>`)}`
      : html`<p class="empty">${show === 'new' ? 'No new requests.' : `Nothing under ${BOOKING[show]} yet.`}</p>`);
  };
  // Setting a price. A new request is accepted in the same step, so the pay link works straight away.
  $('#list').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target, b = all.find(x => x.id === form.closest('[data-id]').dataset.id), m = $('main .msg'), own = $('.msg', form), go = $('button', form);
    go.disabled = true; own.textContent = m.textContent = ''; m.className = 'msg';
    try {
      const amount = kobo(form.amount.value); if (amount < 10000) throw new Error('The lowest price is ₦100.');
      Object.assign(b, ask(await db.from('bookings').update({ amount, ...(b.status === 'new' ? { status: 'accepted' } : {}) }).eq('id', b.id).eq('status', b.status).select('*').single()));
      m.className = 'msg ok'; put(m, html`${b.service} for ${b.name}: ${naira(b.amount)}. <a href="${reply(b)}" target="_blank" rel="noopener">Send them the pay link on WhatsApp</a>`); draw(); m.scrollIntoView({ block: 'center' });
    } catch (x) { own.textContent = x.message; go.disabled = false; }
  });
  $('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) { show = b.dataset.k; draw(); } };
  $('#list').onclick = async e => {
    const to = e.target.dataset.to; if (!to) return;
    const b = all.find(x => x.id === e.target.closest('[data-id]').dataset.id), m = $('main .msg');
    e.target.disabled = true; m.textContent = ''; m.className = 'msg';
    try {
      Object.assign(b, ask(await db.from('bookings').update({ status: to }).eq('id', b.id).eq('status', b.status).select('*').single()));
      if (to === 'accepted' || to === 'declined') { m.className = 'msg ok'; put(m, html`${b.service} for ${b.name}: ${BOOKING[to].toLowerCase()}. <a href="${reply(b)}" target="_blank" rel="noopener">Tell them on WhatsApp</a>`); }
      draw();
    } catch (x) { m.textContent = x.message; e.target.disabled = false; }
  };
  draw();
};

// ---------- money paid on the website through Paystack ----------
const feesBefore = pages.fees;
pages.fees = async me => {
  await feesBefore(me);
  const r = await db.from('online_payments').select('*').order('created_at', { ascending: false }).limit(300);
  if (r.error?.code === 'PGRST205') return; // stage 10 has not been run yet
  const all = ask(r), money = all.filter(p => p.status !== 'started'), todo = money.filter(p => !p.handled), old = money.filter(p => p.handled), tried = all.filter(p => p.status === 'started');
  const rows = list => html`<div class="ledger">${list.map(p => html`<div data-online="${p.id}"><p><span>${p.description}</span><b>${naira(p.paid_amount ?? p.amount)}</b></p>
    <p class="meta">${p.is_test ? html`<span class="tag">Test, not real money</span> ` : ''}${p.status === 'review' ? html`<span class="tag bad">Check this: ${p.note}. The price was ${naira(p.amount)}</span> ` : ''}${p.name}, <a href="tel:${p.phone}">${p.phone}</a>, <a href="mailto:${p.email}">${p.email}</a>. ${when(p.paid_at || p.created_at)}. ${p.reference}</p>
    <div class="acts mini">${p.status === 'started' ? html`<button type="button" class="btn line" data-look>Ask Paystack if this was paid</button>` : html`<button type="button" class="btn${p.handled ? ' line' : ''}" data-tick>${p.handled ? 'Move back to the list' : 'Dealt with'}</button>`}<a class="btn line" href="https://wa.me/${waNumber(p.phone)}" target="_blank" rel="noopener">WhatsApp</a></div></div>`)}</div>`;
  const s = document.createElement('section'); s.className = 'wrap'; s.id = 'online'; s.style.paddingBottom = 0;
  put(s, html`<h2>Paid on the website (${todo.length} to deal with)</h2><p class="meta">This money goes to your Paystack account. It is not added to a student's account by itself: register the student, then record the payment there with the reference shown.</p><p class="msg" role="alert"></p>
    ${todo.length ? rows(todo) : html`<p class="empty">Nothing waiting.</p>`}${old.length ? html`<details class="add"><summary>Dealt with (${old.length})</summary>${rows(old)}</details>` : ''}${tried.length ? html`<details class="add"><summary>Started but not paid (${tried.length})</summary>${rows(tried)}</details>` : ''}`);
  $('main .band').after(s);
  s.onclick = async e => {
    const b = e.target.closest('[data-look],[data-tick]'); if (!b) return;
    const p = all.find(x => x.id === b.closest('[data-online]').dataset.online), m = $('.msg', s); b.disabled = true; m.textContent = ''; m.className = 'msg';
    try {
      if ('tick' in b.dataset) { ask(await db.from('online_payments').update({ handled: !p.handled }).eq('id', p.id).select('id').single()); return await redraw(me, 'Saved'); }
      const a = await call('paystack', { action: 'check', reference: p.reference });
      if (a.status === 'paid' || a.status === 'review') return await redraw(me, 'Yes, it was paid');
      m.textContent = a.status === 'waiting' ? 'Paystack is still processing it. Try again in a few minutes.' : 'No. Paystack says that this was not paid.';
    } catch (x) { m.textContent = x.message; }
    b.disabled = false; m.scrollIntoView({ block: 'center' });
  };
};

// The office home page says when requests are waiting.
const adminBefore = pages.admin;
pages.admin = async me => {
  await adminBefore(me);
  const { count } = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'new');
  if (count) $('main section').insertAdjacentHTML('afterbegin', html`<a class="owe" href="${P}admin/bookings.html"><span>New booking requests</span><b>${count}</b></a>`.s);
  const { count: paid } = await db.from('online_payments').select('id', { count: 'exact', head: true }).neq('status', 'started').eq('handled', false);
  if (paid) $('main section').insertAdjacentHTML('afterbegin', html`<a class="owe" href="${P}admin/fees.html#online"><span>Paid on the website, to deal with</span><b>${paid}</b></a>`.s);
};
