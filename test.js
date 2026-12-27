// Checks the grader itself: each deliberate fault must fail its own check and nothing unrelated.
const assert = require('assert');
const { grade } = require('./grade');
const DIAGRAM = `flowchart TD
in_1["Input embedding"] --> pos["Positional encoding"] --> Enc
subgraph Enc["Encoder"]
ea["Self-attention"] --> en["Add and norm"] --> ef["Feed-forward"]
end
subgraph Dec["Decoder"]
da["Masked self-attention"] --> dc["Cross-attention"] --> df["Feed-forward"]
end
tgt["Target embedding"] --> da
ef --> dc
df --> out_1["Linear and softmax"]`;
const good = `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><main>
<p>Pavel Nekrasov said the law of large numbers needs independent events, and tied that to free will. Andrey Markov answered with chains of dependent events. Claude Shannon used such chains to model English in 1948. Recurrent networks later carried memory along a sentence, and attention let them look back. In 2017 the paper Attention Is All You Need kept attention alone.</p>
<pre class="mermaid">${DIAGRAM}</pre>
<svg width="300" height="200"><circle cx="50" cy="50" r="40"/><rect x="100" y="20" width="50" height="50"/><path d="M0 0L300 200"/></svg>
</main><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><script>mermaid.initialize({startOnLoad:true})</script>
</body></html>`;
const swap = (a, b) => { const s = good.replace(a, b); assert.notStrictEqual(s, good, 'edit did not apply: ' + a); return s; };
const diagram = ['mermaid_renders', 'labels_readable', 'diagram_components', 'encoder_decoder', 'masked_and_cross', 'links_one_piece', 'links_in_to_out', 'links_block_order', 'links_encoder_feeds_decoder'];
const filler = 'word '.repeat(45);
const cases = [
  ['good page', good, []],
  ['fenced with reasoning', '<think>hmm <html></think>Here you go:\n```html\n' + good + '\n```\nEnjoy!', []],
  ['wrong mathematician', swap(/Nekrasov/g, 'Kolmogorov'), ['names_both', 'opens_with_dispute', 'dispute_substance']],
  ['right word, wrong story', swap(/Pavel Nekrasov|Andrey Markov/g, 'Someone'), ['names_both', 'opens_with_dispute', 'dispute_substance']],
  ['facts outside the main paragraph count', swap('In 2017 the paper Attention Is All You Need kept attention alone.</p>', '</p><h2>2017: Attention Is All You Need</h2>'), []],
  ['bad mermaid costs only the diagram', swap('ea["Self-attention"]', 'ea["Self [[('), diagram],
  ['encoder leads nowhere', swap('ef --> dc', 'ea --> dc'), ['links_encoder_feeds_decoder']],
  ['cross-attention named as in the paper', swap('Cross-attention', 'Multi-head attention'), []],
  ['named as in the paper, encoder not linked', swap('Cross-attention', 'Multi-head attention').replace('ef --> dc', 'ef --> da'), ['masked_and_cross', 'links_encoder_feeds_decoder']],
  ['label Mermaid cannot show', swap('pos["Positional encoding"]', 'pos["+ Positional encoding"]').replace(/"Feed-forward"/g, '"Position-wise feed-forward"'), ['labels_readable', 'diagram_components']],
  ['block cut off', swap('--> pos["Positional encoding"] --> Enc', '--> pos["Positional encoding"]'), ['links_one_piece']],
  ['no path to the output', swap('df --> out_1["Linear and softmax"]', 'out_1["Linear and softmax"] --> df'), ['links_in_to_out']],
  ['too long', swap('</p>', ' ' + filler.repeat(4) + '</p>'), ['one_paragraph']],
  ['two long paragraphs', swap('</p>', `</p><p>${filler}</p>`), ['one_paragraph']],
  ['no art', swap(/<svg[\s\S]*?<\/svg>/, ''), ['art_present']],
  ['script error', swap('</body>', '<script>nope()</script></body>'), ['no_script_errors']],
  ['too wide on phone', swap('</main>', '<div style="width:900px">x</div></main>'), ['fits_phone']],
  ['cut off', swap('</body></html>', ''), ['complete_html']],
];
const jobs = cases.map(([name, html, want]) => async () => {
  const r = await grade(html), got = Object.keys(r.checks).filter(k => r.checks[k] < 1);
  return [want.every(k => got.includes(k)) && got.length === want.length, name, JSON.stringify(r.parts), got.join(',') || '-', r.facts.errors.join()];
});
jobs.push(async () => { const r = await grade(good.replace(/<script src[\s\S]*<\/script>/, '<script type="module">import m from "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs";m.initialize({startOnLoad:true})</script>'));
  return [r.checks.mermaid_renders === 1, 'mermaid as an ES module', r.facts.errors.join()]; });
// The slowest case goes first, so the others run beside it.
jobs.unshift(async () => { const r = await grade('<!doctype html><html><body><script>while(1);</script></body></html>'); return [r.facts.timeout, 'infinite loop times out', JSON.stringify(r.parts)]; });
for (const [name, html] of [['empty answer', ''], ['blank page', '<!doctype html><html><body></body></html>']])
  jobs.push(async () => { const r = await grade(html); return [Object.values(r.parts).every(v => v === 0), name + ' scores 0']; });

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
  process.exit(bad ? 1 : 0);
})();
