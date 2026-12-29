// ---- Drawings that react to the mouse and to touch ----
// The drawings live in src/drawings.svg.html. Inside them:
//   class="p" style="--d:6"  this part drifts with the pointer (a bigger --d moves further)
//   class="look"             eyes and lenses that follow the pointer (--r is how far they move)
//   class="tap"              this part can be pressed, and says what happens:
//     data-do="hop"            plays that movement on the part itself
//     data-act="flash"         plays an effect on the whole drawing
//     data-on="night"          switches something on or off in the whole drawing
//     data-burst="heart"       throws confetti (or hearts) from the part
// The movements themselves are at the end of css/style.css. Uses $, $$ and calm from js/main.js.
{
  const NS = 'http://www.w3.org/2000/svg', make = (tag, at) => { const el = document.createElementNS(NS, tag); for (const k in at) el.setAttribute(k, at[k]); return el; };
  const replay = (el, name) => { el.classList.remove(name); void el.getBoundingClientRect(); el.classList.add(name); };
  const live = new Set();

  // A drawing shown with <use> is sealed, so put a copy of its parts in the page instead.
  function unpack(svg) {
    for (const u of $$('use[href^="#a-"],use[href^="#s-"]', svg)) {
      const from = document.getElementById(u.getAttribute('href').slice(1)); if (!from) continue;
      const g = make('g', {}); g.append(...[...from.childNodes].map(n => n.cloneNode(true))); u.replaceWith(g);
    }
  }

  const point = (svg, x, y) => { const m = svg.getScreenCTM(); return m ? new DOMPoint(x, y).matrixTransform(m.inverse()) : null; };
  function burst(svg, x, y, shape) {
    const p = point(svg, x, y); if (calm.matches || !p) return;
    const box = make('g', { 'pointer-events': 'none' }), colours = ['--sun', '--rose', '--sky', '--violet', '--coral', '--leaf'];
    for (let i = 0; i < 18; i++) {
      const bit = shape === 'heart' ? make('path', { d: 'M0 7c-14-9-6-17 0-11 6-6 14 2 0 11z' }) : make('path', { d: 'M-5-5H5V5H-5z' });
      bit.style.fill = `var(${colours[i % 6]})`; box.append(bit);
      const a = Math.random() * 6.3, far = 40 + Math.random() * 90, dx = Math.cos(a) * far, dy = Math.sin(a) * far - 50;
      bit.animate([{ transform: `translate(${p.x}px,${p.y}px) scale(.3)`, opacity: 1 }, { transform: `translate(${p.x + dx}px,${p.y + dy}px) rotate(${dx * 3}deg)`, opacity: 1, offset: .6 },
        { transform: `translate(${p.x + dx * 1.2}px,${p.y + dy + 90}px) rotate(${dx * 5}deg)`, opacity: 0 }], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' });
    }
    svg.append(box); setTimeout(() => box.remove(), 1500);
  }
  const middle = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  function press(svg, part) {
    const { do: move, act, on, burst: shape } = part.dataset;
    if (move) replay(part, 'do-' + move);
    if (act) replay(svg, 'act-' + act);
    if (on) svg.classList.toggle('on-' + on);
    if (shape !== undefined) burst(svg, ...middle(part), shape);
  }

  const seenBy = new IntersectionObserver(list => list.forEach(({ target: svg, isIntersecting: on }) => {
    svg.classList.toggle('live', on);
    if (!on) return void live.delete(svg);
    live.add(svg);
    // The first time a drawing comes into view its parts bounce once, which shows that they can be pressed.
    if (!svg.dataset.met) { svg.dataset.met = 1; $$('.tap', svg).forEach((t, i) => { t.style.setProperty('--i', i); t.classList.add('hello'); }); }
  }), { threshold: .2 });

  function wake(svg) {
    if (svg.dataset.awake) return; svg.dataset.awake = 1;
    unpack(svg); svg.classList.add('alive'); seenBy.observe(svg);
    svg.addEventListener('click', e => { const part = e.target.closest('.tap'); if (part) press(svg, part); });
  }

  // Follow the pointer. On touch screens, where nothing hovers, scrolling moves the parts instead.
  let mouse = null, waiting = 0;
  const limit = n => Math.max(-1, Math.min(1, n));
  function follow() {
    waiting = 0; if (calm.matches) return;
    for (const svg of live) {
      const r = svg.getBoundingClientRect(); if (!r.width) continue;
      const mid = (r.top + r.height / 2) / innerHeight * 2 - 1;
      const x = mouse ? limit((mouse.x - r.left - r.width / 2) / (r.width * .6)) : limit(-mid), y = mouse ? limit((mouse.y - r.top - r.height / 2) / Math.max(r.height, 200)) : 0;
      svg.style.setProperty('--x', x.toFixed(3)); svg.style.setProperty('--y', y.toFixed(3));
      if (mouse) for (const eye of $$('.look', svg)) {
        // measure the part that holds the eye, because the eye itself is moving
        const [ex, ey] = middle(eye.parentNode), dx = mouse.x - ex, dy = mouse.y - ey, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 120) / d;
        eye.style.setProperty('--ex', (dx * k).toFixed(3)); eye.style.setProperty('--ey', (dy * k).toFixed(3));
      }
    }
  }
  const soon = () => { if (!waiting && live.size) waiting = requestAnimationFrame(follow); };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse = { x: e.clientX, y: e.clientY }; soon(); } }, { passive: true });
  addEventListener('scroll', soon, { passive: true });
  calm.addEventListener('change', () => { if (calm.matches) $$('svg.alive').forEach(s => { s.style.removeProperty('--x'); s.style.removeProperty('--y'); }); });

  $$('.art,.pic,.strip,.scene,.seek,.roof').forEach(wake);

  // ---- Quick finder: point at a picture on the board to see it in the glass, press it to search ----
  if ($('.seek')) {
    const svg = $('.seek'), glass = $('#glass'), tiles = $$('.find-tile', svg), input = $('#finder input');
    const aim = t => { tiles.forEach(x => x.classList.toggle('picked', x === t)); glass.setAttribute('href', t.dataset.icon); svg.style.setProperty('--walk', t.dataset.walk); $('.glass', svg).style.fill = `var(${t.dataset.c})`; };
    tiles.forEach(t => {
      // only when the pointer itself moves: the board can slide under a still pointer when the results change height
      t.addEventListener('pointermove', e => { if (e.movementX || e.movementY) aim(t); });
      t.addEventListener('click', () => { aim(t); input.value = t.dataset.find; input.dispatchEvent(new Event('input')); });
    });
  }

  // ---- Joining: the student walks to the step you point at ----
  $$('.journey').forEach(svg => {
    const steps = $$('.steps li', svg.parentNode), stops = $$('.stop', svg);
    const go = i => { svg.style.setProperty('--at', i); stops.forEach((s, k) => s.classList.toggle('here', k === i)); steps.forEach((s, k) => s.classList.toggle('here', k === i)); };
    steps.forEach((s, i) => { s.addEventListener('pointerenter', () => go(i)); s.addEventListener('click', () => go(i)); });
    stops.forEach((s, i) => s.addEventListener('click', () => go(i)));
    go(0);
  });

  // ---- Practice test: the student reacts to your answer ----
  if ($('#opts') && $('.sitter')) {
    const svg = $('.sitter'), mood = m => { svg.classList.remove('is-right', 'is-wrong'); if (m) svg.classList.add(m); };
    $('#opts').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const right = b.className === 'right'; mood(right ? 'is-right' : 'is-wrong');
      const who = $('.pupil', svg); replay(who, right ? 'do-hop' : 'do-shake'); if (right) burst(svg, ...middle($('.bubble', svg)));
    });
    $('#next').addEventListener('click', () => mood());
  }

  // ---- Booking: the picture shows the service you chose ----
  if ($('#bookpic')) {
    const svg = $('#bookpic'), pick = $('#b-service');
    // service: [drawing, width, height, background]
    const SHOW = { '': ['s-sign', 480, 340, '--leaf'], 'podcast-studio': ['s-pod', 480, 340, '--rose'], workspace: ['s-work', 720, 340, '--sun'], editing: ['a-media', 640, 380, '--rose'], design: ['a-media', 640, 380, '--rose'],
      'youtube-automation': ['a-broadcast', 640, 380, '--leaf'], 'social-media': ['a-marketing', 640, 380, '--coral'], 'youtube-growth': ['a-marketing', 640, 380, '--coral'], default: ['a-it', 640, 380, '--sky'] };
    let shown;
    const draw = () => {
      const [art, w, h, c] = SHOW[pick.value] || SHOW.default; if (shown === art) return; shown = art;
      svg.setAttribute('class', svg.classList.contains('live') ? 'scene bookpic alive live' : 'scene bookpic alive');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.style.setProperty('--c', `var(${c})`);
      svg.replaceChildren(make('use', { href: '#' + art })); unpack(svg); replay(svg, 'swap');
    };
    pick.addEventListener('change', draw); addEventListener('pageshow', draw);
    // a service card on this page fills in the form without a change event, so look again after any press
    document.addEventListener('click', () => setTimeout(draw)); draw();
  }
}
