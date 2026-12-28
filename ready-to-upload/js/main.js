// ---- Settings you may want to change ----
const WHATSAPP = '2348104170852'; // number that receives website enquiries, no + or spaces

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
      status.textContent = !q ? 'Good places to start.' : hits.length > 8 ? `Showing 8 of ${hits.length} results. Add a word to narrow it down.` : hits.length ? `${hits.length} result${hits.length > 1 ? 's' : ''}.` : `Nothing here matches “${q}”. Try another word, or call 0810 417 0852 and ask us.`;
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

// ---- Home page: pillars, programme list and spaces ----
{
  const pillars = $$('.pillars article'), widen = p => pillars.forEach(x => x.classList.toggle('on', x === p));
  pillars.forEach(p => { p.addEventListener('pointerenter', () => widen(p)); });
  pillars.forEach(p => p.addEventListener('focusin', () => widen(p))); // the link in a closed pillar can still be reached by keyboard
  if (pillars.length) widen(pillars[0]);

  const rows = $$('#proglist a'), cards = $$('#pcards .pcard');
  rows.forEach((r, i) => ['pointerenter', 'focus'].forEach(ev => r.addEventListener(ev, () => {
    rows.forEach((x, k) => x.classList.toggle('on', k === i)); cards.forEach((x, k) => x.classList.toggle('on', k === i));
  })));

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
