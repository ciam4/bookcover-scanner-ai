import Dexie, { type Table } from 'dexie';
import type { Book } from './types';

interface Setting { key: string; value: unknown }

class BookDB extends Dexie {
  books!: Table<Book, number>;
  settings!: Table<Setting, string>;
  constructor() {
    super('bookcover-scanner');
    this.version(1).stores({
      books: '++id, number, title, author, publisher, isbn, status, scannedAt',
      settings: 'key',
    });
  }
}

export const db = new BookDB();

export interface AppSettings {
  ocrLangs: string[];       // ex. ['fra','eng','ara']
  aiEnabled: boolean;       // structuration par Claude (vision)
  apiKey: string;           // clé API Anthropic (stockée localement)
  isbnLookup: boolean;      // compléter via Open Library / Google Books
  smartCase: boolean;       // convertir les MAJUSCULES en casse de titre
  autoCrop: boolean;        // recadrage automatique
}

export const DEFAULT_SETTINGS: AppSettings = {
  ocrLangs: ['fra', 'eng', 'ara'],
  aiEnabled: false,
  apiKey: '',
  isbnLookup: true,
  smartCase: true,
  autoCrop: true,
};

export async function loadSettings(): Promise<AppSettings> {
  const row = await db.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<AppSettings>) ?? {}) };
}

export async function saveSettings(s: AppSettings) {
  await db.settings.put({ key: 'app', value: s });
}

/** Numéro automatique : compteur strictement croissant, jamais réutilisé. */
export async function nextBookNumber(): Promise<number> {
  return db.transaction('rw', db.settings, db.books, async () => {
    const row = await db.settings.get('counter');
    const last = await db.books.orderBy('number').last();
    const n = Math.max(Number(row?.value ?? 0), last?.number ?? 0) + 1;
    await db.settings.put({ key: 'counter', value: n });
    return n;
  });
}

export async function addBook(b: Omit<Book, 'number' | 'id'>): Promise<number> {
  const number = await nextBookNumber();
  return db.books.add({ ...b, number });
}

/** Renumérote les livres dans l'ordre donné (1..n). */
export async function renumber(ids: number[]) {
  await db.transaction('rw', db.books, db.settings, async () => {
    for (let i = 0; i < ids.length; i++) await db.books.update(ids[i], { number: i + 1 });
    await db.settings.put({ key: 'counter', value: ids.length });
  });
}
