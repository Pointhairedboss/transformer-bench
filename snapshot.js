// Grade answers saved by hand from a chat app and add them to the records as one frontier snapshot.
//   node snapshot.js --model "Model name and version" --app "App name" --internet yes|no|unknown answer1.html [answer2.html ...]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { parseArgs } = require('util');
const { spawnSync } = require('child_process');
const { grade, VERSION } = require('./grade');
const s = { type: 'string' };
const { values: a, positionals: files } = parseArgs({ allowPositionals: true, options: { model: s, app: s, internet: { ...s, default: 'unknown' }, out: s } });
const die = m => { console.error(m); process.exit(2); };
if (!a.model || !a.app || !files.length) die('usage: node snapshot.js --model NAME --app APP [--internet yes|no|unknown] answer.html ...');
if (!['no', 'yes', 'unknown'].includes(a.internet)) die('--internet must be no, yes or unknown');
const texts = files.map(f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : die(`no such file: ${f}`));
if (new Set(texts).size < texts.length) die('two of those files are identical; each must be a separate answer');
const out = a.out || path.join(__dirname, 'runs', 'snapshot-' + new Date().toISOString().replace(/[:.]/g, '-'));

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const rows = [];
  for (const [i, text] of texts.entries()) {
    fs.writeFileSync(path.join(out, `answer-${i}.txt`), text);
    const r = await grade(text, path.join(out, `answer-${i}.png`));
    rows.push({ model: a.model, sample: i, internet: a.internet, ...r });
    console.log(`answer ${i + 1}: ${Object.entries(r.parts).map(([k, v]) => `${k} ${v}`).join(', ')}; failed: ${Object.keys(r.checks).filter(k => r.checks[k] < 1).join(', ') || 'none'}`);
  }
  fs.writeFileSync(path.join(out, 'results.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  const prompt = fs.readFileSync(path.join(__dirname, 'prompt.txt'), 'utf8').trim();
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ grader: VERSION, prompt_sha256: crypto.createHash('sha256').update(prompt).digest('hex'), settings: { temperature: 'app', 'max-tokens': 'app' } }, null, 2));
  process.exit(spawnSync('node', [path.join(__dirname, 'records.js'), 'add', out, '--kind', 'frontier', '--app', a.app], { stdio: 'inherit' }).status);
})();
