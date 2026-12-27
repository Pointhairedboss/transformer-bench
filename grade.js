// Deterministic grader: renders one model answer offline in Chromium and scores what is on the page.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, 'node_modules/mermaid/dist');
const VERSION = '2.2.0'; // bump when a check or weight changes; scores compare only within a version

const has = (s, ...res) => res.filter(r => r.test(s)).length;
const both = s => +(/markov/i.test(s) && /nekrasov/i.test(s));
const opening = s => { const w = s.split(/\s+/); return w.slice(0, Math.ceil(w.length * .4)).join(' '); };
const MASK = /mask/i, CROSS = /cross|encoder.?decoder.{0,12}attention/i, FFN = /feed.?forward|\bFFN\b|\bMLP\b/i;

// [id, part, weight, test(facts) -> 0..1]. Each part is out of 100 and there is no overall total, so one fault cannot sink the page.
// Art quality and whether the story is true are judged by hand (review.json), because counting shapes and words cannot tell.
const CHECKS = [
  ['names_both',         'history', 35, f => (/nekrasov/i.test(f.prose) + /markov/i.test(f.prose)) / 2],
  ['opens_with_dispute', 'history', 15, f => +(both(opening(f.para)) || both(opening(f.prose)))],
  ['dispute_substance',  'history', 15, f => +(both(f.prose) && /free[ -]will|independen|law of large numbers/i.test(f.prose))],
  ['paper_2017',         'history', 15, f => +(/2017/.test(f.prose) && /attention is all you need|vaswani|google/i.test(f.prose))],
  ['steps_between',      'history', 20, f => Math.min(1, has(f.prose, /shannon|1948/i, /recurrent|recurrence|\bRNNs?\b|LSTM/i, /bahdanau|2014|2015/i, /n-gram|seq2seq|sequence-to-sequence/i) / 2)],
  ['mermaid_renders',    'diagram', 15, f => +f.diagram.ok],
  ['labels_readable',    'diagram', 10, f => +(f.diagram.ok && !/unsupported markdown/i.test(f.diagram.text))], // Mermaid prints this in place of a label such as "+ Norm"
  ['diagram_components', 'diagram', 25, f => has(f.diagram.text, /embed/i, /positional|position (enc|emb)/i, /attention/i, FFN, /norm/i, /softmax|linear/i) / 6],
  ['encoder_decoder',    'diagram', 10, f => +((/encoder/i.test(f.diagram.text) && /decoder/i.test(f.diagram.text)) || f.links.encoder_feeds_decoder === 1)],
  ['masked_and_cross',   'diagram', 10, f => (has(f.diagram.text, MASK) + +(CROSS.test(f.diagram.text) || f.links.encoder_feeds_decoder === 1)) / 2],
  ['links_one_piece',    'diagram', 7.5, f => f.links.one_piece],
  ['links_in_to_out',    'diagram', 7.5, f => f.links.in_to_out],
  ['links_block_order',  'diagram', 7.5, f => f.links.block_order],
  ['links_encoder_feeds_decoder', 'diagram', 7.5, f => f.links.encoder_feeds_decoder],
  ['complete_html',      'page', 20, f => +(/<html|<!doctype/i.test(f.html) && /<\/html>/i.test(f.html))],
  ['one_paragraph',      'page', 30, f => +(f.words <= 200 && f.long_paragraphs === 1)], // the brief asks for a paragraph; captions under 40 words are fine
  ['art_present',        'page', 20, f => +(f.art.shapes >= 3 && f.art.area >= 10000)],
  ['no_script_errors',   'page', 15, f => +(f.errors.length === 0 && !f.timeout)],
  ['fits_phone',         'page', 15, f => +(f.phoneWidth > 0 && f.phoneWidth <= 392)],
];
const PARTS = ['history', 'diagram', 'page'];

// Follows the arrows of a rendered flowchart. Answers 1 or 0 to four questions about whether they make sense.
function links(d) {
  const none = { one_piece: 0, in_to_out: 0, block_order: 0, encoder_feeds_decoder: 0 };
  if (!d.ok || d.nodes < 4) return none;
  const label = new Map(d.graph.nodes), group = new Map(d.graph.clusters), names = [...label.keys(), ...group.keys()];
  const pairs = [];
  for (const id of d.graph.edges) { // "L_from_to_0"; names may hold underscores, so match them against the known ones
    const s = id.replace(/^L[_-]/, '').replace(/[_-]\d+$/, '');
    const a = names.find(n => s.startsWith(n) && /[_-]/.test(s[n.length] || '') && names.includes(s.slice(n.length + 1)));
    if (a !== undefined) pairs.push([a, s.slice(a.length + 1)]);
  }
  // An arrow to a group goes to the boxes that start it; an arrow from a group leaves the boxes that end it.
  const ends = (n, side) => { if (!group.has(n)) return [n];
    const m = group.get(n), inner = pairs.filter(p => m.includes(p[0]) && m.includes(p[1])), x = m.filter(k => !inner.some(p => p[side] === k));
    return x.length ? x : m; };
  const next = new Map([...label.keys()].map(k => [k, new Set()])), near = new Map([...label.keys()].map(k => [k, new Set()]));
  for (const [a, b] of pairs) for (const x of ends(a, 0)) for (const y of ends(b, 1)) { next.get(x)?.add(y); near.get(x)?.add(y); near.get(y)?.add(x); }
  const walk = (from, map, avoid = () => false) => { const seen = new Set(), todo = [...from];
    while (todo.length) for (const y of map.get(todo.pop()) || []) if (!seen.has(y) && !avoid(y)) { seen.add(y); todo.push(y); } return seen; };
  const pick = f => [...label].filter(([, t]) => f(t)).map(([k]) => k), hits = (set, list) => +list.some(k => set.has(k));
  const start = pick(t => /embed|input|source|token/i.test(t) && !/output/i.test(t)), att = pick(t => /attention/i.test(t)), ffn = pick(t => FFN.test(t));
  const fromStart = walk(start, next), masked = new Set(pick(t => MASK.test(t)));
  // The end of the encoder is its feed-forward box, or one box standing for the whole encoder.
  const encoderEnd = [...ffn, ...pick(t => /encoder/i.test(t) && !/decoder/i.test(t) && !CROSS.test(t))];
  // The paper's own figure calls cross-attention just "Multi-Head Attention", so also accept an attention box that follows the masked one.
  const afterMask = walk(masked, next), cross = [...pick(t => CROSS.test(t)), ...att.filter(k => afterMask.has(k) && !masked.has(k))];
  return {
    one_piece: +(new Set([...label.keys()].slice(0, 1).concat([...walk([...label.keys()].slice(0, 1), near)])).size === label.size),
    in_to_out: hits(fromStart, pick(t => /output|softmax|linear|probab|logit|\bhead\b/i.test(t))),
    block_order: hits(walk(att.filter(k => fromStart.has(k)), next), ffn),
    encoder_feeds_decoder: hits(walk(encoderEnd, next, k => masked.has(k)), cross),
  };
}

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
  const copy = document.body.cloneNode(true), bits = [];
  copy.querySelectorAll('script,style,template,noscript,svg,pre,.mermaid').forEach(e => e.remove());
  for (let w = document.createTreeWalker(copy, 4); w.nextNode();) bits.push(w.currentNode.data);
  const prose = norm(bits.join(' ')); // all the words on the page, outside the drawings
  const count = s => s ? s.split(' ').length : 0;
  const long_paragraphs = Math.max(count(para) >= 40 ? 1 : 0, ps.filter(p => !p.closest('svg,pre,.mermaid') && count(norm(p.innerText)) >= 40).length);
  const svgs = [...document.querySelectorAll('svg')].filter(s => !s.parentElement.closest('svg'));
  const isMermaid = s => s.hasAttribute('aria-roledescription') || /^mermaid/.test(s.id) || s.closest('.mermaid');
  const d = svgs.filter(s => isMermaid(s) && s.getAttribute('aria-roledescription') !== 'error' && s.querySelector('.node'))
    .sort((a, b) => b.querySelectorAll('.node').length - a.querySelectorAll('.node').length)[0];
  const arts = svgs.filter(s => !isMermaid(s)).map(s => {
    const r = s.getBoundingClientRect(), shapes = [...s.querySelectorAll('path,circle,ellipse,rect,line,polyline,polygon,text,use')].filter(e => !e.closest('defs'));
    const cs = new Set(shapes.flatMap(e => { const c = getComputedStyle(e); return [c.fill, c.stroke]; }).filter(c => c !== 'none'));
    return { shapes: shapes.length, colours: cs.size, area: Math.round(r.width * r.height) };
  }).sort((a, b) => b.shapes - a.shapes);
  const pickArt = svgs.filter(s => !isMermaid(s)).map(s => [s, s.querySelectorAll('*').length, s.getBoundingClientRect()])
    .sort((a, b) => (b[2].width * b[2].height >= 10000) - (a[2].width * a[2].height >= 10000) || b[1] - a[1])[0];
  if (pickArt) pickArt[0].setAttribute('data-bench-art', '');
  const mid = e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const id = n => n.id.replace(/^.*?flowchart-/, '').replace(/-\d+$/, ''), nodes = d ? [...d.querySelectorAll('.node')] : [];
  const graph = { nodes: nodes.map(n => [id(n), norm(n.textContent)]), edges: d ? [...d.querySelectorAll('.edgePaths path, path.flowchart-link')].map(e => e.id) : [],
    clusters: d ? [...d.querySelectorAll('.cluster')].map(c => { const r = (c.querySelector('rect') || c).getBoundingClientRect();
      return [c.id, nodes.filter(n => { const [x, y] = mid(n); return x > r.left && x < r.right && y > r.top && y < r.bottom; }).map(id)]; }) : [] };
  return { prose, long_paragraphs, graph, para, words: para ? para.split(' ').length : 0, art: arts.find(a => a.area >= 10000) || arts[0] || { shapes: 0, colours: 0, area: 0 },
    diagram: d ? { ok: true, nodes: d.querySelectorAll('.node').length, edges: d.querySelectorAll('.edgePaths path, path.flowchart-link').length,
      text: norm([...d.querySelectorAll('.nodeLabel,.edgeLabel,.cluster-label,text')].map(e => e.textContent).join(' | ')) } : { ok: false, nodes: 0, edges: 0, text: '' } };
}

async function grade(raw, shot) {
  const html = extract(raw);
  const facts = { html, prose: '', long_paragraphs: 0, para: '', words: 0, art: { shapes: 0, colours: 0, area: 0 }, diagram: { ok: false, nodes: 0, edges: 0, text: '' }, errors: [], phoneWidth: 0, timeout: false };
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
    facts.diagram.graph = facts.graph; delete facts.graph;
    if (shot) await page.screenshot({ path: shot, fullPage: true });
    if (shot && facts.art.shapes) try { // for the review by hand; scrolled to first, because some pages reveal things on scroll
      const art = page.locator('[data-bench-art]');
      await art.scrollIntoViewIfNeeded({ timeout: 3000 }); await page.waitForTimeout(1500);
      await art.screenshot({ path: shot.replace(/\.png$/, '-art.png'), timeout: 5000 });
    } catch { /* a missing picture never changes a score */ }
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(200);
    facts.phoneWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  })();
  try { await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 45000); })]); }
  catch (e) { facts.timeout = true; facts.errors.push('grader: ' + String(e.message).split('\n')[0]); }
  clearTimeout(timer); work.catch(() => {});
  await browser.close();

  // A diagram that fails to parse also throws. It already costs diagram points, so do not charge the page for it too.
  if (!facts.diagram.ok) facts.errors = facts.errors.filter(e => !/#<Object>|parse error|syntax error in (text|graph)|lexical error/i.test(e));
  facts.links = links(facts.diagram);
  const blank = !facts.prose && !facts.diagram.ok && !facts.art.shapes; // an empty page earns nothing for having no errors
  const checks = {}, parts = Object.fromEntries(PARTS.map(p => [p, 0]));
  for (const [id, part, weight, test] of CHECKS) {
    const v = blank ? 0 : test(facts);
    checks[id] = +v.toFixed(3); parts[part] += v * weight;
  }
  for (const p of PARTS) parts[p] = +parts[p].toFixed(1);
  delete facts.html;
  return { grader: VERSION, parts, checks, facts };
}
module.exports = { grade, extract, links, CHECKS, PARTS, VERSION };

if (require.main === module) (async () => {
  if (!process.argv[2]) { console.error('usage: node grade.js answer.html [screenshot.png]'); process.exit(2); }
  console.log(JSON.stringify(await grade(fs.readFileSync(process.argv[2], 'utf8'), process.argv[3]), null, 2));
})();
