import { useEffect, useRef, useState } from 'react';
import { Maximize, RotateCcw, RotateCw, ScanSearch, Wand2 } from 'lucide-react';
import type { Capture, Quad } from '../types';
import { detectCover, loadImage, DEFAULT_QUAD } from '../lib/image';
import { renderCapture } from '../lib/pipeline';

/** Ajustement manuel des 4 coins de la couverture + aperçu redressé en direct. */
export function CropEditor({ capture, onChange }: { capture: Capture; onChange: (c: Capture) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [preview, setPreview] = useState<string>();
  const [quad, setQuad] = useState<Quad>(capture.quad);
  const latest = useRef(capture);
  latest.current = capture;

  useEffect(() => { setQuad(capture.quad); }, [capture.id, capture.quad]);

  // Aperçu redressé (recalculé après chaque modification)
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      const canvas = await renderCapture(capture);
      if (!alive) return;
      setPreview(canvas.toDataURL('image/jpeg', 0.8));
    }, 120);
    return () => { alive = false; clearTimeout(t); };
  }, [capture]);

  const toNorm = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  const onMove = (e: React.PointerEvent) => {
    if (drag === null) return;
    const p = toNorm(e);
    setQuad((q) => q.map((pt, i) => (i === drag ? p : pt)) as Quad);
  };
  const onUp = () => {
    if (drag === null) return;
    setDrag(null);
    onChange({ ...latest.current, quad, autoDetected: false });
  };

  const pts = quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
      <div>
        <div className="relative mx-auto w-fit touch-none select-none">
          <div ref={boxRef} className="relative" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <img src={capture.url} alt="Photo originale" className="block max-h-[62vh] w-auto max-w-full rounded-xl" draggable={false} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <mask id={`m-${capture.id}`}>
                  <rect width="100" height="100" fill="white" />
                  <polygon points={pts} fill="black" />
                </mask>
              </defs>
              <rect width="100" height="100" fill="rgba(6,18,42,.55)" mask={`url(#m-${capture.id})`} />
              <polygon points={pts} fill="none" stroke="#2dd4bf" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            {quad.map((p, i) => (
              <button key={i} type="button" aria-label={`Coin ${i + 1}`}
                onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag(i); }}
                className={`absolute size-9 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-[3px] border-teal-400 bg-white/90 shadow-lg active:cursor-grabbing ${drag === i ? 'scale-125' : ''}`}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, touchAction: 'none' }} />
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button className="btn-outline" onClick={async () => {
            const img = await loadImage(capture.file);
            const d = detectCover(img);
            onChange({ ...capture, quad: d.quad, autoDetected: d.score > 0 });
          }}><ScanSearch className="size-4" /> Détecter</button>
          <button className="btn-outline" onClick={() => onChange({ ...capture, quad: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], autoDetected: false })}><Maximize className="size-4" /> Image entière</button>
          <button className="btn-outline" onClick={() => onChange({ ...capture, rotation: (((capture.rotation + 270) % 360) as Capture['rotation']) })} aria-label="Pivoter à gauche"><RotateCcw className="size-4" /></button>
          <button className="btn-outline" onClick={() => onChange({ ...capture, rotation: (((capture.rotation + 90) % 360) as Capture['rotation']) })} aria-label="Pivoter à droite"><RotateCw className="size-4" /></button>
          <button className={capture.enhance ? 'btn bg-teal-50 text-teal-700 ring-1 ring-teal-500/40' : 'btn-outline'} onClick={() => onChange({ ...capture, enhance: !capture.enhance })}><Wand2 className="size-4" /> Améliorer</button>
        </div>
        <p className="mt-3 text-center text-xs text-navy-400">
          {capture.autoDetected ? 'Contour détecté automatiquement. ' : quad === DEFAULT_QUAD ? 'Aucun contour net détecté. ' : ''}Faites glisser les coins pour ajuster le cadre.
        </p>
      </div>
      <div>
        <div className="label">Aperçu de la couverture</div>
        <div className="grid min-h-48 place-items-center overflow-hidden rounded-xl bg-navy-100 ring-1 ring-navy-900/5">
          {preview ? <img src={preview} alt="Couverture redressée" className="max-h-[50vh] w-full object-contain" /> : <div className="h-64 w-full animate-pulse bg-navy-100" />}
        </div>
      </div>
    </div>
  );
}
