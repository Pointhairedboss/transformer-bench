// Runs run.js against a stand-in server that behaves like the real ones, good and bad.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { spawn } = require('child_process');
const page = '<html><body><p>Markov é transformer</p></body></html>', wait = ms => new Promise(r => setTimeout(r, ms));
const srv = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d).on('end', async () => {
  const j = JSON.parse(b), ev = o => 'data: ' + JSON.stringify(o) + '\n\n';
  assert(j.stream && !('temperature' in j) && j.max_tokens === 24000 && j.reasoning_effort === 'none');
  if (j.model === 'plain') { s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ choices: [{ message: { content: page }, finish_reason: 'stop' }], usage: { completion_tokens: 5 } })); }
  s.setHeader('content-type', 'text/event-stream');
  if (j.model === 'tool') return s.end(ev({ choices: [{ delta: { tool_calls: [{}] } }] }) + ev({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }));
  await wait(300);
  const out = Buffer.from(ev({ choices: [{ delta: { reasoning_content: 'hmm' } }] }) + ev({ choices: [{ delta: { content: page } }] })
    + (j.model === 'dropped' ? '' : ev({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + ev({ choices: [], usage: { completion_tokens: 50 } }) + 'data: [DONE]\n\n'));
  const cut = out.indexOf(0xc3) + 1; // split inside a two-byte character
  s.write(out.subarray(0, cut)); await wait(300); s.end(out.subarray(cut));
}); }).listen(0, '127.0.0.1', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-run-'));
  const p = spawn('node', [__dirname + '/run.js', '--models', 'stream,plain,tool,dropped', '--n', '1', '--thinking', 'off', '--extra', '{"reasoning_effort":"none"}', '--base-url', `http://127.0.0.1:${srv.address().port}/v1`, '--out', out], { stdio: 'ignore' });
  p.on('exit', code => {
    const [st, pl, to, dr] = fs.readFileSync(out + '/results.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.equal(fs.readFileSync(out + '/stream-0.txt', 'utf8'), page);
    assert(st.first_token_seconds >= .29 && st.seconds >= .59 && st.tokens === 50 && st.tokens_per_second > 50 && st.finish === 'stop' && st.thinking_chars === 3 && st.thinking === 'off');
    assert(pl.parts.page > 0 && pl.first_token_seconds === null && pl.tokens_per_second === null);
    assert(/tool/.test(to.error) && /before the answer/.test(dr.error) && code === 1);
    const spawnSync = require('child_process').spawnSync, bad = (...x) => spawnSync('node', [__dirname + '/run.js', '--models', 'x', ...x]).status;
    assert.equal(bad('--thinking', 'off'), 2); assert.equal(bad('--extra', '{"messages":[]}'), 2);
    const env = { ...process.env, BENCH_RECORDS: out + '/r.jsonl', BENCH_BOARD: out + '/b.md' };
    assert.equal(spawnSync('node', [__dirname + '/records.js', 'add', out, '--kind', 'local', '--model', 'stream'], { env }).status, 0);
    assert(/\| stream \(thinking off\) \|.*thinking seen in 1 of 1/.test(fs.readFileSync(out + '/b.md', 'utf8')));
    const again = out + '-again';
    assert.equal(spawnSync('node', [__dirname + '/run.js', '--regrade', out, '--out', out]).status, 2, 'never overwrites');
    spawnSync('node', [__dirname + '/run.js', '--regrade', out, '--out', again]);
    const [r0, , r2] = fs.readFileSync(again + '/results.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(r0.parts, st.parts); assert(r0.seconds === st.seconds && /tool/.test(r2.error));
    fs.rmSync(again, { recursive: true });
    fs.rmSync(out, { recursive: true }); srv.close(); console.log('runner: all checks passed');
  });
});
