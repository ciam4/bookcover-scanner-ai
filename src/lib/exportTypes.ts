export type ExportLayout = 'table' | 'list';
export interface ExportOptions {
  layout: ExportLayout;
  extraColumns: boolean; // sous-titre, collection, date de numérisation
  title: string;
}
export const CATALOG_TITLE = 'CATALOGUE DES LIVRES SCANNÉS';
