// The assembled way to build the page: the model writes each part in a fresh chat, and this script joins them.
//   node assemble.js --model ID --n 10 --out runs/NAME [--base-url URL] [--extra '{"reasoning_effort":"medium"}'] [--first-seed 0] [--context 65536] [--diagram-facts FILE]
// The help given, all of it: separate steps, the fact sheet in facts.md for the paragraph, a warning about list markers in diagram labels, a request for a top to bottom layout, a second fact sheet for the diagram if --diagram-facts is given, one chance to fix a
// diagram that does not parse or has a label Mermaid cannot show (the model sees Mermaid's own message), and a fixed page template. The script never corrects what the model wrote.
// The whole page shares one output limit, the same as a one shot page, thinking included.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { parseArgs } = require('util');
const { chromium } = require('playwright');
const { grade, PARTS, VERSION } = require('./grade');
const METHOD = 'assembled v4 (steps, fact sheet, label warning, top to bottom, one diagram fix)';
const sheet = () => fs.readFileSync(path.join(__dirname, 'facts.md'), 'utf8').split(/^## Facts$/m)[1].split(/^## /m)[0].trim();

const LABEL = 'Unsupported markdown'; // Mermaid prints this inside a box in place of a label it reads as a list
const PROMPTS = {
  paragraph: () => `Write one paragraph of no more than 200 words explaining the history of the transformer architecture, with the historic argument between two Russian mathematicians as its starting point. Use only the facts below. Return only the paragraph.\n\nFacts:\n${sheet()}`,
  diagram: facts => `Draw the original transformer architecture, encoder and decoder, as a Mermaid flowchart. Do not start a label with a list marker such as "+", "-" or "1.", because Mermaid cannot show it. Lay it out from top to bottom, starting with "flowchart TB".${facts ? ' Follow the facts below.' : ''} Return only the Mermaid code.${facts ? `\n\nFacts:\n${facts}` : ''}`,
  fix: (code, error) => `${error.startsWith(LABEL) ? 'This Mermaid flowchart has labels that Mermaid cannot show. It reads a label that starts with "+", "-", "*" or a number and a full stop as a list. Reword those labels' : 'This Mermaid flowchart does not parse. Fix the syntax'} and keep the content the same. Return only the Mermaid code.\n\nError:\n${error}\n\nCode:\n${code}`,
  art: () => 'Create one SVG vector image that expresses the idea of the transformer as a work of art, not as a technical diagram. The idea: every word in a sentence looks at every other word at once. Return only the SVG code.',
};

const unfence = t => (t.match(/```[\w-]*[^\S\n]*\n([\s\S]*?)(?:\n```|$)/)?.[1] ?? t).trim();
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Drawings may not carry code: the finished page is meant to be opened in a normal browser.
const drawing = t => (t.match(/<svg[\s\S]*<\/svg>/i)?.[0] || '').replace(/<(script|foreignObject)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, '$1#');

const join = ({ paragraph, diagram, art }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The transformer</title>
<style>
body{margin:0;background:#faf9f6;color:#1d1f21;font:18px/1.65 Georgia,serif}
main{max-width:880px;margin:0 auto;padding:56px 20px 80px}
h1{font-size:clamp(34px,6vw,54px);line-height:1.1;margin:0 0 28px}
h2{font-size:24px;margin:56px 0 16px}
p{max-width:66ch;margin:0}
.mermaid{margin:0;overflow-x:auto;text-align:center;font-family:system-ui,sans-serif}
.art svg{display:block;max-width:100%;height:auto;margin:0 auto}
</style></head><body><main>
<h1>The transformer</h1>
<p>${esc(paragraph)}</p>
<h2>The architecture</h2>
<pre class="mermaid">${esc(diagram)}</pre>
<h2>The idea, as art</h2>
<div class="art">${art}</div>
</main>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>
<script>mermaid.initialize({startOnLoad:true});</script>
</body></html>`;

async function parser() { // asks the local Mermaid copy whether a diagram parses and shows every label; returns the error, or null
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] });
  const page = await browser.newPage(); await page.addScriptTag({ path: path.join(__dirname, 'node_modules/mermaid/dist/mermaid.min.js') });
  return { check: code => page.evaluate(async c => { try { await window.mermaid.parse(c); const { svg } = await window.mermaid.render('check', c); return svg.match(/Unsupported markdown[^<]*/i)?.[0] || null; } catch (e) { return String(e.message || e.str || e).slice(0, 1500); } }, code),
    // Height in pixels of 16 px diagram text once the page template has shrunk the drawing to its 880 px column (1280 px wide window).
    textPx: code => page.evaluate(async c => { try { const { svg } = await window.mermaid.render('size', c); const w = +svg.match(/viewBox="\S+ \S+ (\S+)/)[1]; return +(16 * Math.min(1, 880 / w)).toFixed(1); } catch { return null; } }, code),
    close: () => browser.close() };
}

async function ask(a, prompt, seed, cap) {
  const t0 = Date.now();
  const r = await fetch(a['base-url'].replace(/\/$/, '') + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(60 * 60e3),
    headers: { 'content-type': 'application/json', ...(process.env.EVAL_API_KEY && { authorization: `Bearer ${process.env.EVAL_API_KEY}` }) },
    body: JSON.stringify({ ...JSON.parse(a.extra), model: a.model, seed, stream: true, stream_options: { include_usage: true }, max_tokens: cap, messages: [{ role: 'user', content: prompt }] }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  let text = '', thinking = '', finish = null, tokens = null, buf = '';
  const line = l => { const d = l.match(/^data:\s*(.*)$/)?.[1]?.trim(); if (!d || d === '[DONE]') return;
    const j = JSON.parse(d); if (j.error) throw new Error('server: ' + JSON.stringify(j.error).slice(0, 200));
    const c = j.choices?.[0], m = c?.delta || {};
    text += m.content || ''; thinking += m.reasoning_content || m.reasoning || ''; finish = c?.finish_reason || finish; tokens = j.usage?.completion_tokens ?? tokens; };
  const dec = new TextDecoder();
  for await (const chunk of r.body) { buf += dec.decode(chunk, { stream: true }); const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }
  line(buf);
  if (!finish) throw new Error('the stream ended before the answer was finished');
  if (tokens == null) throw new Error('the server did not report token use, so the limit cannot be kept');
  return { text: text.replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').trim(), thinking, finish, tokens, seconds: (Date.now() - t0) / 1000 };
}
module.exports = { parser, join, unfence, drawing, METHOD };

if (require.main === module) (async () => {
  const s = { type: 'string' };
  const { values: a } = parseArgs({ options: { model: s, out: s, n: { ...s, default: '10' }, 'base-url': { ...s, default: 'http://localhost:11434/v1' }, extra: { ...s, default: '{}' }, 'first-seed': { ...s, default: '0' }, 'max-tokens': { ...s, default: '24000' }, context: { ...s, default: 'unknown' }, internet: { ...s, default: 'unknown' }, 'diagram-facts': s } });
  const parts = a['diagram-facts'] && (fs.readFileSync(a['diagram-facts'], 'utf8').split(/^## /m)[0].match(/^- .+$/gm) || []).map(x => x.trim()).join('\n');
  if (parts === '') { console.error('no "- " lines in the diagram facts file'); process.exit(2); }
  if (parts) a['diagram-facts'] = path.basename(a['diagram-facts']);
  if (!a.model || !a.out) { console.error('--model and --out are required'); process.exit(2); }
  if (fs.existsSync(path.join(a.out, 'results.jsonl'))) { console.error('that --out already holds a run'); process.exit(2); }
  fs.mkdirSync(path.join(a.out, 'steps'), { recursive: true });
  const mermaid = await parser(), rows = [];
  for (let i = 0; i < +a.n; i++) {
    const name = `page-${i}`, steps = []; let left = +a['max-tokens'], row = { model: a.model, sample: i, name, internet: a.internet, thinking: 'default', context: a.context };
    const step = async (id, prompt) => {
      if (left < 1) return '';
      const r = await ask(a, prompt, +a['first-seed'] + i * 10 + steps.length, left); left -= r.tokens;
      fs.writeFileSync(path.join(a.out, 'steps', `${name}-${id}.txt`), r.text); fs.writeFileSync(path.join(a.out, 'steps', `${name}-${id}.thinking.txt`), r.thinking);
      steps.push({ id, tokens: r.tokens, seconds: r.seconds, finish: r.finish, thinking_chars: r.thinking.length }); return r.text;
    };
    try {
      const paragraph = unfence(await step('paragraph', PROMPTS.paragraph()));
      let diagram = unfence(await step('diagram', PROMPTS.diagram(parts)));
      const first_error = await mermaid.check(diagram);
      if (first_error) diagram = unfence(await step('fix', PROMPTS.fix(diagram, first_error)));
      const html = join({ paragraph, diagram, art: drawing(await step('art', PROMPTS.art())) });
      fs.writeFileSync(path.join(a.out, name + '.txt'), html);
      const sum = k => steps.reduce((t, x) => t + x[k], 0), tokens = sum('tokens'), seconds = sum('seconds');
      row = { ...row, seconds, tokens, tokens_per_second: +(tokens / seconds).toFixed(1), thinking_chars: sum('thinking_chars'), finish: steps.some(x => x.finish === 'length') ? 'length' : 'stop',
        steps, diagram_first_error: first_error, diagram_text_px: await mermaid.textPx(diagram), ...await grade(html, path.join(a.out, name + '.png')) };
    } catch (e) { row.error = String(e.message); }
    rows.push(row); fs.appendFileSync(path.join(a.out, 'results.jsonl'), JSON.stringify(row) + '\n');
    console.log(name, row.error ? 'ERROR ' + row.error : `${PARTS.map(k => `${k} ${row.parts[k]}`).join(', ')}  (${row.tokens} tokens, ${row.seconds.toFixed(0)}s${row.diagram_first_error ? ', diagram needed a fix' : ''})`);
  }
  await mermaid.close();
  const hash = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n').trim()).digest('hex');
  fs.writeFileSync(path.join(a.out, 'summary.json'), JSON.stringify({ grader: VERSION, prompt_sha256: hash('prompt.txt'), facts_sha256: hash('facts.md'), date: new Date().toISOString().slice(0, 10),
    settings: { ...a, temperature: JSON.parse(a.extra).temperature ?? 'server default', method: parts ? METHOD.replace('v4 (', 'v4 (diagram facts, ') : METHOD }, prompts: { paragraph: PROMPTS.paragraph(), diagram: PROMPTS.diagram(parts), art: PROMPTS.art() } }, null, 2));
  if (rows.some(r => r.error)) process.exitCode = 1;
})();
