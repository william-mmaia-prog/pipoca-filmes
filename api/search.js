// Busca ao vivo: pesquisa no TMDB e devolve só o que o TurboTV tem.
// Roda na Vercel. As chaves ficam nas variáveis de ambiente do projeto (nunca no navegador):
//   TMDB_KEY, TURBOTV_KEY
const TURBOTV_URL = process.env.TURBOTV_URL || 'https://turbotv.app/vods/api.php';
const cache = globalThis.__ppCache || (globalThis.__ppCache = new Map()); // "movie:123" -> {ok, at}
const DAY = 864e5;

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function findVod(x, d = 0) {
  if (!x || d > 5 || typeof x !== 'object') return null;
  if (Array.isArray(x)) { for (const v of x) { const f = findVod(v, d + 1); if (f) return f; } return null; }
  if (x.id_media) return x;
  for (const v of Object.values(x)) { const f = findVod(v, d + 1); if (f) return f; }
  return null;
}
function sameTitle(vod, it) {
  if (!vod.title && !vod.year) return true;
  const y = +String(it.date || '').slice(0, 4), vy = +String(vod.year || '').slice(0, 4);
  if (y && vy && Math.abs(y - vy) <= 1) return true;
  const a = norm(vod.title), names = [it.title, it.original].map(norm).filter(Boolean);
  return !!a && names.some(n => n.includes(a) || a.includes(n));
}

async function tmdb(path, params) {
  const k = process.env.TMDB_KEY, bearer = k.length > 60;
  const p = new URLSearchParams({ language: 'pt-BR', region: 'BR', ...params });
  if (!bearer) p.set('api_key', k);
  const r = await fetch(`https://api.themoviedb.org/3${path}?${p}`, { headers: bearer ? { Authorization: `Bearer ${k}` } : {} });
  if (!r.ok) throw new Error('tmdb ' + r.status);
  return r.json();
}

let limitedUntil = 0;
async function inTurbo(it) {
  const key = `${it.media_type}:${it.id}`, c = cache.get(key);
  if (c && Date.now() - c.at < (c.ok ? 7 : 1) * DAY) return c.ok;
  if (Date.now() < limitedUntil) return null;
  const r = await fetch(`${TURBOTV_URL}?action=vod_search&tmdb=${it.id}`, { headers: { 'X-Bypass-Key': process.env.TURBOTV_KEY, accept: 'application/json' } });
  if (r.status === 429) { limitedUntil = Date.now() + (+(r.headers.get('retry-after') || 60)) * 1000; return null; }
  if (!r.ok) return r.status === 400 ? false : null;
  const vod = findVod(await r.json().catch(() => null));
  const ok = !!vod && sameTitle(vod, it);
  cache.set(key, { ok, at: Date.now() });
  return ok;
}

// executa com no máximo N consultas simultâneas (limite TurboTV: 60 a cada 10 s)
async function pool(list, n, fn) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const j = i++; out[j] = await fn(list[j]).catch(() => null); } }));
  return out;
}

export default async function handler(req, res) {
  if (!process.env.TMDB_KEY || !process.env.TURBOTV_KEY) return res.status(500).json({ error: 'Faltam as variáveis TMDB_KEY e TURBOTV_KEY na Vercel.' });
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return res.status(400).json({ error: 'Digite ao menos 2 letras.' });
  try {
    const pages = await Promise.all([1, 2].map(page => tmdb('/search/multi', { query: q, page, include_adult: 'false' })));
    const seen = new Set();
    const cands = pages.flatMap(p => p.results)
      .filter(r => (r.media_type === 'movie' || r.media_type === 'tv') && r.poster_path)
      .filter(r => { const k = r.media_type + ':' + r.id; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 30)
      .map(r => ({
        id: r.id, media_type: r.media_type, title: r.title || r.name, original: r.original_title || r.original_name,
        poster_path: r.poster_path, backdrop_path: r.backdrop_path, overview: r.overview, vote_average: r.vote_average,
        vote_count: r.vote_count, date: r.release_date || r.first_air_date, genre_ids: r.genre_ids, popularity: r.popularity
      }));
    const flags = await pool(cands, 6, inTurbo);
    const items = cands.filter((_, i) => flags[i] === true);
    const unknown = flags.filter(f => f === null).length;
    res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
    res.status(200).json({ q, items, checked: cands.length, unknown });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível buscar agora.' });
  }
}
