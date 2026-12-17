import type { ReactNode } from 'react';
import { BookOpen, Camera, FileSpreadsheet, LayoutDashboard, Settings } from 'lucide-react';

export type View = 'home' | 'scan' | 'library' | 'settings';

const NAV: { id: View | 'export'; label: string; icon: typeof Camera }[] = [
  { id: 'home', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'scan', label: 'Scanner', icon: Camera },
  { id: 'library', label: 'Ma bibliothèque', icon: BookOpen },
  { id: 'export', label: 'Exporter', icon: FileSpreadsheet },
  { id: 'settings', label: 'Réglages', icon: Settings },
];

export function Logo({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <img src="./favicon.svg" alt="" className="size-9" />
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight">BookCover</div>
        <div className="text-[11px] font-semibold uppercase tracking-[.18em] text-teal-400">Scanner AI</div>
      </div>
    </div>
  );
}

export function Layout({ view, onNav, onExport, children, queueCount }: {
  view: View; onNav: (v: View) => void; onExport: () => void; children: ReactNode; queueCount: number;
}) {
  const go = (id: View | 'export') => (id === 'export' ? onExport() : onNav(id));
  return (
    <div className="flex h-full">
      {/* Barre latérale (tablette / ordinateur) */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy-900 px-4 py-6 text-white md:flex" style={{ paddingTop: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)) + 1.5rem)' }}>
        <Logo className="px-2" />
        <nav className="mt-10 flex flex-col gap-1">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => go(id)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${view === id ? 'bg-white/10 text-white' : 'text-navy-200 hover:bg-white/5 hover:text-white'}`}>
              <Icon className={`size-5 ${view === id ? 'text-teal-400' : ''}`} />
              {label}
              {id === 'scan' && queueCount > 0 && <span className="ml-auto rounded-full bg-teal-500 px-2 text-xs font-bold">{queueCount}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-auto rounded-xl bg-white/5 p-4 text-xs leading-relaxed text-navy-200">
          Photographier → Reconnaître → Vérifier → Enregistrer → Exporter.
          <div className="mt-2 text-navy-300">Vos données restent dans ce navigateur.</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white md:hidden" style={{ paddingTop: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)) + 0.75rem)' }}>
          <Logo />
          <button onClick={() => onNav('settings')} className="rounded-lg p-2 text-navy-200 hover:bg-white/10" aria-label="Réglages"><Settings className="size-5" /></button>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-20 md:pb-0">{children}</main>
        {/* Navigation basse (smartphone) */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-navy-100 bg-white/95 backdrop-blur md:hidden">
          {NAV.filter((n) => n.id !== 'settings').map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => go(id)} className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${view === id ? 'text-navy-900' : 'text-navy-400'}`}>
              <Icon className={`size-5 ${view === id ? 'text-teal-500' : ''}`} />
              {label.replace('Tableau de bord', 'Accueil').replace('Ma bibliothèque', 'Bibliothèque')}
              {id === 'scan' && queueCount > 0 && <span className="absolute right-[28%] top-1.5 rounded-full bg-teal-500 px-1.5 text-[10px] font-bold text-white">{queueCount}</span>}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
