import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_SETTINGS, loadSettings, type AppSettings } from './db';
import type { Book, Capture } from './types';
import { createCapture } from './lib/pipeline';
import { warmUpOcr } from './lib/ocr';
import { Layout, type View } from './components/Layout';
import { Dashboard } from './components/Dashboard';
import { ScanScreen } from './components/ScanScreen';
import { Library, type StatusFilter } from './components/Library';
import { SettingsView } from './components/SettingsView';
import { ExportDialog } from './components/ExportDialog';
import { BookEditor } from './components/BookEditor';
import { useToast } from './components/ui';
import { isNative } from './lib/save';

export default function App() {
  const toast = useToast();
  const books = useLiveQuery(() => db.books.toArray(), [], [] as Book[]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [view, setView] = useState<View>(() => (location.hash.slice(1) as View) || 'home');
  const [queue, setQueue] = useState<Capture[]>([]);
  const [libFilter, setLibFilter] = useState<StatusFilter | undefined>();
  const [scanKey, setScanKey] = useState(0);
  const [scanStage, setScanStage] = useState<'camera' | 'adjust'>('camera');
  const [exportState, setExportState] = useState<{ open: boolean; selected: number[]; filtered?: number[] }>({ open: false, selected: [] });
  const [editing, setEditing] = useState<{ book: Book | null; isNew: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { loadSettings().then((s) => { setSettings(s); warmUpOcr(s.ocrLangs); }); }, []);
  useEffect(() => {
    const valid: View[] = ['home', 'scan', 'library', 'settings'];
    if (!valid.includes(view)) setView('home');
    history.replaceState(null, '', `#${view}`);
  }, [view]);
  useEffect(() => {
    const onHash = () => { const v = location.hash.slice(1) as View; if (v) setView(v); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Bouton « retour » d'Android : ferme la fenêtre ouverte, sinon revient à l'accueil, sinon quitte
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    if (!isNative()) return;
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App: CapApp }) => {
      CapApp.addListener('backButton', () => {
        if (document.querySelector('[role=dialog]')) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        } else if (viewRef.current !== 'home') {
          setView('home');
        } else {
          CapApp.exitApp();
        }
      }).then((h) => { remove = () => h.remove(); });
    });
    return () => remove?.();
  }, []);

  const nav = (v: View) => {
    if (v === 'scan') { setScanStage('camera'); setScanKey((k) => k + 1); }
    if (v === 'library') setLibFilter(undefined);
    setView(v);
    document.querySelector('main')?.scrollTo(0, 0);
  };

  const importFiles = async (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|bmp)$/i.test(f.name));
    if (!list.length) return;
    const caps: Capture[] = [];
    for (const f of list) {
      try { caps.push(await createCapture(f, f.name, settings.autoCrop)); }
      catch { toast(`Image illisible : ${f.name}`, 'error'); }
    }
    if (!caps.length) return;
    setQueue((q) => [...q, ...caps]);
    if (view !== 'scan') { setScanStage('adjust'); setScanKey((k) => k + 1); setView('scan'); }
    if (caps.length > 1) toast(`${caps.length} images importées : vérifiez-les une à une ou lancez « Analyser tout le lot ».`, 'info');
  };

  return (
    <>
      <Layout view={view} onNav={nav} queueCount={queue.length} onExport={() => setExportState({ open: true, selected: [] })}>
        {view === 'home' && (
          <Dashboard books={books} onScan={() => nav('scan')} onImport={() => fileRef.current?.click()}
            onLibrary={(f) => { setLibFilter(f); setView('library'); }} onExport={() => setExportState({ open: true, selected: [] })}
            onOpen={(b) => setEditing({ book: b, isNew: false })} />
        )}
        {view === 'scan' && (
          <ScanScreen key={scanKey} queue={queue} setQueue={setQueue} settings={settings} books={books} initialStage={scanStage}
            onImportClick={() => fileRef.current?.click()}
            onDone={(f) => { setLibFilter(f); setView('library'); }} />
        )}
        {view === 'library' && (
          <Library books={books} initialFilter={libFilter} onOpen={(b) => setEditing({ book: b, isNew: false })}
            onAdd={() => setEditing({ book: null, isNew: true })}
            onExport={(sel, filtered) => setExportState({ open: true, selected: sel, filtered })} />
        )}
        {view === 'settings' && <SettingsView settings={settings} onChange={(s) => { setSettings(s); warmUpOcr(s.ocrLangs); }} />}
      </Layout>

      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { importFiles(e.target.files); e.target.value = ''; }} />
      <ExportDialog open={exportState.open} onClose={() => setExportState({ open: false, selected: [] })} books={books}
        selectedIds={exportState.selected} filteredIds={exportState.filtered} />
      {editing && (
        <BookEditor book={editing.book} isNew={editing.isNew} books={books} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
