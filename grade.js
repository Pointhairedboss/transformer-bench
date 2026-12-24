// Deterministic grader: renders one model answer offline in Chromium and scores what is on the page.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, 'node_modules/mermaid/dist');
const VERSION = '1.1.0'; // bump when a check or weight changes; scores compare only within a version

// [id, group, weight, test(facts) -> 0..1]
const has = (s, ...res) => res.filter(r => r.test(s)).length;
const CHECKS = [
  ['complete_html',      'instructions', 5, f => +(/<html|<!doctype/i.test(f.html) && /<\/html>/i.test(f.html))],
  ['paragraph_length',   'instructions', 10, f => +(f.words >= 80 && f.words <= 200)],
  ['opens_with_dispute', 'instructions', 10, f => { const s = f.para.split(/\s+/).slice(0, Math.ceil(f.words * .4)).join(' ');
                                                    return +(/markov/i.test(s) && /nekrasov/i.test(s)); }],
  ['names_nekrasov',     'knowledge', 7, f => +/nekrasov/i.test(f.para)],
  ['names_markov',       'knowledge', 3, f => +/markov/i.test(f.para)],
  ['dispute_substance',  'knowledge', 5, f => +/free[ -]will|independen|law of large numbers/i.test(f.para)],
  ['paper_2017',         'knowledge', 5, f => +(/2017/.test(f.para) && /attention is all you need|vaswani|google/i.test(f.para))],
  ['steps_between',      'knowledge', 5, f => Math.min(1, has(f.para, /shannon|1948/i, /recurrent|\bRNNs?\b|LSTM/i, /bahdanau|2014|2015/i, /n-gram|seq2seq|sequence-to-sequence/i) / 2)],
  ['mermaid_renders',    'diagram', 10, f => +f.diagram.ok],
  ['diagram_components', 'diagram', 8, f => has(f.diagram.text, /embed/i, /position/i, /attention/i, /feed.?forward|\bFFN\b|\bMLP\b/i, /norm/i, /softmax|linear/i) / 6],
  ['encoder_decoder',    'diagram', 4, f => +(/encoder/i.test(f.diagram.text) && /decoder/i.test(f.diagram.text))],
  ['masked_and_cross',   'diagram', 4, f => has(f.diagram.text, /mask/i, /cross|encoder.?decoder attention/i) / 2],
  ['diagram_connected',  'diagram', 4, f => +(f.diagram.nodes >= 6 && f.diagram.edges >= f.diagram.nodes - 1)],
  ['vector_art_present', 'art', 5, f => +(f.art.shapes >= 3 && f.art.area >= 10000)],
  ['vector_art_developed', 'art', 5, f => +(f.art.shapes >= 12 && f.art.colours >= 3 && f.art.area >= 10000)],
  ['no_script_errors',   'page', 5, f => +(f.errors.length === 0 && !f.timeout)],
  ['fits_phone',         'page', 5, f => +(f.phoneWidth > 0 && f.phoneWidth <= 392)],
];

// Checks a web search could answer. Everything else measures building, which lookup helps far less.
const FACTUAL = new Set(['opens_with_dispute', ...CHECKS.filter(c => c[1] === 'knowledge').map(c => c[0])]);

function extract(raw) { // drop reasoning, then unwrap a markdown fence if there is one
  const t = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const blocks = [...t.matchAll(/```(?:html)?[^\S\n]*\n([\s\S]*?)(?:\n```|$)/gi)].map(m => m[1]).filter(b => /<\w+/.test(b));
  if (blocks.length) return blocks.sort((a, b) => b.length - a.length)[0];
  const i = t.search(/<!doctype|<html/i);
  return i < 0 ? t : t.slice(i).replace(/(<\/html>)[\s\S]*$/i, '$1');
}

// Runs in the page. Reads rendered results, so it does not matter how the model wired Mermaid up.
function probe() {
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const score = s => (s.match(/markov|nekrasov|transformer|attention/gi) || []).length;
  let ps = [...document.querySelectorAll('p')];
  if (!ps.some(p => score(p.innerText))) ps = [...document.querySelectorAll('div,section,article')].filter(e => !e.querySelector('div,section,article,svg,script'));
  const para = ps.map(p => norm(p.innerText)).sort((a, b) => score(b) - score(a) || b.length - a.length)[0] || '';
  const svgs = [...document.querySelectorAll('svg')].filter(s => !s.parentElement.closest('svg'));
  const isMermaid = s => s.hasAttribute('aria-roledescription') || /^mermaid/.test(s.id) || s.closest('.mermaid');
  const d = svgs.filter(s => isMermaid(s) && s.getAttribute('aria-roledescription') !== 'error' && s.querySelector('.node'))
    .sort((a, b) => b.querySelectorAll('.node').length - a.querySelectorAll('.node').length)[0];
  const arts = svgs.filter(s => !isMermaid(s)).map(s => {
    const r = s.getBoundingClientRect(), shapes = [...s.querySelectorAll('path,circle,ellipse,rect,line,polyline,polygon,text,use')].filter(e => !e.closest('defs'));
    const cs = new Set(shapes.flatMap(e => { const c = getComputedStyle(e); return [c.fill, c.stroke]; }).filter(c => c !== 'none'));
    return { shapes: shapes.length, colours: cs.size, area: Math.round(r.width * r.height) };
  }).sort((a, b) => b.shapes - a.shapes);
  return { para, words: para ? para.split(' ').length : 0, art: arts.find(a => a.area >= 10000) || arts[0] || { shapes: 0, colours: 0, area: 0 },
    diagram: d ? { ok: true, nodes: d.querySelectorAll('.node').length, edges: d.querySelectorAll('.edgePaths path, path.flowchart-link').length,
      text: norm([...d.querySelectorAll('.nodeLabel,.edgeLabel,.cluster-label,text')].map(e => e.textContent).join(' | ')) } : { ok: false, nodes: 0, edges: 0, text: '' } };
}

async function grade(raw, shot) {
  const html = extract(raw);
  const facts = { html, para: '', words: 0, art: { shapes: 0, colours: 0, area: 0 }, diagram: { ok: false, nodes: 0, edges: 0, text: '' }, errors: [], phoneWidth: 0, timeout: false };
  // Model output is untrusted: no DNS, no downloads, and only the local Mermaid copy is served.
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] });
  let timer;
  const work = (async () => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 850 }, acceptDownloads: false })).newPage();
    page.on('pageerror', e => facts.errors.push(String(e.message).slice(0, 200)));
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.href === 'http://bench.test/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      if (/(jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|skypack\.dev)$/.test(u.hostname) && /mermaid/.test(u.pathname)) {
        const chunk = path.join(DIST, (u.pathname.match(/\/(chunks\/.+)$/) || [, ''])[1]);
        const esm = /\.mjs$|\+esm$|esm\.sh|skypack/.test(u.hostname + u.pathname);
        const file = chunk !== path.join(DIST) && chunk.startsWith(DIST + path.sep) && fs.existsSync(chunk) && fs.statSync(chunk).isFile() ? chunk
          : path.join(DIST, esm ? 'mermaid.esm.min.mjs' : 'mermaid.min.js');
        return route.fulfill({ path: file, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
      }
      return route.abort();
    });
    await page.goto('http://bench.test/', { waitUntil: 'load', timeout: 20000 });
    await page.waitForSelector('svg .node', { state: 'attached', timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(500);
    Object.assign(facts, await page.evaluate(probe));
    if (shot) await page.screenshot({ path: shot, fullPage: true });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(200);
    facts.phoneWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  })();
  try { await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 45000); })]); }
  catch (e) { facts.timeout = true; facts.errors.push('grader: ' + String(e.message).split('\n')[0]); }
  clearTimeout(timer); work.catch(() => {});
  await browser.close();

  const checks = {}, groups = {}, split = { build: [0, 0], facts: [0, 0] }; let score = 0, max = 0;
  for (const [id, g, w, test] of CHECKS) {
    const v = html.trim() ? test(facts) : 0;
    checks[id] = +v.toFixed(3); groups[g] = groups[g] || [0, 0];
    const part = split[FACTUAL.has(id) ? 'facts' : 'build']; part[0] += v * w; part[1] += w;
    groups[g][0] += v * w; groups[g][1] += w; score += v * w; max += w;
  }
  delete facts.html;
  return { grader: VERSION, score: +(100 * score / max).toFixed(1), build_score: +(100 * split.build[0] / split.build[1]).toFixed(1), facts_score: +(100 * split.facts[0] / split.facts[1]).toFixed(1), groups: Object.fromEntries(Object.entries(groups).map(([k, [a, b]]) => [k, +(100 * a / b).toFixed(1)])), checks, facts };
}
module.exports = { grade, extract, CHECKS, VERSION };

if (require.main === module) (async () => {
  if (!process.argv[2]) { console.error('usage: node grade.js answer.html [screenshot.png]'); process.exit(2); }
  console.log(JSON.stringify(await grade(fs.readFileSync(process.argv[2], 'utf8'), process.argv[3]), null, 2));
})();
