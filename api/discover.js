// Explorar: filtros por tipo, ano de estreia, década, gênero, nota mínima e ordenação.
import { ready, tmdb, slim, onlyTurbo, dedupe, cacheFor } from '../lib/core.js';

const SORTS = { pop: 'popularity.desc', top: 'vote_average.desc', new: 'DATE.desc', old: 'DATE.asc' };

export default async function handler(req, res) {
  if (!ready(res)) return;
  const q = req.query, type = q.type === 'tv' ? 'tv' : 'movie';
  const dk = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const p = { include_adult: 'false', sort_by: (SORTS[q.sort] || SORTS.pop).replace('DATE', dk), 'vote_count.gte': q.sort === 'top' ? '200' : '20' };
  const year = +q.year, decade = +q.decade;
  if (year >= 1900 && year <= 2100) { p[`${dk}.gte`] = `${year}-01-01`; p[`${dk}.lte`] = `${year}-12-31`; }
  else if (decade >= 1900 && decade <= 2100) { p[`${dk}.gte`] = `${decade}-01-01`; p[`${dk}.lte`] = `${decade + 9}-12-31`; }
  if (q.sort === 'new' || q.sort === 'old') { const t = new Date(); p[`${dk}.lte`] = p[`${dk}.lte`] && p[`${dk}.lte`] < t.toISOString().slice(0, 10) ? p[`${dk}.lte`] : t.toISOString().slice(0, 10); }
  if (/^\d+$/.test(q.genre || '')) p.with_genres = q.genre;
  if (+q.rating) p['vote_average.gte'] = String(+q.rating);
  if (q.lang === 'pt') p.with_original_language = 'pt';
  const page = Math.max(1, Math.min(20, +q.page || 1));
  try {
    const pages = await Promise.all([page * 2 - 1, page * 2].map(pg => tmdb(`/discover/${type}`, { ...p, page: pg })));
    const cands = dedupe(pages.flatMap(x => x.results).filter(r => r.poster_path).map(r => slim(r, type)));
    const { items, unknown } = await onlyTurbo(cands);
    cacheFor(res, 12);
    res.status(200).json({ items, checked: cands.length, unknown, more: page * 2 < Math.min(pages[0].total_pages, 40) });
  } catch {
    res.status(502).json({ error: 'Não foi possível carregar agora.' });
  }
}
