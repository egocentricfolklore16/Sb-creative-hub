// Fees: charges, payments, receipts, balances. Uses helpers from the other portal files.
// Amounts travel as kobo (whole numbers) and are shown in naira.
const naira = k => (k < 0 ? '-' : '') + '₦' + (Math.abs(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 });
const plain = k => k ? naira(k).slice(1) : '';
function kobo(text) {
  const s = String(text ?? '').replace(/[₦,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s) || +s === 0) throw new Error('Enter an amount in naira, for example 50,000.');
  return Math.round(+s * 100);
}
const METHOD = { cash: 'Cash', transfer: 'Bank transfer', pos: 'POS' };
const moneyBox = (name, label, value, note, need = true) => html`<label>${label} ${note ? html`<small>${note}</small>` : ''}<span class="money"><i>₦</i><input name="${name}" inputmode="decimal" autocomplete="off" maxlength="16" value="${plain(value)}"${attr(need, 'required')}></span></label>`;
const noBalance = { charged: 0, paid: 0, balance: 0, overdue: 0 };
const getBalance = async id => ask(await db.from('student_balances').select('*').eq('student_id', id).maybeSingle()) || noBalance;
const owes = b => b.balance > 0 ? html`<b>${naira(b.balance)}</b>Left to pay` : b.balance < 0 ? html`<b>${naira(-b.balance)}</b>Paid in advance` : html`<b>${naira(0)}</b>Nothing to pay`;
const overdueTag = b => b.overdue > 0 ? html`<span class="tag bad">${naira(b.overdue)} overdue</span>` : '';
const idIn = () => { const id = new URLSearchParams(location.search).get('id') || ''; return /^[0-9a-f-]{36}$/.test(id) ? id : null; };
const getMoney = id => Promise.all([getBalance(id), db.from('charges').select('*').eq('student_id', id).order('created_at', { ascending: false }).then(ask), db.from('payments').select('*').eq('student_id', id).order('paid_on', { ascending: false }).order('created_at', { ascending: false }).then(ask)]);

const cancelBox = (table, x, label) => html`<details><summary>${label}</summary><form data-cancel="${table}" data-id="${x.id}"><label>Why? <small>The student can see this. It cannot be undone.</small><input name="reason" required minlength="3" maxlength="300"></label>${msg}<div><button class="btn warn">${label}</button></div></form></details>`;
const chargeRows = (list, edit) => html`<div class="ledger">${list.map(c => html`<div class="${c.cancelled_at ? 'off' : ''}"><p><span>${c.description}</span><b>${naira(c.amount)}</b></p><p class="meta">${c.cancelled_at ? `Cancelled: ${c.cancel_reason}` : c.due_on ? `Pay by ${date(c.due_on)}` : `Added ${date(isoDay(c.created_at))}`}</p>${edit && !c.cancelled_at ? cancelBox('charges', c, 'Cancel this fee') : ''}</div>`)}</div>`;
const paymentRows = (list, edit) => html`<div class="ledger">${list.map(p => html`<div class="${p.cancelled_at ? 'off' : ''}"><p><span>${date(p.paid_on)}, ${METHOD[p.method]}</span><b>${naira(p.amount)}</b></p><p class="meta">${p.cancelled_at ? `${p.receipt_no}. Cancelled: ${p.cancel_reason}` : html`<a href="${P}receipt.html?id=${p.id}">Receipt ${p.receipt_no}</a>`}</p>${edit && !p.cancelled_at ? cancelBox('payments', p, 'Cancel this payment') : ''}</div>`)}</div>`;
// Cancelled entries stay on record, folded away below the live ones.
const folded = (rows, none) => (list, edit) => { const live = list.filter(x => !x.cancelled_at), off = list.filter(x => x.cancelled_at); return html`${live.length ? rows(live, edit) : html`<p class="empty">${none}</p>`}${off.length ? html`<details class="add"><summary>Cancelled (${off.length})</summary>${rows(off)}</details>` : ''}`; };
const chargeList = folded(chargeRows, 'No fees yet.'), paymentList = folded(paymentRows, 'No payments yet.');

/* ---------- amounts in words, for receipts ---------- */
function words(n) {
  const a = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), t = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  if (n < 20) return a[n];
  if (n < 100) return t[Math.floor(n / 10)] + (n % 10 ? '-' + a[n % 10] : '');
  if (n < 1000) return a[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
  const [size, name] = n < 1e6 ? [1e3, 'thousand'] : n < 1e9 ? [1e6, 'million'] : [1e9, 'billion'], rest = n % size;
  return `${words(Math.floor(n / size))} ${name}${rest ? (rest < 100 ? ' and ' : ', ') + words(rest) : ''}`;
}
const inWords = k => { const n = Math.floor(k / 100), c = k % 100, s = `${words(n)} naira${c ? `, ${words(c)} kobo` : ''} only`; return s[0].toUpperCase() + s.slice(1); };

/* ---------- small pieces on other pages ---------- */
async function feeCard(me) { const b = await getBalance(me.id); return b.balance > 0 ? html`<a class="owe" href="${P}fees.html"><span>Fees left to pay</span><b>${naira(b.balance)}</b>${overdueTag(b)}</a>` : ''; }
const enrolFee = () => html`<div class="pair">${moneyBox('fee', 'Fee for this student', 0, 'Change it for a discount. Leave empty for no fee.', false)}<label>Pay by <small>Leave empty if there is no date.</small><input type="date" name="due"></label></div>`;
async function unpaid() {
  const list = await every(() => db.from('student_balances').select('*').order('student_id'));
  return { list, owed: list.reduce((s, b) => s + Math.max(0, b.balance), 0), overdue: list.reduce((s, b) => s + b.overdue, 0), people: list.filter(b => b.balance > 0).length };
}

Object.assign(pages, {
  /* ---------- student ---------- */
  async myfees(me) {
    const [b, charges, payments] = await getMoney(me.id);
    shell(me, 'Fees', '', html`<section class="wrap"><div class="nums three-up"><div>${owes(b)}</div><div><b>${naira(b.charged)}</b>Total fees</div><div><b>${naira(b.paid)}</b>Paid so far</div></div>${b.overdue > 0 ? html`<p class="gap-s">${overdueTag(b)}</p>` : ''}
      <div class="two gap"><div><h2>Payments</h2>${paymentList(payments)}</div><div><h2>What you were charged</h2>${chargeList(charges)}<p class="meta" style="margin-top:22px">Something looks wrong? Call the office on <a href="tel:+2348104170852">0810 417 0852</a>.</p></div></div></section>`);
  },
  async receipt(me) {
    const id = idIn(), p = id && ask(await db.from('payments').select('*').eq('id', id).maybeSingle());
    if (!p) return shell(me, 'Not found', '', html`<section class="wrap"><p>That receipt does not exist, or it is not yours. <a href="${homeFor(me.roles)}">Back to home</a></p></section>`);
    const [s, b] = await Promise.all([db.from('students').select('student_no,profiles(full_name)').eq('profile_id', p.student_id).single().then(ask), getBalance(p.student_id)]);
    const office = me.roles.includes('admin'), back = office ? `admin/account.html?id=${p.student_id}` : 'fees.html';
    shell(me, 'Receipt', p.receipt_no, html`<section class="wrap"><article class="slip receipt${p.cancelled_at ? ' void' : ''}"><header><img src="${ROOT}assets/logo-dark.png" width="1128" height="423" alt="SB Creative Hub Ltd."><address>SB Creative Hub Ltd. RC 9258838<br>Phase 6, Block 10 Area, beside RCCG Throne of Glory, RCCG Lotto Mission House<br>0810 417 0852</address></header>
      <h2>Payment receipt</h2>${p.cancelled_at ? html`<p class="stamp">Cancelled on ${date(isoDay(p.cancelled_at))}: ${p.cancel_reason}</p>` : ''}
      <p class="big">${naira(p.amount)}</p><p>${inWords(p.amount)}</p>
      <dl>${row('Receipt number', p.receipt_no)}${row('Date paid', date(p.paid_on))}${row('Received from', `${s.profiles.full_name}, ${s.student_no}`)}${row('Paid by', METHOD[p.method])}${row('Reference', p.reference)}${row('Received by', p.received_by_name)}${p.cancelled_at ? '' : row(`${b.balance < 0 ? 'Paid in advance' : 'Left to pay'} on ${date(today())}`, naira(Math.abs(b.balance)))}</dl></article>
      <div class="acts gap-s"><button type="button" class="btn" id="print">Print or save as PDF</button><a class="btn line" href="${P + back}">${office ? 'Back to student account' : 'Back to fees'}</a></div></section>`);
    document.title = `${p.receipt_no} ${s.profiles.full_name}`;
    $('#print').onclick = () => print();
  },
  /* ---------- office ---------- */
  async fees(me) {
    const q = pages.fees.q ||= { from: today().slice(0, 8) + '01', to: today() };
    const [u, students, pays] = await Promise.all([unpaid(), every(() => db.from('students').select('profile_id,student_no,profiles(full_name)').order('profile_id')), every(() => db.from('payments').select('*').gte('paid_on', q.from).lte('paid_on', q.to).order('paid_on', { ascending: false }).order('id'))]);
    const who = Object.fromEntries(students.map(s => [s.profile_id, s])), good = pays.filter(p => !p.cancelled_at), sum = l => l.reduce((s, p) => s + p.amount, 0);
    const owing = u.list.filter(b => b.balance > 0).sort((a, b) => b.overdue - a.overdue || b.balance - a.balance), names = students.sort((a, b) => a.profiles.full_name.localeCompare(b.profiles.full_name));
    shell(me, 'Fees', '', html`<section class="wrap"><div class="nums"><div><b>${naira(u.owed)}</b>Still to be paid, by ${u.people} ${u.people === 1 ? 'student' : 'students'}</div><div><b>${naira(u.overdue)}</b>Overdue</div></div>
      <form id="open" class="find"><label>Open a student's account <input name="who" list="names" required autocomplete="off" placeholder="Name or student ID"></label><datalist id="names">${names.map(s => html`<option value="${s.profiles.full_name} (${s.student_no})"></option>`)}</datalist><button class="btn">Open</button>${msg}</form>
      <div class="two gap"><div><h2>Who owes</h2>${owing.length ? html`<dl class="people">${owing.map(b => html`<dt><a href="account.html?id=${b.student_id}">${who[b.student_id].profiles.full_name}</a><small>${who[b.student_id].student_no}</small></dt><dd class="amt">${naira(b.balance)}${b.overdue > 0 ? html`<small class="late">${naira(b.overdue)} overdue</small>` : ''}</dd>`)}</dl>` : html`<p class="empty">Nobody owes anything.</p>`}</div>
      <div><h2>Payments received</h2><form id="when"><div class="pair"><label>From <input type="date" name="from" value="${q.from}" max="${today()}" required></label><label>To <input type="date" name="to" value="${q.to}" max="${today()}" required></label></div>${msg}<div><button class="btn line">Show</button></div></form>
        <dl class="people totals">${Object.entries(METHOD).map(([k, t]) => html`<dt>${t}</dt><dd class="amt">${naira(sum(good.filter(p => p.method === k)))}</dd>`)}<dt><b>Total</b></dt><dd class="amt"><b>${naira(sum(good))}</b></dd></dl>
        ${good.length ? html`<div class="ledger">${good.map(p => html`<div class="${p.cancelled_at ? 'off' : ''}"><p><span><a href="account.html?id=${p.student_id}">${who[p.student_id].profiles.full_name}</a></span><b>${naira(p.amount)}</b></p><p class="meta">${date(p.paid_on)}, ${METHOD[p.method]}. <a href="../receipt.html?id=${p.id}">${p.receipt_no}</a></p></div>`)}</div>` : html`<p class="empty">No payments between these dates.</p>`}</div></div></section>`);
    onSubmit($('#open'), async f => {
      const t = f.who.trim().toLowerCase(), hits = names.filter(s => [`${s.profiles.full_name} (${s.student_no})`, s.student_no, s.profiles.full_name].some(x => x.toLowerCase() === t));
      const found = hits.length ? hits : names.filter(s => `${s.profiles.full_name} (${s.student_no})`.toLowerCase().includes(t));
      if (found.length !== 1) throw new Error(found.length ? 'More than one student matches. Choose one from the list.' : 'No student matches that.');
      location.href = `account.html?id=${found[0].profile_id}`;
    });
    onSubmit($('#when'), async f => { if (f.to < f.from) throw new Error('The last date must be after the first date.'); pages.fees.q = { from: f.from, to: f.to }; await redraw(me); });
  },
  async ledger(me) {
    const id = idIn(), s = id && ask(await db.from('students').select('student_no,profiles(full_name)').eq('profile_id', id).maybeSingle());
    if (!s) return shell(me, 'Not found', '', html`<section class="wrap"><p>That student does not exist. <a href="fees.html">Back to fees</a></p></section>`);
    const [b, charges, payments] = await getMoney(id), name = s.profiles.full_name;
    let key = crypto.randomUUID(); // one id per payment typed in, so a double press or a retry cannot save it twice
    shell(me, name, `${s.student_no} · Fees`, html`<section class="wrap"><div class="nums three-up"><div>${owes(b)}</div><div><b>${naira(b.charged)}</b>Total fees</div><div><b>${naira(b.paid)}</b>Paid so far</div></div>${b.overdue > 0 ? html`<p class="gap-s">${overdueTag(b)}</p>` : ''}
      <div class="two gap"><div><h2>Record a payment</h2><form id="pay">${moneyBox('amount', 'Amount received', 0, 'Part payments are fine.')}<label>How did they pay? <select name="method">${opts(Object.entries(METHOD))}</select></label><label hidden>Reference <small>From the bank alert or POS slip.</small><input name="reference" maxlength="120" autocomplete="off"></label><label>Date paid <input type="date" name="paid_on" value="${today()}" max="${today()}" required></label>${msg}<div><button class="btn">Save and open receipt</button></div></form>
        <h2 class="gap">Payments</h2>${paymentList(payments, true)}</div>
      <div><h2>Fees</h2>${chargeList(charges, true)}<details class="add"><summary>Add another fee</summary><form id="charge"><label>What is it for? <input name="description" required minlength="2" maxlength="250" placeholder="Registration fee"></label><div class="pair">${moneyBox('amount', 'Amount', 0)}<label>Pay by <small>Optional</small><input type="date" name="due_on"></label></div>${msg}<div><button class="btn">Add fee</button></div></form></details></div></div></section>`, html`<a class="btn" href="person.html?id=${id}">Student details</a>`);
    const pay = $('#pay'), ref = pay.reference;
    pay.method.onchange = () => { const on = pay.method.value !== 'cash'; ref.closest('label').hidden = !on; ref.required = on; };
    onSubmit(pay, async f => {
      const amount = kobo(f.amount), over = amount - Math.max(0, b.balance);
      if (over > 0 && !confirm(`${name} owes ${naira(Math.max(0, b.balance))}. You entered ${naira(amount)}, which is ${naira(over)} more. Save it anyway?`)) return;
      const r = await db.from('payments').insert({ id: key, student_id: id, amount, method: f.method, reference: f.method === 'cash' ? null : f.reference.trim(), paid_on: f.paid_on });
      if (r.error?.code !== '23505') ask(r); // 23505: an earlier try did reach the server
      location.href = `../receipt.html?id=${key}`;
    });
    onSubmit($('#charge'), async f => { ask(await db.from('charges').insert({ student_id: id, description: f.description.trim(), amount: kobo(f.amount), due_on: f.due_on || null })); await redraw(me, 'Fee added'); });
    document.querySelectorAll('[data-cancel]').forEach(form => onSubmit(form, async f => {
      ask(await db.from(form.dataset.cancel).update({ cancel_reason: f.reason.trim() }).eq('id', form.dataset.id).select('id').single()); await redraw(me, 'Cancelled');
    }));
  },
});

const adminHome = pages.admin, personFees = pages.person;
pages.admin = async me => {
  const [, u] = await Promise.all([adminHome(me), unpaid()]);
  $('main section').insertAdjacentHTML('beforeend', html`<a class="owe" href="${P}admin/fees.html" style="margin-top:22px"><span>Fees still to be paid</span><b>${naira(u.owed)}</b>${u.overdue ? html`<span class="tag bad">${naira(u.overdue)} overdue</span>` : ''}</a>`.s);
};
pages.person = async me => {
  await personFees(me);
  const id = idIn(); if (!id || !ask(await db.from('students').select('profile_id').eq('profile_id', id).maybeSingle())) return;
  $('.band .wrap').insertAdjacentHTML('beforeend', html`<a class="btn" href="account.html?id=${id}">Fees and payments</a>`.s);
};
