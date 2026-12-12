-- Sépare les apparences Hunter des classes de jeu.
-- Non destructif : seeker_classes, ses traductions et ses statistiques historiques restent intactes.

CREATE TABLE IF NOT EXISTS hunter_skins (
    skin_id INT AUTO_INCREMENT NOT NULL,
    internal_name VARCHAR(100) NOT NULL,
    price INT NOT NULL DEFAULT 0,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    asset_path VARCHAR(255) NOT NULL,
    palette_json JSON NULL,
    sort_order INT NOT NULL DEFAULT 100,
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modified_by INT NULL,
    modification_date DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_hunter_skins PRIMARY KEY (skin_id),
    CONSTRAINT uq_hunter_skins_name UNIQUE (internal_name),
    CONSTRAINT chk_hunter_skins_price CHECK (price >= 0),
    CONSTRAINT fk_hunter_skins_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_hunter_skins_modified_by FOREIGN KEY (modified_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hunter_skins_translations (
    skin_translation_id INT AUTO_INCREMENT NOT NULL,
    skin_id INT NOT NULL,
    language_id INT NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    description TEXT NULL,
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modified_by INT NULL,
    modification_date DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_hunter_skins_translations PRIMARY KEY (skin_translation_id),
    CONSTRAINT uq_hunter_skins_trans_entry UNIQUE (skin_id, language_id),
    CONSTRAINT fk_hst_skin FOREIGN KEY (skin_id) REFERENCES hunter_skins (skin_id) ON DELETE CASCADE,
    CONSTRAINT fk_hst_language FOREIGN KEY (language_id) REFERENCES languages (language_id) ON DELETE CASCADE,
    CONSTRAINT fk_hst_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_hst_modified_by FOREIGN KEY (modified_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users_hunter_skins (
    user_hunter_skin_id INT AUTO_INCREMENT NOT NULL,
    user_id INT NOT NULL,
    skin_id INT NOT NULL,
    acquisition_source ENUM('SHOP', 'ADMIN', 'ACHIEVEMENT', 'MIGRATION') NOT NULL DEFAULT 'SHOP',
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_users_hunter_skins PRIMARY KEY (user_hunter_skin_id),
    CONSTRAINT uq_users_hunter_skins_entry UNIQUE (user_id, skin_id),
    CONSTRAINT fk_uhs_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_uhs_skin FOREIGN KEY (skin_id) REFERENCES hunter_skins (skin_id) ON DELETE RESTRICT,
    CONSTRAINT fk_uhs_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reprend les apparences historiques sans importer la classe mécanique Juggernaut.
INSERT INTO hunter_skins (internal_name, price, is_default, asset_path, sort_order)
SELECT CASE sc.internal_name
         WHEN 'seeker_recruit' THEN 'hunter_default'
         WHEN 'seeker_black_hunter' THEN 'hunter_black'
         WHEN 'seeker_cowboy_hunter' THEN 'hunter_cowboy'
       END,
       sc.price, sc.is_default, sc.asset_path,
       CASE sc.internal_name
         WHEN 'seeker_recruit' THEN 0
         WHEN 'seeker_black_hunter' THEN 10
         WHEN 'seeker_cowboy_hunter' THEN 20
       END
FROM seeker_classes sc
WHERE sc.internal_name IN ('seeker_recruit', 'seeker_black_hunter', 'seeker_cowboy_hunter')
ON DUPLICATE KEY UPDATE internal_name = VALUES(internal_name);

INSERT INTO hunter_skins_translations (skin_id, language_id, display_name, description)
SELECT hs.skin_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 'hunter_default' AS internal_name, 'en' AS language_code, 'Hunter' AS display_name, 'Default Hunter appearance.' AS description
    UNION ALL SELECT 'hunter_default', 'fr', 'Chasseur', 'Apparence de base du Chasseur.'
    UNION ALL SELECT 'hunter_black', 'en', 'Black Hunter', 'Black Hunter cosmetic skin.'
    UNION ALL SELECT 'hunter_black', 'fr', 'Black Hunter', 'Tenue Black Hunter.'
    UNION ALL SELECT 'hunter_cowboy', 'en', 'Cowboy Hunter', 'Cowboy Hunter cosmetic skin.'
    UNION ALL SELECT 'hunter_cowboy', 'fr', 'Cowboy', 'Tenue Cowboy.'
) AS v
JOIN hunter_skins hs ON hs.internal_name = v.internal_name COLLATE utf8mb4_unicode_ci
JOIN languages l ON l.language_code = v.language_code COLLATE utf8mb4_unicode_ci
ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), description = VALUES(description);

INSERT INTO hunter_skins_translations (skin_id, language_id, display_name, description, created_by, modified_by)
SELECT hs.skin_id, sct.language_id, sct.display_name, sct.description, sct.created_by, sct.modified_by
FROM seeker_classes sc
JOIN seeker_classes_translations sct ON sct.seeker_class_id = sc.seeker_class_id
JOIN hunter_skins hs ON hs.internal_name = (CASE sc.internal_name
    WHEN 'seeker_recruit' THEN 'hunter_default'
    WHEN 'seeker_black_hunter' THEN 'hunter_black'
    WHEN 'seeker_cowboy_hunter' THEN 'hunter_cowboy'
END) COLLATE utf8mb4_unicode_ci
WHERE sc.internal_name IN ('seeker_recruit', 'seeker_black_hunter', 'seeker_cowboy_hunter')
ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), description = VALUES(description), modified_by = VALUES(modified_by);

-- Ajoute les apparences de secours absentes du catalogue historique.
INSERT INTO hunter_skins (internal_name, price, is_default, asset_path, sort_order)
VALUES
    ('hunter_default', 0, TRUE, '/assets/characters/Hunter/IdleHuntRight.png', 0),
    ('hunter_black', 0, TRUE, '/assets/characters/Black_Hunter/IdleHuntRight.png', 10),
    ('hunter_cowboy', 300, FALSE, '/assets/characters/Cowboy_Hunter/IdleHuntRight.png', 20)
ON DUPLICATE KEY UPDATE internal_name = VALUES(internal_name);

-- Les anciens achats sont conservés dans le nouveau registre de possession.
INSERT INTO users_hunter_skins (user_id, skin_id, acquisition_source, created_by, creation_date)
SELECT usc.user_id, hs.skin_id, 'MIGRATION', usc.created_by, usc.creation_date
FROM users_seeker_classes usc
JOIN seeker_classes sc ON sc.seeker_class_id = usc.seeker_class_id
JOIN hunter_skins hs ON hs.internal_name = (CASE sc.internal_name
    WHEN 'seeker_recruit' THEN 'hunter_default'
    WHEN 'seeker_black_hunter' THEN 'hunter_black'
    WHEN 'seeker_cowboy_hunter' THEN 'hunter_cowboy'
END) COLLATE utf8mb4_unicode_ci
WHERE sc.internal_name IN ('seeker_recruit', 'seeker_black_hunter', 'seeker_cowboy_hunter')
ON DUPLICATE KEY UPDATE user_id = VALUES(user_id);

-- Convertit les apparences équipées vers leurs nouveaux IDs tout en gardant l'ancienne clé pour compatibilité.
UPDATE users u
JOIN seeker_classes sc
  ON sc.seeker_class_id = CAST(JSON_UNQUOTE(JSON_EXTRACT(u.settings, '$.activeSeekerClassId')) AS UNSIGNED)
JOIN hunter_skins hs ON hs.internal_name = (CASE sc.internal_name
    WHEN 'seeker_recruit' THEN 'hunter_default'
    WHEN 'seeker_black_hunter' THEN 'hunter_black'
    WHEN 'seeker_cowboy_hunter' THEN 'hunter_cowboy'
END) COLLATE utf8mb4_unicode_ci
SET u.settings = JSON_SET(COALESCE(u.settings, JSON_OBJECT()), '$.activeHunterSkinId', hs.skin_id)
WHERE sc.internal_name IN ('seeker_recruit', 'seeker_black_hunter', 'seeker_cowboy_hunter')
  AND JSON_EXTRACT(u.settings, '$.activeHunterSkinId') IS NULL;

-- Les anciens IDs qui pointaient vers une vraie classe (ex. Juggernaut) deviennent le skin de base.
UPDATE users u
SET u.settings = JSON_SET(
    COALESCE(u.settings, JSON_OBJECT()),
    '$.activeHunterSkinId',
    (SELECT skin_id FROM hunter_skins WHERE internal_name = 'hunter_default' LIMIT 1)
)
WHERE JSON_EXTRACT(u.settings, '$.activeSeekerClassId') IS NOT NULL
  AND JSON_EXTRACT(u.settings, '$.activeHunterSkinId') IS NULL;
