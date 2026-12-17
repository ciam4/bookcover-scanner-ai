// Copie les fichiers OCR (worker, moteur WASM, modèles de langues) dans public/ocr
// pour que l'application fonctionne sans CDN et hors-ligne.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'public', 'ocr');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

cpSync(join(root, 'node_modules/tesseract.js/dist/worker.min.js'), join(out, 'worker.min.js'));
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  cpSync(join(root, 'node_modules/tesseract.js-core', f), join(out, 'core', f));
}
for (const lang of ['eng', 'fra', 'ara']) {
  const src = join(root, `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`);
  if (existsSync(src)) cpSync(src, join(out, 'lang', `${lang}.traineddata.gz`));
}
console.log('OCR assets copied to public/ocr');
