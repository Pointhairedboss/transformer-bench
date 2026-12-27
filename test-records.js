const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { spawnSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
const env = { ...process.env, BENCH_RECORDS: tmp + '/r.jsonl', BENCH_BOARD: tmp + '/b.md' };
const go = (...x) => spawnSync('node', [__dirname + '/records.js', ...x], { env, encoding: 'utf8' });
const run = (id, model, build, facts, extra = {}) => { const d = path.join(tmp, id); fs.mkdirSync(d);
  fs.writeFileSync(d + '/summary.json', JSON.stringify({ grader: '1', prompt_sha256: 'abcdef1234', settings: { temperature: '0.7', 'max-tokens': '9', 'base-url': 'http://secret-host/v1', ...extra } }));
  fs.writeFileSync(d + '/results.jsonl', build.map((b, i) => JSON.stringify({ model, internet: 'no', parts: { history: facts, diagram: b, page: 80 }, seconds: 1, name: i })).join('\n')); return d; };
const around = (m, n = 10) => Array.from({ length: n }, (_, i) => m + (i % 2 ? 2 : -2));
const cmp = c => go('compare', '--current', 'old', '--candidate', c).status;
for (const [m, b, f, x] of [['old', around(50), 60], ['better', around(80), 60], ['worse', around(30), 60], ['close', around(54), 60], ['forgetful', around(80), 20], ['few', around(80, 3), 60], ['other', around(80), 60, { temperature: '0' }]])
  assert.equal(go('add', run('run-' + m, m, b, f, x), '--kind', 'local').status, 0);
assert.equal(go('add', run('run-top', 'top', around(90), 90), '--kind', 'frontier').status, 0);
assert.equal(cmp('better'), 0); assert.equal(cmp('worse'), 10); assert.equal(cmp('close'), 11);
assert.equal(cmp('forgetful'), 10); assert.equal(cmp('few'), 11); assert.equal(cmp('other'), 2); assert.equal(cmp('missing'), 2);
assert.equal(go('add', tmp + '/run-old', '--kind', 'local').status, 2, 'duplicate refused');
assert.equal(go('add', run('run-path', '/home/me/x.gguf', [1], 1), '--kind', 'local').status, 2, 'path refused');
const board = fs.readFileSync(tmp + '/b.md', 'utf8');
assert(!/secret-host/.test(board + fs.readFileSync(tmp + '/r.jsonl', 'utf8')), 'server address stays private');
assert(/\| better \| local \| 60\.0 ± 0\.0 \| not reviewed \| 80\.0 ± [\d.]+ \| not reviewed \| 80\.0 ± 0\.0 \| 10 \|/.test(board));
// Marks given by hand are shown once every answer has them.
const seen = run('run-seen', 'seen', [50, 60], 60); fs.writeFileSync(seen + '/review.json', JSON.stringify({ 0: { truth: 1, art: 3 }, 1: { truth: 1 } }));
assert.equal(go('add', seen, '--kind', 'local').status, 0);
assert(/\| seen \| local \| [^|]+ \| 1 of 3 \| [^|]+ \| not reviewed \|/.test(fs.readFileSync(tmp + '/b.md', 'utf8')));
// Old records stay visible, apart and with a warning. Old runs must be scored again before they are added.
fs.appendFileSync(tmp + '/r.jsonl', JSON.stringify({ model: 'ancient', run: 'x', kind: 'local', grader: '0', prompt_sha256: 'abc', errors: 0, build: [50, 60], facts: [1, 2], date: 'd' }) + '\n');
assert.equal(go('board').status, 0);
assert(/Older results: do not use[\s\S]*\| ancient \| local \| 55\.0/.test(fs.readFileSync(tmp + '/b.md', 'utf8')));
assert.equal(go('compare', '--current', 'old', '--candidate', 'ancient').status, 2);
const stale = run('run-stale', 'stale', [1], 1); fs.writeFileSync(stale + '/results.jsonl', JSON.stringify({ model: 'stale', build_score: 1 }));
assert.equal(go('add', stale, '--kind', 'local').status, 2, 'old scores refused');
fs.rmSync(tmp, { recursive: true });
console.log('records: all checks passed');
