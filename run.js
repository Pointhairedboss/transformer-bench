// node run.js --models a,b [--n 5] [--base-url http://localhost:11434/v1] [--temperature 0.7|default] [--max-tokens 16000] [--internet no|yes|unknown]
// --internet only labels the run. It gives a model no access and never changes the prompt.
// Any OpenAI-compatible chat endpoint. The key, if one is needed, is read from EVAL_API_KEY.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { parseArgs } = require('util');
const { grade, CHECKS, VERSION } = require('./grade');
const { values: a } = parseArgs({ options: { models: { type: 'string' }, n: { type: 'string', default: '5' }, 'base-url': { type: 'string', default: 'http://localhost:11434/v1' },
  temperature: { type: 'string', default: '0.7' }, 'max-tokens': { type: 'string', default: '16000' }, out: { type: 'string' },
  internet: { type: 'string', default: 'unknown' } } });
if (!['no', 'yes', 'unknown'].includes(a.internet)) { console.error('--internet must be no, yes or unknown'); process.exit(2); }
if (!a.models) { console.error('--models is required'); process.exit(2); }
const prompt = fs.readFileSync(path.join(__dirname, 'prompt.txt'), 'utf8').trim();
const out = a.out || path.join(__dirname, 'runs', new Date().toISOString().replace(/[:.]/g, '-'));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mean = x => x.reduce((s, v) => s + v, 0) / x.length;
const sd = x => x.length < 2 ? 0 : Math.sqrt(x.reduce((s, v) => s + (v - mean(x)) ** 2, 0) / (x.length - 1));

async function ask(model, seed) {
  const r = await fetch(a['base-url'].replace(/\/$/, '') + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(20 * 60e3),
    headers: { 'content-type': 'application/json', ...(process.env.EVAL_API_KEY && { authorization: `Bearer ${process.env.EVAL_API_KEY}` }) },
    body: JSON.stringify({ model, seed, ...(a.temperature !== 'default' && { temperature: +a.temperature }), max_tokens: +a['max-tokens'], messages: [{ role: 'user', content: prompt }] }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json(), calls = j.choices[0].message.tool_calls?.length || 0;
  if (calls && !(j.choices[0].message.content || '').trim()) throw new Error('model asked for a tool instead of answering; this runner has no tools');
  return { text: j.choices[0].message.content || '', finish: j.choices[0].finish_reason, tokens: j.usage?.completion_tokens ?? null, tool_calls: calls };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const rows = [];
  for (const model of a.models.split(',').map(s => s.trim()).filter(Boolean)) for (let i = 0; i < +a.n; i++) {
    const name = `${model.replace(/[^\w.-]+/g, '_')}-${i}`, t0 = Date.now();
    let row = { model, sample: i, name, internet: a.internet };
    try {
      const r = await ask(model, i);
      fs.writeFileSync(path.join(out, name + '.txt'), r.text);
      row = { ...row, seconds: (Date.now() - t0) / 1000, finish: r.finish, tokens: r.tokens, tool_calls: r.tool_calls, ...await grade(r.text, path.join(out, name + '.png')) };
    } catch (e) { row.error = String(e.message); } // endpoint failure: reported, never scored as a model failure
    rows.push(row);
    fs.appendFileSync(path.join(out, 'results.jsonl'), JSON.stringify(row) + '\n');
    console.log(name, row.error ? 'ERROR ' + row.error : `${row.score}  (${row.finish}, ${row.seconds.toFixed(0)}s)`);
  }
  const summary = [...new Set(rows.map(r => r.model))].map(model => {
    const all = rows.filter(r => r.model === model), ok = all.filter(r => !r.error);
    if (!ok.length) return { model, internet: a.internet, n: 0, errors: all.length };
    const s = ok.map(r => r.score);
    return { model, internet: a.internet, n: ok.length, errors: all.length - ok.length, mean: +mean(s).toFixed(1),
      build: +mean(ok.map(r => r.build_score)).toFixed(1), build_sd: +sd(ok.map(r => r.build_score)).toFixed(1), facts: +mean(ok.map(r => r.facts_score)).toFixed(1), facts_sd: +sd(ok.map(r => r.facts_score)).toFixed(1), sd: +sd(s).toFixed(1), min: Math.min(...s), truncated: ok.filter(r => r.finish === 'length').length,
      groups: Object.fromEntries(Object.keys(ok[0].groups).map(g => [g, +mean(ok.map(r => r.groups[g])).toFixed(1)])),
      checks: Object.fromEntries(CHECKS.map(([id]) => [id, +mean(ok.map(r => r.checks[id])).toFixed(2)])) };
  });
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ grader: VERSION, prompt_sha256: crypto.createHash('sha256').update(prompt).digest('hex'), settings: { ...a }, summary }, null, 2));
  fs.writeFileSync(path.join(out, 'gallery.html'), `<!doctype html><meta charset="utf-8"><title>Benchmark gallery</title><style>body{font:15px system-ui;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:24px}img{width:100%;height:420px;object-fit:cover;object-position:top;border:1px solid #999}</style><h1>Benchmark gallery</h1><main>${
    rows.filter(r => !r.error).map(r => `<div><a href="${esc(r.name)}.png"><img alt="" src="${esc(r.name)}.png"></a><b>${esc(r.name)}</b>: build ${r.build_score}, facts ${r.facts_score}, total ${r.score}<br>Failed: ${esc(Object.entries(r.checks).filter(([, v]) => v < 1).map(([k]) => k).join(', ') || 'none')}</div>`).join('')}</main>`);
  console.table(summary.map(({ groups, checks, ...row }) => row));
  console.log('Saved to', out);
  if (rows.some(r => r.error)) process.exitCode = 1;
})();
