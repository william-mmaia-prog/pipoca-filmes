// Detalhes de um título: elenco (clicável), direção, duração, trailer e onde mais está disponível.
import { ready, tmdb, cacheFor, sagaName } from '../lib/core.js';

export default async function handler(req, res) {
  if (!ready(res)) return;
  const type = req.query.type === 'tv' ? 'tv' : 'movie', id = +req.query.id;
  if (!id) return res.status(400).json({ error: 'id inválido' });
  try {
    const d = await tmdb(`/${type}/${id}`, { append_to_response: 'credits,videos', include_video_language: 'pt-BR,pt,en,null' });
    const { trailer, trailerLang } = pickTrailer(d.videos?.results || []);
    const crew = d.credits?.crew || [];
    const directors = type === 'movie' ? crew.filter(c => c.job === 'Director') : (d.created_by || []);
    cacheFor(res, 24);
    res.status(200).json({
      runtime: d.runtime || null, seasons: d.number_of_seasons || null, tagline: d.tagline || '',
      genres: (d.genres || []).map(g => g.name), certification: null,
      trailer: trailer?.key || null, trailerLang,
      cast: (d.credits?.cast || []).slice(0, 12).map(c => ({ id: c.id, name: c.name, character: c.character, photo: c.profile_path })),
      directors: directors.slice(0, 3).map(c => ({ id: c.id, name: c.name, photo: c.profile_path })),
      overview: d.overview || '',
      collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: sagaName(d.belongs_to_collection.name) } : null
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível carregar agora.' });
  }
}

// Ordem do trailer: dublado em português, legendado em português, inglês (e, sem nenhum desses, o que houver).
const DUB = /dublad|dub\b|versão brasileira/i, LEG = /legendad|leg\b|subtitled|sub\b/i;
function pickTrailer(all) {
  const vids = all.filter(v => v.site === 'YouTube');
  const score = v => (v.type === 'Trailer' ? 30 : v.type === 'Teaser' ? 20 : 0) + (v.official ? 3 : 0) + (v.iso_3166_1 === 'BR' ? 5 : 0);
  const best = list => list.sort((a, b) => score(b) - score(a) || String(b.published_at).localeCompare(String(a.published_at)))[0];
  const pt = vids.filter(v => v.iso_639_1 === 'pt' && (v.type === 'Trailer' || v.type === 'Teaser'));
  const dub = best(pt.filter(v => DUB.test(v.name))) || best(pt.filter(v => !LEG.test(v.name)));
  if (dub) return { trailer: dub, trailerLang: 'dub' };
  const leg = best(pt);
  if (leg) return { trailer: leg, trailerLang: 'leg' };
  const en = vids.filter(v => v.iso_639_1 === 'en');
  const eng = best(en.filter(v => v.type === 'Trailer')) || best(en.filter(v => v.type === 'Teaser'));
  if (eng) return { trailer: eng, trailerLang: 'en' };
  const other = best(vids.filter(v => v.type === 'Trailer')) || best(vids.filter(v => v.type === 'Teaser'));
  return other ? { trailer: other, trailerLang: 'orig' } : { trailer: null, trailerLang: null };
}
