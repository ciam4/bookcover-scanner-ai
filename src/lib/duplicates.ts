import type { Book, BookFields } from '../types';
import { canonicalIsbn } from './isbn';
import { norm, similarity } from './text';

/** Doublon si même ISBN, ou titre très proche + auteur proche (ou absent). */
export function isDuplicate(a: Pick<BookFields, 'title' | 'author' | 'isbn'>, b: Pick<BookFields, 'title' | 'author' | 'isbn'>) {
  const ia = canonicalIsbn(a.isbn), ib = canonicalIsbn(b.isbn);
  if (ia && ib) return ia === ib;
  if (!norm(a.title) || !norm(b.title)) return false;
  const t = similarity(a.title, b.title);
  if (t < 0.88) return false;
  if (!norm(a.author) || !norm(b.author)) return t > 0.95;
  return similarity(a.author, b.author) > 0.75;
}

export function findDuplicates(target: Pick<BookFields, 'title' | 'author' | 'isbn'>, books: Book[], excludeId?: number) {
  return books.filter((b) => b.id !== excludeId && isDuplicate(target, b));
}

/** Ensemble des ids de livres ayant au moins un doublon. */
export function duplicateIds(books: Book[]): Set<number> {
  const ids = new Set<number>();
  const byIsbn = new Map<string, Book[]>();
  for (const b of books) {
    const k = canonicalIsbn(b.isbn);
    if (k) byIsbn.set(k, [...(byIsbn.get(k) ?? []), b]);
  }
  for (const g of byIsbn.values()) if (g.length > 1) g.forEach((b) => ids.add(b.id!));
  // Comparaison titre/auteur, regroupée par premier mot pour rester rapide sur des centaines de livres
  const buckets = new Map<string, Book[]>();
  for (const b of books) {
    const k = norm(b.title).slice(0, 3);
    if (k) buckets.set(k, [...(buckets.get(k) ?? []), b]);
  }
  for (const g of buckets.values()) {
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      if (isDuplicate(g[i], g[j])) { ids.add(g[i].id!); ids.add(g[j].id!); }
    }
  }
  return ids;
}
