// Sagas e sequências: todos os filmes de uma franquia em ordem de lançamento, marcando o que existe no TurboTV.
//   ?id=COLECAO   saga completa         ?movie=ID   saga do filme (se fizer parte de uma)
//   ?q=texto      procura sagas pelo nome (sem conferir o TurboTV)
import { ready, tmdb, slim, turboFlags, cacheFor, sagaName } from '../lib/core.js';

export default async function handler(req, res) {
  if (!ready(res)) return;
  try {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q) {
      const s = await tmdb('/search/collection', { query: q });
      cacheFor(res, 24);
      return res.status(200).json({
        sagas: (s.results || []).filter(c => c.poster_path || c.backdrop_path).slice(0, 8)
          .map(c => ({ id: c.id, name: sagaName(c.name), poster_path: c.poster_path, backdrop_path: c.backdrop_path }))
      });
    }
    let id = +req.query.id;
    if (!id && +req.query.movie) id = (await tmdb(`/movie/${+req.query.movie}`)).belongs_to_collection?.id;
    if (!id) { cacheFor(res, 24); return res.status(404).json({ none: true }); }
    const c = await tmdb(`/collection/${id}`);
    const today = new Date().toISOString().slice(0, 10);
    const parts = (c.parts || []).map(p => ({ ...slim(p, 'movie'), soon: !p.release_date || p.release_date > today }))
      .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    const released = parts.filter(p => !p.soon);
    const flags = await turboFlags(released);
    released.forEach((p, i) => { p.turbo = flags[i]; });
    cacheFor(res, flags.includes(null) ? 0.1 : 12);
    res.status(200).json({
      saga: { id: c.id, name: sagaName(c.name), overview: c.overview || '', poster_path: c.poster_path, backdrop_path: c.backdrop_path },
      parts, avail: released.filter(p => p.turbo).length
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível carregar a saga agora.' });
  }
}
