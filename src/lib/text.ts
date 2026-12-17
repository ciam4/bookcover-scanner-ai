import type { BookLang } from '../types';

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;

export function hasArabic(s: string) { return /[\u0600-\u06FF]/.test(s); }

/** Vrai si le texte est majoritairement en écriture arabe (RTL). */
export function isRTL(s: string) {
  const a = (s.match(ARABIC) || []).length;
  const l = (s.match(LATIN) || []).length;
  return a > 0 && a >= l;
}

/** Normalise pour la recherche / comparaison : minuscules, sans accents, sans ponctuation. */
export function norm(s: string) {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Arabe : retire les diacritiques (harakat) et unifie alef/ya/ta marbuta
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function guessLanguage(text: string): BookLang {
  const a = (text.match(ARABIC) || []).length;
  const l = (text.match(LATIN) || []).length;
  if (a > l && a > 3) return 'ar';
  if (l < 3) return a > 0 ? 'ar' : 'other';
  const t = ' ' + norm(text) + ' ';
  const fr = (t.match(/ (le|la|les|des|du|de|et|un|une|editions|roman|par|aux|sur|dans) /g) || []).length + (/[éèêàçùœ]/i.test(text) ? 2 : 0);
  const en = (t.match(/ (the|of|and|a|an|by|to|in|with|press|novel|books) /g) || []).length;
  if (fr === 0 && en === 0) return 'other';
  return fr >= en ? 'fr' : 'en';
}

const SMALL_FR = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'à', 'au', 'aux', 'un', 'une', 'sur', 'pour', 'par', 'dans', 'd', 'l']);
const SMALL_EN = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on', 'to', 'for', 'by', 'at', 'with']);

/** Convertit un texte latin entièrement en MAJUSCULES en casse de titre lisible. */
export function smartCase(s: string, isName = false): string {
  if (!s || hasArabic(s)) return s;
  const letters = s.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (letters.length < 3 || letters !== letters.toUpperCase()) return s;
  const lower = s.toLocaleLowerCase('fr');
  let first = true;
  return lower.replace(/[\p{L}']+/gu, (w) => {
    const isFirst = first;
    first = false;
    if (/^[ivxlcdm]+$/i.test(w) && w.length <= 4 && w !== 'mi' && w !== 'di') return w.toUpperCase();
    if (!isName && !isFirst && (SMALL_FR.has(w) || SMALL_EN.has(w))) return w;
    if (isName && !isFirst && ['de', 'du', 'des', 'van', 'von', 'da', 'di', 'le', 'la', 'ben', 'ibn', 'el', 'al'].includes(w)) return w;
    // Gère l'élision : l'étranger -> L'Étranger (premier mot) / d'Artagnan
    const m = w.match(/^([dlj]')(.*)$/);
    if (m) return (isFirst ? m[1][0].toUpperCase() + "'" : m[1]) + cap(m[2]);
    return cap(w);
  }).replace(/-(\p{Ll})/gu, (_, c: string) => '-' + c.toUpperCase());
}

function cap(w: string) { return w ? w[0].toLocaleUpperCase('fr') + w.slice(1) : w; }

export function cleanSpaces(s: string) {
  return (s || '').replace(/[\s\u00A0]+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').trim();
}

export function similarity(a: string, b: string): number {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const d = levenshtein(a, b);
  return 1 - d / Math.max(a.length, b.length);
}

function levenshtein(a: string, b: string): number {
  if (a.length > b.length) [a, b] = [b, a];
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    const cur = [j];
    for (let i = 1; i <= a.length; i++) {
      cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[a.length];
}

export function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
