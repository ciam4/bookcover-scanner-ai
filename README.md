# BookCover Scanner AI

Application web (React + Vite + Tailwind) pour **photographier des couvertures de livres**, en extraire
automatiquement les informations (titre, sous-titre, auteur, éditeur, collection, année, ISBN) par **OCR + IA**,
les vérifier, les enregistrer dans une bibliothèque locale et **exporter un catalogue Excel (.xlsx) ou Word (.docx)**.

Photographier → Reconnaître le texte → Extraire les informations → Vérifier → Enregistrer → Exporter

## Démarrage

Prérequis : Node.js 20 ou plus récent.

```bash
npm install        # installe les dépendances et copie le moteur OCR dans public/ocr
npm run dev        # http://localhost:5173 (et l'adresse réseau pour un smartphone)
```

Version de production (fichiers statiques dans `dist/`, déployables sur Netlify, Vercel, GitHub Pages, un serveur Apache/Nginx…) :

```bash
npm run build
npm run preview
```

> **Caméra sur smartphone :** les navigateurs n'autorisent la caméra qu'en **HTTPS** (ou sur `localhost`).
> Déployez `dist/` sur un hébergement HTTPS, puis ouvrez l'adresse sur le téléphone.
> Sans caméra, les boutons « Importer » et « Prendre une photo » (appareil photo natif) fonctionnent partout.

## Fonctionnalités

| Domaine | Détail |
|---|---|
| Scan | Caméra arrière, **cadre de détection automatique en direct**, mode **Auto** (déclenche dès que la couverture est stable : idéal pour enchaîner des centaines de livres), flash si disponible |
| Import | Galerie / ordinateur, sélection multiple, glisser-déposer |
| Recadrage | Détection des contours (contours Sobel + segmentation couleur), **redressement de perspective**, 4 coins déplaçables, rotation, amélioration de l'image, aperçu en direct |
| OCR | Tesseract.js **embarqué** (aucun CDN, fonctionne hors-ligne), français, arabe, anglais ; 3 passes à différentes échelles pour capter les très grands titres |
| Extraction | Analyse locale : taille des caractères, position, mots-clés FR/AR/EN (« par », « تأليف », « Éditions », « دار »…), ~150 éditeurs et collections connus, ISBN avec **contrôle de la somme de contrôle**, année, correction des MAJUSCULES |
| IA (optionnelle) | Claude (vision) relit la photo + le texte OCR et renvoie des champs structurés — clé API Anthropic à saisir dans **Réglages** |
| Complément ISBN | Open Library puis Google Books remplissent les champs vides (en ligne) |
| Vérification | Image à côté des champs modifiables, indicateurs de confiance, lignes OCR cliquables pour remplir un champ, saisie arabe en RTL automatique |
| Doublons | Même ISBN, ou titre + auteur très proches (tolérant aux accents et fautes d'OCR) ; alerte avant enregistrement et filtre « Doublons » |
| Bibliothèque | Numéro automatique, date de numérisation, recherche instantanée, filtres (statut, éditeur, doublons), tri titre/auteur/éditeur/date, grille ou liste, sélection multiple, validation et suppression groupées, renumérotation |
| Traitement par lot | « Analyser tout le lot » : toutes les images en attente sont analysées et rangées dans « À vérifier » |
| Export | **Excel** (tableau stylé, filtres, en-tête figé, impression paysage) ou **Word** (tableau paysage ou liste) — titre « CATALOGUE DES LIVRES SCANNÉS », colonnes N°, Titre, Auteur, Éditeur, Année d'édition, ISBN (+ options), tous / sélectionnés / résultats filtrés / validés, classement au choix, **arabe en RTL** |
| Données | IndexedDB dans le navigateur (des milliers de livres), sauvegarde/restauration JSON avec ou sans images |

## Structure

```
src/
  App.tsx                  navigation, import, dialogues
  db.ts                    base IndexedDB (Dexie), réglages, numérotation
  lib/image.ts             détection de contour, redressement, amélioration
  lib/ocr.ts               Tesseract.js (multi-échelle)
  lib/parse.ts             structuration heuristique de la couverture
  lib/ai.ts                structuration par Claude (sortie JSON typée)
  lib/isbn.ts              extraction et validation ISBN-10/13
  lib/lookup.ts            Open Library / Google Books
  lib/duplicates.ts        détection des doublons
  lib/export.ts            génération Excel (ExcelJS) et Word (docx), sauvegardes
  components/              écrans : tableau de bord, scan, recadrage, vérification, bibliothèque, export, réglages
scripts/copy-ocr-assets.mjs  copie le moteur et les modèles OCR dans public/ocr
```

## À savoir

- **Précision.** Sans IA, l'analyse locale est fiable sur les couvertures typographiques nettes. Les couvertures très graphiques,
  manuscrites ou en calligraphie arabe sont mieux traitées avec l'IA activée. Chaque fiche reste modifiable avant enregistrement.
- **Clé API.** La clé est stockée uniquement dans le navigateur et envoyée directement à l'API Anthropic depuis la page :
  à réserver à un usage personnel ou sur un poste de confiance. Pour un déploiement multi-utilisateurs, placez l'appel IA derrière un petit serveur.
  Chaque analyse IA est facturée sur le compte Anthropic.
- **Sauvegardes.** Les données vivent dans le navigateur : utilisez *Réglages → Sauvegarde complète* régulièrement, ou pour changer d'appareil.
