// The locked 20-page benchmark, start to finish. The test itself is in benchmark/: rules, prompts' facts, settings and the baseline.
//   node bench.js run --model ID --name NAME --base-url URL (--like nemochonk | --extra JSON) [--n 20]   make the pages, then check them
//   node bench.js check runs/NAME              mark the diagrams automatically and compare with the baseline
//   node bench.js blind runs/OUT runs/A ...    shuffle the diagrams of several runs, names hidden, for marking by hand
//   node bench.js score runs/OUT               add up the hand marks and open the key
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const { parseArgs } = require('util');
const { chromium } = require('playwright');
const { checker, unfence } = require('./check-diagram');
const HERE = __dirname, B = path.join(HERE, 'benchmark'), s = { type: 'string' };
const die = m => { console.error(m); process.exit(2); };
const lines = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

function lock() { // the files that define the test must be the ones the baseline was made with
  const bad = fs.readFileSync(path.join(B, 'LOCK.sha256'), 'utf8').trim().split(/\r?\n/).map(l => l.split(/\s+\*?/)).filter(([h, f]) => crypto.createHash('sha256').update(fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex') !== h).map(x => x[1]);
  return bad;
}
const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; };
function fisher(a, n, b, m) { // two-sided chance of a gap this big if both setups were equally good
  const lf = x => { let t = 0; for (let i = 2; i <= x; i++) t += Math.log(i); return t; }, C = (x, y) => lf(x) - lf(y) - lf(x - y), P = x => Math.exp(C(n, x) + C(m, a + b - x) - C(n + m, a + b));
  let p = 0; for (let x = Math.max(0, a + b - m); x <= Math.min(n, a + b); x++) if (P(x) <= P(a) * (1 + 1e-9)) p += P(x); return Math.min(1, p);
}
const median = x => { const v = [...x].sort((a, b) => a - b), h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
const baseline = () => { const by = {}; for (const r of lines(path.join(B, 'baseline', 'pages.jsonl'))) (by[r.model] ??= []).push(r); return by; };
function line(name, rows) { const k = rows.filter(r => r.pass).length, t = rows.reduce((x, r) => x + r.seconds, 0) / 60, [lo, hi] = wilson(k, rows.length);
  console.log(`${name.padEnd(30)} ${k}/${rows.length} correct and readable (likely ${Math.round(lo * 100)}-${Math.round(hi * 100)}%)   ${k ? (t / k).toFixed(1) : 'no'} min per correct page   ${(median(rows.map(r => r.seconds)) / 60).toFixed(1)} min per page`); return k; }
function versus(name, rows) { console.log('\nBaseline (marked by hand, blind):'); const k = rows.filter(r => r.pass).length;
  for (const [m, b] of Object.entries(baseline())) { const p = fisher(k, rows.length, line(m, b), b.length); console.log(`${''.padEnd(30)} ${name} against this: ${p < 0.05 ? 'a real difference is likely' : 'could be chance'} (p = ${p.toFixed(2)})`); }
  console.log('\nTimes only compare on the same hardware.'); }

const finalDiagram = (run, page) => { const f = ['fix', 'diagram'].map(x => path.join(run, 'steps', `${page}-${x}.txt`)).find(x => fs.existsSync(x)); return f ? unfence(fs.readFileSync(f, 'utf8')) : null; };

async function check(run) {
  const rows = lines(path.join(run, 'results.jsonl')), c = await checker(), out = [];
  for (const r of rows) {
    if (r.error) { console.log(`LOST  ${r.name}  ${r.error}`); continue; } // no page was made: make it again with its own seed, and report it
    const code = finalDiagram(run, r.name), v = code ? await c.check(code) : { px: null, faults: [[0, 'no diagram']] };
    if (r.finish === 'length') v.faults.push([0, 'cut off by the token limit']);
    out.push({ page: r.name, pass: !v.faults.length, faults: v.faults, text_px: v.px, seconds: r.seconds, tokens: r.tokens });
    console.log(`${v.faults.length ? 'FAIL' : 'pass'}  ${r.name}  ${v.faults.map(f => `check ${f[0]}: ${f[1]}`).join('; ')}`);
  }
  await c.close(); fs.writeFileSync(path.join(run, 'check.json'), JSON.stringify(out, null, 1));
  if (!out.length) die('no finished pages');
  const name = path.basename(path.resolve(run)); console.log('\nAutomatic marks. Look at the failures and any close call yourself.'); line(name, out); versus(name, out);
  if (out.length < rows.length) console.log(`${rows.length - out.length} page(s) were lost and are not counted.`);
}

function run(a) {
  if (!a.model || !a.name || !a['base-url']) die('run needs --model, --name and --base-url');
  const bad = lock(); if (bad.length) die('These files differ from the locked test, so the result would not compare with the baseline: ' + bad.join(', '));
  const set = JSON.parse(fs.readFileSync(path.join(B, 'settings.json'), 'utf8')).models;
  if (!a.extra && !set[a.like]) die(`give the sampling settings: --extra JSON (use the maker's recommended ones), or --like ${Object.keys(set).join(' | ')}`);
  const out = path.join('runs', a.name), r = spawnSync(process.execPath, [path.join(HERE, 'assemble.js'), '--model', a.model, '--n', a.n, '--first-seed', '10000', '--base-url', a['base-url'], '--context', '65536', '--max-tokens', '64000',
    '--diagram-facts', path.join(B, 'diagram-facts.md'), '--out', out, '--extra', a.extra || JSON.stringify(set[a.like].extra)], { stdio: 'inherit' });
  if (!fs.existsSync(path.join(out, 'results.jsonl'))) process.exit(r.status || 1);
  console.log(); return check(out);
}

async function blind(out, runs) {
  if (!out || !runs.length) die('usage: node bench.js blind runs/OUT runs/A [runs/B ...]');
  if (fs.existsSync(out)) die(out + ' already exists'); fs.mkdirSync(out, { recursive: true });
  const items = runs.flatMap(r => lines(path.join(r, 'results.jsonl')).filter(x => !x.error).map(x => ({ run: path.basename(path.resolve(r)), dir: r, page: x.name, seconds: x.seconds, cut_off: x.finish === 'length' })));
  for (let i = items.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [items[i], items[j]] = [items[j], items[i]]; }
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] }), id = k => String(k + 1).padStart(2, '0');
  for (const [k, it] of items.entries()) { const code = finalDiagram(it.dir, it.page) || ''; fs.writeFileSync(path.join(out, id(k) + '.txt'), code + '\n');
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } }); await p.setContent('<body style="margin:0;background:#fff"><div id="d" style="max-width:880px;margin:0 auto"></div>');
    await p.addScriptTag({ path: path.join(HERE, 'node_modules/mermaid/dist/mermaid.min.js') }); // drawn at the size it has on the page
    if (await p.evaluate(async c => { try { document.getElementById('d').innerHTML = (await window.mermaid.render('x', c)).svg; return true; } catch { return false; } }, code)) await (await p.$('#d')).screenshot({ path: path.join(out, id(k) + '.png') });
    await p.close(); }
  await browser.close();
  fs.writeFileSync(path.join(out, 'KEY.json'), JSON.stringify(items.map((x, k) => ({ id: id(k), run: x.run, page: x.page, seconds: x.seconds, cut_off: x.cut_off })), null, 1));
  fs.writeFileSync(path.join(out, 'marks.txt'), '# One line each: number, P or F, then a note. Add CLOSE to the note for a close call. Rules: benchmark/RULES.md. Do not open KEY.json first.\n' + items.map((_, k) => id(k) + ' ?\n').join(''));
  console.log(`${items.length} diagrams in ${out}. Fill in marks.txt, then: node bench.js score ${out}`);
}

function score(out) {
  const M = {}; for (const l of fs.readFileSync(path.join(out, 'marks.txt'), 'utf8').split(/\r?\n/)) { const m = l.match(/^(\d+) +([PF])\b *(.*)/i); if (m) M[m[1]] = { pass: m[2].toUpperCase() === 'P', note: m[3] }; }
  const key = JSON.parse(fs.readFileSync(path.join(out, 'KEY.json'), 'utf8')), missing = key.filter(k => !M[k.id]).map(k => k.id);
  if (missing.length) die('not marked yet: ' + missing.join(' '));
  for (const run of [...new Set(key.map(k => k.run))].sort()) { const rows = key.filter(k => k.run === run).map(k => ({ ...k, note: M[k.id].note, pass: M[k.id].pass && !k.cut_off })), close = rows.filter(r => /\bCLOSE\b/.test(r.note));
    console.log(); line(run, rows); if (close.length) console.log(`  ${close.length} close calls: ${rows.filter(r => r.pass && !close.includes(r)).length} if they all fail, ${rows.filter(r => r.pass || (close.includes(r) && !r.cut_off)).length} if they all pass`);
    for (const r of rows.filter(r => !r.pass)) console.log(`  FAIL ${r.page} (#${r.id}) ${r.cut_off ? 'cut off by the token limit' : r.note}`); versus(run, rows); }
}
module.exports = { wilson, fisher, lock };

if (require.main === module) (async () => {
  const { values: a, positionals: [cmd, ...p] } = parseArgs({ allowPositionals: true, options: { model: s, name: s, 'base-url': s, like: s, extra: s, n: { ...s, default: '20' } } });
  if (cmd === 'run') await run(a); else if (cmd === 'check' && p[0]) await check(p[0]); else if (cmd === 'blind') await blind(p[0], p.slice(1)); else if (cmd === 'score' && p[0]) score(p[0]);
  else die('usage: node bench.js run | check | blind | score   (see the top of bench.js)');
})();
