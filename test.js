// Checks the grader itself: each deliberate defect must fail its own check and nothing unrelated.
const fs = require('fs'), assert = require('assert');
const { grade, extract, CHECKS } = require('./grade');
// The reference answer is kept out of the public repository so it cannot leak into training data.
const REF = __dirname + '/fixtures/reference.html';
const ref = fs.existsSync(REF) ? fs.readFileSync(REF, 'utf8') : null;
const swap = (a, b) => { const s = ref.replace(a, b); assert.notStrictEqual(s, ref, 'fixture edit did not apply: ' + a); return s; };
const minimal = load => `<!doctype html><html><body><p>Transformer</p><pre class="mermaid">graph TD
A[Embedding]-->B[Attention]</pre>${load}</body></html>`;
const cases = !ref ? [] : [
  ['reference', ref, []],
  ['fenced with reasoning', '<think>hmm <html></think>Here you go:\n```html\n' + ref + '\n```\nEnjoy!', []],
  ['too long', swap('In 1902 the', 'In 1902, as many have since retold, the'), ['paragraph_length']],
  ['wrong mathematician', swap(/Nekrasov/g, 'Kolmogorov'), ['names_nekrasov', 'opens_with_dispute']],
  ['bad mermaid syntax', swap('ea["Multi-head self-attention"]', 'ea["Multi-head [[('), ['mermaid_renders', 'diagram_components', 'encoder_decoder', 'masked_and_cross', 'diagram_connected']],
  ['no art', swap(/<svg[\s\S]*?<\/svg>/, ''), ['vector_art_present', 'vector_art_developed']],
  ['script error', swap('</body>', '<script>nope()</script></body>'), ['no_script_errors']],
  ['too wide on phone', swap('</main>', '<div style="width:900px">x</div></main>'), ['fits_phone']],
  // Mermaid starts itself, so a page cut off in its last script still draws
  ['truncated', ref.slice(0, ref.indexOf('</script>\n</body>') - 300), ['complete_html']],
];
const jobs = cases.map(([name, html, want]) => async () => {
  const r = await grade(html), got = Object.keys(r.checks).filter(k => r.checks[k] < 1);
  const splitOk = name !== 'wrong mathematician' || (r.build_score === 100 && r.facts_score < 100);
  return [splitOk && want.every(k => got.includes(k)) && got.length === want.length, name, r.score, got.join(',') || '-', r.facts.errors.join()];
});
for (const [name, load] of [['classic script', '<script src="https://cdn.jsdelivr.net/npm/mermaid/dist/mermaid.min.js"></script><script>mermaid.initialize({startOnLoad:true})</script>'],
  ['ES module', '<script type="module">import m from "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs";m.initialize({startOnLoad:true})</script>']])
  jobs.push(async () => { const r = await grade(minimal(load)); return [r.checks.mermaid_renders === 1, 'mermaid via ' + name, r.facts.errors.join()]; });
// The slowest case goes first, so the others run beside it.
jobs.unshift(async () => { const r = await grade('<!doctype html><html><body><script>while(1);</script></body></html>'); return [r.facts.timeout, 'infinite loop times out', r.score]; });
jobs.push(async () => { const r = await grade(''); return [r.score === 0, 'empty answer scores 0']; });

(async () => {
  let bad = 0, next = 0;
  const lane = async () => { while (next < jobs.length) {
    const [ok, ...info] = await jobs[next++]();
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'FAIL', ...info);
  } };
  const lanes = Math.max(1, Math.min(4, require('os').availableParallelism?.() ?? 2));
  await Promise.all(Array.from({ length: lanes }, lane));
  console.log(bad ? `${bad} failed` : `all ${jobs.length} passed`);
  if (!ref) console.log('SKIPPED 9 cases: fixtures/reference.html is missing (see README)');
  process.exit(bad ? 1 : 0);
})();
