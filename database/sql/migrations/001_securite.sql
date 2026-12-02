-- Migration 001 : sécurité (sessions en base + rapports de partie sans doublon)
-- À exécuter UNE fois sur la base TiDB (console SQL de TiDB Cloud ou client mysql).
-- L'API refuse de démarrer tant que cette migration n'est pas appliquée.
-- Le script peut être relancé sans risque (IF NOT EXISTS).

-- 1. Sessions de connexion
--
-- Chaque connexion crée une ligne. Le jeton remis au navigateur contient un
-- identifiant de session aléatoire ; la base ne garde que son empreinte SHA-256.
-- L'API retrouve l'utilisateur à partir de cette ligne, jamais à partir du
-- contenu du jeton : un jeton fabriqué à la main ne correspond à aucune session.

CREATE TABLE IF NOT EXISTS user_sessions (
    session_id INT AUTO_INCREMENT NOT NULL,
    session_hash CHAR(64) NOT NULL,
    user_id INT NOT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL DEFAULT NULL,
    user_agent VARCHAR(255) NULL,
    CONSTRAINT pk_user_sessions PRIMARY KEY (session_id),
    CONSTRAINT uq_user_sessions_hash UNIQUE (session_hash),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    INDEX idx_user_sessions_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Identifiant unique des rapports de partie : le serveur de jeu peut renvoyer
--    un rapport après une coupure de l'API sans que les pièces soient créditées deux fois.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS report_id VARCHAR(64) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_matches_report_id ON matches (report_id);
