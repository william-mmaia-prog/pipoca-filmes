// Monta data/catalog.json com os filmes e séries em alta que EXISTEM no TurboTV.
// Roda no GitHub Actions (ver .github/workflows/catalogo.yml). As chaves vêm dos segredos do repositório:
//   TMDB_KEY     chave (v3) ou token de leitura (v4) do TMDB
//   TURBOTV_KEY  chave pessoal da API pública do TurboTV (nunca vai para o site)
import fs from 'node:fs/promises';

const TMDB_KEY = process.env.TMDB_KEY, TURBOTV_KEY = process.env.TURBOTV_KEY;
if (!TMDB_KEY || !TURBOTV_KEY) { console.error('Faltam os segredos TMDB_KEY e/ou TURBOTV_KEY.'); process.exit(1); }

// Endereço da API pública do TurboTV (https://turbotv.app/vods/docs.html)
const TURBOTV_URL = process.env.TURBOTV_URL || 'https://turbotv.app/vods/api.php';
const OUT = 'data/catalog.json';
const MAX_CHECKS = +process.env.MAX_CHECKS || 1500;   // consultas ao TurboTV por execução
const GAP_MS = +process.env.GAP_MS || 300;           // limite TurboTV: 60 req/10s e 600/min
const RECHECK_YES = 14, RECHECK_NO = 5;              // dias até verificar de novo

const sleep = ms => new Promise(r => setTimeout(r, ms));
const daysAgo = iso => (Date.now() - Date.parse(iso)) / 864e5;
const ymd = d => d.toISOString().slice(0, 10);
const monthsAgo = m => { const d = new Date(); d.setMonth(d.getMonth() - m); return ymd(d); };

async function tmdb(path, params = {}) {
  const bearer = TMDB_KEY.length > 60;
  const p = new URLSearchParams({ language: 'pt-BR', region: 'BR', ...params });
  if (!bearer) p.set('api_key', TMDB_KEY);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`https://api.themoviedb.org/3${path}?${p}`, { headers: bearer ? { Authorization: `Bearer ${TMDB_KEY}` } : {} });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`TMDB ${path} → HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`TMDB ${path} → muitas tentativas`);
}

// Interpreta a resposta do TurboTV: disponível se vier um VOD (objeto com id_media / data não vazia).
function findVod(x, depth = 0) {
  if (!x || depth > 5) return null;
  if (Array.isArray(x)) { for (const v of x) { const f = findVod(v, depth + 1); if (f) return f; } return null; }
  if (typeof x !== 'object') return null;
  if (x.id_media || x.idMedia || x.vod_id || x.stream_id) return x;
  for (const v of Object.values(x)) { const f = findVod(v, depth + 1); if (f) return f; }
  return null;
}
// A API recebe só o ID do TMDB, que pode repetir entre filme e série: confere título ou ano.
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function sameTitle(vod, item) {
  if (!vod.title && !vod.year) return true;
  const y = +String(item.date || '').slice(0, 4), vy = +String(vod.year || '').slice(0, 4);
  if (y && vy && Math.abs(y - vy) <= 1) return true;
  const a = norm(vod.title), names = [item.title, item.original].map(norm).filter(Boolean);
  return !!a && names.some(n => n.includes(a) || a.includes(n));
}
async function turbotv(item) {
  const p = new URLSearchParams({ action: 'vod_search', tmdb: String(item.id) });
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${TURBOTV_URL}?${p}`, { headers: { 'X-Bypass-Key': TURBOTV_KEY, accept: 'application/json' } });
    if (r.status === 429) {
      const wait = +(r.headers.get('retry-after') || 0) || +((await r.json().catch(() => ({}))).retry_after || 60);
      console.log(`limite atingido, aguardando ${wait}s`); await sleep(wait * 1000 + 500); continue;
    }
    if (r.status === 403) throw new Error('TurboTV recusou a chave (403 turnstile_required). Confira o segredo TURBOTV_KEY.');
    if (r.status === 404) { const j = await r.json().catch(() => ({})); if (j.error === 'unknown_action') throw new Error('TurboTV: ação desconhecida'); return false; }
    if (r.status === 400) return false;
    if (r.status >= 500) { await sleep(5000); continue; }
    const vod = findVod(await r.json().catch(() => null));
    return !!vod && sameTitle(vod, item);
  }
  return null; // indefinido: tenta de novo na próxima execução
}

const GENRES = {
  movie: [28, 12, 16, 35, 80, 99, 18, 10751, 14, 27, 10749, 878, 53, 10752],
  tv: [10759, 16, 35, 80, 99, 18, 10751, 10762, 9648, 10764, 10765, 10766]
};

async function main() {
  let old = { checked: {} };
  try { old = JSON.parse(await fs.readFile(OUT, 'utf8')); } catch {}
  const checked = old.checked || {};
  const meta = new Map(); // "movie:123" -> item
  const lists = {};       // nome -> [chaves] em ordem de tendência
  const add = (name, results, type) => {
    const keys = [];
    for (const r of results) {
      const t = r.media_type || type; if (t !== 'movie' && t !== 'tv') continue;
      const k = `${t}:${r.id}`;
      if (!meta.has(k)) meta.set(k, {
        id: r.id, media_type: t, title: r.title || r.name, original: r.original_title || r.original_name,
        poster_path: r.poster_path, backdrop_path: r.backdrop_path, overview: r.overview,
        vote_average: r.vote_average, vote_count: r.vote_count, date: r.release_date || r.first_air_date,
        genre_ids: r.genre_ids, popularity: r.popularity
      });
      keys.push(k);
    }
    lists[name] = [...new Set([...(lists[name] || []), ...keys])];
  };
  const pages = async (path, n, params = {}) => (await Promise.all(Array.from({ length: n }, (_, i) => tmdb(path, { ...params, page: i + 1 })))).flatMap(j => j.results);

  console.log('Coletando tendências no TMDB…');
  add('top_day', await pages('/trending/all/day', 3));
  add('movie_week', await pages('/trending/movie/week', 3), 'movie');
  add('tv_week', await pages('/trending/tv/week', 3), 'tv');
  add('movie_day', await pages('/trending/movie/day', 2), 'movie');
  add('tv_day', await pages('/trending/tv/day', 2), 'tv');
  add('now_playing', await pages('/movie/now_playing', 2), 'movie');
  add('on_air', await pages('/tv/on_the_air', 2), 'tv');
  add('movie_popular', await pages('/movie/popular', 5), 'movie');
  add('tv_popular', await pages('/tv/popular', 5), 'tv');
  for (const t of ['movie', 'tv']) {
    const dk = t === 'movie' ? 'primary_release_date' : 'first_air_date';
    for (const g of GENRES[t]) {
      add(`hot_${t}_${g}`, await pages(`/discover/${t}`, 2, { with_genres: g, sort_by: 'popularity.desc', [`${dk}.gte`]: monthsAgo(18), [`${dk}.lte`]: ymd(new Date()), 'vote_count.gte': 15, include_adult: 'false' }), t);
      add(`top_${t}_${g}`, await pages(`/discover/${t}`, 2, { with_genres: g, sort_by: 'vote_average.desc', 'vote_count.gte': 300, include_adult: 'false' }), t);
    }
  }
  // títulos já confirmados em execuções anteriores continuam no catálogo
  for (const it of old.items || []) { const k = `${it.media_type}:${it.id}`; if (!meta.has(k)) meta.set(k, it); }
  console.log(`${meta.size} títulos candidatos.`);

  // prioridade: o que está mais em alta e nunca foi verificado
  const order = [...new Set(Object.values(lists).flat())].concat([...meta.keys()]);
  const due = [...new Set(order)].filter(k => {
    const c = checked[k]; if (!c) return true;
    return daysAgo(c.at) > (c.ok ? RECHECK_YES : RECHECK_NO);
  }).slice(0, MAX_CHECKS);
  console.log(`Verificando ${due.length} no TurboTV…`);
  let yes = 0;
  for (const [i, k] of due.entries()) {
    const ok = await turbotv(meta.get(k));
    if (ok !== null) checked[k] = { ok, at: new Date().toISOString() };
    if (ok) yes++;
    if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${due.length} (${yes} disponíveis)`);
    await sleep(GAP_MS);
  }

  const avail = k => checked[k]?.ok;
  const items = [...meta.entries()].filter(([k]) => avail(k)).map(([, v]) => v);
  const rows = Object.fromEntries(Object.entries(lists).map(([n, ks]) => [n, ks.filter(avail)]));
  const out = { updated: new Date().toISOString(), count: items.length, rows, items, checked };
  await fs.mkdir('data', { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(out));
  console.log(`Pronto: ${items.length} títulos disponíveis no TurboTV.`);
}
main().catch(e => { console.error(e.message || e); process.exit(1); });
