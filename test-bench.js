// The diagram checker against the 60 marked baseline diagrams, and bench.js from start to finish against a stand-in server.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { spawn } = require('child_process');
const { checker } = require('./check-diagram'), { fisher, wilson, lock } = require('./bench');
const base = fs.readFileSync(path.join(__dirname, 'benchmark/baseline/pages.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const go = (...a) => new Promise(ok => { let o = ''; const p = spawn('node', [path.join(__dirname, 'bench.js'), ...a], { cwd: tmp }); p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('exit', code => ok({ code, o })); });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-kit-'));
(async () => {
  assert.deepEqual(lock(), [], 'the locked files are unchanged');
  assert(Math.abs(fisher(18, 20, 11, 20) - 0.031) < 0.001 && fisher(5, 10, 5, 10) > 0.999 && wilson(20, 20)[1] > 0.999);
  const c = await checker();
  for (const r of base) { const v = await c.check(r.diagram); assert.equal(!v.faults.length, r.pass, `${r.model} ${r.page}: ${JSON.stringify(v.faults)}`); assert.equal(v.px, r.text_px); }
  assert.equal((await c.check('flowchart TD\nA[(((')).faults[0][0], 0, 'a diagram that does not draw fails'); await c.close();
  const good = base.find(r => r.pass && r.model.startsWith('NemoChonk')).diagram, bad = base.find(r => !r.pass).diagram, seen = [];
  const srv = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d).on('end', () => { const j = JSON.parse(b), p = j.messages[0].content; seen.push(j);
    const text = /^Write one/.test(p) ? 'Nekrasov and Markov argued.' : /^Draw/.test(p) ? (j.seed < 10010 ? good : bad) : '<svg width="300" height="200"><circle r="9"/></svg>';
    s.setHeader('content-type', 'text/event-stream'); s.end([{ choices: [{ delta: { content: text }, finish_reason: 'stop' }] }, { choices: [], usage: { completion_tokens: 100 } }].map(o => 'data: ' + JSON.stringify(o) + '\n\n').join('')); }); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${srv.address().port}/v1`;
  assert.equal((await go('run', '--model', 'm', '--name', 'x', '--base-url', url)).code, 2, 'sampling settings must be stated');
  const r = await go('run', '--model', 'm', '--name', 'x', '--base-url', url, '--like', 'nemochonk', '--n', '2'); srv.close();
  assert.equal(r.code, 0, r.o); assert.match(r.o, /x +1\/2 correct and readable/); assert.match(r.o, /NemoChonk 95B \(high\) +18\/20/);
  assert(seen[0].seed === 10000 && seen[0].min_p === 0.005 && seen[0].max_tokens === 64000 && /outside the repeated box/.test(seen[1].messages[0].content), 'the locked settings are sent');
  assert.equal((await go('blind', 'runs/b', 'runs/x')).code, 0); assert.equal((await go('score', 'runs/b')).code, 2, 'unfinished marks are refused');
  fs.writeFileSync(path.join(tmp, 'runs/b/marks.txt'), '01 P\n02 F CLOSE stray box\n'); const z = await go('score', 'runs/b'); assert.equal(z.code, 0, z.o); assert.match(z.o, /1 close calls: 1 if they all fail, 2 if they all pass/);
  fs.rmSync(tmp, { recursive: true }); console.log('benchmark kit: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
