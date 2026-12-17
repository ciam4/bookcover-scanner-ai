import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera as CamIcon, CameraOff, Zap, ZapOff } from 'lucide-react';
import type { Quad } from '../types';
import { canvasToBlob, detectCover, makeCanvas } from '../lib/image';

function quadDelta(a: Quad, b: Quad) {
  return Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
}

/**
 * Zone caméra avec cadre de détection automatique en direct.
 * Mode « capture auto » : déclenche la photo dès que la couverture est stable,
 * idéal pour numériser des centaines de livres à la suite.
 */
export function CameraView({ onCapture, onUnavailable, onAutoChange }: { onCapture: (blob: Blob, quad?: Quad) => void; onUnavailable: (reason: string) => void; onAutoChange?: (v: boolean) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [aspect, setAspect] = useState(3 / 4);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [stable, setStable] = useState(0); // 0..1
  const [auto, setAuto] = useState(false);
  const [flash, setFlash] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hist = useRef<{ q: Quad; t: number }[]>([]);
  const armed = useRef(true); // en mode auto, il faut retirer le livre avant la photo suivante
  const lastShot = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { onUnavailable("Caméra non disponible dans ce navigateur (HTTPS requis)."); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false,
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight);
        setReady(true);
        const track = stream.getVideoTracks()[0];
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setTorch(false);
      } catch (e) {
        onUnavailable((e as Error).name === 'NotAllowedError' ? "Accès à la caméra refusé. Autorisez-le dans le navigateur ou importez une image." : "Aucune caméra détectée. Importez des images à la place.");
      }
    })();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); };
  }, [onUnavailable]);

  const shoot = useCallback(async (q?: Quad) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = makeCanvas(v.videoWidth, v.videoHeight);
    c.getContext('2d')!.drawImage(v, 0, 0);
    setFlash(true); setTimeout(() => setFlash(false), 180);
    navigator.vibrate?.(40);
    lastShot.current = Date.now();
    onCapture(await canvasToBlob(c, 'image/jpeg', 0.92), q);
  }, [onCapture]);

  // Détection en direct
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      const v = videoRef.current;
      if (!v || v.readyState < 2) return;
      const d = detectCover(v);
      const now = Date.now();
      if (d.score > 0) {
        setQuad(d.quad);
        hist.current = [...hist.current.filter((h) => now - h.t < 1500), { q: d.quad, t: now }];
        const steady = hist.current.length >= 3 && hist.current.every((h) => quadDelta(h.q, d.quad) < 0.035);
        const s = steady ? Math.min(1, (now - hist.current[0].t) / 1200) : 0;
        setStable(s);
        if (auto && armed.current && s >= 1 && now - lastShot.current > 2500) {
          armed.current = false;
          shoot(d.quad);
        }
      } else {
        setQuad(null); setStable(0); hist.current = [];
        armed.current = true; // couverture retirée : prêt pour la suivante
      }
      if (d.score > 0 && !armed.current && hist.current.length && quadDelta(hist.current[0].q, d.quad) > 0.15) armed.current = true;
    }, 300);
    return () => clearInterval(id);
  }, [ready, auto, shoot]);

  const pts = quad?.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');
  const detected = !!quad && stable > 0.3;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-navy-950">
      <div className="relative mx-auto" style={{ aspectRatio: aspect, width: `min(100%, calc(64vh * ${aspect}))` }}>
        <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" />
        {ready && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
            {pts ? (
              <polygon points={pts} fill={detected ? 'rgba(45,212,191,.14)' : 'rgba(255,255,255,.06)'} stroke={detected ? '#2dd4bf' : 'rgba(255,255,255,.7)'} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" style={{ transition: 'all .25s' }} />
            ) : (
              <g stroke="rgba(255,255,255,.6)" strokeWidth="3" vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round">
                <path d="M22 14 H14 V24 M78 14 H86 V24 M22 86 H14 V76 M78 86 H86 V76" vectorEffect="non-scaling-stroke" />
              </g>
            )}
          </svg>
        )}
        {ready && !quad && <div className="scanline pointer-events-none absolute inset-x-[14%] h-0.5 bg-teal-400/70 shadow-[0_0_12px_2px_rgba(45,212,191,.6)]" />}
        {flash && <div className="absolute inset-0 bg-white/80" />}
        {!ready && <div className="absolute inset-0 grid place-items-center text-navy-300"><CameraOff className="size-10 animate-pulse" /></div>}
        <div className="absolute inset-x-0 top-3 flex justify-center">
          <span className={`chip px-3 py-1 text-xs backdrop-blur ${detected ? 'bg-teal-500/90 text-white' : 'bg-black/40 text-white/90'}`}>
            {!ready ? 'Démarrage de la caméra…' : detected ? (auto ? 'Couverture détectée — capture…' : 'Couverture détectée') : 'Placez la couverture dans le cadre'}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 bg-navy-900 px-4 py-4">
        <button onClick={() => { setAuto(!auto); onAutoChange?.(!auto); }} className={`btn px-3 text-xs ${auto ? 'bg-teal-500/20 text-teal-300' : 'text-navy-200 hover:bg-white/10'}`} title="Capture automatique dès que la couverture est stable">
          {auto ? <Zap className="size-4" /> : <ZapOff className="size-4" />} Auto
        </button>
        <button onClick={() => shoot(quad ?? undefined)} disabled={!ready} aria-label="Prendre la photo"
          className="relative grid size-[72px] place-items-center rounded-full border-4 border-white/90 transition active:scale-95 disabled:opacity-40">
          <span className="absolute inset-1 rounded-full bg-white" style={{ boxShadow: stable ? `0 0 0 ${stable * 6}px rgba(45,212,191,.5)` : undefined }} />
          <CamIcon className="relative size-7 text-navy-900" />
        </button>
        {torch !== null ? (
          <button onClick={async () => {
            const track = streamRef.current?.getVideoTracks()[0];
            await track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
            setTorch(!torch);
          }} className={`btn px-3 text-xs ${torch ? 'bg-amber-400/20 text-amber-300' : 'text-navy-200 hover:bg-white/10'}`}>Flash</button>
        ) : <span className="w-[68px]" />}
      </div>
    </div>
  );
}
