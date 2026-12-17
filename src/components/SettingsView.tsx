import { useEffect, useRef, useState } from 'react';
import { Database, Download, KeyRound, Languages, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import { db, saveSettings, type AppSettings } from '../db';
import { Toggle, useConfirm, useToast } from './ui';

const LANGS = [
  { code: 'fra', label: 'Français' },
  { code: 'ara', label: 'العربية — Arabe' },
  { code: 'eng', label: 'English — Anglais' },
];

export function SettingsView({ settings, onChange }: { settings: AppSettings; onChange: (s: AppSettings) => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [testing, setTesting] = useState(false);
  const [usage, setUsage] = useState<string>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<AppSettings>) => { const s = { ...settings, ...patch }; onChange(s); saveSettings(s); };

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} Mo utilisés`);
    });
    navigator.storage?.persist?.();
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <h1 className="text-2xl font-bold">Réglages</h1>

      <section className="card mt-6 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold"><Languages className="size-5 text-teal-500" /> Reconnaissance de texte (OCR)</h2>
        <p className="mt-1 text-sm text-navy-500">Langues analysées. Moins de langues = OCR plus rapide et plus précis. Les modèles sont inclus dans l'application (fonctionne hors-ligne).</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {LANGS.map((l) => {
            const on = settings.ocrLangs.includes(l.code);
            return (
              <button key={l.code} onClick={() => {
                const next = on ? settings.ocrLangs.filter((c) => c !== l.code) : [...settings.ocrLangs, l.code];
                if (next.length) set({ ocrLangs: next });
              }} className={`chip border px-3.5 py-1.5 text-sm ${on ? 'border-teal-500 bg-teal-50 text-teal-700' : 'border-navy-200 bg-white text-navy-600'}`}>
                {l.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 divide-y divide-navy-100">
          <Toggle checked={settings.autoCrop} onChange={(v) => set({ autoCrop: v })} label="Détection automatique des contours" hint="Repère et recadre la couverture dès la prise de vue." />
          <Toggle checked={settings.smartCase} onChange={(v) => set({ smartCase: v })} label="Corriger les MAJUSCULES" hint="« L'ÉTRANGER » devient « L'Étranger »." />
          <Toggle checked={settings.isbnLookup} onChange={(v) => set({ isbnLookup: v })} label="Compléter via l'ISBN (en ligne)" hint="Interroge Open Library puis Google Books pour remplir les champs vides." />
        </div>
      </section>

      <section className="card mt-6 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-5 text-teal-500" /> Intelligence artificielle (Claude)</h2>
        <p className="mt-1 text-sm text-navy-500">
          Optionnel. L'IA lit la photo et le texte OCR pour corriger et structurer les informations, avec une précision bien supérieure — notamment pour l'arabe et les couvertures graphiques. Sans clé, l'analyse locale est utilisée.
        </p>
        <Toggle checked={settings.aiEnabled} onChange={(v) => set({ aiEnabled: v })} label="Structurer avec l'IA" hint="Nécessite une clé API Anthropic et une connexion Internet." />
        <label className="label mt-2" htmlFor="apikey">Clé API Anthropic</label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-navy-300" />
            <input id="apikey" type="password" autoComplete="off" className="input pl-9" placeholder="sk-ant-…" value={settings.apiKey} onChange={(e) => set({ apiKey: e.target.value.trim() })} />
          </div>
          <button className="btn-outline" disabled={!settings.apiKey || testing} onClick={async () => {
            setTesting(true);
            try { const { testApiKey } = await import('../lib/ai'); await testApiKey(settings.apiKey); toast('Clé valide : IA prête.'); }
            catch (e) { toast(`Clé refusée : ${(e as Error).message}`, 'error'); }
            finally { setTesting(false); }
          }}>{testing ? <Loader2 className="size-4 animate-spin" /> : 'Tester'}</button>
        </div>
        <p className="mt-2 text-xs text-navy-400">La clé est stockée uniquement dans ce navigateur et envoyée directement à l'API Anthropic. Créez-en une sur platform.claude.com. Chaque analyse est facturée sur votre compte Anthropic.</p>
      </section>

      <section className="card mt-6 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold"><Database className="size-5 text-teal-500" /> Données {usage && <span className="ml-auto text-sm font-normal text-navy-400">{usage}</span>}</h2>
        <p className="mt-1 text-sm text-navy-500">Les livres et images sont enregistrés localement (IndexedDB). Faites des sauvegardes régulières pour les conserver ou les transférer vers un autre appareil.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-outline" onClick={async () => toast(await (await import('../lib/export')).exportBackup(await db.books.toArray(), true), 'info')}><Download className="size-4" /> Sauvegarde complète (avec images)</button>
          <button className="btn-outline" onClick={async () => toast(await (await import('../lib/export')).exportBackup(await db.books.toArray(), false), 'info')}><Download className="size-4" /> Sauvegarde légère</button>
          <button className="btn-outline" onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Restaurer</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            try {
              const items = await (await import('../lib/export')).parseBackup(f);
              if (!(await confirm(`Ajouter ${items.length} livre(s) de la sauvegarde à la bibliothèque ?`, false))) return;
              await db.books.bulkAdd(items as never[]);
              const max = Math.max(0, ...items.map((b) => b.number));
              const cur = Number((await db.settings.get('counter'))?.value ?? 0);
              await db.settings.put({ key: 'counter', value: Math.max(cur, max) });
              toast(`${items.length} livre(s) restauré(s).`);
            } catch (err) { toast((err as Error).message, 'error'); }
          }} />
          <button className="btn-danger" onClick={async () => {
            if (!(await confirm('Supprimer définitivement tous les livres de la bibliothèque ? Pensez à faire une sauvegarde avant.'))) return;
            await db.books.clear();
            await db.settings.put({ key: 'counter', value: 0 });
            toast('Bibliothèque vidée.');
          }}><Trash2 className="size-4" /> Tout supprimer</button>
        </div>
      </section>
      {dialog}
    </div>
  );
}
