import { useMemo } from 'react';
import { db } from '../db';
import type { Book } from '../types';
import { EMPTY_FIELDS } from '../types';
import { addBook } from '../db';
import { formatDateTime } from '../lib/text';
import { ReviewForm } from './ReviewForm';
import { Modal, useBlobUrl, useConfirm, useToast } from './ui';

/** Fiche d'un livre existant (modification / suppression) ou ajout manuel. */
export function BookEditor({ book, isNew, books, onClose }: { book: Book | null; isNew: boolean; books: Book[]; onClose: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const url = useBlobUrl(book?.cover);
  const initial = useMemo(() => ({
    fields: book ? { title: book.title, subtitle: book.subtitle, author: book.author, publisher: book.publisher, collection: book.collection, year: book.year, isbn: book.isbn } : EMPTY_FIELDS,
    language: book?.language ?? 'fr',
    notes: book?.notes ?? '',
  }), [book]);
  const open = isNew || !!book;

  return (
    <Modal open={open} onClose={onClose} title={isNew ? 'Ajouter un livre manuellement' : `Livre n° ${book?.number}`} wide>
      {book && !isNew && (
        <p className="-mt-2 mb-4 text-xs text-navy-400">
          Numérisé le {formatDateTime(book.scannedAt)} · {book.source === 'ai' ? 'OCR + IA' : book.source === 'ocr' ? 'OCR' : 'saisie manuelle'}
          {book.status === 'draft' && <span className="chip ml-2 bg-amber-100 text-amber-800">À vérifier</span>}
        </p>
      )}
      <ReviewForm
        imageUrl={url}
        initial={initial}
        rawText={book?.rawText}
        books={books}
        excludeId={book?.id}
        primaryLabel={isNew ? 'Enregistrer' : book?.status === 'draft' ? 'Valider et enregistrer' : 'Enregistrer'}
        onSave={async (v) => {
          if (isNew) {
            const now = Date.now();
            await addBook({ ...v.fields, language: v.language, notes: v.notes, status: 'validated', source: 'manual', confidence: 100, rawText: '', scannedAt: now, updatedAt: now });
            toast(`« ${v.fields.title} » ajouté.`);
          } else if (book?.id) {
            await db.books.update(book.id, { ...v.fields, language: v.language, notes: v.notes, status: 'validated', updatedAt: Date.now() });
            toast('Modifications enregistrées.');
          }
          onClose();
        }}
        onDelete={!isNew && book?.id ? async () => {
          if (!(await confirm(`Supprimer « ${book.title || 'ce livre'} » ?`))) return;
          await db.books.delete(book.id!);
          toast('Livre supprimé.');
          onClose();
        } : undefined}
        onCancel={onClose}
      />
      {dialog}
    </Modal>
  );
}
