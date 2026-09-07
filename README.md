# Folio

Une bibliothèque personnelle de cours, locale d’abord. **Importer → classer → retrouver → consulter → télécharger.** Aucun chatbot, LLM, résumé génératif ou service de reconnaissance distant.

![Bibliothèque](docs/desktop.png)

## Démarrage

Prérequis : Node.js 22.13+ et npm.

```sh
npm ci
npm run setup:ocr
cp .env.example .env
npm run dev
```

Sous PowerShell : `Copy-Item .env.example .env`. Ouvrir http://localhost:3000. Sans configuration Supabase, les données restent dans IndexedDB. Quatre matières et cours fictifs sont créés au premier lancement ; aucun document personnel n’est inclus.

`setup:ocr` télécharge les données françaises et anglaises de Tesseract. Pendant l’utilisation, moteur, langues, images et extraction restent sur l’appareil. Le dossier généré `public/vendor` est exclu de Git.

## Fonctionnalités

- Matières → semestres → cours → documents → pages ; création, modification et suppression en cascade avec confirmation.
- Favoris, tags, vues grille/liste, miniatures PDF et images, sélection multiple, déplacement et téléchargement des originaux.
- Import PDF, JPEG, PNG, WebP : glisser-déposer, sélecteur mobile et capture caméra.
- Scanner multipage : reprise, ordre, rotation, recadrage des marges, contraste noir et blanc ; images dérivées limitées à 2400 pixels sur le grand côté, JPEG qualité 90 %. Les originaux sont conservés.
- PDF.js pour la lecture, les miniatures et le texte natif ; Tesseract.js pour images et pages PDF sans texte.
- MiniSearch : index par page, accents normalisés, mots préfixés, titre/matière/semestre/cours/tags/fichier/contenu. Résultats avec extrait et page, ouverture à la page correspondante.
- Propositions de classement par nom de fichier et correspondances lexicales avec les matières et cours existants, toujours modifiables avant enregistrement.
- Visionneuse : pages, zoom, recherche interne, texte extrait et relance OCR.
- Sauvegarde/restauration ZIP complète et demande de stockage persistant.
- PWA installable, application et moteurs précachés en production ; fichiers locaux disponibles hors ligne.
- Copie cloud privée facultative, envoyée/récupérée manuellement avec contrôle de version.

## Architecture

React 19 + TypeScript, structure App Router. Le socle de déploiement utilise **Vinext (compatibilité Next.js sur Vite)**, et non le runtime officiel Next.js. La production est un export statique : aucun serveur applicatif nécessaire. Les composants Base UI/shadcn fournissent uniquement des primitives accessibles (dialogues, sélecteurs, curseurs), habillées par une feuille de styles originale.

```text
app/                    page et layout
components/folio/       bibliothèque, import/scan, visionneuse, paramètres
lib/folio/types.ts      modèle métier et relations
lib/folio/storage.ts    IndexedDB, transactions, fichiers, sauvegardes
lib/folio/processing.ts validation, retouches, PDF.js, OCR
lib/folio/search.ts     index classique et heuristiques
lib/folio/cloud.ts      authentification et copies privées
supabase/schema.sql    table, RPC transactionnelle et RLS
scripts/                ressources locales, build PWA, serveur statique
 tests/                 tests métier, SQL et fichiers fictifs
```

Chaque matière, semestre, cours et document porte un UUID et `user_id`. Une page porte son numéro, son texte, sa méthode d’extraction et éventuellement une référence d’image. Les documents référencent leurs originaux séparément des images retouchées. Une transaction IndexedDB enregistre métadonnées et fichiers ensemble. L’index en mémoire est reconstruit à partir du texte persistant.

Le cloud conserve **un instantané JSONB par utilisateur**, plus les fichiers dans Storage. Ce choix évite une synchronisation relationnelle complexe dans ce MVP. Une RPC vérifie la révision avant remplacement. Ce n’est pas une synchronisation automatique ni une fusion concurrente. Une future évolution pourra normaliser les collections en tables PostgreSQL sans changer les types métier.

## Supabase (facultatif)

1. Créer un projet Supabase.
2. Exécuter `supabase/schema.sql` une seule fois dans le SQL Editor.
3. Créer son utilisateur dans Authentication → Users. Désactiver les inscriptions publiques si l’application reste personnelle.
4. Renseigner `.env` :

```dotenv
VITE_MAX_FILE_MB=30
VITE_SUPABASE_URL=https://votre-projet.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=votre-cle-publique
```

5. Relancer le serveur ou reconstruire le site : ces variables sont intégrées au build.
6. Dans Paramètres, se connecter puis envoyer la copie. Sur un autre appareil, se connecter et récupérer la copie.

La clé publishable est publique par conception : la protection repose sur Auth et RLS. **Ne jamais utiliser de clé service_role ou secret.** Les objets ne sont pas publics ; leur chemin commence par l’UUID du propriétaire. Les métadonnées ne sont accessibles qu’au propriétaire et les opérations cloud exigent une session. Les fichiers ne reçoivent jamais de lien public. Une déconnexion cloud ne supprime pas la copie locale : utiliser un profil navigateur personnel.

La taille est limitée à 30 Mo par fichier par défaut. Si vous changez `VITE_MAX_FILE_MB`, ajustez aussi `storage.buckets.file_size_limit`. La validation locale vérifie signature, extension et taille ; elle ne constitue pas un antivirus. Les formats DOCX/PPTX sont refusés.

**Validation cloud :** les règles SQL sont testées dans PostgreSQL embarqué avec deux identités et un rôle anonyme. La connexion à un projet Supabase réel nécessite votre configuration ; elle n’a pas été testée avec vos identifiants.

## Production et déploiement

```sh
npm ci
npm run setup:ocr
npm run typecheck
npm test
npm run build
npm start
```

`npm start` sert `dist/client` sur le port 3000 (`PORT` configurable). Déployer uniquement **dist/client** sur un hébergement statique HTTPS à la racine d’un domaine : Cloudflare Pages, Netlify, Vercel (preset Other) ou équivalent. Build : `npm run setup:ocr && npm run build`. Aucun secret serveur n’est nécessaire. Les routes utilisent des fragments URL et ne demandent pas de réécriture serveur.

GitHub Pages convient avec un domaine personnalisé à la racine ; un déploiement sous `/nom-du-repo/` demande d’adapter les chemins absolus et le scope PWA. Pour publier le code, créer son dépôt GitHub puis y pousser ce dossier et son lockfile. `.openai/hosting.json` contient uniquement la liaison à l’aperçu Sites ; aucune clé. Aucune création de dépôt GitHub n’est effectuée automatiquement.

La PWA fonctionne hors connexion **après un premier chargement complet en production** et la fin du précache. Le mode développement n’active pas le cache complet. Sur iOS : Partager → Sur l’écran d’accueil. La caméra nécessite HTTPS (ou localhost).

## Vérifications et limites

```sh
npm run typecheck
npm run lint
npm test
npm audit
```

Les tests couvrent recherche avec accents, page concernée, heuristiques, suppression en cascade, fichiers invalides, sauvegardes invalides, isolation SQL et conflits de révision. Les primitives tierces du scaffold sont exclues du lint du produit. Les règles d’optimisation des images Next sont désactivées : les images sont des Blob locaux et des miniatures déjà réduites. React Compiler n’est pas activé ; ses suggestions restent des avertissements.

- OCR imprimé français/anglais ; manuscrit, photographies floues et mises en page complexes peuvent donner un résultat imparfait.
- Recadrage rectangulaire des marges, sans détection des quatre coins ni correction de perspective.
- PDF : 600 pages maximum ; traitement séquentiel, conserver l’onglet ouvert. Annulation à la fin de la page OCR en cours.
- Les scans sont un document multipage interne ; téléchargement des originaux en ZIP, pas encore d’export PDF assemblé.
- La recherche interne à la visionneuse liste les pages correspondantes, sans surlignage superposé au PDF.
- Pas de DOCX/PPTX, OCR serveur, recherche sémantique, fusion cloud automatique ou édition collaborative.
- IndexedDB dépend du profil et de l’origine du navigateur ; sauvegarder régulièrement. Le changement de domaine ne transfère pas les données.
- Les anciennes générations de fichiers cloud peuvent être conservées dans Storage ; consulter la consommation et supprimer les générations obsolètes depuis le projet après sauvegarde.
- Test mobile par viewport de navigateur ; la capture physique sur téléphone et les spécificités Safari restent à vérifier sur appareil.

## Identité et licences

Folio : citron `#E8F477`, olive `#303411`, papier `#F7F7EF`, typographie éditoriale et grilles sobres. Inspiration visuelle : [Wayfare, Behance](https://www.behance.net/gallery/254061483/Wayfare-Brand-Identity-Travel-Agency). Aucun logo ni asset de cette marque n’est repris. Les symboles et la marque Folio sont propres à ce projet.

PDF.js et Tesseract sont des projets open source sous licence Apache-2.0 ; consulter leurs licences dans les packages. Les données linguistiques proviennent de `tesseract-ocr/tessdata_fast`. Les dépendances conservent leurs licences respectives.
