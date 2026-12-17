/**
 * Export du catalogue :
 *  - Microsoft Excel (.xlsx) via ExcelJS — tableau stylé, filtres, volets figés, RTL pour l'arabe
 *  - Microsoft Word (.docx) via docx — tableau ou liste, texte arabe en RTL
 */
import ExcelJS from 'exceljs';
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, Packer, PageNumber, PageOrientation,
  Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, VerticalAlign,
} from 'docx';
import { saveBlob } from './save';
import type { Book } from '../types';
import { formatIsbn } from './isbn';
import { formatDate, isRTL } from './text';

import type { ExportOptions } from './exportTypes';
export { CATALOG_TITLE } from './exportTypes';
const NAVY = '0B1D3A', TEAL = '14B8A6', LIGHT = 'EEF6F8', GREY = '5B6B82';

interface Col { key: string; label: string; width: number; get: (b: Book) => string }

function columns(extra: boolean): Col[] {
  const cols: Col[] = [
    { key: 'number', label: 'N°', width: 7, get: (b) => String(b.number) },
    { key: 'title', label: 'Titre', width: 42, get: (b) => b.title },
    ...(extra ? [{ key: 'subtitle', label: 'Sous-titre', width: 30, get: (b: Book) => b.subtitle }] : []),
    { key: 'author', label: 'Auteur', width: 28, get: (b) => b.author },
    { key: 'publisher', label: 'Éditeur', width: 24, get: (b) => b.publisher },
    ...(extra ? [{ key: 'collection', label: 'Collection', width: 18, get: (b: Book) => b.collection }] : []),
    { key: 'year', label: "Année d'édition", width: 14, get: (b) => b.year },
    { key: 'isbn', label: 'ISBN', width: 20, get: (b) => (b.isbn ? formatIsbn(b.isbn) : '') },
    ...(extra ? [{ key: 'scannedAt', label: 'Numérisé le', width: 14, get: (b: Book) => formatDate(b.scannedAt) }] : []),
  ];
  return cols;
}

function fileStamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ───────────────────────────── EXCEL ─────────────────────────────

export async function buildExcel(books: Book[], opt: ExportOptions): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BookCover Scanner AI';
  wb.created = new Date();
  const ws = wb.addWorksheet('Catalogue', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: '&L' + opt.title + '&RPage &P / &N' },
  });
  const cols = columns(opt.extraColumns);
  const lastCol = opt.layout === 'table' ? cols.length : 2;

  // Titre
  ws.mergeCells(1, 1, 1, lastCol);
  const t = ws.getCell(1, 1);
  t.value = opt.title;
  t.font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FF' + NAVY } };
  t.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 34;
  ws.mergeCells(2, 1, 2, lastCol);
  const s = ws.getCell(2, 1);
  s.value = `${books.length} livre${books.length > 1 ? 's' : ''} — généré le ${formatDate(Date.now())}`;
  s.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF' + GREY } };
  s.alignment = { horizontal: 'center' };
  ws.getRow(3).height = 6;
  for (let c = 1; c <= lastCol; c++) {
    ws.getCell(3, c).border = { top: { style: 'medium', color: { argb: 'FF' + TEAL } } };
  }

  const thin = { style: 'thin' as const, color: { argb: 'FFD5DEE8' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  if (opt.layout === 'table') {
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
    const header = ws.getRow(4);
    cols.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = c.label;
      cell.font = { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + NAVY } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = border;
    });
    header.height = 24;
    books.forEach((b, r) => {
      const row = ws.getRow(5 + r);
      cols.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        const v = c.get(b);
        cell.value = c.key === 'number' ? b.number : v;
        if (c.key === 'isbn' || c.key === 'year') cell.numFmt = '@';
        const rtl = isRTL(v);
        cell.alignment = {
          vertical: 'top', wrapText: true,
          horizontal: c.key === 'number' || c.key === 'year' ? 'center' : rtl ? 'right' : 'left',
          readingOrder: rtl ? 'rtl' : 'ltr',
        };
        cell.font = { name: 'Calibri', size: 11, bold: c.key === 'title', color: { argb: 'FF1E293B' } };
        cell.border = border;
        if (r % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + LIGHT } };
      });
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + books.length, column: cols.length } };
    ws.views = [{ state: 'frozen', ySplit: 4, xSplit: 0 }];
    ws.pageSetup.printTitlesRow = '4:4';
  } else {
    ws.getColumn(1).width = 22;
    ws.getColumn(2).width = 80;
    let r = 5;
    for (const b of books) {
      ws.mergeCells(r, 1, r, 2);
      const head = ws.getCell(r, 1);
      const rtl = isRTL(b.title);
      head.value = `${b.number}. ${b.title || '(sans titre)'}`;
      head.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF' + NAVY } };
      head.alignment = { horizontal: rtl ? 'right' : 'left', readingOrder: rtl ? 'rtl' : 'ltr' };
      head.border = { bottom: { style: 'thin', color: { argb: 'FF' + TEAL } } };
      r++;
      const rows: [string, string][] = [
        ...(opt.extraColumns && b.subtitle ? [['Sous-titre', b.subtitle] as [string, string]] : []),
        ['Auteur', b.author], ['Éditeur', b.publisher],
        ...(opt.extraColumns && b.collection ? [['Collection', b.collection] as [string, string]] : []),
        ["Année d'édition", b.year], ['ISBN', b.isbn ? formatIsbn(b.isbn) : ''],
        ...(opt.extraColumns ? [['Numérisé le', formatDate(b.scannedAt)] as [string, string]] : []),
      ];
      for (const [label, value] of rows) {
        const l = ws.getCell(r, 1), v = ws.getCell(r, 2);
        l.value = label;
        l.font = { name: 'Calibri', size: 10, color: { argb: 'FF' + GREY } };
        v.value = value || '—';
        v.numFmt = '@';
        const vr = isRTL(value);
        v.alignment = { horizontal: vr ? 'right' : 'left', readingOrder: vr ? 'rtl' : 'ltr', wrapText: true };
        v.font = { name: 'Calibri', size: 11 };
        r++;
      }
      r++;
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ───────────────────────────── WORD ─────────────────────────────

const FONT = { ascii: 'Calibri', hAnsi: 'Calibri', cs: 'Arial', eastAsia: 'Calibri' };

function run(text: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) {
  return new TextRun({ text, font: FONT, rightToLeft: isRTL(text), bold: o.bold, boldComplexScript: o.bold, size: o.size, sizeComplexScript: o.size, color: o.color, italics: o.italics });
}

function para(text: string, o: { bold?: boolean; size?: number; color?: string; align?: 'center' | 'auto'; spacingAfter?: number } = {}) {
  const rtl = isRTL(text);
  return new Paragraph({
    bidirectional: rtl,
    alignment: o.align === 'center' ? AlignmentType.CENTER : rtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
    spacing: { after: o.spacingAfter ?? 0 },
    children: [run(text, o)],
  });
}

export async function buildWord(books: Book[], opt: ExportOptions): Promise<Blob> {
  const cols = columns(opt.extraColumns);
  const landscape = opt.layout === 'table';
  const heading = [
    new Paragraph({
      heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { after: 80 },
      children: [new TextRun({ text: opt.title, font: FONT, bold: true, size: 40, color: NAVY })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 300 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: TEAL, space: 8 } },
      children: [run(`${books.length} livre${books.length > 1 ? 's' : ''} — généré le ${formatDate(Date.now())}`, { italics: true, size: 20, color: GREY })],
    }),
  ];

  let body: (Paragraph | Table)[];
  if (opt.layout === 'table') {
    const total = cols.reduce((s, c) => s + c.width, 0);
    const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'D5DEE8' };
    const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
    const headerRow = new TableRow({
      tableHeader: true,
      children: cols.map((c) => new TableCell({
        width: { size: Math.round((c.width / total) * 100), type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: NAVY, color: 'auto' },
        verticalAlign: VerticalAlign.CENTER, borders,
        margins: { top: 80, bottom: 80, left: 80, right: 80 },
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: c.label, bold: true, color: 'FFFFFF', font: FONT, size: 20 })] })],
      })),
    });
    const rows = books.map((b, i) => new TableRow({
      cantSplit: true,
      children: cols.map((c) => {
        const v = c.get(b);
        return new TableCell({
          width: { size: Math.round((c.width / total) * 100), type: WidthType.PERCENTAGE },
          shading: i % 2 ? { type: ShadingType.CLEAR, fill: LIGHT, color: 'auto' } : undefined,
          borders, margins: { top: 60, bottom: 60, left: 80, right: 80 },
          children: [c.key === 'number' || c.key === 'year'
            ? new Paragraph({ alignment: AlignmentType.CENTER, children: [run(v, { size: 20 })] })
            : para(v, { size: 20, bold: c.key === 'title' })],
        });
      }),
    }));
    body = [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...rows] })];
  } else {
    body = [];
    for (const b of books) {
      const rtl = isRTL(b.title);
      body.push(new Paragraph({
        bidirectional: rtl, keepNext: true,
        alignment: rtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        spacing: { before: 240, after: 80 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: TEAL, space: 2 } },
        children: [
          new TextRun({ text: `${b.number}. `, bold: true, color: TEAL, font: FONT, size: 26 }),
          run(b.title || '(sans titre)', { bold: true, size: 26, color: NAVY }),
        ],
      }));
      const lines: [string, string][] = [
        ...(opt.extraColumns && b.subtitle ? [['Sous-titre', b.subtitle] as [string, string]] : []),
        ['Auteur', b.author], ['Éditeur', b.publisher],
        ...(opt.extraColumns && b.collection ? [['Collection', b.collection] as [string, string]] : []),
        ["Année d'édition", b.year], ['ISBN', b.isbn ? formatIsbn(b.isbn) : ''],
        ...(opt.extraColumns ? [['Numérisé le', formatDate(b.scannedAt)] as [string, string]] : []),
      ];
      for (const [label, value] of lines) {
        const vr = isRTL(value);
        body.push(new Paragraph({
          keepNext: true, spacing: { after: 20 }, indent: { left: 360 },
          children: [
            new TextRun({ text: `${label} : `, color: GREY, font: FONT, size: 20 }),
            new TextRun({ text: value || '—', font: FONT, size: 21, rightToLeft: vr }),
          ],
        }));
      }
    }
  }

  const doc = new Document({
    creator: 'BookCover Scanner AI',
    title: opt.title,
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    sections: [{
      properties: {
        page: {
          size: landscape ? { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 } : { width: 11906, height: 16838 },
          margin: { top: 900, bottom: 900, left: 900, right: 900 },
        },
      },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: opt.title, size: 16, color: GREY, font: FONT })] })] }) },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], size: 16, color: GREY, font: FONT })],
          })],
        }),
      },
      children: [...heading, ...body],
    }],
  });
  return Packer.toBlob(doc);
}

export async function exportCatalog(books: Book[], format: 'xlsx' | 'docx', opt: ExportOptions) {
  const blob = format === 'xlsx' ? await buildExcel(books, opt) : await buildWord(books, opt);
  return saveBlob(blob, `catalogue-livres-${fileStamp()}.${format}`);
}

// ───────────────────────────── SAUVEGARDE ─────────────────────────────

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
}

export async function exportBackup(books: Book[], withImages: boolean) {
  const items = [];
  for (const b of books) {
    const { cover, thumb, ...rest } = b;
    items.push({ ...rest, cover: withImages && cover ? await blobToDataUrl(cover) : undefined, thumb: withImages && thumb ? await blobToDataUrl(thumb) : undefined });
  }
  const blob = new Blob([JSON.stringify({ app: 'bookcover-scanner', version: 1, exportedAt: new Date().toISOString(), books: items })], { type: 'application/json' });
  return saveBlob(blob, `sauvegarde-bibliotheque-${fileStamp()}.json`);
}

export async function parseBackup(file: File): Promise<Omit<Book, 'id'>[]> {
  const j = JSON.parse(await file.text());
  if (j?.app !== 'bookcover-scanner' || !Array.isArray(j.books)) throw new Error('Fichier de sauvegarde non reconnu.');
  const toBlob = async (u?: string) => (u ? await (await fetch(u)).blob() : undefined);
  const out: Omit<Book, 'id'>[] = [];
  for (const raw of j.books) {
    const { id: _id, ...b } = raw;
    void _id;
    out.push({ ...b, cover: await toBlob(b.cover), thumb: await toBlob(b.thumb) });
  }
  return out;
}
