/**
 * Traitement d'image côté navigateur, sans dépendance :
 *  - détection automatique du contour de la couverture (Sobel + composante connexe)
 *  - redressement de perspective (homographie)
 *  - amélioration pour l'OCR (niveaux de gris, étirement de contraste, netteté)
 */
import type { Pt, Quad } from '../types';

export type Src = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap;

export function srcSize(src: Src) {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  if (src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  return { w: src.width, h: src.height };
}

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  return c.getContext('2d', { willReadFrequently: true })!;
}

export async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // L'image décodée reste utilisable après la révocation
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Dessine la source réduite pour que son plus grand côté fasse au plus `max` px. */
export function drawScaled(src: Src, max: number) {
  const { w, h } = srcSize(src);
  const k = Math.min(1, max / Math.max(w, h));
  const c = makeCanvas(w * k, h * k);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export const DEFAULT_QUAD: Quad = [
  { x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.96, y: 0.96 }, { x: 0.04, y: 0.96 },
];

function grayscale(d: Uint8ClampedArray, n: number) {
  const g = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return g;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / k;
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / k;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function otsu(values: Float32Array, max: number) {
  const bins = 256, hist = new Float64Array(bins);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / max) * (bins - 1)))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = i; }
  }
  return (thr / (bins - 1)) * max;
}

function polyArea(q: Pt[]) {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i], n = q[(i + 1) % q.length];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

function isConvex(q: Pt[]) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) continue;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/**
 * Détecte le contour de la couverture. Renvoie un quadrilatère normalisé (0..1)
 * et un score de confiance (0..1). En cas d'échec, renvoie un cadre par défaut.
 */
export function detectCover(src: Src): { quad: Quad; score: number } {
  const c = drawScaled(src, 320);
  const w = c.width, h = c.height;
  if (w < 20 || h < 20) return { quad: DEFAULT_QUAD, score: 0 };
  const data = ctx2d(c).getImageData(0, 0, w, h).data;
  const a = detectByEdges(data, w, h);
  const b = detectBySegmentation(data, w, h);
  const best = b.score > a.score ? b : a;
  if (!best.quad || best.score < 0.55) return { quad: DEFAULT_QUAD, score: 0 };
  return { quad: best.quad, score: best.score };
}

/** Score d'un quadrilatère candidat : angles droits, taille raisonnable, remplissage. */
function quadScore(q: Quad, w: number, h: number, fill = 1) {
  const area = polyArea(q);
  if (area < 0.1 || area > 0.985 || !isConvex(q)) return 0;
  let ortho = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], cc = q[(i + 1) % 4];
    const v1 = { x: (a.x - b.x) * w, y: (a.y - b.y) * h }, v2 = { x: (cc.x - b.x) * w, y: (cc.y - b.y) * h };
    const cos = Math.abs(v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
    ortho += 1 - cos;
  }
  return Math.min(1, (ortho / 4) * Math.min(1, area / 0.25) * Math.min(1, fill / 0.85));
}

/**
 * Segmentation par couleur : le fond est modélisé par les pixels du pourtour de l'image ;
 * la couverture est la plus grande zone qui s'en distingue.
 */
function detectBySegmentation(data: Uint8ClampedArray, w: number, h: number): { quad: Quad | null; score: number } {
  const n = w * h;
  const ring = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  const samples: number[][] = [];
  const step = Math.max(1, Math.floor((2 * (w + h) * ring) / 240));
  let k = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= ring && y >= ring && x < w - ring && y < h - ring) continue;
    if (k++ % step) continue;
    const i = (y * w + x) * 4;
    samples.push([data[i], data[i + 1], data[i + 2]]);
  }
  const dist = new Float32Array(n);
  let maxD = 1;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    let m = Infinity;
    for (const s of samples) {
      const d = (r - s[0]) ** 2 + (g - s[1]) ** 2 + (b - s[2]) ** 2;
      if (d < m) m = d;
    }
    dist[i] = Math.sqrt(m);
    if (dist[i] > maxD) maxD = dist[i];
  }
  const thr = Math.max(28, otsu(boxBlur(dist, w, h, 1), maxD) * 0.8);
  const blurred = boxBlur(dist, w, h, 2);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = blurred[i] > thr ? 1 : 0;

  // Plus grande composante (4-connexité)
  const label = new Int32Array(n), stack = new Int32Array(n);
  let bestCount = 0, bestQuad: Quad | null = null, cur = 0;
  for (let s = 0; s < n; s++) {
    if (!mask[s] || label[s]) continue;
    cur++;
    let sp = 0, count = 0;
    stack[sp++] = s; label[s] = cur;
    let tl = s, tr = s, br = s, bl = s, vTL = Infinity, vTR = -Infinity, vBR = -Infinity, vBL = Infinity;
    while (sp) {
      const i = stack[--sp];
      count++;
      const x = i % w, y = (i / w) | 0;
      if (x + y < vTL) { vTL = x + y; tl = i; }
      if (x - y > vTR) { vTR = x - y; tr = i; }
      if (x + y > vBR) { vBR = x + y; br = i; }
      if (x - y < vBL) { vBL = x - y; bl = i; }
      if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = cur; stack[sp++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = cur; stack[sp++] = i + 1; }
      if (y > 0 && mask[i - w] && !label[i - w]) { label[i - w] = cur; stack[sp++] = i - w; }
      if (y < h - 1 && mask[i + w] && !label[i + w]) { label[i + w] = cur; stack[sp++] = i + w; }
    }
    if (count > bestCount) {
      bestCount = count;
      const toPt = (i: number): Pt => ({ x: ((i % w) + 0.5) / w, y: (((i / w) | 0) + 0.5) / h });
      bestQuad = [toPt(tl), toPt(tr), toPt(br), toPt(bl)];
    }
  }
  if (!bestQuad) return { quad: null, score: 0 };
  const fill = bestCount / n / Math.max(1e-6, polyArea(bestQuad));
  return { quad: bestQuad, score: quadScore(bestQuad, w, h, fill) };
}

/** Détection par contours (Sobel) : efficace quand la couverture tranche nettement sur le fond. */
function detectByEdges(data: Uint8ClampedArray, w: number, h: number): { quad: Quad | null; score: number } {
  const n = w * h;
  const gray = boxBlur(boxBlur(grayscale(data, n), w, h, 1), w, h, 1);

  // Sobel
  const mag = new Float32Array(n);
  let maxMag = 1;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1] + gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1];
      const gy = -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      const m = Math.hypot(gx, gy);
      mag[i] = m;
      if (m > maxMag) maxMag = m;
    }
  }
  const thr = Math.max(otsu(mag, maxMag), maxMag * 0.12);

  // Masque des contours + dilatation 3x3 pour relier les segments du bord
  const edge = new Uint8Array(n);
  for (let i = 0; i < n; i++) edge[i] = mag[i] > thr ? 1 : 0;
  const dil = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (edge[i] || edge[i - 1] || edge[i + 1] || edge[i - w] || edge[i + w] ||
        edge[i - w - 1] || edge[i - w + 1] || edge[i + w - 1] || edge[i + w + 1]) dil[i] = 1;
  }
  // Ignore une fine bande sur les bords de l'image (vignettage, cadre)
  const m = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < m || y < m || x >= w - m || y >= h - m) dil[y * w + x] = 0;
  }

  // Composantes connexes : on garde celle dont l'enveloppe (4 coins extrêmes) est la plus grande
  const label = new Int32Array(n);
  const stack = new Int32Array(n);
  let best: Quad | null = null, bestArea = 0;
  let cur = 0;
  for (let s = 0; s < n; s++) {
    if (!dil[s] || label[s]) continue;
    cur++;
    let sp = 0; stack[sp++] = s; label[s] = cur;
    let count = 0;
    let tl = s, tr = s, br = s, bl = s;
    let vTL = Infinity, vTR = -Infinity, vBR = -Infinity, vBL = Infinity;
    while (sp) {
      const i = stack[--sp];
      count++;
      const x = i % w, y = (i / w) | 0;
      if (x + y < vTL) { vTL = x + y; tl = i; }
      if (x - y > vTR) { vTR = x - y; tr = i; }
      if (x + y > vBR) { vBR = x + y; br = i; }
      if (x - y < vBL) { vBL = x - y; bl = i; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (dil[j] && !label[j]) { label[j] = cur; stack[sp++] = j; }
      }
    }
    if (count < 40) continue;
    const toPt = (i: number): Pt => ({ x: (i % w) / w, y: ((i / w) | 0) / h });
    const q: Quad = [toPt(tl), toPt(tr), toPt(br), toPt(bl)];
    const a = polyArea(q);
    if (a > bestArea && isConvex(q)) { bestArea = a; best = q; }
  }

  if (!best) return { quad: null, score: 0 };
  return { quad: best, score: quadScore(best, w, h) };
}

/** Résout l'homographie qui envoie le rectangle (0,0)-(W,H) vers le quadrilatère source. */
function homography(W: number, H: number, q: Pt[]) {
  const s = [[0, 0], [W, 0], [W, H], [0, H]];
  const A: number[][] = [], b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = s[i], u = q[i].x, v = q[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Élimination de Gauss
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

/** Redresse la zone `quad` de l'image et renvoie un canvas rectangulaire. */
export function warp(src: Src, quad: Quad, maxSide = 1600): HTMLCanvasElement {
  const base = drawScaled(src, 2400);
  const W0 = base.width, H0 = base.height;
  const q = quad.map((p) => ({ x: p.x * W0, y: p.y * H0 }));
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let outW = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let outH = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const k = Math.min(1, maxSide / Math.max(outW, outH));
  outW = Math.max(16, Math.round(outW * k)); outH = Math.max(16, Math.round(outH * k));

  const src32 = new Uint32Array(ctx2d(base).getImageData(0, 0, W0, H0).data.buffer);
  const out = makeCanvas(outW, outH);
  const og = ctx2d(out);
  const img = og.createImageData(outW, outH);
  const dst32 = new Uint32Array(img.data.buffer);
  const [a, b, c, d, e, f, g, h] = homography(outW, outH, q);

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const z = g * x + h * y + 1;
      const u = (a * x + b * y + c) / z, v = (d * x + e * y + f) / z;
      const x0 = Math.floor(u), y0 = Math.floor(v);
      if (x0 < 0 || y0 < 0 || x0 >= W0 - 1 || y0 >= H0 - 1) { dst32[y * outW + x] = 0xffffffff; continue; }
      const fx = u - x0, fy = v - y0;
      const p00 = src32[y0 * W0 + x0], p10 = src32[y0 * W0 + x0 + 1], p01 = src32[(y0 + 1) * W0 + x0], p11 = src32[(y0 + 1) * W0 + x0 + 1];
      let px = 0;
      for (let sh = 0; sh < 24; sh += 8) {
        const v00 = (p00 >>> sh) & 255, v10 = (p10 >>> sh) & 255, v01 = (p01 >>> sh) & 255, v11 = (p11 >>> sh) & 255;
        const val = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
        px |= (Math.round(val) & 255) << sh;
      }
      dst32[y * outW + x] = (px | 0xff000000) >>> 0;
    }
  }
  og.putImageData(img, 0, 0);
  return out;
}

export function rotate(c: HTMLCanvasElement, deg: 0 | 90 | 180 | 270) {
  if (!deg) return c;
  const out = deg === 180 ? makeCanvas(c.width, c.height) : makeCanvas(c.height, c.width);
  const g = ctx2d(out);
  g.translate(out.width / 2, out.height / 2);
  g.rotate((deg * Math.PI) / 180);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}

/** Amélioration visuelle douce (couleur conservée) : étirement des niveaux + légère netteté. */
export function enhanceColor(c: HTMLCanvasElement) {
  const out = makeCanvas(c.width, c.height);
  const g = ctx2d(out);
  g.drawImage(c, 0, 0);
  const id = g.getImageData(0, 0, out.width, out.height);
  const d = id.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0]++;
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < total * 0.01) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < total * 0.01) hi--;
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    // Mélange 60 % étiré / 40 % original : contraste amélioré sans dérive des couleurs
    for (let k = 0; k < 3; k++) d[i + k] = 0.6 * (((d[i + k] - lo) * 255) / range) + 0.4 * d[i + k];
  }
  g.putImageData(id, 0, 0);
  return sharpen(out, 0.5);
}

/** Version optimisée pour l'OCR : niveaux de gris, contraste normalisé, netteté, taille adaptée. */
export function prepareForOcr(c: HTMLCanvasElement) {
  // Les polices de couverture sont grandes : ~1400 px de large suffit et accélère l'OCR
  const target = 1400;
  const k = Math.min(2, target / Math.max(c.width, c.height));
  const out = makeCanvas(c.width * k, c.height * k);
  const g = ctx2d(out);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, out.width, out.height);
  const id = g.getImageData(0, 0, out.width, out.height);
  const d = id.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const v = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
    d[i] = v;
    hist[v]++;
  }
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < total * 0.005) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < total * 0.005) hi--;
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(id, 0, 0);
  return sharpen(out, 0.6);
}

function sharpen(c: HTMLCanvasElement, amount: number) {
  const w = c.width, h = c.height;
  const g = ctx2d(c);
  const id = g.getImageData(0, 0, w, h);
  const s = new Uint8ClampedArray(id.data);
  const d = id.data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) {
        const v = s[i + k] * (1 + 4 * amount) - amount * (s[i - 4 + k] + s[i + 4 + k] + s[i - w * 4 + k] + s[i + w * 4 + k]);
        d[i + k] = v;
      }
    }
  }
  g.putImageData(id, 0, 0);
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', quality = 0.85): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob a échoué'))), type, quality));
}

export async function makeThumb(c: HTMLCanvasElement) {
  return canvasToBlob(drawScaled(c, 320), 'image/jpeg', 0.8);
}

export async function canvasToBase64Jpeg(c: HTMLCanvasElement, max = 1568) {
  const s = drawScaled(c, max);
  return s.toDataURL('image/jpeg', 0.88).split(',')[1];
}
