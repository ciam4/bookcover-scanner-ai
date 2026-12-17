export type BookStatus = 'draft' | 'validated';
export type BookLang = 'fr' | 'ar' | 'en' | 'other';

export interface BookFields {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  collection: string;
  year: string;
  isbn: string;
}

export interface Book extends BookFields {
  id?: number;
  number: number;
  language: BookLang;
  notes: string;
  status: BookStatus;
  source: 'ocr' | 'ai' | 'manual';
  confidence: number; // 0-100, confiance globale de l'extraction
  rawText: string;
  cover?: Blob; // couverture recadrée (JPEG)
  thumb?: Blob; // miniature (JPEG)
  scannedAt: number;
  updatedAt: number;
}

export type FieldKey = keyof BookFields;

export const FIELD_LABELS: Record<FieldKey, string> = {
  title: 'Titre',
  subtitle: 'Sous-titre',
  author: 'Auteur',
  publisher: 'Éditeur',
  collection: 'Collection',
  year: "Année d'édition",
  isbn: 'ISBN',
};

export const EMPTY_FIELDS: BookFields = {
  title: '', subtitle: '', author: '', publisher: '', collection: '', year: '', isbn: '',
};

/** Un point normalisé (0..1) dans l'image source. */
export interface Pt { x: number; y: number }
/** Quadrilatère : haut-gauche, haut-droit, bas-droit, bas-gauche. */
export type Quad = [Pt, Pt, Pt, Pt];

export interface Capture {
  id: string;
  file: Blob;          // image originale
  url: string;         // objectURL de l'originale
  width: number;
  height: number;
  quad: Quad;          // contour détecté ou ajusté
  autoDetected: boolean;
  rotation: 0 | 90 | 180 | 270;
  enhance: boolean;
  name: string;
}

export interface Extraction {
  fields: BookFields;
  confidence: Partial<Record<FieldKey, number>>;
  language: BookLang;
  rawText: string;
  source: 'ocr' | 'ai';
  globalConfidence: number;
  notes: string[];
}
