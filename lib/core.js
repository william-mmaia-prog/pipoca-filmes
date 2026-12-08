// Código comum das funções da Vercel: TMDB (busca/descoberta) + TurboTV (o que existe no catálogo).
// Chaves nas variáveis de ambiente do projeto: TMDB_KEY e TURBOTV_KEY.
const TURBOTV_URL = process.env.TURBOTV_URL || 'https://turbotv.app/vods/api.php';
const cache = globalThis.__ppCache || (globalThis.__ppCache = new Map()); // "movie:123" -> {ok, at}
const DAY = 864e5;

export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function findVod(x, d = 0) {
  if (!x || d > 5 || typeof x !== 'object') return null;
  if (Array.isArray(x)) { for (const v of x) { const f = findVod(v, d + 1); if (f) return f; } return null; }
  if (x.id_media) return x;
  for (const v of Object.values(x)) { const f = findVod(v, d + 1); if (f) return f; }
  return null;
}
// A API do TurboTV recebe só o ID do TMDB, que pode repetir entre filme e série: confere ano ou título.
function sameTitle(vod, it) {
  if (!vod.title && !vod.year) return true;
  const y = +String(it.date || '').slice(0, 4), vy = +String(vod.year || '').slice(0, 4);
  if (y && vy && Math.abs(y - vy) <= 1) return true;
  const a = norm(vod.title), names = [it.title, it.original].map(norm).filter(Boolean);
  return !!a && names.some(n => n.includes(a) || a.includes(n));
}

export function ready(res) {
  if (process.env.TMDB_KEY && process.env.TURBOTV_KEY) return true;
  res.status(500).json({ error: 'Faltam as variáveis TMDB_KEY e TURBOTV_KEY na Vercel.' });
  return false;
}

export async function tmdb(path, params = {}) {
  const k = process.env.TMDB_KEY, bearer = k.length > 60;
  const p = new URLSearchParams({ language: 'pt-BR', region: 'BR', ...params });
  if (!bearer) p.set('api_key', k);
  const r = await fetch(`https://api.themoviedb.org/3${path}?${p}`, { headers: bearer ? { Authorization: `Bearer ${k}` } : {} });
  if (!r.ok) throw new Error('tmdb ' + r.status);
  return r.json();
}

const JOBS = { Director: 'Direção', Screenplay: 'Roteiro', Writer: 'Roteiro', Creator: 'Criação', Novel: 'Autora/autor do livro' };
export const slim = (r, type) => ({
  id: r.id, media_type: r.media_type || type, title: r.title || r.name, original: r.original_title || r.original_name,
  poster_path: r.poster_path, backdrop_path: r.backdrop_path, overview: r.overview, vote_average: r.vote_average,
  vote_count: r.vote_count, date: r.release_date || r.first_air_date, genre_ids: r.genre_ids, popularity: r.popularity,
  ...(r.character ? { role: r.character } : r.job ? { role: JOBS[r.job] || r.job } : {})
});

let limitedUntil = 0, nextSlot = 0;
const GAP = 190; // ~52 consultas a cada 10 s, abaixo do limite de 60
async function slot() { const now = Date.now(), at = Math.max(now, nextSlot); nextSlot = at + GAP; if (at > now) await new Promise(r => setTimeout(r, at - now)); }
async function inTurbo(it) {
  const key = `${it.media_type}:${it.id}`, c = cache.get(key);
  if (c && Date.now() - c.at < (c.ok ? 7 : 1) * DAY) return c.ok;
  if (Date.now() < limitedUntil) return null;
  await slot();
  const r = await fetch(`${TURBOTV_URL}?action=vod_search&tmdb=${it.id}`, { headers: { 'X-Bypass-Key': process.env.TURBOTV_KEY, accept: 'application/json' } });
  if (r.status === 429) { limitedUntil = Date.now() + (+(r.headers.get('retry-after') || 60)) * 1000; return null; }
  if (!r.ok) return r.status === 400 ? false : null;
  const vod = findVod(await r.json().catch(() => null));
  const ok = !!vod && sameTitle(vod, it);
  cache.set(key, { ok, at: Date.now() });
  return ok;
}

// Confere cada título no TurboTV: true, false ou null (não deu para saber agora).
// No máximo 6 consultas simultâneas; o ritmo fica abaixo do limite deles (60 a cada 10 s).
export async function turboFlags(list) {
  const flags = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < list.length) { const j = i++; flags[j] = await inTurbo(list[j]).catch(() => null); }
  }));
  return flags;
}
// Filtra a lista pelo catálogo do TurboTV.
export async function onlyTurbo(list) {
  const flags = await turboFlags(list);
  return { items: list.filter((_, i) => flags[i] === true), unknown: flags.filter(f => f === null).length };
}

export function dedupe(list) {
  const seen = new Set();
  return list.filter(r => {
    if (r.media_type !== 'movie' && r.media_type !== 'tv') return false;
    const k = r.media_type + ':' + r.id; if (seen.has(k)) return false; seen.add(k); return true;
  });
}

export const cacheFor = (res, hours) => res.setHeader('Cache-Control', `public, s-maxage=${hours * 3600}, stale-while-revalidate=86400`);

// Nome da saga sem o sufixo "Coleção"/"Collection" que o TMDB acrescenta.
export const sagaName = n => String(n || '').replace(/^(Cole[cç][aã]o|Collection)\s*[-:–]?\s*/i, '').replace(/\s*[-:–]?\s*[(\[]?(Cole[cç][aã]o|Collection|Saga)[)\]]?\s*$/i, '').trim() || n;
