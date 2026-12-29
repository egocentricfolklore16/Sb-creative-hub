// Certificate check on verify.html. The key is the public one: it can look up one code, never list certificates.
{
  const API = 'https://ucahgvjnblbnykimaxet.supabase.co', KEY = 'sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
  const form = document.querySelector('#verify'), out = document.querySelector('#v-result');
  const show = (kind, title, lines = []) => {
    out.className = 'verdict ' + kind;
    out.replaceChildren(...[['h3', title], ...lines.map(l => ['p', l])].map(([tag, text]) => Object.assign(document.createElement(tag), { textContent: text })));
  };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const code = form.code.value.toUpperCase().replace(/[^0-9A-F]/g, ''), b = form.querySelector('button');
    if (code.length !== 12) return show('no', 'That code is not complete', ['It has 12 characters: numbers, and letters from A to F.']);
    b.disabled = true; show('', 'Checking');
    try {
      const r = await fetch(API + '/rest/v1/rpc/verify_certificate', { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
      if (!r.ok) throw new Error(r.status);
      const [c] = await r.json(), day = c && new Date(c.issued_on + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      if (!c) show('no', 'We have no certificate with that code', ['Check each letter and number, then try again.']);
      else if (!c.valid) show('no', 'This certificate is no longer valid', ['SB Creative Hub has withdrawn it. Please call us.']);
      else show('yes', 'This certificate is genuine', [`${c.student_name} completed ${c.course_title}.`, `Given on ${day}.`]);
    } catch { show('no', 'We could not check it just now', ['Check your internet and try again, or call us.']); }
    b.disabled = false;
  });
  const given = new URLSearchParams(location.search).get('code');
  if (given) { form.code.value = given; form.requestSubmit(); }
}
