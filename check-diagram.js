// Automatic marking of the transformer diagram against the seven checks in benchmark/RULES.md.
//   node check-diagram.js FILE.txt [FILE.txt ...]      one Mermaid diagram per file
// It reads the wiring, not the picture. How often it agrees with marks made by hand is in benchmark/baseline/RESULTS.md. Look at close calls yourself.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

// Runs in the browser: returns the diagram as nodes, arrows and boxes, straight from Mermaid's own parser.
const read = async code => { try {
  const { svg } = await window.mermaid.render('d', code), bad = svg.match(/Unsupported markdown[^<]*/i);
  const db = (await window.mermaid.mermaidAPI.getDiagramFromText(code)).db, text = t => String(t ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const subs = db.getSubGraphs().map(s => ({ id: s.id, title: text(s.title), nodes: s.nodes })), boxes = new Set(subs.map(s => s.id)), V = db.getVertices();
  return { error: bad && bad[0], nodes: [...(V instanceof Map ? V.values() : Object.values(V))].filter(v => !boxes.has(v.id)).map(v => ({ id: v.id, label: text(v.text ?? v.id) || v.id })),
    edges: db.getEdges().filter(e => e.stroke !== 'invisible').map(e => ({ from: e.start, to: e.end, label: text(e.text) })), subs, width: +svg.match(/viewBox="\S+ \S+ (\S+)/)[1] };
} catch (e) { return { error: String(e.message || e.str || e).slice(0, 200) }; } };

const EMBED = /embed|position/i, SIX = /\b(6|six|n)\b|6x|x6|×/i;
const plain = l => !/\b(add|added|residual|norm\w*|sum|layernorm|input to|plus)\b|\boutput( of)?$/i.test(l);
const isAtt = l => /attention|\bmha\b/i.test(l) && plain(l.replace(/[,:(].*/, '')), isCross = l => isAtt(l) && /cross|encoder.decoder/i.test(l), isMask = l => isAtt(l) && /mask/i.test(l) && !isCross(l);
const isFfn = l => /feed.?forward|\bffn\b/i.test(l) && plain(l.replace(/[,:(].*/, '')), isSelf = l => isAtt(l) && !isCross(l) && !isMask(l);

function judge(g, px) { // g comes from read(); returns the faults found, as [check number, reason]
  if (g.error) return [[0, 'does not draw: ' + g.error.slice(0, 80)]];
  const faults = [], fail = (n, why) => { if (!faults.some(f => f[0] === n && f[1] === why)) faults.push([n, why]); };
  const L = new Map(g.nodes.map(n => [n.id, n.label])), sub = new Map(g.subs.map(s => [s.id, s]));
  const inside = (s, seen = new Set()) => { if (seen.has(s.id)) return []; seen.add(s.id); return s.nodes.flatMap(n => sub.has(n) ? inside(sub.get(n), seen) : [n]); };
  const content = new Map(g.subs.map(s => [s.id, new Set(inside(s))]));
  // An arrow to or from a box stands for the box's entry or exit parts.
  const own = g.edges.filter(e => L.has(e.from) && L.has(e.to)), ends = (id, out) => L.has(id) ? [id] : [...(content.get(id) || [])].filter(n => !own.some(e => out ? e.from === n && content.get(id).has(e.to) : e.to === n && content.get(id).has(e.from)));
  const E = g.edges.flatMap(e => ends(e.from, true).flatMap(a => ends(e.to, false).map(b => [a, b]))).filter(([a, b]) => a !== b);
  const next = id => E.filter(e => e[0] === id).map(e => e[1]), prev = id => E.filter(e => e[1] === id).map(e => e[0]);
  const walk = (start, step) => { const seen = new Set(), q = [...start]; while (q.length) for (const n of step(q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };
  const down = id => walk([id], next), up = id => walk([id], prev), pick = f => [...L].filter(([, l]) => f(l)).map(([id]) => id);
  const self = pick(isSelf), mask = pick(isMask), cross = pick(isCross), ffn = pick(isFfn), some = (from, to) => { const d = down(from); return to.some(t => d.has(t)); };
  const fromMask = new Set(mask.flatMap(m => [...down(m), m])), encFfn = ffn.filter(f => !fromMask.has(f)), decFfn = ffn.filter(f => fromMask.has(f));
  if (!self.length || !encFfn.length || !self.every(s => some(s, encFfn))) fail(1, 'encoder: self-attention does not lead to feed-forward');
  if (!mask.length || !cross.length || !decFfn.length || !mask.every(m => some(m, cross)) || !cross.every(c => some(c, decFfn))) fail(2, 'decoder: not masked attention, cross-attention, feed-forward in order');
  for (const c of cross) { const p = prev(c), q = p.filter(x => fromMask.has(x)), kv = p.filter(x => !fromMask.has(x) && encFfn.some(f => down(f).has(x)));
    if (!q.length || !kv.length) fail(3, `cross-attention is missing its ${q.length ? 'encoder input' : 'queries'}`);
    if (p.some(x => mask.includes(x)) && p.length > 1 && q.some(x => !mask.includes(x))) fail(6, 'queries also come straight from masked attention'); }
  const past = walk(self, n => cross.includes(n) ? [] : next(n)); // everything the encoder reaches without going through cross-attention
  if (mask.some(m => past.has(m))) fail(6, 'the encoder feeds the masked attention');
  for (const op of [...self, ...mask, ...cross, ...ffn]) { const outs = next(op).flatMap(n => [n, ...(/output$/i.test(L.get(n)) ? next(n) : [])]);
    const ins = prev(op).flatMap(p => [p, ...(/^(quer|input to)/i.test(L.get(p)) ? prev(p) : [])]);
    if (!ins.some(p => next(p).some(n => n !== op && outs.includes(n)))) fail(4, 'no residual arrow around ' + L.get(op));
    if (!outs.some(n => [n, ...next(n)].some(x => /norm/i.test(L.get(x))))) fail(4, 'no layer normalisation after ' + L.get(op)); }
  // Repeats: the smallest box that holds a whole layer and says 6, or six copies drawn out. Only named points may share it; a step such as "add positional encoding" may not.
  for (const [side, ops, tail] of [['encoder', self, encFfn], ['decoder', mask, decFfn]]) { if (!ops.length || !tail.length) continue;
    const drawn = ops.length >= 6 || new Set(ops).size >= 6, boxes = g.subs.filter(s => content.get(s.id).has(ops[0]) && tail.some(t => content.get(s.id).has(t))).sort((a, b) => content.get(a.id).size - content.get(b.id).size);
    if (drawn) continue;
    const says = s => SIX.test(s.title) || g.edges.some(e => (e.to === s.id || e.from === s.id) && SIX.test(e.label)) || [...content.get(s.id)].some(n => /repeat|layers? (2|two)/i.test(L.get(n)));
    if (!boxes.some(says)) { fail(5, `${side}: no box says the layer repeats 6 times`); continue; }
    const box = content.get(boxes[0].id), feeds = n => EMBED.test(L.get(n)) || (/^add\b|^sum\b|^\+$/i.test(L.get(n)) && prev(n).length > 0 && prev(n).every(p => EMBED.test(L.get(p))));
    if ([...box].some(feeds)) fail(5, `${side}: the embedding step is inside the repeated layer`);
    if (side === 'decoder' && [...box].some(n => self.includes(n) || (/encoder (stack )?output|last encoder|encoder.*last layer/i.test(L.get(n)) && !/attention|key/i.test(L.get(n))))) fail(5, 'decoder: the repeated layer holds part of the encoder'); }
  for (const [side, ops] of [['encoder', self], ['decoder', mask]]) if (ops.length) { const above = [...up(ops[0])].map(n => L.get(n)).join(' | ');
    if (!/embed/i.test(above) || !/position/i.test(above)) fail(6, `${side}: embedding plus positional encoding does not reach it`); }
  const linear = pick(l => /linear/i.test(l)), soft = pick(l => /softmax/i.test(l));
  if (!soft.length || !linear.length || !decFfn.some(f => some(f, linear)) || !linear.some(l => some(l, soft) || /softmax/i.test(L.get(l)))) fail(6, 'decoder output does not go through linear and softmax');
  for (const [id, l] of L) { const p = new Set(prev(id)).size, n = next(id).length;
    if (/^add\b|^\+$/i.test(l) && !EMBED.test(l) && p === 1) fail(6, `"${l}" has only one input`);
    if (/position/i.test(l) && !/add|sum|plus|\+|embed/i.test(l) && prev(id).some(x => /embed/i.test(L.get(x)))) fail(6, 'the embedding runs through positional encoding instead of being added to it');
    if (!n && p && !/softmax|probab|token|output|repeat/i.test(l)) fail(6, `dead end: "${l}"`);
    if (!n && !p) fail(6, `not joined to anything: "${l}"`);
    if (!n && p && soft.length && !/softmax|probab|token/i.test(l) && !up(id).has(soft[0])) fail(6, `dead end: "${l}"`); }
  if (px !== null && px < 8) fail(7, `text is ${px} px high on the page`);
  return faults;
}

async function checker() {
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] }), page = await browser.newPage();
  await page.addScriptTag({ path: path.join(__dirname, 'node_modules/mermaid/dist/mermaid.min.js') });
  return { check: async code => { const g = await page.evaluate(read, code), px = g.error ? null : +(16 * Math.min(1, 880 / g.width)).toFixed(1); return { px, faults: judge(g, px) }; }, close: () => browser.close() };
}
const unfence = t => (t.match(/```[\w-]*[^\S\n]*\n([\s\S]*?)(?:\n```|$)/)?.[1] ?? t).trim();
module.exports = { checker, unfence };

if (require.main === module) (async () => {
  if (process.argv.length < 3) { console.error('usage: node check-diagram.js FILE.txt [FILE.txt ...]'); process.exit(2); }
  const c = await checker();
  for (const f of process.argv.slice(2)) { const r = await c.check(unfence(fs.readFileSync(f, 'utf8'))); console.log(`${r.faults.length ? 'FAIL' : 'pass'}  ${path.basename(f)}  ${r.px ?? '-'} px${r.faults.map(x => `\n      check ${x[0]}: ${x[1]}`).join('')}`); }
  await c.close();
})();
