// Runs assemble.js against a stand-in server: a broken diagram gets exactly one fix, and the parts are joined unchanged.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { spawn } = require('child_process');
const { drawing, unfence, parser } = require('./assemble');
assert.equal(unfence('Here:\n```mermaid\ngraph TD\nA-->B\n```\nDone'), 'graph TD\nA-->B');
assert.equal(drawing('x <svg onload="a()"><script>b()</script><circle r="1"/></svg> y'), '<svg><circle r="1"/></svg>');
const labels = (async () => { const m = await parser();
  assert.equal(await m.check('flowchart TD\nA["Add and Norm"] --> B'), null);
  assert.match(await m.check('flowchart TD\nA["+ Norm"] --> B'), /^Unsupported markdown/, 'a label Mermaid cannot show counts as an error');
  assert(await m.check('flowchart TD\nA[((('), 'a syntax error is still caught');
  assert.equal(await m.textPx('flowchart TB\nA --> B'), 16); assert(await m.textPx('flowchart LR\n' + Array.from({ length: 30 }, (_, i) => `A${i}["A fairly long label"] --> A${i + 1}`).join('\n')) < 8, 'a very wide diagram is unreadable'); await m.close(); })();
const seen = [];
const srv = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d).on('end', () => {
  const j = JSON.parse(b), p = j.messages[0].content; seen.push([j.seed, j.max_tokens, p]);
  const text = /^Write one/.test(p) ? 'Nekrasov & Markov <argued>.' : /^Draw/.test(p) ? '```mermaid\nflowchart TD\nA[Self (x)] --> B\n```' : /does not parse/.test(p) ? (j.seed < 60 ? 'flowchart TD\nA["Self (x)"] --> B' : 'flowchart TD\nA[(((') : '<svg width="300" height="200"><circle r="9"/></svg>';
  s.setHeader('content-type', 'text/event-stream');
  s.end([{ choices: [{ delta: { content: text }, finish_reason: 'stop' }] }, { choices: [], usage: { completion_tokens: 100 } }].map(o => 'data: ' + JSON.stringify(o) + '\n\n').join(''));
}); }).listen(0, '127.0.0.1', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-asm-'));
  spawn('node', [__dirname + '/assemble.js', '--model', 'm', '--n', '2', '--first-seed', '50', '--base-url', `http://127.0.0.1:${srv.address().port}/v1`, '--out', out], { stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', async code => {
    await labels;
    assert.equal(code, 0);
    assert.deepEqual(seen.map(x => x[0]), [50, 51, 52, 53, 60, 61, 62, 63], 'one fix each, never two');
    assert.deepEqual(seen.slice(0, 4).map(x => x[1]), [24000, 23900, 23800, 23700], 'one shared limit');
    assert(/Nekrasov/.test(seen[0][2]) && !/Nekrasov/.test(seen[1][2] + seen[3][2]), 'only the paragraph sees the fact sheet');
    assert(/flowchart TB/.test(seen[1][2]), 'the diagram prompt asks for top to bottom');
    const [a, b] = fs.readFileSync(out + '/results.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert(a.checks.mermaid_renders === 1 && a.diagram_first_error && a.tokens === 400 && a.facts.para === 'Nekrasov & Markov <argued>.');
    assert(b.checks.mermaid_renders === 0 && b.checks.no_script_errors === 1);
    fs.rmSync(out, { recursive: true }); srv.close(); console.log('assembler: all checks passed');
  });
});
