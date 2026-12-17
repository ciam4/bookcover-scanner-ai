import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookCheck, CheckCircle2, ChevronDown, Globe, Loader2, Save, Trash2, XCircle } from 'lucide-react';
import type { Book, BookFields, BookLang, FieldKey } from '../types';
import { FIELD_LABELS } from '../types';
import { findDuplicates } from '../lib/duplicates';
import { cleanIsbn, formatIsbn, isValidIsbn } from '../lib/isbn';
import { lookupIsbn, mergeEmpty } from '../lib/lookup';
import { ConfidenceDot, useToast } from './ui';

export interface ReviewValue { fields: BookFields; language: BookLang; notes: string }

const LANG_LABEL: Record<BookLang, string> = { fr: 'Français', ar: 'Arabe', en: 'Anglais', other: 'Autre' };

export function ReviewForm({
  imageUrl, initial, confidence = {}, messages = [], rawText = '', books, excludeId, number,
  primaryLabel = 'Valider et enregistrer', onSave, onSaveDraft, onDelete, onCancel, cancelLabel = 'Annuler', busy,
}: {
  imageUrl?: string;
  initial: ReviewValue;
  confidence?: Partial<Record<FieldKey, number>>;
  messages?: string[];
  rawText?: string;
  books: Book[];
  excludeId?: number;
  number?: number;
  primaryLabel?: string;
  onSave: (v: ReviewValue) => void;
  onSaveDraft?: (v: ReviewValue) => void;
  onDelete?: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  busy?: boolean;
}) {
  const toast = useToast();
  const [fields, setFields] = useState<BookFields>(initial.fields);
  const [language, setLanguage] = useState<BookLang>(initial.language);
  const [notes, setNotes] = useState(initial.notes);
  const [focus, setFocus] = useState<FieldKey>('title');
  const [showRaw, setShowRaw] = useState(false);
  const [looking, setLooking] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setFields(initial.fields); setLanguage(initial.language); setNotes(initial.notes); }, [initial]);
  useEffect(() => { titleRef.current?.focus(); }, [initial]);

  const set = (k: FieldKey, v: string) => setFields((f) => ({ ...f, [k]: v }));
  const dups = useMemo(() => (fields.title || fields.isbn ? findDuplicates(fields, books, excludeId) : []), [fields, books, excludeId]);
  const isbnClean = cleanIsbn(fields.isbn);
  const isbnOk = !isbnClean || isValidIsbn(isbnClean);
  const ocrLines = useMemo(() => [...new Set(rawText.split('\n').map((l) => l.trim()).filter((l) => l.length > 1))].slice(0, 40), [rawText]);
  const value = (): ReviewValue => ({ fields: { ...fields, isbn: isbnClean }, language, notes });

  const submit = () => {
    if (!fields.title.trim()) { toast('Le titre est obligatoire.', 'error'); titleRef.current?.focus(); return; }
    onSave(value());
  };

  const field = (k: FieldKey, opts: { multiline?: boolean; placeholder?: string; inputMode?: 'numeric' } = {}) => (
    <div key={k} className={k === 'title' ? 'sm:col-span-2' : ''}>
      <label className="label flex items-center gap-1.5" htmlFor={`f-${k}`}>
        {FIELD_LABELS[k]}{k === 'title' && <span className="text-teal-500">*</span>} <ConfidenceDot value={fields[k] ? confidence[k] : undefined} />
      </label>
      {opts.multiline ? (
        <textarea id={`f-${k}`} ref={k === 'title' ? titleRef : undefined} dir="auto" rows={2} className="input resize-none text-base font-semibold"
          value={fields[k]} placeholder={opts.placeholder} onFocus={() => setFocus(k)} onChange={(e) => set(k, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); }} />
      ) : (
        <input id={`f-${k}`} dir="auto" className={`input ${k === 'isbn' && !isbnOk ? 'border-amber-400' : ''}`} value={fields[k]} placeholder={opts.placeholder}
          inputMode={opts.inputMode} onFocus={() => setFocus(k)} onChange={(e) => set(k, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
      )}
      {k === 'isbn' && isbnClean && (
        <div className={`mt-1.5 flex items-center gap-1.5 text-xs ${isbnOk ? 'text-teal-600' : 'text-amber-600'}`}>
          {isbnOk ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
          {isbnOk ? `ISBN valide · ${formatIsbn(isbnClean)}` : 'Somme de contrôle invalide : vérifiez les chiffres'}
        </div>
      )}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(220px,340px)_1fr]">
      {/* Image */}
      <div className="lg:sticky lg:top-4 lg:self-start">
        <div className="overflow-hidden rounded-2xl bg-navy-100 ring-1 ring-navy-900/5">
          {imageUrl ? <img src={imageUrl} alt="Couverture scannée" className="mx-auto max-h-[46vh] w-full object-contain lg:max-h-[70vh]" /> : <div className="grid h-64 place-items-center text-sm text-navy-400">Pas d'image</div>}
        </div>
        {number !== undefined && <div className="mt-3 text-center text-sm text-navy-500">Livre n° <b className="text-navy-900">{number}</b></div>}
        {ocrLines.length > 0 && (
          <div className="mt-4">
            <button className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wide text-navy-500" onClick={() => setShowRaw(!showRaw)}>
              Texte reconnu ({ocrLines.length} lignes) <ChevronDown className={`size-4 transition ${showRaw ? 'rotate-180' : ''}`} />
            </button>
            {showRaw && (
              <>
                <p className="mt-2 text-xs text-navy-400">Touchez une ligne pour l'insérer dans le champ « {FIELD_LABELS[focus]} ».</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ocrLines.map((l, i) => (
                    <button key={i} dir="auto" onClick={() => set(focus, l)} className="chip max-w-full truncate border border-navy-200 bg-white text-navy-700 hover:border-teal-500 hover:text-teal-700">{l}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Champs */}
      <div>
        {messages.length > 0 && (
          <div className="mb-4 space-y-1 rounded-xl bg-navy-50 px-4 py-3 text-sm text-navy-600 ring-1 ring-navy-100">
            {messages.map((m, i) => <div key={i}>• {m}</div>)}
          </div>
        )}
        {dups.length > 0 && (
          <div className="mb-4 flex gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <b>Doublon possible</b> : ce livre ressemble à {dups.length > 1 ? `${dups.length} livres déjà enregistrés` : 'un livre déjà enregistré'} —{' '}
              {dups.slice(0, 3).map((d, i) => <span key={d.id}>{i > 0 && ', '}n° {d.number} « <bdi>{d.title}</bdi> »{d.author ? <> (<bdi>{d.author}</bdi>)</> : null}</span>)}.
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {field('title', { multiline: true, placeholder: 'Titre du livre' })}
          <div className="sm:col-span-2">{field('subtitle', { placeholder: 'Sous-titre (facultatif)' })}</div>
          {field('author', { placeholder: 'Prénom Nom ; Prénom Nom' })}
          {field('publisher', { placeholder: 'Éditeur' })}
          {field('collection', { placeholder: 'Collection' })}
          {field('year', { placeholder: 'AAAA', inputMode: 'numeric' })}
          <div>
            {field('isbn', { placeholder: '978…', inputMode: 'numeric' })}
            {isbnClean && isbnOk && (
              <button className="btn-ghost mt-1 px-2 py-1 text-xs" disabled={looking} onClick={async () => {
                setLooking(true);
                const found = await lookupIsbn(isbnClean);
                setLooking(false);
                if (!found) { toast('Aucune notice trouvée pour cet ISBN (ou hors-ligne).', 'info'); return; }
                const { fields: merged, filled } = mergeEmpty(fields, found);
                setFields(merged);
                toast(filled.length ? `Complété via ${found.source} : ${filled.map((k) => FIELD_LABELS[k as FieldKey]).join(', ')}` : `Notice ${found.source} trouvée : « ${found.title} » — aucun champ vide à compléter.`, 'info');
              }}>{looking ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />} Compléter via l'ISBN</button>
            )}
          </div>
          <div>
            <label className="label" htmlFor="f-lang">Langue</label>
            <select id="f-lang" className="input" value={language} onChange={(e) => setLanguage(e.target.value as BookLang)}>
              {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="f-notes">Notes</label>
            <input id="f-notes" dir="auto" className="input" value={notes} placeholder="Emplacement, état, remarques…" onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 border-t border-navy-100 pt-5 sm:flex-row sm:items-center">
          {onDelete && <button className="btn-danger" onClick={onDelete}><Trash2 className="size-4" /> Supprimer</button>}
          {onCancel && <button className="btn-ghost" onClick={onCancel}>{cancelLabel}</button>}
          <div className="flex-1" />
          {onSaveDraft && <button className="btn-outline" disabled={busy} onClick={() => onSaveDraft(value())}><Save className="size-4" /> À vérifier plus tard</button>}
          <button className="btn-accent px-6 py-3" disabled={busy} onClick={submit}>{busy ? <Loader2 className="size-4 animate-spin" /> : <BookCheck className="size-5" />} {primaryLabel}</button>
        </div>
      </div>
    </div>
  );
}
