/** Moteur OCR Tesseract.js, servi localement depuis /ocr (aucun CDN requis). */
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import { Capacitor } from '@capacitor/core';

export interface OcrLine {
  text: string;
  confidence: number;
  x0: number; y0: number; x1: number; y1: number; // en pixels
  height: number; // hauteur moyenne des mots (≈ taille de police)
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
  width: number;
  height: number;
  confidence: number;
}

let worker: Worker | null = null;
let workerLangs = '';
let progressCb: ((p: number, status: string) => void) | null = null;

const base = new URL('./ocr/', document.baseURI).href;

async function getWorker(langs: string[]) {
  const key = langs.join('+') || 'fra+eng';
  if (worker && workerLangs === key) return worker;
  if (worker) { await worker.terminate(); worker = null; }
  worker = await createWorker(key, OEM.LSTM_ONLY, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',
    langPath: base + 'lang',
    // Dans l'APK, Android décompresse les .gz et retire l'extension : on y lit les fichiers bruts
    gzip: !Capacitor.isNativePlatform(),
    workerBlobURL: false,
    logger: (m) => progressCb?.(m.progress, m.status),
  });
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SPARSE_TEXT, // texte dispersé : idéal pour les couvertures
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
  });
  workerLangs = key;
  return worker;
}

/** Précharge le moteur (téléchargement des modèles) en arrière-plan. */
export function warmUpOcr(langs: string[]) {
  getWorker(langs).catch(() => {});
}

const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

async function pass(w: Worker, canvas: HTMLCanvasElement, scale: number) {
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  const lines: OcrLine[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        // Reconstruit la ligne à partir des mots : Tesseract omet parfois les espaces en arabe
        const fromWords = line.words.map((wd) => wd.text.trim()).filter(Boolean).join(' ');
        const text = (fromWords || line.text).replace(BIDI, '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const hs = line.words.map((wd) => wd.bbox.y1 - wd.bbox.y0).sort((a, b) => a - b);
        const height = (hs.length ? hs[Math.floor(hs.length / 2)] : line.bbox.y1 - line.bbox.y0) * scale;
        const { x0, y0, x1, y1 } = line.bbox;
        lines.push({ text, confidence: line.confidence, x0: x0 * scale, y0: y0 * scale, x1: x1 * scale, y1: y1 * scale, height });
      }
    }
  }
  return { lines, text: data.text.replace(BIDI, ''), confidence: data.confidence };
}

function overlap(a: OcrLine, b: OcrLine) {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const inter = ix * iy;
  const area = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0)) || 1;
  return inter / area;
}

/**
 * OCR en deux passes : pleine résolution (petits textes, ISBN) puis demi-résolution,
 * car Tesseract reconnaît mal les très grands caractères des titres de couverture.
 */
export async function recognize(
  canvas: HTMLCanvasElement,
  langs: string[],
  onProgress?: (p: number, status: string) => void,
): Promise<OcrResult> {
  const w = await getWorker(langs);
  try {
    const scales = [1, 0.5, 0.25];
    const results: Awaited<ReturnType<typeof pass>>[] = [];
    for (let k = 0; k < scales.length; k++) {
      const sc = scales[k];
      progressCb = onProgress ? (p, st) => onProgress((k + p) / scales.length, st) : null;
      let img = canvas;
      if (sc !== 1) {
        img = document.createElement('canvas');
        img.width = Math.round(canvas.width * sc); img.height = Math.round(canvas.height * sc);
        const g = img.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(canvas, 0, 0, img.width, img.height);
      }
      results.push(await pass(w, img, 1 / sc));
    }
    const full = results[0];
    const lines = [...full.lines];
    for (const r of results.slice(1)) {
      for (const l of r.lines) {
        // Les passes réduites ne servent qu'aux grands caractères
        if (l.height < 40) continue;
        const hits = lines.map((m, i) => [m, i] as const).filter(([m]) => overlap(m, l) > 0.3);
        if (!hits.length) { lines.push(l); continue; }
        // Même zone : on garde la lecture la plus complète et la plus sûre
        const covered = hits.reduce((s, [m]) => s + m.text.length, 0);
        const avgConf = hits.reduce((s, [m]) => s + m.confidence, 0) / hits.length;
        if ((l.text.length > covered && l.confidence >= avgConf - 5) || l.confidence > avgConf + 5) {
          const idx = new Set(hits.map(([, i]) => i));
          const kept = lines.filter((_, i) => !idx.has(i));
          lines.length = 0;
          lines.push(...kept, l);
        }
      }
    }
    lines.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const confidence = Math.max(...results.map((r) => r.confidence));
    return { text: lines.map((l) => l.text).join('\n'), lines, width: canvas.width, height: canvas.height, confidence };
  } finally {
    progressCb = null;
  }
}
