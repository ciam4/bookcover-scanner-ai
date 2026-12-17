/** Chaîne complète : capture → recadrage → OCR → structuration (heuristique ou IA) → complément ISBN. */
import type { AppSettings } from '../db';
import type { Capture, Extraction, Quad } from '../types';
import { canvasToBlob, detectCover, enhanceColor, loadImage, makeThumb, prepareForOcr, rotate, warp, DEFAULT_QUAD } from './image';
import { recognize } from './ocr';
import { parseCover } from './parse';
import { lookupIsbn, mergeEmpty } from './lookup';

let seq = 0;

export async function createCapture(file: Blob, name: string, autoCrop: boolean, presetQuad?: Quad): Promise<Capture> {
  const img = await loadImage(file);
  let quad = presetQuad ?? DEFAULT_QUAD;
  let autoDetected = !!presetQuad;
  if (!presetQuad && autoCrop) {
    const d = detectCover(img);
    if (d.score > 0) { quad = d.quad; autoDetected = true; }
  }
  return {
    id: `${Date.now()}-${seq++}`, file, url: URL.createObjectURL(file),
    width: img.naturalWidth, height: img.naturalHeight,
    quad, autoDetected, rotation: 0, enhance: true, name,
  };
}

/** Produit l'image redressée finale (canvas) d'une capture. */
export async function renderCapture(c: Capture): Promise<HTMLCanvasElement> {
  const img = await loadImage(c.file);
  let out = warp(img, c.quad, 1600);
  out = rotate(out, c.rotation);
  if (c.enhance) out = enhanceColor(out);
  return out;
}

export interface Analysis {
  extraction: Extraction;
  cover: Blob;
  thumb: Blob;
  coverUrl: string;
}

export async function analyzeCapture(
  c: Capture,
  settings: AppSettings,
  onStep: (label: string, progress?: number) => void,
): Promise<Analysis> {
  onStep('Redressement de la couverture…', 0.05);
  const canvas = await renderCapture(c);
  const cover = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  const thumb = await makeThumb(canvas);

  onStep('Reconnaissance du texte (OCR)…', 0.1);
  const ocr = await recognize(prepareForOcr(canvas), settings.ocrLangs, (p, status) => {
    if (status.startsWith('recognizing')) onStep('Reconnaissance du texte (OCR)…', 0.1 + p * 0.6);
    else if (status.includes('load') || status.includes('initializ')) onStep('Chargement du moteur OCR…', 0.1);
  });

  let extraction = parseCover(ocr, { smartCase: settings.smartCase });

  if (settings.aiEnabled && settings.apiKey) {
    onStep("Structuration par l'IA…", 0.75);
    try {
      const { extractWithClaude } = await import('./ai');
      const ai = await extractWithClaude(canvas, ocr.text, settings.apiKey);
      // On garde l'ISBN de l'OCR s'il est valide et que l'IA n'en a pas trouvé
      if (!ai.fields.isbn && extraction.fields.isbn) ai.fields.isbn = extraction.fields.isbn;
      extraction = ai;
    } catch (e) {
      extraction.notes.push(`IA indisponible (${(e as Error).message}) : résultat OCR seul.`);
    }
  }

  if (settings.isbnLookup && extraction.fields.isbn && navigator.onLine) {
    onStep('Recherche des informations par ISBN…', 0.9);
    const found = await lookupIsbn(extraction.fields.isbn);
    if (found) {
      const { fields, filled } = mergeEmpty(extraction.fields, found);
      extraction.fields = fields;
      if (filled.length) extraction.notes.push(`Complété via ${found.source} : ${filled.join(', ')}.`);
    }
  }
  onStep('Terminé', 1);
  return { extraction, cover, thumb, coverUrl: URL.createObjectURL(cover) };
}
