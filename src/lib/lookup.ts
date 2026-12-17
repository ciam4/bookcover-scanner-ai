/** Complément des métadonnées à partir de l'ISBN (Open Library, puis Google Books). */
import type { BookFields } from '../types';
import { canonicalIsbn } from './isbn';

export type Lookup = Partial<BookFields> & { source: string };

async function fetchJson(url: string, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function lookupIsbn(isbn: string): Promise<Lookup | null> {
  const code = canonicalIsbn(isbn);
  if (!code) return null;
  try {
    const j = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${code}&format=json&jscmd=data`);
    const b = j[`ISBN:${code}`];
    if (b?.title) {
      return {
        source: 'Open Library',
        title: b.title ?? '',
        subtitle: b.subtitle ?? '',
        author: (b.authors ?? []).map((a: { name: string }) => a.name).join(' ; '),
        publisher: (b.publishers ?? []).map((p: { name: string }) => p.name).join(' ; '),
        year: (String(b.publish_date ?? '').match(/\d{4}/) || [''])[0],
      };
    }
  } catch { /* on tente Google Books */ }
  try {
    const j = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${code}`);
    const v = j.items?.[0]?.volumeInfo;
    if (v?.title) {
      return {
        source: 'Google Books',
        title: v.title ?? '',
        subtitle: v.subtitle ?? '',
        author: (v.authors ?? []).join(' ; '),
        publisher: v.publisher ?? '',
        year: (String(v.publishedDate ?? '').match(/\d{4}/) || [''])[0],
      };
    }
  } catch { /* hors-ligne ou introuvable */ }
  return null;
}

/** Remplit uniquement les champs vides avec les données trouvées. */
export function mergeEmpty(fields: BookFields, found: Lookup): { fields: BookFields; filled: string[] } {
  const out = { ...fields };
  const filled: string[] = [];
  for (const k of ['title', 'subtitle', 'author', 'publisher', 'year'] as const) {
    const v = found[k];
    if (v && !out[k].trim()) { out[k] = v; filled.push(k); }
  }
  return { fields: out, filled };
}
