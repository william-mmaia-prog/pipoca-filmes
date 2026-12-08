// Filmografia de um ator, atriz ou diretor: tudo o que a pessoa fez e que existe no TurboTV.
import { ready, tmdb, slim, onlyTurbo, dedupe, cacheFor } from '../lib/core.js';

export default async function handler(req, res) {
  if (!ready(res)) return;
  try {
    let id = +req.query.id;
    if (!id && req.query.q) {
      const s = await tmdb('/search/person', { query: String(req.query.q).slice(0, 80) });
      id = s.results?.[0]?.id;
    }
    if (!id) return res.status(404).json({ error: 'Pessoa não encontrada.' });
    const p = await tmdb(`/person/${id}`, { append_to_response: 'combined_credits' });
    const cr = p.combined_credits || {};
    // elenco + direção/roteiro/criação; exclui talk shows e participações em programas de auditório
    const crew = (cr.crew || []).filter(c => ['Director', 'Screenplay', 'Writer', 'Creator', 'Novel'].includes(c.job));
    const talk = new Set([10767, 10763]); // talk show, notícias
    const raw = [...(cr.cast || []), ...crew]
      .filter(c => c.poster_path && !(c.genre_ids || []).some(g => talk.has(g)))
      .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    const cands = dedupe(raw).slice(0, 70).map(r => slim(r));
    const { items, unknown } = await onlyTurbo(cands);
    items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    cacheFor(res, 12);
    res.status(200).json({
      person: { id: p.id, name: p.name, photo: p.profile_path, dept: p.known_for_department, birthday: p.birthday, place: p.place_of_birth },
      items, checked: cands.length, total: dedupe(raw).length, unknown
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível carregar agora.' });
  }
}
