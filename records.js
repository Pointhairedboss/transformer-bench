// Public records of benchmark runs.
//   node records.js add runs/<run> --kind local|frontier [--model NAME] [--as PUBLIC_NAME] [--quant Q4_K_M] [--hardware "RTX 4090"] [--revision DIGEST]
//   node records.js board
//   node records.js compare --current NAME --candidate NAME [--margin 3] [--min-n 10]
// compare exits 0 = upgrade, 10 = keep current, 11 = not enough evidence, 2 = cannot compare. It never deploys anything.
const fs = require('fs'), path = require('path');
const { parseArgs } = require('util');
const FILE = process.env.BENCH_RECORDS || path.join(__dirname, 'results', 'records.jsonl');
const BOARD = process.env.BENCH_BOARD || path.join(__dirname, 'LEADERBOARD.md');
const s = { type: 'string' };
const { values: a, positionals: [cmd, run] } = parseArgs({ allowPositionals: true, options: { kind: s, model: s, as: s, quant: s, hardware: s, revision: s, app: s, current: s, candidate: s,
  margin: { ...s, default: '3' }, 'min-n': { ...s, default: '10' } } });
const die = m => { console.error(m); process.exit(2); };
const load = () => fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const mean = x => x.reduce((t, v) => t + v, 0) / x.length;
const se2 = x => x.length < 2 ? 0 : x.reduce((t, v) => t + (v - mean(x)) ** 2, 0) / (x.length - 1) / x.length;
const median = x => { const v = x.filter(n => n != null).sort((p, q) => p - q), h = v.length >> 1; return v.length ? +(v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2).toFixed(1) : undefined; };
const margin = x => 2 * Math.sqrt(se2(x)); // about 95%
const PARTS = ['history', 'diagram', 'page'];
const conditions = r => [r.grader, r.prompt_sha256, r.internet, r.temperature, r.max_tokens, r.method || 'one shot'].join('|');
const latest = rows => [...new Map(rows.map(r => [r.model, r])).values()]; // the file is in the order added

function add() {
  if (!run || !['local', 'frontier'].includes(a.kind)) die('usage: node records.js add runs/<run> --kind local|frontier');
  const sum = JSON.parse(fs.readFileSync(path.join(run, 'summary.json'), 'utf8'));
  const rows = fs.readFileSync(path.join(run, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const names = [...new Set(rows.map(r => r.model))].filter(m => !a.model || m === a.model);
  if (!names.length) die('no such model in that run');
  if (a.as && names.length > 1) die('--as needs --model when a run holds several models');
  if (rows.some(r => !r.error && !r.parts)) die('that run was scored by an old grader. Score it again: node run.js --regrade runs/OLD --out runs/NEW');
  // Marks from 0 to 3 given by hand, as {"NAME": {"truth": 1, "art": 2}}, where NAME is the answer's name in results.jsonl.
  const file = path.join(run, 'review.json'), review = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const old = load(), id = path.basename(path.resolve(run)), fresh = [];
  for (const m of names) {
    const ok = rows.filter(r => r.model === m && !r.error), set = ok[0]?.thinking || 'default';
    const name = (a.as || m) + (set === 'default' ? '' : ` (thinking ${set})`); // each mode is its own entry
    if (/^[/~.]|\\|\.gguf$/i.test(name)) die(`"${name}" looks like a file path. Give a public name with --model and --as.`);
    if (!ok.length) { console.error(`skipped ${name}: no graded answers`); continue; }
    if (old.some(r => r.run === id && r.model === name && r.grader === sum.grader)) die(`${name} from ${id} is already recorded`);
    // Chosen fields only: the server address and local paths in summary.json stay private.
    fresh.push({ date: sum.date || fs.statSync(path.join(run, 'summary.json')).mtime.toISOString().slice(0, 10), run: id, model: name, kind: a.kind,
      app: a.app, quant: a.quant, hardware: a.hardware, revision: a.revision, internet: ok[0].internet, context: ok[0].context, extra: sum.settings.extra === '{}' ? undefined : sum.settings.extra,
      thinking_seen: ok[0].thinking_chars == null ? undefined : ok.filter(r => r.thinking_chars > 0).length, temperature: sum.settings.temperature, max_tokens: sum.settings['max-tokens'],
      grader: sum.grader, prompt_sha256: sum.prompt_sha256, errors: rows.filter(r => r.model === m && r.error).length,
      method: sum.settings.method, ...Object.fromEntries(PARTS.map(p => [p, ok.map(r => r.parts[p])])),
      ...Object.fromEntries(['truth', 'art'].map(k => [k, ok.map(r => review[r.name]?.[k])]).filter(([, v]) => v.every(Number.isFinite))),
      seconds: median(ok.map(r => r.seconds)), first_token_seconds: median(ok.map(r => r.first_token_seconds)), tokens_per_second: median(ok.map(r => r.tokens_per_second)), cut_off: ok.filter(r => r.finish === 'length').length });
  }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  for (const r of fresh) { fs.appendFileSync(FILE, JSON.stringify(r) + '\n'); console.log('recorded', r.model); }
  board();
}

function board() {
  const all = load(), esc = t => String(t ?? '').replace(/[|\n<>]/g, ' ');
  const cell = x => !x ? '' : `${mean(x).toFixed(1)}${x.length > 1 ? ' ± ' + margin(x).toFixed(1) : ''}`;
  const hand = x => x ? `${median(x)} of 3` : 'not reviewed';
  const table = (heads, rows) => `| ${heads.join(' | ')} |\n|${heads.map(() => '---').join('|')}|\n` + rows.map(r => `| ${r.join(' | ')} |\n`).join('');
  const tail = r => [r.errors, r.cut_off ?? '', r.seconds ?? '', r.tokens_per_second ?? '', esc([r.app, r.thinking_seen == null ? '' : `thinking seen in ${r.thinking_seen} of ${(r.page || r.build).length}`, r.context && r.context !== 'unknown' ? `context ${r.context}` : '', r.quant, r.hardware, r.revision].filter(Boolean).join(', ')), r.date];
  const TAIL = ['Errors', 'Cut off', 'Seconds', 'Tokens/s', 'Details', 'Date'];
  const section = (keep, draw) => { const some = all.filter(keep); let out = '';
    for (const key of [...new Set(some.map(conditions))].reverse()) { const rows = latest(some.filter(r => conditions(r) === key)), r0 = rows[0];
      out += `\n### Grader ${esc(r0.grader)}, ${esc(r0.method || 'one shot')}, internet: ${esc(r0.internet)}, ${r0.temperature === 'app' ? 'app snapshots' : `temperature ${esc(r0.temperature)}, up to ${esc(r0.max_tokens)} tokens`}, prompt ${esc(r0.prompt_sha256).slice(0, 8)}\n\n` + draw(rows); }
    return out; };
  let md = '# Leaderboard\n\nGenerated by `node records.js board`. Do not edit by hand.\n\nHistory, diagram and page are each out of 100, and are never added together. Truth and art are marked by hand from 0 to 3. ± is roughly a 95% margin, and only covers repeat runs of this one prompt. Compare models only within a table, where every setting matches. Hardware, compression and thinking effort still differ, so this compares setups, not models in general. Models are listed by name, not ranked.\n';
  md += section(r => r.page, rows => table(['Setup', 'Kind', 'History', 'Truth', 'Diagram', 'Art', 'Page', 'Runs', ...TAIL],
    rows.sort((x, y) => x.model.localeCompare(y.model)).map(r => [esc(r.model), r.kind, cell(r.history), hand(r.truth), cell(r.diagram), hand(r.art), cell(r.page), r.page.length, ...tail(r)]))) || '\nNo results recorded with the current grader yet.\n';
  const before = section(r => !r.page, rows => table(['Setup', 'Kind', 'Build', 'Facts', 'Runs', ...TAIL],
    rows.sort((x, y) => mean(y.build) - mean(x.build)).map(r => [esc(r.model), r.kind, cell(r.build), cell(r.facts), r.build.length, ...tail(r)])));
  if (before) md += '\n## Older results: do not use these to choose a model\n\nThe first grader had known faults. One diagram typo cost 46 of the 100 build points, half of the score hardly varied between pages, and it could credit a false story for containing the right word. It was also built from the one frontier answer it scored, so the gap to that answer has been removed.\n' + before;
  fs.writeFileSync(BOARD, md);
}

function compare() {
  const all = load(), find = n => latest(all.filter(r => r.model === n))[0] || die(`no record for ${n}`);
  const cur = find(a.current), cand = find(a.candidate), need = +a['min-n'], m = +a.margin;
  if (!(need >= 2) || !Number.isFinite(m)) die('--min-n must be 2 or more and --margin a number');
  if (conditions(cur) !== conditions(cand)) die('settings, prompt, grader or internet access differ, so these are not comparable');
  const out = (code, decision, why) => { console.log(JSON.stringify({ decision, why, current: a.current, candidate: a.candidate })); process.exit(code); };
  if (!cur.page || !cand.page) die('those results came from the old grader');
  if (Math.min(cur.page.length, cand.page.length) < need) out(11, 'unsure', `needs at least ${need} graded runs of each`);
  if (cand.errors) out(11, 'unsure', 'the candidate had failed requests');
  const cmp = k => { const d = mean(cand[k]) - mean(cur[k]), w = 2 * Math.sqrt(se2(cand[k]) + se2(cur[k])); return { d, lo: d - w, hi: d + w }; };
  const parts = PARTS.map(p => [p, cmp(p)]);
  const why = parts.map(([p, x]) => `${p} change ${x.d.toFixed(1)} (${x.lo.toFixed(1)} to ${x.hi.toFixed(1)})`).join(', ') + `, margin ${m}`;
  if (parts.some(([, x]) => x.hi < -m) || parts.every(([, x]) => x.hi < m)) out(10, 'keep', why); // clearly worse at something, or better at nothing
  if (parts.every(([, x]) => x.lo >= -m) && parts.some(([, x]) => x.lo >= m)) out(0, 'upgrade', why);
  out(11, 'unsure', why);
}
({ add, board, compare }[cmd] || (() => die('usage: node records.js add|board|compare')))();
