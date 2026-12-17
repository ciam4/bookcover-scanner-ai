/**
 * Enregistrement d'un fichier généré (Excel, Word, sauvegarde JSON).
 * - Navigateur : téléchargement classique.
 * - Application Android : copie dans Documents/BookCoverScanner, puis feuille de partage
 *   (ouvrir avec Excel/Word, envoyer par WhatsApp ou e-mail, enregistrer sur Drive…).
 */
import { Capacitor } from '@capacitor/core';
import { saveAs } from 'file-saver';

export const isNative = () => Capacitor.isNativePlatform();

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}

/** Renvoie un message décrivant où se trouve le fichier. */
export async function saveBlob(blob: Blob, filename: string): Promise<string> {
  if (!isNative()) {
    saveAs(blob, filename);
    return 'Fichier téléchargé.';
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const data = await blobToBase64(blob);
  let where = '';
  try {
    await Filesystem.writeFile({ path: `BookCoverScanner/${filename}`, data, directory: Directory.Documents, recursive: true });
    where = `Enregistré dans Documents/BookCoverScanner/${filename}.`;
  } catch {
    // Certains appareils refusent l'écriture dans Documents : le partage reste possible
  }
  const tmp = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
  try {
    await Share.share({ title: filename, files: [tmp.uri], dialogTitle: 'Ouvrir, enregistrer ou envoyer le fichier' });
  } catch {
    // Partage annulé par l'utilisateur
  }
  return where || 'Fichier prêt : choisissez où l\'enregistrer dans le menu de partage.';
}
