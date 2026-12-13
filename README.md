# Prop Hunt 2D

Prop Hunt 2D est un jeu multijoueur en 2D. Le client s’appuie sur Phaser et Vite, les parties sont gérées par un serveur WebSocket autoritaire, et une API Express assure l’authentification, les comptes, la boutique et les fonctions d’administration.

## Architecture

| Dossier | Rôle |
| --- | --- |
| `apps/client` | Jeu web, interface et rendu Phaser. |
| `apps/api-master` | API HTTP, authentification, boutique, données joueur et administration. |
| `apps/game-server` | Parties temps réel, salons et validation des actions de jeu. |
| `apps/desktop` | Enveloppe Electron pour exécuter le client en application de bureau. |
| `packages/shared` | Types, constantes et règles partagées entre les applications. |
| `database/sql` | Schéma TiDB/MySQL, migrations, données initiales et catalogue synchronisé. |
| `database/nosql` | Modèles et exemples de données MongoDB. |
| `deploy` | Fichiers systemd, nginx, supervision et sauvegarde. |
| `scripts` | Outils de synchronisation et de maintenance du catalogue. |

L’API et le serveur de jeu sont deux processus distincts. En production, nginx peut servir le client et transmettre les routes HTTP à l’API ainsi que les connexions WebSocket au serveur de jeu.

## Prérequis

- Node.js compatible avec les versions de TypeScript et Vite définies par le projet.
- pnpm `12.6.0`, version déclarée dans `package.json`.
- TiDB ou MySQL compatible pour les données relationnelles.
- MongoDB pour les fonctions qui enregistrent ou consultent les données NoSQL.

Activez Corepack si pnpm n’est pas disponible :

```bash
corepack enable
corepack prepare pnpm@12.6.0 --activate
```

Puis installez les dépendances à la racine du dépôt :

```bash
pnpm install
```

## Configuration locale

L’API charge les variables depuis `apps/api-master/.env`. Ce fichier contient des secrets et ne doit pas être ajouté à Git. Les variables de connexion SQL sont `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD` et `DB_DATABASE`. L’API exige aussi `JWT_SECRET` et `INTERNAL_API_SECRET`, chacun d’au moins 32 caractères. `MONGO_URI` configure MongoDB et `MONGO_DB_NAME` choisit la base, `propjv` par défaut. `PORT` vaut `3000` par défaut et `CORS_ORIGINS` accepte une liste d’origines séparées par des virgules.

Le serveur de jeu charge sa configuration depuis son environnement. Il exige le même `INTERNAL_API_SECRET` que l’API. `PORT` vaut `8080` par défaut; `SERVER_ID`, `SERVER_NAME`, `SERVER_HOST`, `API_MASTER_URL`, `API_ORIGIN`, `WS_ALLOWED_ORIGINS`, `WS_MAX_CONNECTIONS` et `WS_MAX_CONNECTIONS_PER_IP` permettent de configurer l’instance. Les URL internes de l’API pointent par défaut vers `http://localhost:3000`.

Le client accepte `VITE_API_URL` et `VITE_GAME_SERVER_URL` au moment de la compilation. Sans ces valeurs, il utilise les adresses locales prévues dans le code. Toute variable `VITE_*` intégrée au client est publique : n’y placez jamais de secret.

Pour générer un secret compatible avec les règles de l’API :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Lancer le projet

Depuis la racine, démarrez le client, l’API et le serveur de jeu ensemble :

```bash
pnpm run dev
```

Démarrez un seul service si nécessaire :

```bash
pnpm run dev:client
pnpm run dev:api
pnpm run dev:server
pnpm run dev:desktop
```

Les commandes de développement API et serveur de jeu utilisent `tsx watch`. La commande desktop compile son code TypeScript avant d’ouvrir Electron.

## Construire et vérifier

```bash
pnpm run build
pnpm run typecheck
pnpm run lint
pnpm run test
```

`pnpm run test` exécute les tests définis par les applications du workspace. Le client fournit également les commandes Cypress : `pnpm --filter client e2e` pour lancer les tests de bout en bout, ou `pnpm --filter client e2e:open` pour les ouvrir dans l’interface Cypress.

## Base de données et catalogue de jeu

`database/sql/schema.sql` décrit le schéma complet. Les fichiers de `database/sql/migrations` mettent à niveau une base déjà créée et doivent être appliqués dans l’ordre numérique lorsqu’ils ne sont pas encore présents. La migration `002_admin_audit.sql` crée le journal de traçabilité; les migrations `003_hunter_skins.sql`, `004_color_skins.sql` et `005_dynamic_color_palettes.sql` portent les données cosmétiques et les palettes dynamiques. Consultez chaque migration avant de l’appliquer sur une base existante.

Le catalogue des cartes et des props est généré dans `database/sql/catalog_sync.sql` à partir des ressources du jeu. Après modification de ces données, régénérez le fichier puis contrôlez qu’il est à jour :

```bash
pnpm run sync:catalog
pnpm run sync:catalog:check
```

`database/sql/seed.sql` fournit des données initiales. Vérifiez son contenu avant de l’exécuter sur une base qui contient déjà des données.

## Déploiement

Les unités systemd de l’API et du serveur de jeu se trouvent dans `deploy/systemd`. Les configurations nginx, les scripts de supervision et les outils de sauvegarde sont rangés dans les dossiers correspondants sous `deploy`. Adaptez les chemins, variables d’environnement et adresses réseau à l’hôte avant installation. Les fichiers d’exploitation peuvent contenir des exemples spécifiques à une infrastructure et ne remplacent pas une configuration locale sécurisée.
