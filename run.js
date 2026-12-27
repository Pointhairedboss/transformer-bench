// node run.js --models a,b [--n 5] [--base-url http://localhost:11434/v1] [--temperature default|0.7] [--max-tokens 24000] [--internet no|yes|unknown]
//   [--thinking default|on|off --extra '{"json":"added to the request"}'] [--context 32768]
//   node run.js --regrade runs/OLD --out runs/NEW   scores saved answers again with the current grader; no model runs, and OLD is not changed
//   --first-seed 100 gives fresh answers on a server that repeats itself for the same seed
// --thinking and --context only label the run; --extra is what actually switches thinking, and differs by server.
// --internet only labels the run. It gives a model no access and never changes the prompt.
// Any OpenAI-compatible chat endpoint. The key, if one is needed, is read from EVAL_API_KEY.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { parseArgs } = require('util');
const { grade, CHECKS, PARTS, VERSION } = require('./grade');
const { values: a } = parseArgs({ options: { models: { type: 'string' }, n: { type: 'string', default: '5' }, 'base-url': { type: 'string', default: 'http://localhost:11434/v1' },
  temperature: { type: 'string', default: 'default' }, 'max-tokens': { type: 'string', default: '24000' }, out: { type: 'string' },
  internet: { type: 'string', default: 'unknown' }, thinking: { type: 'string', default: 'default' }, extra: { type: 'string', default: '{}' }, context: { type: 'string', default: 'unknown' }, regrade: { type: 'string' }, 'first-seed': { type: 'string', default: '0' } } });
if (!['default', 'on', 'off'].includes(a.thinking)) { console.error('--thinking must be default, on or off'); process.exit(2); }
if (a.thinking !== 'default' && a.extra === '{}') { console.error('--thinking on or off needs --extra with the setting this server uses'); process.exit(2); }
const extra = JSON.parse(a.extra);
if (['model', 'messages', 'seed', 'stream', 'temperature', 'max_tokens', 'tools'].some(k => k in extra)) { console.error('--extra cannot change the test itself'); process.exit(2); }
if (!['no', 'yes', 'unknown'].includes(a.internet)) { console.error('--internet must be no, yes or unknown'); process.exit(2); }
if (a.regrade && (!a.out || path.resolve(a.out) === path.resolve(a.regrade))) { console.error('--regrade needs a different --out'); process.exit(2); }
if (!a.models && !a.regrade) { console.error('--models is required'); process.exit(2); }
const prompt = fs.readFileSync(path.join(__dirname, 'prompt.txt'), 'utf8').trim();
const out = a.out || path.join(__dirname, 'runs', new Date().toISOString().replace(/[:.]/g, '-'));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mean = x => x.reduce((s, v) => s + v, 0) / x.length;
const sd = x => x.length < 2 ? 0 : Math.sqrt(x.reduce((s, v) => s + (v - mean(x)) ** 2, 0) / (x.length - 1));

async function ask(model, seed) {
  const t0 = Date.now();
  const r = await fetch(a['base-url'].replace(/\/$/, '') + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(60 * 60e3),
    headers: { 'content-type': 'application/json', ...(process.env.EVAL_API_KEY && { authorization: `Bearer ${process.env.EVAL_API_KEY}` }) },
    body: JSON.stringify({ ...extra, model, seed, stream: true, stream_options: { include_usage: true }, ...(a.temperature !== 'default' && { temperature: +a.temperature }), max_tokens: +a['max-tokens'], messages: [{ role: 'user', content: prompt }] }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // Streamed, because Node drops a connection that stays silent for five minutes, and to time the first token.
  let text = '', finish = null, tokens = null, calls = 0, first = null, buf = '', thought = 0;
  const take = j => {
    if (j.error) throw new Error('server: ' + (j.error.message || JSON.stringify(j.error)).slice(0, 200));
    const c = j.choices?.[0], m = c?.delta || c?.message || {};
    if (first === null && (m.content || m.reasoning_content || m.reasoning)) first = (Date.now() - t0) / 1000;
    thought += (m.reasoning_content || m.reasoning || '').length;
    text += m.content || ''; calls += m.tool_calls?.length || 0;
    finish = c?.finish_reason || finish; tokens = j.usage?.completion_tokens ?? tokens;
  };
  const streamed = /event-stream/.test(r.headers.get('content-type') || '');
  if (!streamed) { take(await r.json()); first = null; } // the server ignored the request to stream
  else {
    const line = l => { const d = l.match(/^data:\s*(.*)$/)?.[1]?.trim(); if (d && d !== '[DONE]') take(JSON.parse(d)); };
    const dec = new TextDecoder();
    for await (const chunk of r.body) { buf += dec.decode(chunk, { stream: true }); const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }
    line(buf);
    if (!finish) throw new Error('the stream ended before the answer was finished');
  }
  if (calls && !text.trim()) throw new Error('model asked for a tool instead of answering; this runner has no tools');
  const seconds = (Date.now() - t0) / 1000;
  const thinking_chars = thought + [...text.matchAll(/<think>([\s\S]*?)(<\/think>|$)/gi)].reduce((n, m) => n + m[1].length, 0);
  return { text, thinking_chars, finish, tokens, tool_calls: calls, seconds, first_token_seconds: first === null ? null : +first.toFixed(2),
    tokens_per_second: tokens && first !== null && seconds > first ? +(tokens / (seconds - first)).toFixed(1) : null };
}

const show = p => PARTS.map(k => `${k} ${p[k]}`).join(', ');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const rows = [];
  const old = a.regrade && JSON.parse(fs.readFileSync(path.join(a.regrade, 'summary.json'), 'utf8'));
  if (old) for (const was of fs.readFileSync(path.join(a.regrade, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))) {
    const { grader, score, build_score, facts_score, groups, parts, checks, facts, ...row } = was;
    if (!row.error) { const text = fs.readFileSync(path.join(a.regrade, row.name + '.txt'), 'utf8');
      fs.writeFileSync(path.join(out, row.name + '.txt'), text);
      Object.assign(row, await grade(text, path.join(out, row.name + '.png'))); }
    rows.push(row); fs.appendFileSync(path.join(out, 'results.jsonl'), JSON.stringify(row) + '\n');
  }
  else for (const model of a.models.split(',').map(s => s.trim()).filter(Boolean)) for (let i = 0; i < +a.n; i++) {
    const name = `${model.replace(/[^\w.-]+/g, '_')}-${i}`;
    let row = { model, sample: i, name, internet: a.internet, thinking: a.thinking, context: a.context };
    try {
      const r = await ask(model, +a['first-seed'] + i);
      fs.writeFileSync(path.join(out, name + '.txt'), r.text);
      row = { ...row, seconds: r.seconds, first_token_seconds: r.first_token_seconds, tokens_per_second: r.tokens_per_second, finish: r.finish, tokens: r.tokens, tool_calls: r.tool_calls, thinking_chars: r.thinking_chars, ...await grade(r.text, path.join(out, name + '.png')) };
    } catch (e) { row.error = String(e.message); } // endpoint failure: reported, never scored as a model failure
    rows.push(row);
    fs.appendFileSync(path.join(out, 'results.jsonl'), JSON.stringify(row) + '\n');
    console.log(name, row.error ? 'ERROR ' + row.error : `${show(row.parts)}  (${row.finish}, ${row.seconds.toFixed(0)}s)`);
  }
  const summary = [...new Set(rows.map(r => r.model))].map(model => {
    const all = rows.filter(r => r.model === model), ok = all.filter(r => !r.error);
    if (!ok.length) return { model, internet: a.internet, n: 0, errors: all.length };
    return { model, internet: a.internet, n: ok.length, errors: all.length - ok.length, truncated: ok.filter(r => r.finish === 'length').length,
      ...Object.fromEntries(PARTS.flatMap(p => { const x = ok.map(r => r.parts[p]); return [[p, +mean(x).toFixed(1)], [p + '_sd', +sd(x).toFixed(1)]]; })),
      checks: Object.fromEntries(CHECKS.map(([id]) => [id, +mean(ok.map(r => r.checks[id])).toFixed(2)])) };
  });
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ grader: VERSION, prompt_sha256: old ? old.prompt_sha256 : crypto.createHash('sha256').update(prompt).digest('hex'),
    date: old ? old.date || fs.statSync(path.join(a.regrade, 'summary.json')).mtime.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10), regraded_from: old ? old.grader : undefined, settings: old ? old.settings : { ...a }, summary }, null, 2));
  fs.writeFileSync(path.join(out, 'gallery.html'), `<!doctype html><meta charset="utf-8"><title>Benchmark gallery</title><style>body{font:15px system-ui;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:24px}img{width:100%;height:420px;object-fit:cover;object-position:top;border:1px solid #999}</style><h1>Benchmark gallery</h1><main>${
    rows.filter(r => !r.error).map(r => `<div><a href="${esc(r.name)}.png"><img alt="" src="${esc(r.name)}.png"></a><b>${esc(r.name)}</b>: ${show(r.parts)}<br>Failed: ${esc(Object.entries(r.checks).filter(([, v]) => v < 1).map(([k]) => k).join(', ') || 'none')}</div>`).join('')}</main>`);
  console.table(summary.map(({ checks, ...row }) => row));
  console.log('Saved to', out);
  if (rows.some(r => r.error)) process.exitCode = 1;
})();
