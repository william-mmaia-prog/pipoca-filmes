// Detalhes de um título: elenco (clicável), direção, duração, trailer e onde mais está disponível.
import { ready, tmdb, cacheFor, sagaName } from '../lib/core.js';

export default async function handler(req, res) {
  if (!ready(res)) return;
  const type = req.query.type === 'tv' ? 'tv' : 'movie', id = +req.query.id;
  if (!id) return res.status(400).json({ error: 'id inválido' });
  try {
    const d = await tmdb(`/${type}/${id}`, { append_to_response: 'credits,videos', include_video_language: 'pt,en' });
    const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube');
    const trailer = vids.find(v => v.type === 'Trailer' && v.iso_639_1 === 'pt') || vids.find(v => v.type === 'Trailer') || vids[0];
    const crew = d.credits?.crew || [];
    const directors = type === 'movie' ? crew.filter(c => c.job === 'Director') : (d.created_by || []);
    cacheFor(res, 24);
    res.status(200).json({
      runtime: d.runtime || null, seasons: d.number_of_seasons || null, tagline: d.tagline || '',
      genres: (d.genres || []).map(g => g.name), certification: null,
      trailer: trailer?.key || null,
      cast: (d.credits?.cast || []).slice(0, 12).map(c => ({ id: c.id, name: c.name, character: c.character, photo: c.profile_path })),
      directors: directors.slice(0, 3).map(c => ({ id: c.id, name: c.name, photo: c.profile_path })),
      overview: d.overview || '',
      collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: sagaName(d.belongs_to_collection.name) } : null
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível carregar agora.' });
  }
}
