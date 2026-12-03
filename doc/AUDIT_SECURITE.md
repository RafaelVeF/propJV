# Audit de sécurité — PropJV (3 décembre 2026)

Base auditée : `develop` au commit `7725d44` (après la PR #61).
Corrections : branche `fix/audit-securite`.

Périmètre : API (`apps/api-master`), serveur de jeu (`apps/game-server`), client web
(`apps/client`), application desktop (`apps/desktop`), dépendances, documentation et
fichiers de déploiement (`deploy/`).

## Synthèse

| # | Gravité | Problème | État |
|---|---|---|---|
| 1 | **Critique** | Mot de passe MongoDB Atlas et secret interne écrits dans `doc/INFRASTRUCTURE_VM.md` | Retirés du fichier ; **à changer** (voir « Actions manuelles ») |
| 2 | Élevée | Dépendances vulnérables : `ws`, `zod`, `body-parser`, `electron`, `undici`, `vite`, `shell-quote`, `qs`, `ip-address`, `source-map-js` | Corrigé (`pnpm audit` : 0 vulnérabilité) |
| 3 | Élevée | Récompense d'un succès réclamable deux fois (requêtes simultanées) | Corrigé |
| 4 | Moyenne | Serveur de jeu : aucune limite de débit des messages, ni de connexions par IP | Corrigé |
| 5 | Moyenne | API : pas de limite de requêtes hors connexion / inscription / amis | Corrigé |
| 6 | Faible | Connexion : le temps de réponse révèle si un pseudo existe | Corrigé |
| 7 | Faible | Échappement HTML incomplet (guillemets) dans le casier et la boutique | Corrigé |
| 8 | Info | Progression et succès de la visite libre déclarés par le client | Risque accepté |
| 9 | Info | Site servi en HTTP (`ws://`, pas de HSTS) | Recommandation |

## Points déjà solides (audit précédent)

- Sessions stockées en base : le contenu du jeton n'identifie jamais le joueur, déconnexion
  effective (`user_sessions`).
- Secrets obligatoires et d'au moins 32 caractères, comparaison à temps constant du secret interne.
- Requêtes SQL toutes paramétrées ; clés JSON du casier choisies dans une liste fermée.
- Contrôle d'accès vérifié : amis (participant uniquement), détail d'une partie (participants
  et admins, réponse 404 sinon), statistiques admin (`admin_flag` relu en base).
- Boutique : solde verrouillé (`FOR UPDATE`) pendant l'achat.
- Serveur de jeu : origines WebSocket filtrables, taille des messages limitée (64 Ko),
  déplacements bornés côté serveur, identité vérifiée par l'API, jeton absent des URL.
- Client : pseudos et messages de chat échappés ; CSP stricte proposée dans `deploy/nginx/securite.conf`.
- En-têtes de sécurité sur l'API et nginx, services systemd durcis.

## Détail des corrections

### 1. Secrets dans la documentation (critique)

`doc/INFRASTRUCTURE_VM.md` contenait l'URI MongoDB Atlas **avec le mot de passe** de
l'utilisateur `propjv_api`, ainsi qu'une valeur de `INTERNAL_API_SECRET`. Ce fichier a été
ajouté le 30/11. Toute personne ayant accès au dépôt pouvait lire, modifier ou supprimer la
télémétrie des parties et la liste des serveurs.

Les valeurs ont été remplacées par des indications. **Elles restent dans l'historique Git** :
la seule vraie correction est de changer ces secrets (voir plus bas). Aucun fichier `.env`
n'a jamais été commité (vérifié sur les 315 commits).

### 2. Dépendances

| Paquet | Avant | Après | Problème corrigé |
|---|---|---|---|
| `ws` (serveur de jeu) | 8.21.3 | 8.23.1 | Saturation mémoire par réponses « pong » |
| `zod` (API) | 4.6.5 | 4.6.7 | Saturation mémoire en validant de grosses listes |
| `body-parser` (API, via express) | 2.3.0 | 2.4.0 | Déni de service via requête compressée |
| `qs`, `ip-address` (API) | 6.16.0, 10.7.3 | 6.17.1, 10.7.7 | Déni de service |
| `electron` (desktop) | 44.4.4 | 44.12.0 | Certificats compromis, permissions mal attribuées |
| `undici` (desktop, via electron) | 7.29.1 | 7.30.3 | Contournement TLS, déni de service |
| `vite` (client, développement) | 8.3.0 | 8.4.1 | Lecture de fichiers hors projet par le serveur de dev |
| `concurrently` (racine, développement) | 9.x | 10.1.0 | Embarque `shell-quote` 1.12 (injection de commande) |
| `source-map-js` (développement) | 1.2.1 | 1.3.0 | Déni de service |

Vérifié : `pnpm audit` ne trouve plus aucune vulnérabilité, et `pnpm dev` fonctionne avec
`concurrently` 10.

### 3. Double réclamation des récompenses de succès

`POST /api/achievements/:id/claim` vérifiait « déjà réclamée ? » **avant** d'ouvrir la
transaction, sans verrou. Deux requêtes envoyées en même temps passaient toutes les deux
la vérification : les pièces étaient versées deux fois, et on pouvait recommencer pour
chaque succès.

Correction (`routes/achievements.ts`) : dans la transaction, la ligne du joueur est verrouillée
(`SELECT … FOR UPDATE`) puis la vérification est refaite. Les réclamations d'un même joueur
passent donc l'une après l'autre, et la seconde est refusée.

### 4. Limites anti-abus du serveur de jeu

Avant, un client pouvait envoyer des milliers de messages par seconde, chaque `CREATE_ROOM`
ou `JOIN_ROOM` déclenchant un appel à l'API, et un même ordinateur pouvait ouvrir un nombre
illimité de connexions.

Nouveau module `systems/rateLimit.ts`, branché dans `index.ts` :

| Limite | Réglage | En cas de dépassement |
|---|---|---|
| Messages par connexion | rafale de 120, puis 60/s | Message ignoré |
| Créer / rejoindre un salon | rafale de 6, puis 1 toutes les 2 s | Erreur « Trop de tentatives » |
| Chat | rafale de 5, puis 1/s | Message système « trop vite » |
| Abus manifeste | plus de 300 messages ignorés en 10 s | Connexion fermée (code 1008) |
| Connexions | 200 au total, 20 par IP (`WS_MAX_CONNECTIONS`, `WS_MAX_CONNECTIONS_PER_IP`) | Connexion refusée (code 1013) |

Un joueur normal envoie bien moins de 20 messages par seconde : les déplacements ne sont
envoyés que lorsqu'ils changent. La liste des salons n'est pas concernée par la limite des
salons.

Tests : `test/RateLimit.test.ts` (6 tests), plus un test réel avec le serveur lancé :
- un joueur normal reste connecté ;
- 2 000 messages d'un coup → connexion fermée ;
- 10 `CREATE_ROOM` → 4 refusés ;
- 8 messages de chat → 5 diffusés ;
- 25 connexions supplémentaires → 7 refusées.

### 5. Limite générale de l'API

`index.ts` : 300 requêtes par minute et par IP sur toute l'API (réponse 429 au-delà),
en plus des limites existantes, plus strictes, sur la connexion, l'inscription et les amis.
Les routes internes (protégées par secret) et `/health` ne sont pas limitées.

Vérifié sur le serveur lancé : 300 requêtes acceptées puis 429, et `/api/health` non limité.

### 6. Pseudos devinables par le temps de réponse

À la connexion, un pseudo inconnu répondait tout de suite, alors qu'un pseudo existant
attendait le calcul bcrypt (environ 70 ms). On pouvait ainsi tester quels pseudos existent.
Désormais, un calcul bcrypt factice est fait dans les deux cas.

### 7. Échappement HTML

- `components/locker.ts` utilisait un échappement par `textContent`, qui ne traite pas les
  guillemets. Or plusieurs valeurs sont placées dans des attributs (`data-*`, `title`). Il
  utilise maintenant la fonction partagée `utils/html.ts`.
- `components/shop.ts` insérait le nom, l'identifiant et le chemin audio des articles sans
  échappement : ils sont maintenant échappés.
- Chats : l'apostrophe est échappée aussi, par cohérence.

Ces valeurs viennent du catalogue (base de données), pas des joueurs : le risque était faible,
mais un nom d'article mal saisi en base aurait cassé la page ou exécuté du code.

## Risques acceptés et recommandations

- **Visite libre déclarée par le client.** La visite se joue sans serveur : c'est le client qui
  envoie ses succès et les canards trouvés. Un joueur qui forge ses requêtes obtient au maximum
  375 pièces et 7 skins, une seule fois par compte, et rien n'est transférable. Risque accepté.
- **Commandes d'hôte (`/god`, `/tp`, `/swap`…).** Réservées à l'hôte du salon. Une partie où
  elles sont utilisées est marquée « non classée » et ne compte pas dans les statistiques. Pour
  une mise en ligne publique, prévoir de les désactiver par variable d'environnement.
- **Inscription.** Elle indique si un pseudo ou un e-mail est déjà pris. Ce choix est voulu pour
  l'ergonomie, et le débit est limité à 15 inscriptions par heure et par IP.
- **Mots de passe de plus de 72 octets.** bcrypt ignore la fin. Sans conséquence pratique.
- **HTTPS.** Le site, l'API et le WebSocket passent en clair (`http://`, `ws://`). Sur le réseau
  de l'école, un tiers peut lire les jetons de session. Passer en HTTPS/`wss://` (certificat de
  l'école ou Let's Encrypt) puis activer HSTS dans `deploy/nginx/securite.conf`.
- **`WS_ALLOWED_ORIGINS`.** À définir sur la VM2 : sans cette variable, n'importe quel site peut
  ouvrir une connexion au serveur de jeu.

## Actions manuelles (à faire par l'équipe)

1. **MongoDB Atlas** : changer le mot de passe de l'utilisateur `propjv_api` (Database Access →
   Edit → mot de passe généré). Mettre la nouvelle URI dans le `.env` de la VM1, puis redémarrer
   l'API. Vérifier aussi, dans Network Access, que seules les IP des VMs sont autorisées.
2. **`INTERNAL_API_SECRET`** : si la valeur de la documentation est utilisée en production, en
   générer une nouvelle (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`),
   la mettre dans les `.env` de la VM1 et de la VM2, puis redémarrer les deux services.
3. Facultatif : purger l'ancien mot de passe de l'historique Git (`git filter-repo`, puis
   `push --force`). C'est inutile si le mot de passe a été changé, et c'est perturbant pour
   toute l'équipe (chacun doit recloner).
4. Sur la VM2 : définir `WS_ALLOWED_ORIGINS` (adresse du site).

## Vérifications

- `pnpm -r exec tsc --noEmit` ✅ (5 projets, desktop compris)
- `pnpm test` : API 45 ✅, serveur de jeu 102 ✅ (dont 6 nouveaux)
- Build Vite ✅
- `pnpm audit` : 0 vulnérabilité
- Tests réels des limites (serveur de jeu et API lancés localement) ✅
- Non testé faute de base de données : le verrou de la réclamation (#3). Logique simple, à
  vérifier en recette en double-cliquant « Réclamer » sur un succès.
