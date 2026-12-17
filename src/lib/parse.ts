/**
 * Structuration « intelligente » hors-ligne du texte OCR d'une couverture :
 * repère titre, sous-titre, auteur, éditeur, collection, année et ISBN
 * à partir de la taille des caractères, de la position et de mots-clés (FR / AR / EN).
 */
import type { BookFields, Extraction, FieldKey } from '../types';
import type { OcrLine, OcrResult } from './ocr';
import { findIsbn, westernDigits } from './isbn';
import { cleanSpaces, guessLanguage, hasArabic, norm, smartCase } from './text';

export const PUBLISHERS = [
  // Français
  'Gallimard', 'Flammarion', 'Hachette', 'Le Seuil', 'Seuil', 'Albin Michel', 'Grasset', 'Fayard', 'Plon', 'Stock',
  'Actes Sud', 'Robert Laffont', 'Laffont', 'Julliard', 'Denoël', 'Mercure de France', 'Minuit', 'Éditions de Minuit',
  'Calmann-Lévy', 'Calmann Lévy', 'Belfond', 'JC Lattès', 'Lattès', 'P.O.L', 'POL', 'Rivages', 'Payot', 'La Découverte',
  'Odile Jacob', 'Armand Colin', 'Dunod', 'Larousse', 'Nathan', 'Bordas', 'Hatier', 'Belin', 'PUF',
  'Presses Universitaires de France', 'Points', 'Pocket', 'Folio', 'J\'ai lu', 'Le Livre de Poche', 'Livre de Poche',
  'Casterman', 'Dargaud', 'Dupuis', 'Glénat', 'Delcourt', 'Bayard', 'Milan', 'L\'École des loisirs', 'Eyrolles',
  'Michel Lafon', 'XO Éditions', 'L\'Harmattan', 'Harmattan', 'Karthala', 'Le Fennec', 'Éditions du Fennec', 'La Croisée des Chemins',
  'Casbah', 'Barzakh', 'Sindbad', 'Phébus', 'Zulma', 'Liana Levi', 'Viviane Hamy', 'Sabine Wespieser', 'L\'Iconoclaste',
  'Bragelonne', 'Pygmalion', 'Mnémos', 'Hugo Roman', 'Marabout', 'First', 'Vuibert', 'Ellipses', 'Dalloz', 'LGDJ',
  // Anglais
  'Penguin', 'Penguin Books', 'Penguin Random House', 'Random House', 'Vintage', 'HarperCollins', 'Harper', 'Simon & Schuster',
  'Macmillan', 'Picador', 'Bloomsbury', 'Faber & Faber', 'Faber and Faber', 'Hodder', 'Hodder & Stoughton', 'Little, Brown',
  'Knopf', 'Doubleday', 'Bantam', 'Scribner', 'Oxford University Press', 'Cambridge University Press', 'Wiley', 'Pearson',
  'Springer', 'Routledge', 'O\'Reilly', 'Tor', 'Orbit', 'Gollancz', 'Puffin', 'Scholastic', 'Wordsworth', 'Everyman',
  'Pan Books', 'Corgi', 'Arrow', 'Headline', 'Canongate', 'Granta', 'Verso', 'MIT Press', 'Norton', 'W. W. Norton',
  // Arabe
  'دار الشروق', 'دار الساقي', 'دار الآداب', 'دار التنوير', 'دار المعارف', 'دار الفكر', 'دار العلم للملايين',
  'المركز الثقافي العربي', 'المركز الثقافي للكتاب', 'دار توبقال', 'منشورات الجمل', 'دار الكتب العلمية', 'دار صادر',
  'دار النهضة العربية', 'الدار العربية للعلوم ناشرون', 'منشورات الاختلاف', 'دار الفارابي', 'مكتبة لبنان',
  'دار الحوار', 'دار المدى', 'دار أثر', 'دار كلمات', 'منشورات ضفاف', 'دار نوفل', 'هاشيت أنطوان', 'دار الأمان',
];

const COLLECTIONS = [
  'Folio', 'Folio Classique', 'Folio Essais', 'Folio Policier', 'Points', 'Points Seuil', 'Que sais-je', 'Pocket',
  'Le Livre de Poche', 'J\'ai lu', 'GF', 'GF Flammarion', 'Babel', '10/18', 'La Pléiade', 'Bibliothèque de la Pléiade',
  'Blanche', 'Série noire', 'Penguin Classics', 'Oxford World\'s Classics', 'Vintage Classics', 'Livre de Poche',
  'Classiques Larousse', 'Petits Classiques Larousse', 'Bouquins', 'Idées', 'Tel', 'Quarto', 'Biblio', 'Librio',
];

const PUBLISHER_KW = /\b(é?ditions?|editeur|éditeur|publish(ers|ing)?|press|presses|verlag|books|libraire|librairie|edizioni|ediciones)\b|دار |منشورات|مكتبة|الناشر|للنشر|ناشرون/i;
const COLLECTION_KW = /^(collection|coll\.|série|series|سلسلة)\s*:?\s*/i;
const AUTHOR_KW = /^(par|de|by|written by|auteur\s*:?|author\s*:?|textes? de|roman de|تأليف|بقلم|للكاتب|للكاتبة|المؤلف\s*:?|ترجمة)\s+/i;
const NOISE = /^(roman|novel|récit|nouvelles|essai|poèmes?|poésie|rentrée littéraire|prix goncourt|best[- ]?seller|nouvelle édition|édition revue|tome \d+|vol\.? ?\d+|رواية|قصص|شعر)$/i;

// Mots courants qui n'apparaissent pas dans un nom de personne
const STOP = /^(the|and|of|a|an|in|on|to|with|for|from|et|les|des|un|une|sur|pour|dans|au|aux|ou|est|mon|ma|mes|son|sa|ses|nos|vos|leur|petit|petite|grand|grande|nouvelle|histoire|guide|manuel|introduction)$/i;

interface Cand extends OcrLine { used?: boolean; idx: number }

function isGarbage(l: OcrLine, arabicCover: boolean) {
  const t = l.text;
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (letters < 2) return true;
  if (letters / t.replace(/\s/g, '').length < 0.55) return true;
  // Tesseract sous-estime souvent la confiance des lignes arabes
  if (l.confidence < (hasArabic(t) ? 5 : 30)) return true;
  // Sur une couverture arabe, une courte ligne latine est presque toujours du bruit
  if (arabicCover && !hasArabic(t) && letters < 5 && !/ISBN/i.test(t)) return true;
  return false;
}

function stripEdges(s: string) {
  return cleanSpaces(s.replace(/^[\s\-–—_|•·.,:;'"«»“”()[\]]+|[\s\-–—_|•·,:;'"«»“”([\]]+$/g, ''));
}

function looksLikeName(t: string) {
  if (hasArabic(t)) {
    const w = t.split(/\s+/).filter(Boolean);
    return w.length >= 2 && w.length <= 4 && !PUBLISHER_KW.test(t);
  }
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  if (words.some((w) => STOP.test(w))) return false;
  if (/\d/.test(t)) return false;
  const particles = /^(de|du|des|van|von|da|di|le|la|ben|ibn|el|al|d'|y)$/i;
  return words.every((w) => particles.test(w) || /^[\p{Lu}][\p{L}'.\-]*$/u.test(w) || /^\p{Lu}\.$/u.test(w));
}

function matchKnown(list: string[], text: string): string | null {
  const t = ' ' + norm(text) + ' ';
  let best: string | null = null;
  for (const p of list) {
    const k = norm(p);
    if (k.length >= 2 && t.includes(' ' + k + ' ') && (!best || k.length > norm(best).length)) best = p;
  }
  return best;
}

export function parseCover(ocr: OcrResult, opts: { smartCase: boolean }): Extraction {
  const fields: BookFields = { title: '', subtitle: '', author: '', publisher: '', collection: '', year: '', isbn: '' };
  const conf: Partial<Record<FieldKey, number>> = {};
  const notes: string[] = [];
  const fullText = ocr.lines.map((l) => l.text).join('\n') || ocr.text;

  // ISBN
  const isbn = findIsbn(fullText) ?? findIsbn(ocr.text);
  if (isbn) { fields.isbn = isbn; conf.isbn = 95; }

  const arabicCover = guessLanguage(fullText) === 'ar';
  const lines: Cand[] = ocr.lines
    .map((l, idx) => ({ ...l, text: stripEdges(l.text), idx }))
    .filter((l) => l.text && !isGarbage(l, arabicCover));

  // Retire les lignes ISBN / codes-barres / prix
  for (const l of lines) {
    if (/ISBN|EAN|\b97[89][\d\s-]{8,}|€|\$|prix|price|السعر|ردمك/i.test(westernDigits(l.text))) l.used = true;
  }

  // Année
  const thisYear = new Date().getFullYear();
  const yearRe = /(?:©|copyright|dépôt légal|\b)\s*((?:1[5-9]|20)\d\d)\b/i;
  for (const l of ocr.lines) {
    const t = westernDigits(l.text);
    if (/ISBN|EAN|ردمك|97[89][\d\s-]{8,}/i.test(t)) continue;
    const m = t.match(yearRe);
    if (m && +m[1] <= thisYear) {
      fields.year = m[1]; conf.year = /©|copyright|dépôt/i.test(t) ? 85 : 60;
      const same = lines.find((c) => c.idx === ocr.lines.indexOf(l));
      if (same && same.text.replace(/[^\p{L}]/gu, '').length < 4) same.used = true;
      break;
    }
  }

  // Collection (mot-clé ou liste connue)
  for (const l of lines) {
    if (l.used) continue;
    if (COLLECTION_KW.test(l.text)) {
      fields.collection = stripEdges(l.text.replace(COLLECTION_KW, '')); conf.collection = 80; l.used = true; break;
    }
  }
  if (!fields.collection) {
    for (const l of lines) {
      if (l.used) continue;
      const c = matchKnown(COLLECTIONS, l.text);
      if (c && norm(l.text).length <= norm(c).length + 6) { fields.collection = c; conf.collection = 70; l.used = true; break; }
    }
  }

  // Éditeur : liste connue, sinon mot-clé (souvent en bas de couverture)
  const byBottom = [...lines].sort((a, b) => b.y1 - a.y1);
  for (const l of byBottom) {
    if (l.used) continue;
    const p = matchKnown(PUBLISHERS, l.text);
    if (p) {
      fields.publisher = norm(l.text).length <= norm(p).length + 12 ? stripEdges(l.text) : p;
      conf.publisher = 85; l.used = true; break;
    }
  }
  if (!fields.publisher) {
    for (const l of byBottom) {
      if (l.used) continue;
      if (PUBLISHER_KW.test(l.text) && l.text.split(/\s+/).length <= 6) {
        fields.publisher = stripEdges(l.text); conf.publisher = 65; l.used = true; break;
      }
    }
  }

  // Auteur par mot-clé
  for (const l of lines) {
    if (l.used) continue;
    if (AUTHOR_KW.test(l.text) && !/^de\s+(la|l'|le|les)\b/i.test(l.text)) {
      const name = stripEdges(l.text.replace(AUTHOR_KW, ''));
      if (name && name.split(/\s+/).length <= 6) { fields.author = name; conf.author = 85; l.used = true; break; }
    }
  }

  for (const l of lines) if (!l.used && NOISE.test(l.text)) l.used = true;

  // Titre : lignes de plus grande taille, regroupées si voisines et de taille proche
  const remaining = lines.filter((l) => !l.used);
  if (remaining.length) {
    const score = (l: Cand) => l.height * Math.min(1, l.confidence / 70) * (l.text.length < 3 ? 0.5 : 1);
    const byScore = [...remaining].sort((a, b) => score(b) - score(a));
    // Si la plus grande ligne ressemble à un nom (auteur en gros), on la garde pour l'auteur
    let titleSeed = byScore[0];
    if (!fields.author && looksLikeName(titleSeed.text) && byScore[1] && byScore[1].height > titleSeed.height * 0.6 && !looksLikeName(byScore[1].text)) {
      fields.author = titleSeed.text; conf.author = 60; titleSeed.used = true;
      titleSeed = byScore[1];
    }
    const group: Cand[] = [titleSeed];
    titleSeed.used = true;
    const sorted = remaining.slice().sort((a, b) => a.y0 - b.y0);
    let changed = true;
    while (changed) {
      changed = false;
      for (const l of sorted) {
        if (l.used) continue;
        const top = Math.min(...group.map((g) => g.y0)), bottom = Math.max(...group.map((g) => g.y1));
        const gap = Math.min(Math.abs(l.y0 - bottom), Math.abs(top - l.y1));
        const ratio = l.height / titleSeed.height;
        if (ratio > 0.72 && ratio < 1.4 && gap < titleSeed.height * 1.3 && !looksLikeName(l.text)) {
          group.push(l); l.used = true; changed = true;
        }
      }
    }
    group.sort((a, b) => a.y0 - b.y0 || (hasArabic(a.text) ? b.x0 - a.x0 : a.x0 - b.x0));
    fields.title = cleanSpaces(group.map((g) => g.text).join(' '));
    conf.title = Math.round(Math.min(95, group.reduce((s, g) => s + g.confidence, 0) / group.length));

    // Sous-titre : ligne juste sous le titre, police plus petite
    const titleBottom = Math.max(...group.map((g) => g.y1));
    const sub = sorted.find((l) => !l.used && l.y0 >= titleBottom - 2 && l.y0 - titleBottom < titleSeed.height * 2.2 &&
      l.height < titleSeed.height * 0.8 && !looksLikeName(l.text) && l.text.length > 3);
    if (sub) { fields.subtitle = sub.text; conf.subtitle = Math.round(Math.min(80, sub.confidence)); sub.used = true; }

    // Auteur sans mot-clé : ligne ressemblant à un nom, de préférence grande et en haut
    if (!fields.author) {
      const names = sorted.filter((l) => !l.used && looksLikeName(l.text));
      names.sort((a, b) => b.height - a.height || a.y0 - b.y0);
      if (names[0]) { fields.author = names[0].text; conf.author = Math.round(Math.min(75, names[0].confidence)); names[0].used = true; }
    }
  }

  if (opts.smartCase) {
    fields.title = smartCase(fields.title);
    fields.subtitle = smartCase(fields.subtitle);
    fields.author = smartCase(fields.author, true);
    fields.publisher = smartCase(fields.publisher);
    fields.collection = smartCase(fields.collection);
  }

  if (!fields.title) notes.push('Titre non détecté : vérifiez le recadrage ou saisissez-le.');
  if (!fields.author) notes.push('Auteur non détecté.');
  const vals = Object.values(conf).filter((v): v is number => typeof v === 'number');
  const globalConfidence = Math.round(
    (ocr.confidence * 0.5) + (vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) * 0.5 : 0) * (fields.title ? 1 : 0.5),
  );

  return {
    fields, confidence: conf, language: guessLanguage(fullText), rawText: fullText,
    source: 'ocr', globalConfidence, notes,
  };
}
