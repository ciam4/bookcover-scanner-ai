/** Outils ISBN : extraction, validation (somme de contrôle), conversion et formatage. */

const AR_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function westernDigits(s: string) {
  return s.replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d] ?? d);
}

export function cleanIsbn(s: string) {
  return westernDigits(s || '').toUpperCase().replace(/[^0-9X]/g, '');
}

export function isValidIsbn10(s: string) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : +s[i]) * (10 - i);
  return sum % 11 === 0;
}

export function isValidIsbn13(s: string) {
  if (!/^97[89]\d{10}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += +s[i] * (i % 2 ? 3 : 1);
  return sum % 10 === 0;
}

export function isValidIsbn(s: string) {
  const c = cleanIsbn(s);
  return c.length === 13 ? isValidIsbn13(c) : c.length === 10 ? isValidIsbn10(c) : false;
}

export function isbn10to13(s: string) {
  const core = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += +core[i] * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}

/** Forme canonique (ISBN-13 sans tirets) pour comparer deux ISBN. */
export function canonicalIsbn(s: string) {
  const c = cleanIsbn(s);
  if (c.length === 10 && isValidIsbn10(c)) return isbn10to13(c);
  return c;
}

/**
 * Forme d'affichage : chiffres seuls (ISBN-10 converti en ISBN-13). La position exacte
 * des tirets dépend des plages d'éditeurs de l'agence ISBN : on n'invente pas de découpage.
 */
export function formatIsbn(s: string) {
  const c = cleanIsbn(s);
  return c.length === 10 && isValidIsbn10(c) ? isbn10to13(c) : c || s;
}

/** Cherche un ISBN valide dans un texte OCR (tolère espaces, tirets, confusions O/0, I/1…). */
export function findIsbn(text: string): string | null {
  const t = westernDigits(text);
  const candidates: string[] = [];
  // Séquences de chiffres/séparateurs, éventuellement précédées de "ISBN"
  const re = /(?:ISBN(?:-1[03])?\s*:?\s*)?((?:[0-9OoIlSB][\s\-‐–.]{0,2}){9,16}[0-9Xx])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const raw = m[1]
      .replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
    const c = cleanIsbn(raw);
    for (const len of [13, 10]) {
      for (let i = 0; i + len <= c.length; i++) candidates.push(c.slice(i, i + len));
    }
  }
  const v13 = candidates.find(isValidIsbn13);
  if (v13) return v13;
  const v10 = candidates.find((c) => c.length === 10 && isValidIsbn10(c) && /ISBN/i.test(t));
  return v10 ?? null;
}
