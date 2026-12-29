// ---- Settings you may want to change ----
const WHATSAPP = '2348145824216'; // number that receives website enquiries, no + or spaces

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const PH = window.PHOTOS || { hero: [], gallery: [] };

// ---- Hero background: moving shots that cut from one to the next ----
if ($('#film')) {
  const film = $('#film'), btn = $('#pause'), HOLD = 5500;
  if (PH.hero.length) film.replaceChildren(...PH.hero.map((p, i) => {
    const d = document.createElement('div'), im = new Image();
    d.className = 'shot' + (i ? '' : ' on'); im.src = p.src; im.alt = ''; im.style.objectPosition = p.pos || ''; d.append(im); return d;
  }));
  const shots = [...film.children];
  let n = 0, timer = 0, paused = calm.matches;
  function cut() {
    shots.forEach(s => s.classList.remove('was'));
    shots[n].classList.replace('on', 'was');
    n = (n + 1) % shots.length;
    shots[n].classList.add('on');
  }
  function play() {
    clearInterval(timer);
    film.classList.toggle('still', paused); btn.textContent = paused ? 'Play background' : 'Pause background';
    if (!paused && shots.length > 1) timer = setInterval(() => { if (!document.hidden) cut(); }, HOLD);
  }
  btn.addEventListener('click', () => { paused = !paused; play(); });
  calm.addEventListener('change', () => { paused = calm.matches; play(); });
  play();
}

// ---- Hero: tiles wired to the hub ----
if ($('#tiles')) {
  const hero = $('#hero'), mark = $('#hubmark'), svg = $('#wires');
  const colours = ['var(--sky)', 'var(--rose)', 'var(--violet)', 'var(--coral)', 'var(--leaf)', '#fff'];
  const NS = 'http://www.w3.org/2000/svg';
  const tiles = $$('.tile').map((el, i) => {
    const wire = document.createElementNS(NS, 'path');
    wire.setAttribute('fill', 'none');
    wire.setAttribute('stroke-width', innerWidth <= 860 ? 7 : 11);
    wire.style.stroke = colours[i];
    svg.append(wire);
    return { el, wire, x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, moved: 0 };
  });
  let hub = { x: 0, y: 0 }, size = 120, mouse = null, held = null, visible = true, raf = 0, W = 0, last = 0;

  function layout(snap) {
    const h = hero.getBoundingClientRect();
    W = h.width; size = tiles[0].el.offsetWidth;
    const small = W <= 860;
    if (small) {
      const top = $('.pitch').offsetTop + $('.pitch').offsetHeight + 24, gap = (W - 40 - size * 3) / 2;
      hub = { x: W / 2, y: top + size * 1.25 };
      tiles.forEach((t, i) => { t.hx = 20 + (size + gap) * (i >> 1); t.hy = top + (i % 2 ? size * 1.5 : 0); });
    } else {
      const right = W - size - Math.max(W * .04, 20, (W - 1264) / 2), left = Math.max(W * .6, right - size * 3.2), low = h.height - size - 34;
      hub = { x: left - size * .45, y: h.height - size * 1.12 - 34 };
      tiles.forEach((t, i) => { t.hx = left + (right - left) * i / (tiles.length - 1); t.hy = i % 2 ? low : low - size * 1.14; });
    }
    const m = mark.getBoundingClientRect();
    mark.style.transform = `translate(${hub.x - m.width * .42}px,${hub.y - m.height * .4}px)`;
    if (snap) tiles.forEach(t => { t.x = t.hx; t.y = t.hy; t.vx = t.vy = 0; });
    draw();
  }
  function draw() {
    for (const t of tiles) {
      const cx = t.x + size / 2, cy = t.y + size / 2, tilt = Math.max(-14, Math.min(14, t.vx * .9));
      t.el.style.transform = `translate(${t.x}px,${t.y}px) rotate(${tilt}deg)`;
      const mx = (hub.x + cx) / 2, my = (hub.y + cy) / 2 + 18;
      t.wire.setAttribute('d', `M${hub.x} ${hub.y}Q${mx} ${my} ${cx} ${cy}`);
    }
  }
  const STEP = 1000 / 60; // same speed on every display
  function tick(now) {
    raf = 0;
    if (!last) last = now - STEP;
    for (let k = 0; now - last >= STEP && k < 90; k++) { step(now); last += STEP; }
    if (now - last >= STEP) last = now;
    draw(); run();
  }
  function step(now) {
    tiles.forEach((t, i) => {
      if (t === held) return;
      let tx = t.hx, ty = t.hy + Math.sin(now / 1100 + i * 1.7) * 5;
      if (mouse && !held) {
        const dx = t.x + size / 2 - mouse.x, dy = t.y + size / 2 - mouse.y, d = Math.hypot(dx, dy) || 1;
        // lean gently towards a nearby pointer, so tiles stay easy to click
        if (d < 260) { const k = (1 - d / 260) * 16; tx -= dx / d * k; ty -= dy / d * k; }
      }
      t.vx = (t.vx + (tx - t.x) * .06) * .84; t.vy = (t.vy + (ty - t.y) * .06) * .84;
      t.x += t.vx; t.y += t.vy;
    });
  }
  const run = () => { if (!raf && visible && !calm.matches) raf = requestAnimationFrame(tick); };

  const at = e => { const r = hero.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  hero.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mouse = at(e); });
  hero.addEventListener('pointerleave', () => mouse = null);
  for (const t of tiles) {
    let off;
    t.el.addEventListener('dragstart', e => e.preventDefault());
    t.el.addEventListener('pointerdown', e => {
      t.moved = 0;
      if (e.pointerType !== 'mouse' || e.button) return;
      const p = at(e); off = { x: p.x - t.x, y: p.y - t.y }; held = t; t.el.setPointerCapture(e.pointerId);
    });
    t.el.addEventListener('pointermove', e => {
      if (held !== t) return;
      const p = at(e), nx = p.x - off.x, ny = p.y - off.y;
      t.moved += Math.hypot(nx - t.x, ny - t.y); t.vx = nx - t.x; t.vy = ny - t.y; t.x = nx; t.y = ny; draw();
    });
    const drop = () => { if (held === t) { held = null; if (calm.matches) layout(true); } };
    t.el.addEventListener('pointerup', drop); t.el.addEventListener('pointercancel', drop);
    t.el.addEventListener('click', e => {
      if (t.moved > 6 && e.detail) e.preventDefault(); // it was a drag, not a click (a key press has detail 0)
      t.moved = 0;
    });
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(hero);
  new ResizeObserver(() => layout(true)).observe(hero);
  Promise.resolve().then(() => {
    layout(true);
    if (!calm.matches) { tiles.forEach((t, i) => { t.x = hub.x - size / 2; t.y = hub.y - size / 2; t.vy = -6 - i * 2; }); draw(); }
    run();
  });
  document.fonts?.ready.then(() => layout(false));
  calm.addEventListener('change', () => { layout(true); run(); });
}

// ---- Programme panels ----
function openPanel(i) {
  $$('.panel').forEach((p, k) => { p.classList.toggle('on', k === i); $('button', p).setAttribute('aria-expanded', k === i); });
}
$$('.panel button').forEach((b, i) => b.addEventListener('click', () => {
  openPanel(i);
  // on wide screens the pressed button hides, so hand focus to the panel's link
  if (innerWidth > 860) $$('.panel')[i].querySelector('.body .btn').focus({ preventScroll: true });
}));

// ---- Main menu: opens on hover with a mouse, or with the small arrow button ----
{
  const items = $$('.links .has'); let wait = 0;
  const set = (li, on) => { li.classList.toggle('open', on); $('button', li).setAttribute('aria-expanded', on); };
  const only = li => { clearTimeout(wait); items.forEach(x => set(x, x === li)); };
  for (const li of items) {
    li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(wait); wait = setTimeout(() => only(li), $('.links .open') ? 60 : 130); } });
    li.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { clearTimeout(wait); wait = setTimeout(() => only(null), 220); } });
    $('button', li).addEventListener('click', () => only(li.classList.contains('open') ? null : li));
    li.addEventListener('focusout', e => { if (e.relatedTarget && !li.contains(e.relatedTarget)) set(li, false); });
    $('.mega', li).addEventListener('click', e => { if (e.target.closest('a')) only(null); });
  }
  document.addEventListener('keydown', e => {
    const open = $('.links .open'); if (e.key !== 'Escape' || !open) return;
    if ($('.mega', open).contains(document.activeElement)) $('button', open).focus();
    only(null);
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.links')) only(null); });
  // a link to another part of the same page does not reload it, so close the phone menu ourselves
  $('#menu').addEventListener('click', e => { if (e.target.closest('a')) $('#menu').hidePopover?.(); });
}

// ---- Search: the finder on the home page and the Search button share one list (js/search-data.js) ----
{
  const FIND = window.FIND || [], root = $('.logo').getAttribute('href').startsWith('/') ? '/' : '';
  const plain = t => t.toLowerCase().replace(/[^a-z0-9₦/ ]+/g, ' ');
  const index = FIND.map(f => ({ ...f, name: plain(f.t), all: plain(`${f.t} ${f.k} ${f.x}`).split(/[\s/]+/) }));
  const search = (q, who) => {
    const words = plain(q).split(/[\s/]+/).filter(Boolean), pool = who ? index.filter(f => f.w.includes(who)) : index;
    if (!words.length) return pool.slice(0, 6);
    return pool.filter(f => words.every(w => f.all.some(x => x.startsWith(w))))
      .map(f => ({ f, n: (f.name.startsWith(words[0]) ? 4 : 0) + words.filter(w => f.name.split(/[\s/]+/).some(x => x.startsWith(w))).length }))
      .sort((a, b) => b.n - a.n).map(r => r.f);
  };
  const row = f => {
    const li = document.createElement('li'), a = document.createElement('a'), s = document.createElement('span'), k = document.createElement('small');
    a.href = root + f.u; k.textContent = f.k; s.append(f.t, k); a.append(s);
    a.insertAdjacentHTML('beforeend', '<svg class="ic" aria-hidden="true"><use href="#ic-arrow"/></svg>'); li.append(a); return li;
  };
  $$('.finder').forEach(box => {
    const input = $('input', box), list = $('.found', box), status = $('.status', box), chips = $$('.chips button', box); let who = '';
    $$('[hidden]', box).forEach(x => x.hidden = false);
    const draw = () => {
      const q = input.value.trim(), hits = search(q, who), shown = hits.slice(0, 8);
      list.replaceChildren(...shown.map(row));
      status.textContent = !q ? 'Good places to start.' : hits.length > 8 ? `Showing 8 of ${hits.length} results. Add a word to narrow it down.` : hits.length ? `${hits.length} result${hits.length > 1 ? 's' : ''}.` : `Nothing here matches “${q}”. Try another word, or call 0814 582 4216 and ask us.`;
    };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim()) $('a', list)?.click(); } });
    chips.forEach(b => b.onclick = () => { who = b.dataset.who; chips.forEach(c => c.setAttribute('aria-pressed', c === b)); draw(); });
    $$('.try button', box).forEach(b => b.onclick = () => { input.value = b.textContent; draw(); input.focus({ preventScroll: true }); });
    draw();
  });
  const dlg = $('#search'), open = () => { dlg.showModal(); $('input', dlg).focus(); $('input', dlg).select(); };
  $('#open-search').onclick = open; $('#shut-search').onclick = () => dlg.close();
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.found a')) dlg.close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]') || $('#menu:popover-open') || e.target.closest('input,textarea,select,[contenteditable]')) return;
    e.preventDefault(); const f = $('#finder input'), r = f?.getBoundingClientRect();
    if (f && r.top > 80 && r.bottom < innerHeight) f.focus(); else open();
  });
}

// ---- Home page: pillars and spaces ----
{
  const pillars = $$('.pillars article'), widen = p => pillars.forEach(x => x.classList.toggle('on', x === p));
  pillars.forEach(p => { p.addEventListener('pointerenter', () => widen(p)); });
  pillars.forEach(p => p.addEventListener('focusin', () => widen(p))); // the link in a closed pillar can still be reached by keyboard
  if (pillars.length) widen(pillars[0]);

  if ($('#life')) {
    const spaces = $$('#life li'), pics = $$('.frames>img'); let at = 0;
    const show = i => {
      at = (i + spaces.length) % spaces.length;
      spaces.forEach((s, k) => { s.classList.toggle('on', k === at); $('button', s).setAttribute('aria-expanded', k === at); pics[k].classList.toggle('on', k === at); });
    };
    spaces.forEach((s, i) => $('button', s).onclick = () => show(i));
    const [prev, next] = $$('.cap button'); prev.onclick = () => show(at - 1); next.onclick = () => show(at + 1);
  }
}

// ---- Enquiry form opens WhatsApp ----
if ($('#enquire')) {
  const about = new URLSearchParams(location.search).get('about');
  if (about && [...$('#f-prog').options].some(o => o.value === about)) $('#f-prog').value = about;
}
$('#enquire')?.addEventListener('submit', e => {
  e.preventDefault();
  const who = $('#f-name'); who.oninput = () => who.setCustomValidity('');
  if (!who.value.trim()) { who.setCustomValidity('Type your name.'); who.reportValidity(); return; }
  const f = new FormData(e.target), msg = f.get('msg').trim();
  const text = `Hello SB Creative Hub, my name is ${f.get('name').trim()}. I'd like to ask about: ${f.get('prog')}.${msg ? '\n\n' + msg : ''}`;
  window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
});

// ---- Booking form: saves the request in the portal and opens WhatsApp with it written out ----
if ($('#booking')) {
  const form = $('#booking'), pick = $('#b-service'), API = 'https://ucahgvjnblbnykimaxet.supabase.co', KEY = 'sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp'; // the public key: it can add a booking but not read any
  const lagos = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
  const sync = () => {
    const space = pick.selectedOptions[0].dataset.group === 'space';
    $$('[data-if]', form).forEach(x => x.hidden = (x.dataset.if === 'space') !== space);
    form.date.required = form.time.required = form.hours.required = space;
    form.hours.disabled = form.time.disabled = !space;
  };
  const choose = id => { if ([...pick.options].some(o => o.value === id)) pick.value = id; sync(); };
  const reopen = () => { $('#sent').hidden = true; form.hidden = false; };
  form.date.min = lagos(); form.date.max = lagos(new Date(Date.now() + 364 * 864e5));
  choose(new URLSearchParams(location.search).get('service') || '');
  pick.addEventListener('change', sync);
  addEventListener('pageshow', sync); // the browser may put back an earlier choice
  // a service card on this page only needs to fill in the form
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href*="services.html?service="]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); reopen(); choose(new URL(a.href).searchParams.get('service')); $('#menu').hidePopover?.(); $('#book').scrollIntoView(); (form.date.required ? form.date : $('#b-name')).focus({ preventScroll: true });
  });
  $('#again').onclick = () => { form.reset(); reopen(); sync(); pick.focus(); };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form)), space = form.date.required, service = pick.selectedOptions[0].textContent, name = f.name.trim(), details = f.details.trim();
    $('#b-name').oninput = () => $('#b-name').setCustomValidity('');
    if (name.length < 2) { $('#b-name').setCustomValidity('Type your name.'); $('#b-name').reportValidity(); return; }
    const ref = 'SB-' + [...crypto.getRandomValues(new Uint8Array(6))].map(n => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n % 31]).join('');
    const day = f.date && new Date(f.date + 'T12:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const text = [`Hello SB Creative Hub, I'd like to book: ${service}.`, day && `Date: ${day}`, space && `Time: ${f.time}, for ${f.hours} hour${f.hours === '1' ? '' : 's'}`, `Name: ${name}`, `Phone: ${f.phone.trim()}`, details && `Details: ${details}`, `Reference: ${ref}`].filter(Boolean).join('\n');
    const url = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
    // Start saving first, then open WhatsApp straight away: a browser blocks windows that open later.
    const saving = fetch(API + '/rest/v1/bookings', { method: 'POST', keepalive: true, headers: { apikey: KEY, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ ref, service, on_date: f.date || null, start_time: space ? f.time : null, hours: space ? +f.hours : null, name, phone: f.phone.trim(), details: details || null }) }).then(r => r.ok, () => false);
    window.open(url, '_blank', 'noopener');
    $('#sent-wa').href = url; $('#sent-ref').textContent = ref; $('#sent-pay').href = 'pay.html?booking=' + ref; $('#sent-note').textContent = 'Saving your request...';
    form.hidden = true; $('#sent').hidden = false; $('#sent').focus({ preventScroll: true }); $('#sent').scrollIntoView({ block: 'center' });
    $('#sent-note').textContent = await saving ? 'Our office has your request. Send the WhatsApp message too, so we can reply to you there. Nothing is booked until we confirm.'
      : 'We only receive your request when you press send in WhatsApp. If WhatsApp did not open, use the button below or call 0814 582 4216.';
  });
}

// ---- Practice test ----
if ($('#exam')) {
  const qs = [
    ['Which of these is an input device?', ['Monitor', 'Keyboard', 'Printer', 'Speaker'], 1],
    ['What is 15% of 200?', ['15', '20', '30', '35'], 2],
    ['Which word is closest in meaning to “brief”?', ['Short', 'Heavy', 'Late', 'Bright'], 0],
    ['What does CPU stand for?', ['Central Processing Unit', 'Computer Power Unit', 'Core Program Utility', 'Central Print Unit'], 0],
    ['Which keys copy selected text in Windows?', ['Ctrl + V', 'Ctrl + X', 'Ctrl + C', 'Ctrl + Z'], 2],
    ['If 3 books cost ₦1,500, how much do 5 cost?', ['₦2,000', '₦2,500', '₦3,000', '₦4,500'], 1],
    ['Choose the correct sentence.', ['She don’t like tea.', 'She doesn’t likes tea.', 'She doesn’t like tea.', 'She not like tea.'], 2],
    ['Which of these is a web browser?', ['Excel', 'Chrome', 'Photoshop', 'Word'], 1],
  ];
  if (!$('.cbt.tall')) qs.length = 3; // short version on the home page
  let n = 0, score = 0;
  const opts = $('#opts'), next = $('#next'), fb = $('#fb');
  function show() {
    const [q, a, right] = qs[n];
    $('#q').textContent = q; $('#qn').textContent = `Question ${n + 1} of ${qs.length}`;
    fb.textContent = 'Choose an answer to try it.'; next.hidden = true;
    opts.replaceChildren(...a.map((t, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
      b.onclick = () => {
        [...opts.children].forEach((c, k) => { c.disabled = true; if (k === right) c.className = 'right'; });
        if (i === right) score++; else b.className = 'wrong';
        const last = n === qs.length - 1;
        fb.textContent = last ? `You scored ${score} out of ${qs.length}.` : i === right ? 'That’s right.' : `The answer is ${a[right]}.`;
        next.textContent = last ? 'Start again' : 'Next question'; next.hidden = false; next.focus({ preventScroll: true });
      };
      return b;
    }));
  }
  next.onclick = () => { if (n === qs.length - 1) { n = 0; score = 0; } else n++; show(); opts.firstChild.focus({ preventScroll: true }); };
  show();
}

// ---- Home page film: plays by itself, muted and looping, while it is on screen ----
{
  const v = $('.reel video'), b = $('.reel .play');
  if (v && b) {
    let stopped = false, seen = false; // stopped: the visitor pressed pause, so leave it paused
    const ask = on => { b.hidden = !on; v.controls = !on; }; // the big play button, for when it may not start by itself
    b.onclick = () => { stopped = false; ask(false); v.focus(); v.play().catch(() => {}); };
    v.addEventListener('pause', () => { if (seen) stopped = true; });
    v.addEventListener('play', () => { stopped = false; });
    if (calm.matches) ask(true);
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (!seen) v.pause();
      else if (!stopped && b.hidden) v.play().catch(err => { if (err.name === 'NotAllowedError') ask(true); });
    }, { threshold: .25 }).observe(v);
  }
}

// ---- Gallery ----
{
  // Drawings used until a category has photos: [drawing, category, caption, viewBox width, colour]
  const DRAWN = [
    ['s-ribbon', 'opening', 'Cutting the ribbon', 720, '--violet'], ['s-sign', 'opening', 'Doors open', 480, '--sun'],
    ['s-pod', 'workspace', 'Podcast studio', 480, '--rose'], ['s-work', 'workspace', 'The workspace', 720, '--sun'],
    ['s-speech', 'opening', 'The opening speech', 720, '--sky'], ['s-conf', 'workspace', 'Conference room', 480, '--sky'],
    ['s-train', 'workspace', 'Training room', 720, '--coral'],
  ].map(([art, cat, caption, w, c]) => ({ art, cat, caption, w, c }));
  const drawn = DRAWN.filter(d => !PH.gallery.some(p => p.cat === d.cat));
  const items = [...PH.gallery, ...drawn];
  const picture = (p, full) => {
    if (p.src && p.video && full) { const v = document.createElement('video'); Object.assign(v, { src: p.video, poster: p.src, controls: true, autoplay: true, muted: true, loop: true, playsInline: true }); v.setAttribute('aria-label', p.caption || 'Video'); return v; }
    if (p.src) { const im = new Image(); im.src = p.src; im.alt = p.caption || ''; im.loading = 'lazy'; return im; }
    const t = document.createElement('template');
    t.innerHTML = `<svg viewBox="0 0 ${p.w} 340" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Drawing: ${p.caption}" style="background:var(${p.c})"><use href="#${p.art}"/></svg>`;
    return t.content.firstChild;
  };
  const card = (p, tag) => {
    const b = document.createElement(tag), s = document.createElement('span');
    b.className = 'shotcard'; s.textContent = (p.video ? 'Video: ' : '') + (p.caption || ''); b.append(picture(p), s); return b;
  };

  if ($('#shots')) {
    const box = $('#shots'), dlg = $('#light');
    let list = items, at = 0;
    const show = i => { at = (i + list.length) % list.length; const held = $('#big').contains(document.activeElement); $('#big').replaceChildren(picture(list[at], true)); if (held) $('#nxt').focus(); // a focused video was just removed: keep the arrow keys working
      $('#cap').textContent = `${list[at].caption || ''} (${at + 1} of ${list.length})`; };
    const render = cat => {
      list = cat === 'all' ? items : items.filter(p => p.cat === cat);
      box.replaceChildren(...list.map((p, i) => { const b = card(p, 'button'); b.onclick = () => { show(i); dlg.showModal(); }; return b; }));
      $('#note').hidden = !list.some(p => p.art);
      $$('#filters button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === cat));
    };
    const choose = cat => document.startViewTransition && !calm.matches ? document.startViewTransition(() => render(cat)) : render(cat);
    $$('#filters button').forEach(b => b.onclick = () => { history.replaceState(null, '', b.dataset.cat === 'all' ? location.pathname : '#' + b.dataset.cat); choose(b.dataset.cat); });
    $('#prev').onclick = () => show(at - 1); $('#nxt').onclick = () => show(at + 1); $('#shut').onclick = () => dlg.close();
    dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
    dlg.addEventListener('close', () => $('#big').replaceChildren()); // stops a playing video
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    const start = location.hash.slice(1);
    render(['opening', 'workspace'].includes(start) ? start : 'all');
  }
}
