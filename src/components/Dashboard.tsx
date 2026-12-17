import { useMemo } from 'react';
import { BookOpen, Camera, CheckCircle2, Copy, FileSpreadsheet, ImageUp, ScanLine, Clock } from 'lucide-react';
import type { Book } from '../types';
import { duplicateIds } from '../lib/duplicates';
import { formatDateTime } from '../lib/text';
import { useBlobUrl } from './ui';

function Thumb({ book, onClick }: { book: Book; onClick: () => void }) {
  const url = useBlobUrl(book.thumb);
  return (
    <button onClick={onClick} className="group w-28 shrink-0 text-left sm:w-32">
      <div className="aspect-[2/3] overflow-hidden rounded-xl bg-navy-100 ring-1 ring-navy-900/5">
        {url ? <img src={url} alt="" className="size-full object-cover transition group-hover:scale-105" /> : <div className="grid size-full place-items-center text-navy-300"><BookOpen /></div>}
      </div>
      <div dir="auto" className="mt-2 line-clamp-2 text-sm font-semibold leading-snug">{book.title || 'Sans titre'}</div>
      <div dir="auto" className="truncate text-xs text-navy-500">{book.author}</div>
    </button>
  );
}

export function Dashboard({ books, onScan, onImport, onLibrary, onExport, onOpen }: {
  books: Book[]; onScan: () => void; onImport: () => void; onLibrary: (filter?: 'draft' | 'dup') => void; onExport: () => void; onOpen: (b: Book) => void;
}) {
  const stats = useMemo(() => {
    const dups = duplicateIds(books);
    return {
      total: books.length,
      validated: books.filter((b) => b.status === 'validated').length,
      draft: books.filter((b) => b.status === 'draft').length,
      dups: dups.size,
      today: books.filter((b) => new Date(b.scannedAt).toDateString() === new Date().toDateString()).length,
    };
  }, [books]);
  const recent = useMemo(() => [...books].sort((a, b) => b.scannedAt - a.scannedAt).slice(0, 12), [books]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      {/* En-tête */}
      <section className="relative overflow-hidden rounded-3xl bg-navy-900 px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[.2em] text-teal-400">Bibliothèque numérique</p>
            <div className="mt-3 flex items-end gap-3">
              <span className="text-6xl font-bold tracking-tight tabular-nums">{stats.total}</span>
              <span className="pb-2 text-lg text-navy-200">livre{stats.total > 1 ? 's' : ''} scanné{stats.total > 1 ? 's' : ''}</span>
            </div>
            <p className="mt-2 max-w-lg text-navy-200">Photographiez une couverture : titre, auteur, éditeur, année et ISBN sont extraits automatiquement, en français, arabe ou anglais.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
            <button onClick={onScan} className="btn-accent px-6 py-4 text-base"><Camera className="size-5" /> Scanner une couverture</button>
            <button onClick={onImport} className="btn bg-white/10 px-6 py-4 text-base text-white hover:bg-white/15"><ImageUp className="size-5" /> Importer une image</button>
          </div>
        </div>
      </section>

      {/* Statistiques */}
      <section className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: 'Validés', value: stats.validated, icon: CheckCircle2, tone: 'text-teal-600 bg-teal-50', onClick: () => onLibrary() },
          { label: 'À vérifier', value: stats.draft, icon: Clock, tone: 'text-amber-600 bg-amber-50', onClick: () => onLibrary('draft') },
          { label: 'Doublons possibles', value: stats.dups, icon: Copy, tone: 'text-rose-600 bg-rose-50', onClick: () => onLibrary('dup') },
          { label: "Scannés aujourd'hui", value: stats.today, icon: ScanLine, tone: 'text-navy-600 bg-navy-100', onClick: () => onLibrary() },
        ].map(({ label, value, icon: Icon, tone, onClick }) => (
          <button key={label} onClick={onClick} className="card flex items-center gap-4 p-4 text-left transition hover:-translate-y-0.5 sm:p-5">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
            <span>
              <span className="block text-2xl font-bold tabular-nums">{value}</span>
              <span className="block text-sm text-navy-500">{label}</span>
            </span>
          </button>
        ))}
      </section>

      {/* Actions */}
      <section className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4">
        <button onClick={() => onLibrary()} className="card group flex items-center gap-4 p-5 text-left transition hover:ring-teal-500/40">
          <span className="grid size-12 place-items-center rounded-xl bg-navy-900 text-white"><BookOpen /></span>
          <span className="flex-1"><span className="block font-semibold">Ma bibliothèque</span><span className="text-sm text-navy-500">Rechercher, trier, corriger, détecter les doublons</span></span>
        </button>
        <button onClick={onExport} className="card group flex items-center gap-4 p-5 text-left transition hover:ring-teal-500/40">
          <span className="grid size-12 place-items-center rounded-xl bg-teal-500 text-white"><FileSpreadsheet /></span>
          <span className="flex-1"><span className="block font-semibold">Exporter le catalogue</span><span className="text-sm text-navy-500">Microsoft Excel (.xlsx) ou Word (.docx), tableau ou liste</span></span>
        </button>
      </section>

      {/* Derniers scans */}
      {recent.length > 0 && (
        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between">
            <h2 className="text-lg font-bold">Derniers scans</h2>
            <span className="text-sm text-navy-500">{formatDateTime(recent[0].scannedAt)}</span>
          </div>
          <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {recent.map((b) => <Thumb key={b.id} book={b} onClick={() => onOpen(b)} />)}
          </div>
        </section>
      )}
    </div>
  );
}
