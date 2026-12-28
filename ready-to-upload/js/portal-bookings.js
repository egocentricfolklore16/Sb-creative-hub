// Booking requests sent from the website. Uses helpers from the other portal files.
const BOOKING = { new: 'New', accepted: 'Accepted', declined: 'Declined', done: 'Done' };
const waNumber = p => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? '234' + d.slice(1) : d; };
const bookedFor = b => [b.on_date && date(b.on_date), b.start_time?.slice(0, 5), b.hours && `${b.hours} hour${b.hours > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'No date given';
const reply = b => `https://wa.me/${waNumber(b.phone)}?text=${encodeURIComponent(`Hello ${first(b.name)}, this is SB Creative Hub about your request ${b.ref} (${b.service}, ${bookedFor(b)}). ${b.status === 'accepted' ? 'It is confirmed.' : b.status === 'declined' ? 'Sorry, we cannot do this one.' : ''}`.trim())}`;

pages.bookings = async me => {
  const r = await db.from('bookings').select('*').order('created_at', { ascending: false }).limit(500);
  if (r.error?.code === 'PGRST205') return shell(me, 'Bookings', '', html`<section class="wrap"><p class="empty">Bookings are not switched on yet. Run stage8_bookings.sql in Supabase first. Until then, requests arrive on WhatsApp only.</p></section>`);
  const all = ask(r); let show = 'new';
  shell(me, 'Bookings', 'Requests from the website. Accept or decline one, then tell the person on WhatsApp.', html`<section class="wrap"><div class="tabs" role="group" aria-label="Show">${Object.entries(BOOKING).map(([k, t]) => html`<button type="button" data-k="${k}">${t} (<span></span>)</button>`)}</div><p class="msg" role="alert"></p><div class="ledger" id="list"></div></section>`);
  const draw = () => {
    document.querySelectorAll('.tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.k === show); $('span', b).textContent = all.filter(x => x.status === b.dataset.k).length; });
    const list = all.filter(b => b.status === show);
    if (show === 'accepted') list.sort((a, b) => (a.on_date || '9999').localeCompare(b.on_date || '9999') || (a.start_time || '').localeCompare(b.start_time || '')); // soonest first
    put($('#list'), list.length ? html`${list.map(b => html`<div data-id="${b.id}"><p><span>${b.service}</span><b>${bookedFor(b)}</b></p>
      <p class="meta">${b.name}, <a href="tel:${b.phone}">${b.phone}</a>. ${b.ref}, sent ${when(b.created_at)}</p>${b.details ? html`<p class="meta body">${b.details}</p>` : ''}
      <div class="acts" style="margin-top:12px">${{ new: [['accepted', 'Accept'], ['declined', 'Decline']], accepted: [['done', 'Mark as done'], ['declined', 'Decline']], declined: [['new', 'Move back to new']], done: [['accepted', 'Move back to accepted']] }[b.status].map(([s, t], i) => html`<button type="button" class="btn${i || b.status === 'declined' || b.status === 'done' ? ' line' : ''}" data-to="${s}">${t}</button>`)}<a class="btn line" href="${reply(b)}" target="_blank" rel="noopener">Reply on WhatsApp</a></div></div>`)}`
      : html`<p class="empty">${show === 'new' ? 'No new requests.' : `Nothing under ${BOOKING[show]} yet.`}</p>`);
  };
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

// The office home page says when requests are waiting.
const adminBefore = pages.admin;
pages.admin = async me => {
  await adminBefore(me);
  const { count } = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'new');
  if (count) $('main section').insertAdjacentHTML('afterbegin', html`<a class="owe" href="${P}admin/bookings.html"><span>New booking requests</span><b>${count}</b></a>`.s);
};
