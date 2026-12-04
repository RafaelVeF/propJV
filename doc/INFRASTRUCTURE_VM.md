# 🖥️ Infrastructure & Déploiement des Machines Virtuelles (VM) — SAE PropJV

Ce document consigne les informations d'accès, d'architecture et de déploiement des machines virtuelles dédiées au projet **PropJV**.

---

## 📌 Récapitulatif des Machines Virtuelles

| Machine | Rôle Principal | Adresse IP | Commande SSH | Service systemd | Répertoire |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **VM 1** | **API Maître (`api-master`)** + Client Web (Build statique) | `10.1.136.47` | `ssh lukas@10.1.136.47` | `propjv-api.service` | `/opt/propjv` |
| **VM 2** | **Game Server WebSocket (`game-server`)** | `10.1.136.62` | `ssh lukas@10.1.136.62` | `propjv-game.service` | `/opt/propjv` |

---

## 1. 🌐 VM 1 — API Maître (`api-master`)

* **Hostname :** `sae-but3-grp-bonvallet-vm1`
* **Accès SSH :** `ssh lukas@10.1.136.47`
* **Rôle :**
  * Hébergement de l'API REST Express (`apps/api-master`) sur le port `3000` (ou reverse-proxy HTTP port `80`).
  * Matchmaking, authentification, annuaire de serveurs actifs et statistiques joueurs.
  * Distribution des fichiers statiques du client Web (`apps/client/dist`).
* **Service Linux (systemd) :**
  ```bash
  # Vérifier l'état du service
  sudo systemctl status propjv-api

  # Redémarrer l'API
  sudo systemctl restart propjv-api

  # Consulter les logs en temps réel
  sudo journalctl -u propjv-api -f
  ```
* **Déploiement automatique :**
  ```bash
  /opt/propjv/deploy.sh [nom-de-branche]
  # Exemple : /opt/propjv/deploy.sh develop
  ```

---

## 2. 🎮 VM 2 — Serveur de Jeu Autoritaire (`game-server`)

* **Hostname :** `sae-but3-grp-bonvallet-vm2`
* **Accès SSH :** `ssh lukas@10.1.136.62`
* **Rôle :**
  * Serveur de jeu temps réel WebSocket (`apps/game-server`) sur le port `8080`.
  * URL WebSocket externe : `ws://10.1.136.62:8080`
  * Physique autoritaire, validation des collisions, gestion des manches, tirs, sifflements et télémétrie.
  * Envoi automatique des rapports de parties à l'API Maître (`http://10.1.136.47:3000/api/internal/matches/report`).
* **Service Linux (systemd) :**
  ```bash
  # Vérifier l'état du service
  sudo systemctl status propjv-game

  # Redémarrer le serveur de jeu
  sudo systemctl restart propjv-game

  # Consulter les logs en temps réel
  sudo journalctl -u propjv-game -f
  ```
* **Déploiement automatique :**
  ```bash
  /opt/propjv/deploy.sh [nom-de-branche]
  # Exemple : /opt/propjv/deploy.sh develop
  ```

---

## 3. 🔐 Bases de Données & Variables d'Environnement

* **Base Relationnelle :** TiDB Cloud (MySQL)
  * `DB_HOST=gateway01.eu-central-1.prod.aws.tidbcloud.com`
  * `DB_PORT=4000`
  * Base : `propjv-db`
* **Base NoSQL :** MongoDB Atlas
  * `MONGO_URI=mongodb+srv://<utilisateur>:<mot_de_passe>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
    (valeur réelle uniquement dans le `.env` de la VM, jamais dans le dépôt)
  * Base : `propjv`
  * Collections : `active_servers`, `match_telemetry`
* **Variables Client lors du build sur VM 1 :**
  * `VITE_API_URL=http://10.1.136.47`
  * `VITE_GAME_SERVER_URL=ws://10.1.136.62:8080`
* **Secret Interne Partagé :**
  * `INTERNAL_API_SECRET=<secret aléatoire de 48 caractères ou plus, identique sur VM1 et VM2>`
    Générer : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
* **Limites anti-abus du serveur de jeu (VM2, facultatif) :**
  * `WS_ALLOWED_ORIGINS=http://10.1.136.47` (origines web autorisées ; à définir en production)
  * `WS_MAX_CONNECTIONS=200` (connexions simultanées au total, défaut 200)
  * `WS_MAX_CONNECTIONS_PER_IP=20` (par adresse IP, défaut 20)

---

## 4. 🚀 Procédure de Déploiement Complet sur les 2 VMs

Pour déployer la branche `develop` sur l'ensemble de l'infrastructure distante :

```bash
# 1. Déployer l'API Maître sur la VM 1
ssh lukas@10.1.136.47 "/opt/propjv/deploy.sh develop"

# 2. Déployer le Serveur de Jeu sur la VM 2
ssh lukas@10.1.136.62 "/opt/propjv/deploy.sh develop"
```
