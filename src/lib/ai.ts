/**
 * Structuration par IA (Claude, vision) : lit la couverture recadrée + le texte OCR
 * et renvoie des champs propres et typés. Optionnel : nécessite une clé API Anthropic
 * saisie dans les Réglages (stockée uniquement dans ce navigateur).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { BookLang, Extraction } from '../types';
import { canvasToBase64Jpeg } from './image';
import { cleanIsbn, isValidIsbn } from './isbn';

const CoverSchema = z.object({
  title: z.string().describe('Titre principal, casse normale (pas tout en majuscules), dans la langue de la couverture'),
  subtitle: z.string().describe('Sous-titre, ou chaîne vide'),
  author: z.string().describe('Auteur(s) ; plusieurs auteurs séparés par " ; ". Chaîne vide si absent'),
  publisher: z.string().describe("Nom de l'éditeur, ou chaîne vide"),
  collection: z.string().describe('Collection / série éditoriale, ou chaîne vide'),
  year: z.string().describe("Année d'édition sur 4 chiffres si visible, sinon chaîne vide"),
  isbn: z.string().describe('ISBN (chiffres uniquement, X autorisé en fin pour ISBN-10) si visible, sinon chaîne vide'),
  language: z.enum(['fr', 'ar', 'en', 'other']).describe('Langue principale de la couverture'),
  confidence: z.number().describe('Confiance globale 0-100'),
  remarks: z.string().describe('Remarque courte en français sur les incertitudes, ou chaîne vide'),
});

const SYSTEM = `Tu es un bibliothécaire catalogueur expert. On te donne la photo redressée d'une couverture de livre et le texte brut qu'un OCR en a tiré (souvent bruité).
Extrais les métadonnées bibliographiques visibles sur la couverture. Règles :
- Ne devine pas ce qui n'est pas visible : laisse la chaîne vide plutôt que d'inventer (ne complète pas un ISBN ou une année de mémoire).
- Corrige les erreurs évidentes de l'OCR en te fiant à l'image.
- Écris le texte arabe en arabe (sans translittération), le français avec ses accents.
- Convertis les titres écrits en MAJUSCULES en casse normale (ex. « L'ÉTRANGER » → « L'Étranger »).
- Les mentions comme « roman », « prix Goncourt », un prix de vente ou un slogan ne font pas partie du titre.
- Pour le livre arabe, « تأليف » ou « بقلم » précèdent l'auteur ; « ترجمة » précède le traducteur (ne pas le mettre comme auteur).`;

export async function extractWithClaude(
  canvas: HTMLCanvasElement,
  ocrText: string,
  apiKey: string,
): Promise<Extraction> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const data = await canvasToBase64Jpeg(canvas, 1568);
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(CoverSchema) },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
        { type: 'text', text: `Texte OCR brut :\n"""\n${ocrText.slice(0, 4000)}\n"""` },
      ],
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error("L'IA a refusé d'analyser cette image.");
  const out = response.parsed_output;
  if (!out) throw new Error("Réponse de l'IA illisible.");

  const isbn = cleanIsbn(out.isbn);
  const notes: string[] = [];
  if (out.remarks) notes.push(out.remarks);
  if (isbn && !isValidIsbn(isbn)) notes.push(`ISBN lu (${isbn}) invalide : à vérifier.`);
  const c = Math.max(0, Math.min(100, Math.round(out.confidence)));
  return {
    fields: {
      title: out.title.trim(), subtitle: out.subtitle.trim(), author: out.author.trim(),
      publisher: out.publisher.trim(), collection: out.collection.trim(),
      year: (out.year.match(/\d{4}/) || [''])[0], isbn,
    },
    confidence: { title: c, author: c, publisher: c, subtitle: c, collection: c, year: c, isbn: isbn && isValidIsbn(isbn) ? 95 : 40 },
    language: out.language as BookLang,
    rawText: ocrText,
    source: 'ai',
    globalConfidence: c,
    notes,
  };
}

export async function testApiKey(apiKey: string) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  await client.models.retrieve('claude-opus-5-5');
}
