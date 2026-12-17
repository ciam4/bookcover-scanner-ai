import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCheck, CheckSquare, Copy, FileSpreadsheet, LayoutGrid, List, ListOrdered, Plus, Search, Square, Trash2, X } from 'lucide-react';
import { db, renumber } from '../db';
import type { Book } from '../types';
import { duplicateIds } from '../lib/duplicates';
import { formatIsbn } from '../lib/isbn';
import { formatDate, norm } from '../lib/text';
import { Empty, useBlobUrl, useConfirm, useToast } from './ui';

export type SortKey = 'number' | 'title' | 'author' | 'publisher' | 'scannedAt';
export type StatusFilter = 'all' | 'validated' | 'draft' | 'dup';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'number', label: 'Numéro' },
  { key: 'title', label: 'Titre' },
  { key: 'author', label: 'Auteur' },
  { key: 'publisher', label: 'Éditeur' },
  { key: 'scannedAt', label: 'Date de numérisation' },
];

export function sortBooks(list: Book[], key: SortKey, desc = false) {
  const coll = new Intl.Collator(['fr', 'ar', 'en'], { sensitivity: 'base', numeric: true });
  const out = [...list].sort((a, b) => {
    if (key === 'number') return a.number - b.number;
    if (key === 'scannedAt') return a.scannedAt - b.scannedAt;
    const av = (a[key] || '').trim(), bv = (b[key] || '').trim();
    if (!av && bv) return 1;
    if (av && !bv) return -1;
    return coll.compare(av, bv) || a.number - b.number;
  });
  return desc ? out.reverse() : out;
}

function Cover({ book, className }: { book: Book; className: string }) {
  const url = useBlobUrl(book.thumb);
  return (
    <div className={`overflow-hidden bg-navy-100 ${className}`}>
      {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-navy-300"><BookOpen className="size-5" /></div>}
    </div>
  );
}

export function Library({ books, onOpen, onExport, onAdd, initialFilter }: {
  books: Book[];
  onOpen: (b: Book) => void;
  onExport: (ids: number[], visibleIds: number[]) => void;
  onAdd: () => void;
  initialFilter?: StatusFilter;
}) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>(initialFilter ?? 'all');
  const [publisher, setPublisher] = useState('');
  const [sort, setSort] = useState<SortKey>(() => (localStorage.getItem('lib-sort') as SortKey) || 'number');
  const [desc, setDesc] = useState(false);
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem('lib-view') as 'grid' | 'list') || (window.innerWidth < 640 ? 'list' : 'grid'));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [limit, setLimit] = useState(80);

  useEffect(() => { if (initialFilter) setStatus(initialFilter); }, [initialFilter]);
  useEffect(() => { localStorage.setItem('lib-sort', sort); }, [sort]);
  useEffect(() => { localStorage.setItem('lib-view', view); }, [view]);

  const dups = useMemo(() => duplicateIds(books), [books]);
  const publishers = useMemo(() => {
    const m = new Map<string, number>();
    books.forEach((b) => b.publisher && m.set(b.publisher, (m.get(b.publisher) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }, [books]);

  const filtered = useMemo(() => {
    const terms = norm(q).split(' ').filter(Boolean);
    let list = books.filter((b) => {
      if (status === 'validated' && b.status !== 'validated') return false;
      if (status === 'draft' && b.status !== 'draft') return false;
      if (status === 'dup' && !dups.has(b.id!)) return false;
      if (publisher && b.publisher !== publisher) return false;
      if (!terms.length) return true;
      const hay = norm(`${b.number} ${b.title} ${b.subtitle} ${b.author} ${b.publisher} ${b.collection} ${b.year} ${b.isbn} ${b.notes}`);
      return terms.every((t) => hay.includes(t));
    });
    list = sortBooks(list, sort, desc);
    return list;
  }, [books, q, status, publisher, sort, desc, dups]);

  const visible = filtered.slice(0, limit);
  const allSelected = filtered.length > 0 && filtered.every((b) => selected.has(b.id!));
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selIds = [...selected].filter((id) => books.some((b) => b.id === id));

  const counts = {
    all: books.length,
    validated: books.filter((b) => b.status === 'validated').length,
    draft: books.filter((b) => b.status === 'draft').length,
    dup: dups.size,
  };

  if (!books.length) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        <h1 className="text-2xl font-bold">Ma bibliothèque</h1>
        <Empty icon={<BookOpen />} title="Aucun livre pour l'instant" text="Scannez votre première couverture ou ajoutez un livre manuellement." action={<button className="btn-outline" onClick={onAdd}><Plus className="size-4" /> Ajouter manuellement</button>} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold">Ma bibliothèque <span className="text-base font-medium text-navy-400">({books.length})</span></h1>
        <button className="btn-outline" onClick={onAdd}><Plus className="size-4" /> <span className="hidden sm:inline">Ajouter</span></button>
        <button className="btn-accent" onClick={() => onExport(selIds, filtered.map((b) => b.id!))}><FileSpreadsheet className="size-4" /> Exporter{selIds.length ? ` (${selIds.length})` : ''}</button>
      </div>

      {/* Recherche & filtres */}
      <div className="sticky top-0 z-20 -mx-4 mt-5 bg-navy-50/95 px-4 pb-3 pt-2 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-navy-300" />
          <input dir="auto" className="input h-12 pl-11 pr-10" placeholder="Rechercher titre, auteur, éditeur, ISBN…" value={q} onChange={(e) => { setQ(e.target.value); setLimit(80); }} />
          {q && <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-navy-400 hover:bg-navy-100" onClick={() => setQ('')} aria-label="Effacer"><X className="size-4" /></button>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {([['all', 'Tous'], ['validated', 'Validés'], ['draft', 'À vérifier'], ['dup', 'Doublons']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setStatus(k)} className={`chip border px-3 py-1.5 text-sm ${status === k ? 'border-navy-900 bg-navy-900 text-white' : 'border-navy-200 bg-white text-navy-600 hover:border-navy-300'}`}>
              {k === 'dup' && <Copy className="size-3.5" />}{label} <span className="opacity-60">{counts[k]}</span>
            </button>
          ))}
          {publishers.length > 1 && (
            <select className="input w-auto py-1.5 text-sm" value={publisher} onChange={(e) => setPublisher(e.target.value)} aria-label="Filtrer par éditeur">
              <option value="">Tous les éditeurs</option>
              {publishers.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          )}
          <div className="ml-auto flex items-center gap-1">
            <select className="input w-auto py-1.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Trier par">
              {SORTS.map((s) => <option key={s.key} value={s.key}>Trier : {s.label}</option>)}
            </select>
            <button className="btn-ghost px-2.5 py-2 text-xs" onClick={() => setDesc(!desc)} title="Inverser l'ordre">{desc ? 'Z→A' : 'A→Z'}</button>
            <button className={`rounded-lg p-2 ${view === 'grid' ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-400'}`} onClick={() => setView('grid')} aria-label="Grille"><LayoutGrid className="size-4" /></button>
            <button className={`rounded-lg p-2 ${view === 'list' ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-400'}`} onClick={() => setView('list')} aria-label="Liste"><List className="size-4" /></button>
          </div>
        </div>
        {/* Barre de sélection */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <button className="btn-ghost px-2 py-1.5" onClick={() => setSelected(allSelected ? new Set() : new Set(filtered.map((b) => b.id!)))}>
            {allSelected ? <CheckSquare className="size-4 text-teal-600" /> : <Square className="size-4" />} {allSelected ? 'Tout désélectionner' : `Tout sélectionner (${filtered.length})`}
          </button>
          {selIds.length > 0 && (
            <>
              <span className="font-semibold">{selIds.length} sélectionné{selIds.length > 1 ? 's' : ''}</span>
              <button className="btn-ghost px-2 py-1.5" onClick={async () => { await db.books.where('id').anyOf(selIds).modify({ status: 'validated', updatedAt: Date.now() }); toast('Marqués comme validés.'); }}><CheckCheck className="size-4" /> Valider</button>
              <button className="btn-danger px-2 py-1.5" onClick={async () => {
                if (!(await confirm(`Supprimer ${selIds.length} livre(s) ? Cette action est définitive.`))) return;
                await db.books.bulkDelete(selIds); setSelected(new Set()); toast(`${selIds.length} livre(s) supprimé(s).`);
              }}><Trash2 className="size-4" /> Supprimer</button>
              <button className="btn-ghost px-2 py-1.5" onClick={() => setSelected(new Set())}><X className="size-4" /> Annuler</button>
            </>
          )}
          <div className="flex-1" />
          <button className="btn-ghost px-2 py-1.5 text-xs" title="Renuméroter de 1 à N dans l'ordre affiché" onClick={async () => {
            if (q || status !== 'all' || publisher) { toast('Retirez la recherche et les filtres pour renuméroter toute la bibliothèque.', 'info'); return; }
            if (!(await confirm(`Renuméroter les ${books.length} livres de 1 à ${books.length} selon le tri « ${SORTS.find((s) => s.key === sort)?.label} » ?`, false))) return;
            await renumber(filtered.map((b) => b.id!)); toast('Numérotation mise à jour.');
          }}><ListOrdered className="size-4" /> Renuméroter</button>
        </div>
      </div>

      {!filtered.length ? (
        <Empty icon={<Search />} title="Aucun résultat" text="Essayez d'autres mots-clés ou retirez les filtres." />
      ) : view === 'grid' ? (
        <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {visible.map((b) => {
            const sel = selected.has(b.id!);
            return (
              <div key={b.id} className={`card group relative overflow-hidden transition hover:-translate-y-0.5 ${sel ? 'ring-2 ring-teal-500' : ''}`}>
                <button className="block w-full text-left" onClick={() => onOpen(b)}>
                  <div className="relative">
                    <Cover book={b} className="aspect-[2/3] w-full" />
                    <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
                      {b.status === 'draft' && <span className="chip bg-amber-100 text-amber-800">À vérifier</span>}
                      {dups.has(b.id!) && <span className="chip bg-rose-100 text-rose-700">Doublon ?</span>}
                    </div>
                  </div>
                  <div className="p-3">
                    <div dir="auto" className="line-clamp-2 text-sm font-semibold leading-snug">{b.title || 'Sans titre'}</div>
                    <div dir="auto" className="mt-0.5 truncate text-xs text-navy-500">{b.author || '—'}</div>
                    <div dir="auto" className="truncate text-xs text-navy-400">{[b.publisher, b.year].filter(Boolean).join(' · ')}</div>
                  </div>
                </button>
                <span className="absolute left-2 top-2 rounded-md bg-navy-900/80 px-1.5 py-0.5 text-[11px] font-bold text-white">n° {b.number}</span>
                <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
                  <button onClick={() => toggle(b.id!)} aria-label="Sélectionner" className={`grid size-7 place-items-center rounded-lg shadow ${sel ? 'bg-teal-500 text-white' : 'bg-white/90 text-navy-400 opacity-100 sm:opacity-0 sm:group-hover:opacity-100'}`}>
                    {sel ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card mt-2 divide-y divide-navy-100 overflow-hidden">
          {visible.map((b) => {
            const sel = selected.has(b.id!);
            return (
              <div key={b.id} className={`flex items-center gap-3 px-3 py-2.5 transition hover:bg-navy-50 sm:px-4 ${sel ? 'bg-teal-50/60' : ''}`}>
                <button onClick={() => toggle(b.id!)} aria-label="Sélectionner" className="p-1 text-navy-400">{sel ? <CheckSquare className="size-5 text-teal-600" /> : <Square className="size-5" />}</button>
                <span className="w-10 shrink-0 text-center text-sm font-bold tabular-nums text-navy-400">{b.number}</span>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(b)}>
                  <Cover book={b} className="h-14 w-10 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <div dir="auto" className="truncate font-semibold">{b.title || 'Sans titre'}</div>
                    <div dir="auto" className="truncate text-sm text-navy-500">{[b.author, b.publisher, b.year].filter(Boolean).join(' · ') || '—'}</div>
                  </div>
                  <div className="hidden shrink-0 text-right text-xs text-navy-400 md:block">
                    <div className="font-mono">{b.isbn ? formatIsbn(b.isbn) : ''}</div>
                    <div>{formatDate(b.scannedAt)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {b.status === 'draft' && <span className="chip bg-amber-100 text-amber-800">À vérifier</span>}
                    {dups.has(b.id!) && <span className="chip bg-rose-100 text-rose-700">Doublon ?</span>}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}
      {filtered.length > limit && (
        <div className="mt-6 text-center"><button className="btn-outline" onClick={() => setLimit(limit + 120)}>Afficher plus ({filtered.length - limit} restants)</button></div>
      )}
      {dialog}
    </div>
  );
}
