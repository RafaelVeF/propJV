-- Appliquer avant de déployer l'API qui écrit dans le journal d'administration.
-- Table append-only au niveau applicatif : aucune route de modification ou suppression.
CREATE TABLE IF NOT EXISTS admin_audit_log (
    audit_id INT AUTO_INCREMENT NOT NULL,
    actor_user_id INT NOT NULL,
    actor_username VARCHAR(50) NOT NULL,
    action ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    table_name VARCHAR(100) NOT NULL,
    row_key JSON NOT NULL,
    before_row JSON NULL,
    after_row JSON NULL,
    occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_admin_audit_log PRIMARY KEY (audit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
