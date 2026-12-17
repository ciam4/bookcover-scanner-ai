import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, List, Loader2, Table2 } from 'lucide-react';
import type { Book } from '../types';
import { CATALOG_TITLE, type ExportLayout } from '../lib/exportTypes';
import { sortBooks, type SortKey } from './Library';
import { Modal, Toggle, useToast } from './ui';

type Scope = 'all' | 'selected' | 'filtered' | 'validated';

export function ExportDialog({ open, onClose, books, selectedIds, filteredIds }: {
  open: boolean; onClose: () => void; books: Book[]; selectedIds: number[]; filteredIds?: number[];
}) {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('all');
  const [format, setFormat] = useState<'xlsx' | 'docx'>('xlsx');
  const [layout, setLayout] = useState<ExportLayout>('table');
  const [extra, setExtra] = useState(false);
  const [sort, setSort] = useState<SortKey>('number');
  const [title, setTitle] = useState(CATALOG_TITLE);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) setScope(selectedIds.length ? 'selected' : 'all'); }, [open, selectedIds.length]);

  const list = useMemo(() => {
    let l = books;
    if (scope === 'selected') l = books.filter((b) => selectedIds.includes(b.id!));
    else if (scope === 'filtered' && filteredIds) l = books.filter((b) => filteredIds.includes(b.id!));
    else if (scope === 'validated') l = books.filter((b) => b.status === 'validated');
    return sortBooks(l, sort);
  }, [books, scope, selectedIds, filteredIds, sort]);

  const opt = (active: boolean) => `flex flex-1 items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${active ? 'border-teal-500 bg-teal-50/60' : 'border-navy-100 hover:border-navy-200'}`;

  return (
    <Modal open={open} onClose={onClose} title="Exporter le catalogue">
      <div className="space-y-5">
        <div>
          <div className="label">Format</div>
          <div className="flex gap-2">
            <button className={opt(format === 'xlsx')} onClick={() => setFormat('xlsx')}>
              <FileSpreadsheet className="size-7 text-emerald-600" /><span><b className="block text-sm">Excel</b><span className="text-xs text-navy-500">.xlsx</span></span>
            </button>
            <button className={opt(format === 'docx')} onClick={() => setFormat('docx')}>
              <FileText className="size-7 text-sky-600" /><span><b className="block text-sm">Word</b><span className="text-xs text-navy-500">.docx</span></span>
            </button>
          </div>
        </div>
        <div>
          <div className="label">Présentation</div>
          <div className="flex gap-2">
            <button className={opt(layout === 'table')} onClick={() => setLayout('table')}><Table2 className="size-5 text-navy-500" /><b className="text-sm">Tableau</b></button>
            <button className={opt(layout === 'list')} onClick={() => setLayout('list')}><List className="size-5 text-navy-500" /><b className="text-sm">Liste</b></button>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ex-scope">Livres</label>
            <select id="ex-scope" className="input" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
              <option value="all">Tous les livres ({books.length})</option>
              <option value="validated">Validés uniquement ({books.filter((b) => b.status === 'validated').length})</option>
              {selectedIds.length > 0 && <option value="selected">Sélectionnés ({selectedIds.length})</option>}
              {filteredIds && filteredIds.length !== books.length && <option value="filtered">Résultats affichés ({filteredIds.length})</option>}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-sort">Classement</label>
            <select id="ex-sort" className="input" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="number">Par numéro</option>
              <option value="title">Par titre</option>
              <option value="author">Par auteur</option>
              <option value="publisher">Par éditeur</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ex-title">Titre du document</label>
          <input id="ex-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <Toggle checked={extra} onChange={setExtra} label="Colonnes supplémentaires" hint="Sous-titre, collection et date de numérisation." />
        <p className="text-xs text-navy-400">Colonnes : N°, Titre, Auteur, Éditeur, Année d'édition, ISBN. Les textes arabes sont alignés à droite en écriture RTL.</p>
        <button className="btn-accent w-full py-3.5 text-base" disabled={!list.length || busy} onClick={async () => {
          setBusy(true);
          try {
            const { exportCatalog } = await import('../lib/export');
            const where = await exportCatalog(list, format, { layout, extraColumns: extra, title: title.trim() || CATALOG_TITLE });
            toast(`Catalogue ${format === 'xlsx' ? 'Excel' : 'Word'} généré (${list.length} livres). ${where}`);
            onClose();
          } catch (e) { toast(`Échec de l'export : ${(e as Error).message}`, 'error'); }
          finally { setBusy(false); }
        }}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : format === 'xlsx' ? <FileSpreadsheet className="size-5" /> : <FileText className="size-5" />}
          Exporter {list.length} livre{list.length > 1 ? 's' : ''} vers {format === 'xlsx' ? 'Excel' : 'Word'}
        </button>
      </div>
    </Modal>
  );
}
