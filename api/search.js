// Busca ao vivo: títulos (só o que o TurboTV tem) + pessoas (atores, atrizes, diretores).
import { ready, tmdb, slim, onlyTurbo, dedupe, cacheFor, sagaName } from '../lib/core.js';

export default async function handler(req, res) {
  if (!ready(res)) return;
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return res.status(400).json({ error: 'Digite ao menos 2 letras.' });
  try {
    const [pages, colls] = await Promise.all([
      Promise.all([1, 2].map(page => tmdb('/search/multi', { query: q, page, include_adult: 'false' }))),
      tmdb('/search/collection', { query: q }).catch(() => ({ results: [] }))
    ]);
    const sagas = (colls.results || []).filter(c => c.backdrop_path || c.poster_path).slice(0, 6)
      .map(c => ({ id: c.id, name: sagaName(c.name), poster_path: c.poster_path, backdrop_path: c.backdrop_path }));
    const all = pages.flatMap(p => p.results);
    const people = all.filter(r => r.media_type === 'person' && r.profile_path && (r.popularity || 0) > 0.5)
      .filter((p, i, a) => a.findIndex(x => x.id === p.id) === i)
      .sort((a, b) => b.popularity - a.popularity).slice(0, 6)
      .map(p => ({ id: p.id, name: p.name, photo: p.profile_path, dept: p.known_for_department }));
    const cands = dedupe(all.filter(r => r.poster_path)).slice(0, 30).map(r => slim(r));
    const { items, unknown } = await onlyTurbo(cands);
    cacheFor(res, 6);
    res.status(200).json({ q, items, people, sagas, checked: cands.length, unknown });
  } catch {
    res.status(502).json({ error: 'Não foi possível buscar agora.' });
  }
}
