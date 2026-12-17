import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, ImageUp, Layers, Loader2, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { AppSettings } from '../db';
import { addBook } from '../db';
import type { Book, Capture, Quad } from '../types';
import { analyzeCapture, createCapture, type Analysis } from '../lib/pipeline';
import { CameraView } from './Camera';
import { CropEditor } from './CropEditor';
import { ReviewForm, type ReviewValue } from './ReviewForm';
import { ProgressBar, useConfirm, useToast } from './ui';

type Stage = 'camera' | 'adjust' | 'analyzing' | 'review' | 'batch';

export function ScanScreen({ queue, setQueue, settings, books, onImportClick, onDone, initialStage }: {
  queue: Capture[];
  setQueue: React.Dispatch<React.SetStateAction<Capture[]>>;
  settings: AppSettings;
  books: Book[];
  onImportClick: () => void;
  onDone: (filter?: 'draft') => void;
  initialStage?: 'camera' | 'adjust';
}) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [stage, setStage] = useState<Stage>(initialStage === 'adjust' && queue.length ? 'adjust' : 'camera');
  const [currentId, setCurrentId] = useState<string | null>(queue[0]?.id ?? null);
  const [camError, setCamError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ label: '', value: 0 });
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [batch, setBatch] = useState({ done: 0, total: 0, errors: 0, label: '' });
  const cancelBatch = useRef(false);
  const [dragOver, setDragOver] = useState(false);
  const [autoMode, setAutoMode] = useState(false);

  const current = queue.find((c) => c.id === currentId) ?? null;

  // Si des images arrivent par l'import alors qu'on est sur la caméra, on passe à l'ajustement
  const prevLen = useRef(queue.length);
  useEffect(() => {
    if (queue.length > prevLen.current && stage === 'camera' && !autoMode) {
      setCurrentId(queue[queue.length - (queue.length - prevLen.current)].id);
      setStage('adjust');
    }
    prevLen.current = queue.length;
  }, [queue, stage, autoMode]);

  useEffect(() => { if (!current && stage === 'adjust') setStage('camera'); }, [current, stage]);

  const onCapture = useCallback(async (blob: Blob, quad?: Quad) => {
    const cap = await createCapture(blob, `Photo ${new Date().toLocaleTimeString('fr-FR')}`, settings.autoCrop, settings.autoCrop ? quad : undefined);
    setQueue((q) => [...q, cap]);
  }, [settings.autoCrop, setQueue]);

  const onUnavailable = useCallback((r: string) => setCamError(r), []);

  const removeCapture = (id: string) => {
    setQueue((q) => {
      const c = q.find((x) => x.id === id);
      if (c) URL.revokeObjectURL(c.url);
      return q.filter((x) => x.id !== id);
    });
  };

  const goNext = (removedId: string) => {
    const rest = queue.filter((c) => c.id !== removedId);
    removeCapture(removedId);
    setAnalysis(null);
    if (rest.length) { setCurrentId(rest[0].id); setStage('adjust'); }
    else setStage('camera');
  };

  const analyze = async () => {
    if (!current) return;
    setStage('analyzing');
    setProgress({ label: 'Préparation…', value: 0 });
    try {
      const a = await analyzeCapture(current, settings, (label, value) => setProgress((p) => ({ label, value: value ?? p.value })));
      setAnalysis(a);
      setStage('review');
    } catch (e) {
      console.error(e);
      toast(`Analyse impossible : ${(e as Error).message}`, 'error');
      setStage('adjust');
    }
  };

  const save = async (v: ReviewValue, status: 'validated' | 'draft') => {
    if (!analysis || !current) return;
    const now = Date.now();
    await addBook({
      ...v.fields, language: v.language, notes: v.notes, status,
      source: analysis.extraction.source, confidence: analysis.extraction.globalConfidence,
      rawText: analysis.extraction.rawText, cover: analysis.cover, thumb: analysis.thumb,
      scannedAt: now, updatedAt: now,
    });
    URL.revokeObjectURL(analysis.coverUrl);
    toast(status === 'validated' ? `« ${v.fields.title} » enregistré.` : 'Enregistré dans « À vérifier ».');
    goNext(current.id);
  };

  const runBatch = async () => {
    const items = [...queue];
    if (!items.length) return;
    cancelBatch.current = false;
    setStage('batch');
    setBatch({ done: 0, total: items.length, errors: 0, label: '' });
    let errors = 0, done = 0;
    for (const c of items) {
      if (cancelBatch.current) break;
      try {
        const a = await analyzeCapture(c, settings, (label) => setBatch((b) => ({ ...b, label: `${c.name} — ${label}` })));
        const now = Date.now();
        await addBook({
          ...a.extraction.fields, language: a.extraction.language, notes: '', status: 'draft',
          source: a.extraction.source, confidence: a.extraction.globalConfidence, rawText: a.extraction.rawText,
          cover: a.cover, thumb: a.thumb, scannedAt: now, updatedAt: now,
        });
        URL.revokeObjectURL(a.coverUrl);
        removeCapture(c.id);
      } catch (e) {
        console.error(e);
        errors++;
      }
      done++;
      setBatch((b) => ({ ...b, done, errors }));
    }
    toast(`${done - errors} livre(s) analysé(s) et placé(s) dans « À vérifier »${errors ? ` — ${errors} échec(s)` : ''}.`, errors ? 'error' : 'success');
    onDone('draft');
  };

  /* ── Rendu ─────────────────────────────────────────── */

  const QueueStrip = (
    queue.length > 0 && (
      <div className="card mt-4 p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-sm font-semibold">{queue.length} couverture{queue.length > 1 ? 's' : ''} en attente</span>
          <div className="flex gap-1">
            {queue.length > 1 && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={runBatch}><Layers className="size-4" /> Analyser tout le lot</button>}
            <button className="btn-ghost px-2 py-1.5 text-xs text-red-600" onClick={async () => { if (await confirm('Retirer toutes les couvertures en attente ?')) { queue.forEach((c) => URL.revokeObjectURL(c.url)); setQueue([]); } }}><Trash2 className="size-4" /></button>
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {queue.map((c) => (
            <div key={c.id} className={`relative shrink-0 overflow-hidden rounded-lg ring-2 ${c.id === currentId && stage !== 'camera' ? 'ring-teal-500' : 'ring-transparent'}`}>
              <button onClick={() => { setCurrentId(c.id); setStage('adjust'); }} className="block"><img src={c.url} alt={c.name} className="h-20 w-16 object-cover" /></button>
              <button onClick={() => removeCapture(c.id)} className="absolute right-0.5 top-0.5 rounded-full bg-navy-900/70 p-0.5 text-white" aria-label="Retirer"><X className="size-3" /></button>
            </div>
          ))}
        </div>
      </div>
    )
  );

  if (stage === 'analyzing') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
        <div className="relative mb-8 grid size-24 place-items-center rounded-3xl bg-navy-900 text-teal-400">
          <Sparkles className="size-10 animate-pulse" />
          <div className="absolute inset-0 animate-ping rounded-3xl ring-2 ring-teal-400/30" />
        </div>
        <h2 className="text-xl font-bold">Analyse en cours</h2>
        <p className="mt-2 min-h-6 text-navy-500">{progress.label}</p>
        <div className="mt-6 w-full"><ProgressBar value={progress.value} /></div>
        <p className="mt-6 text-xs text-navy-400">La première analyse charge le moteur OCR (quelques secondes).</p>
      </div>
    );
  }

  if (stage === 'batch') {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-20 text-center">
        <Loader2 className="mb-6 size-12 animate-spin text-teal-500" />
        <h2 className="text-xl font-bold">Traitement par lot</h2>
        <p className="mt-2 text-3xl font-bold tabular-nums">{batch.done} / {batch.total}</p>
        <p className="mt-2 min-h-6 truncate text-sm text-navy-500">{batch.label}</p>
        <div className="mt-6 w-full"><ProgressBar value={batch.total ? batch.done / batch.total : 0} /></div>
        {batch.errors > 0 && <p className="mt-3 text-sm text-amber-600">{batch.errors} échec(s)</p>}
        <p className="mt-6 text-sm text-navy-500">Les livres sont enregistrés au fur et à mesure dans « À vérifier ». Gardez cet onglet ouvert.</p>
        <button className="btn-outline mt-6" onClick={() => { cancelBatch.current = true; }}>Arrêter après ce livre</button>
      </div>
    );
  }

  if (stage === 'review' && analysis && current) {
    const ex = analysis.extraction;
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <div className="mb-6 flex items-center gap-3">
          <button className="btn-ghost -ml-2 p-2" onClick={() => setStage('adjust')} aria-label="Retour au recadrage"><ArrowLeft className="size-5" /></button>
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">Vérifier les informations</h1>
            <p className="text-sm text-navy-500">
              {ex.source === 'ai' ? 'Extraites par OCR + IA' : 'Extraites par OCR'} · confiance {ex.globalConfidence}%{queue.length > 1 ? ` · encore ${queue.length - 1} en attente` : ''}
            </p>
          </div>
        </div>
        <ReviewForm
          imageUrl={analysis.coverUrl}
          initial={{ fields: ex.fields, language: ex.language, notes: '' }}
          confidence={ex.confidence}
          messages={ex.notes}
          rawText={ex.rawText}
          books={books}
          onSave={(v) => save(v, 'validated')}
          onSaveDraft={(v) => save(v, 'draft')}
          onCancel={() => goNext(current.id)}
          cancelLabel="Ignorer"
        />
        {dialog}
      </div>
    );
  }

  if (stage === 'adjust' && current) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <button className="btn-ghost -ml-2 p-2" onClick={() => setStage('camera')} aria-label="Retour à la caméra"><ArrowLeft className="size-5" /></button>
          <div className="flex-1">
            <h1 className="text-xl font-bold sm:text-2xl">Recadrer la couverture</h1>
            <p className="text-sm text-navy-500">Vérifiez le cadre puis lancez l'analyse.</p>
          </div>
        </div>
        <div className="card p-4 sm:p-6">
          <CropEditor capture={current} onChange={(c) => setQueue((q) => q.map((x) => (x.id === c.id ? c : x)))} />
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-navy-100 pt-5 sm:flex-row sm:items-center">
            <button className="btn-danger" onClick={() => goNext(current.id)}><Trash2 className="size-4" /> Supprimer</button>
            <button className="btn-ghost" onClick={() => setStage('camera')}><Plus className="size-4" /> Photo suivante</button>
            <div className="flex-1" />
            <span className="hidden text-xs text-navy-400 sm:inline">{settings.aiEnabled && settings.apiKey ? 'OCR + IA Claude' : 'OCR local + analyse intelligente'}</span>
            <button className="btn-accent px-6 py-3 text-base" onClick={analyze}><Sparkles className="size-5" /> Analyser avec IA</button>
          </div>
        </div>
        {QueueStrip}
        {dialog}
      </div>
    );
  }

  // Caméra
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault(); setDragOver(false);
        const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
        for (const f of files) {
          const cap = await createCapture(f, f.name, settings.autoCrop);
          setQueue((q) => [...q, cap]);
        }
      }}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Scanner une couverture</h1>
          <p className="text-sm text-navy-500">Cadrez la couverture à plat, bien éclairée. Mode « Auto » pour enchaîner les livres.</p>
        </div>
        <button className="btn-outline shrink-0" onClick={onImportClick}><ImageUp className="size-4" /> <span className="hidden sm:inline">Importer</span></button>
      </div>

      {!camError ? (
        <CameraView onCapture={onCapture} onUnavailable={onUnavailable} onAutoChange={setAutoMode} />
      ) : (
        <div className={`card flex flex-col items-center px-6 py-14 text-center border-2 border-dashed ${dragOver ? 'border-teal-500 bg-teal-50' : 'border-navy-200'}`}>
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-navy-100 text-navy-500"><Upload className="size-6" /></div>
          <p className="max-w-md text-navy-600">{camError}</p>
          <p className="mt-1 text-sm text-navy-400">Glissez-déposez des photos ici, ou :</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button className="btn-accent" onClick={onImportClick}><ImageUp className="size-4" /> Importer des images</button>
            <label className="btn-outline cursor-pointer">
              <Camera className="size-4" /> Prendre une photo
              <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (f) { const cap = await createCapture(f, f.name, settings.autoCrop); setQueue((q) => [...q, cap]); }
              }} />
            </label>
          </div>
        </div>
      )}
      {QueueStrip}
      {queue.length > 0 && (
        <div className="mt-4 flex justify-end">
          <button className="btn-primary" onClick={() => { setCurrentId(queue[0].id); setStage('adjust'); }}>Vérifier et analyser ({queue.length})</button>
        </div>
      )}
      {dialog}
    </div>
  );
}

