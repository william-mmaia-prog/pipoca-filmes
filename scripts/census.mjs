// Recenseamento do catálogo TurboTV.
// A API do TurboTV não lista o catálogo: só responde se um ID do TMDB existe lá.
// Então: (1) confere TODOS os 10 mil filmes e 10 mil séries mais populares do TMDB (contagem exata nessa faixa);
//        (2) sorteia uma amostra dos títulos fora dessa faixa e estima quantos o TurboTV tem lá.
// Resultado em data/census.json. Roda pelo GitHub Actions (.github/workflows/censo.yml).
import fs from 'node:fs/promises';

const { TMDB_KEY, TURBOTV_KEY } = process.env;
if (!TMDB_KEY || !TURBOTV_KEY) { console.error('Faltam TMDB_KEY / TURBOTV_KEY'); process.exit(1); }
const TURBOTV_URL = 'https://turbotv.app/vods/api.php';
const PAGES = +process.env.PAGES || 500;          // 500 páginas x 20 = 10.000 por tipo (máximo do TMDB)
const TAIL_SAMPLE = +process.env.TAIL_SAMPLE || 1500; // amostra por tipo fora do top
let GAP = 210;                                     // ~47 consultas a cada 10 s (limite TurboTV: 60 a cada 10 s)
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function tmdb(path, params = {}) {
  const bearer = TMDB_KEY.length > 60, p = new URLSearchParams({ language: 'pt-BR', ...params });
  if (!bearer) p.set('api_key', TMDB_KEY);
  for (let i = 0; i < 5; i++) {
    let r;
    try { r = await fetch(`https://api.themoviedb.org/3${path}?${p}`, { headers: bearer ? { Authorization: `Bearer ${TMDB_KEY}` } : {}, signal: AbortSignal.timeout(20000) }); }
    catch { await sleep(2000 * (i + 1)); continue; }
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`TMDB ${path} ${r.status}`);
    return r.json();
  }
  throw new Error('TMDB indisponível');
}
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function findVod(x, d = 0) {
  if (!x || d > 5 || typeof x !== 'object') return null;
  if (Array.isArray(x)) { for (const v of x) { const f = findVod(v, d + 1); if (f) return f; } return null; }
  if (x.id_media) return x;
  for (const v of Object.values(x)) { const f = findVod(v, d + 1); if (f) return f; }
  return null;
}
function same(vod, it) {
  if (!vod.title && !vod.year) return true;
  const y = +String(it.date || '').slice(0, 4), vy = +String(vod.year || '').slice(0, 4);
  if (y && vy && Math.abs(y - vy) <= 1) return true;
  const a = norm(vod.title), names = [it.title, it.original].map(norm).filter(Boolean);
  return !!a && names.some(n => n.includes(a) || a.includes(n));
}
let next = 0, calls = 0;
async function inTurbo(it) {
  for (let i = 0; i < 6; i++) {
    const now = Date.now(); if (next > now) await sleep(next - now); next = Math.max(now, next) + GAP; calls++;
    let r;
    try { r = await fetch(`${TURBOTV_URL}?action=vod_search&tmdb=${it.id}`, { headers: { 'X-Bypass-Key': TURBOTV_KEY, accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); }
    catch { await sleep(5000); continue; }
    if (r.status === 429) { const w = +(r.headers.get('retry-after') || 60); GAP = Math.min(400, GAP + 40); console.log(`429: aguardando ${w + 20}s (intervalo agora ${GAP}ms)`); await sleep((w + 20) * 1000); next = Date.now() + GAP; continue; }
    if (r.status === 403) throw new Error('Chave TurboTV recusada');
    if (r.status >= 500) { await sleep(3000); continue; }
    if (!r.ok) return false;
    const vod = findVod(await r.json().catch(() => null));
    return !!vod && same(vod, it);
  }
  return null;
}
const slim = (r, t) => ({ id: r.id, t, title: r.title || r.name, original: r.original_title || r.original_name, date: r.release_date || r.first_air_date || '', pop: r.popularity });

async function topList(t) {
  const out = [];
  for (let p = 1; p <= PAGES; p += 10) {
    const pages = await Promise.all(Array.from({ length: Math.min(10, PAGES - p + 1) }, (_, i) => tmdb(`/discover/${t}`, { sort_by: 'popularity.desc', include_adult: 'false', page: p + i })));
    out.push(...pages.flatMap(x => x.results).map(r => slim(r, t)));
  }
  const seen = new Set(); return out.filter(x => !seen.has(x.id) && seen.add(x.id));
}

// Amostra fora do top: sorteia ano e página dentro do ano (proporcional ao tamanho de cada ano)
async function tailSample(t, topIds, n) {
  const dk = t === 'movie' ? 'primary_release_date' : 'first_air_date';
  const years = []; const thisYear = new Date().getFullYear();
  for (let y = 1920; y <= thisYear; y++) years.push(y);
  const sizes = {};
  for (let i = 0; i < years.length; i += 10) {
    const js = await Promise.all(years.slice(i, i + 10).map(y => tmdb(`/discover/${t}`, { include_adult: 'false', [`${dk}.gte`]: `${y}-01-01`, [`${dk}.lte`]: `${y}-12-31` })));
    js.forEach((j, k) => { sizes[years[i + k]] = j.total_results; });
  }
  const capped = Object.fromEntries(Object.entries(sizes).map(([y, n]) => [y, Math.min(n, 10000)]));
  const universe = Object.values(capped).reduce((a, b) => a + b, 0);
  const sample = [], seen = new Set();
  let guard = 0;
  while (sample.length < n && guard++ < n * 3) {
    // sorteia um título uniformemente no universo (ano proporcional ao tamanho; página e posição aleatórias, até 500 páginas)
    let k = Math.random() * universe, y = years[0];
    for (const yy of years) { if ((k -= capped[yy]) <= 0) { y = yy; break; } }
    const maxPage = Math.min(500, Math.ceil(sizes[y] / 20)); if (!maxPage) continue;
    const page = 1 + Math.floor(Math.random() * maxPage);
    const j = await tmdb(`/discover/${t}`, { include_adult: 'false', sort_by: 'popularity.desc', page, [`${dk}.gte`]: `${y}-01-01`, [`${dk}.lte`]: `${y}-12-31` });
    const r = j.results[Math.floor(Math.random() * j.results.length)]; if (!r) continue;
    if (topIds.has(r.id) || seen.has(r.id)) continue;
    seen.add(r.id); sample.push(slim(r, t));
  }
  // anos com mais de 10.000 títulos só são alcançáveis até a página 500 (os 10 mil mais populares do ano);
  // o que fica além disso são títulos muito obscuros, fora da estimativa
  const all = Object.values(sizes).reduce((a, b) => a + b, 0);
  return { sample, universe, all };
}

async function main() {
  const res = { started: new Date().toISOString(), types: {} };
  for (const t of ['movie', 'tv']) {
    console.log(`\n== ${t === 'movie' ? 'FILMES' : 'SÉRIES'} ==`);
    const top = await topList(t);
    console.log(`Top ${top.length} coletados no TMDB. Conferindo no TurboTV…`);
    const buckets = Array.from({ length: Math.ceil(top.length / 1000) }, () => ({ checked: 0, yes: 0 }));
    const yesItems = []; let unknown = 0;
    for (const [i, it] of top.entries()) {
      const ok = await inTurbo(it);
      const b = buckets[Math.floor(i / 1000)]; if (ok === null) unknown++; else { b.checked++; if (ok) { b.yes++; yesItems.push([it.id, it.title, it.date.slice(0, 4)]); } }
      if ((i + 1) % 500 === 0) console.log(`  ${i + 1}/${top.length}: ${yesItems.length} no TurboTV`);
    }
    const topIds = new Set(top.map(x => x.id));
    console.log(`Amostra fora do top (${TAIL_SAMPLE})…`);
    const { sample, universe, all } = await tailSample(t, topIds, TAIL_SAMPLE);
    let sYes = 0, sChecked = 0; const sYesItems = [];
    for (const it of sample) { const ok = await inTurbo(it); if (ok === null) continue; sChecked++; if (ok) { sYes++; sYesItems.push([it.id, it.title, it.date.slice(0, 4)]); } }
    const tailSize = Math.max(0, universe - top.length);
    const p = sChecked ? sYes / sChecked : 0, se = sChecked ? Math.sqrt(p * (1 - p) / sChecked) : 0;
    // com 0 acertos, usa a "regra dos 3" para o limite superior de 95%
    const hi = sYes === 0 ? 3 / Math.max(1, sChecked) : p + 1.96 * se, lo = Math.max(0, p - 1.96 * se);
    const exact = yesItems.length;
    res.types[t] = {
      top: { checked: top.length - unknown, unknown, found: exact, buckets },
      tail: { universe: tailSize, tmdb_total: all, sampled: sChecked, found: sYes, rate: p, estimate: Math.round(p * tailSize), low: Math.round(lo * tailSize), high: Math.round(hi * tailSize), examples: sYesItems.slice(0, 20) },
      total_estimate: exact + Math.round(p * tailSize), total_low: exact + Math.round(lo * tailSize), total_high: exact + Math.round(hi * tailSize),
      items: yesItems
    };
    await fs.mkdir('data', { recursive: true }); await fs.writeFile('data/census.json', JSON.stringify(res));
    console.log(`Top: ${exact} no TurboTV. Cauda: ${sYes}/${sChecked} na amostra → ~${Math.round(p * tailSize)} (de ${tailSize.toLocaleString('pt-BR')} títulos).`);
  }
  res.finished = new Date().toISOString(); res.turbotv_calls = calls;
  await fs.mkdir('data', { recursive: true });
  await fs.writeFile('data/census.json', JSON.stringify(res));
  console.log('\nRESUMO', JSON.stringify(Object.fromEntries(Object.entries(res.types).map(([k, v]) => [k, { top: v.top.found, estimate: v.total_estimate, low: v.total_low, high: v.total_high }]))));
}
main().catch(e => { console.error(e.message || e); process.exit(1); });
