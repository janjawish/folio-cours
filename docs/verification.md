# Vérification du MVP

Validation du 7 septembre 2026, sur données exclusivement fictives.

- TypeScript : succès.
- Tests : 5 tests métier + 1 scénario PostgreSQL (RLS, rôle anonyme, deux utilisateurs, conflit de révision) réussis.
- Audit npm : aucune vulnérabilité détectée à cette date.
- Build statique : succès ; service worker de précache généré.
- Navigateur : import d’un PDF de deux pages ; classement S5 / Développement web ; recherche « requêtes préparées » ouvre la page 2.
- Scanner : deux PNG, réordonnancement, rotation, recadrage clavier, contraste, enregistrement et OCR local. Recherche retrouvant le contenu de chaque page dans l’ordre choisi.
- Persistance : PDF et scan présents après rechargement et passage du serveur de développement au build de production.
- Mobile : vérification à 390 × 844 ; ordinateur à 1440 × 980.
- Téléchargement : code d’export testé dans le parcours ; l’événement download n’a pas été exposé par le navigateur intégré. Une vérification du fichier téléchargé sur navigateur standard reste nécessaire.
- Supabase distant, caméra matérielle et installation iOS : non testés faute de configuration/appareil.

Le lint ne contient pas d’erreur ; des avertissements React Compiler subsistent pour l’hydratation des états locaux et les chargements asynchrones. Ce compilateur n’est pas activé.
