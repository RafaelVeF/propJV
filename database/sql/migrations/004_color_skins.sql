-- Catalogue des palettes cosmétiques Hunter/Prop, distinctes des classes de jeu.
-- Reprise additive : aucun réglage utilisateur n'est supprimé.

CREATE TABLE IF NOT EXISTS shop_color_skins (
    color_skin_id INT NOT NULL,
    color_id VARCHAR(32) NOT NULL,
    price INT NOT NULL DEFAULT 0,
    swatch_hex CHAR(7) NOT NULL,
    swatch_gradient VARCHAR(512) NULL,
    sort_order INT NOT NULL DEFAULT 100,
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modified_by INT NULL,
    modification_date DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_shop_color_skins PRIMARY KEY (color_skin_id),
    CONSTRAINT uq_shop_color_skins_color UNIQUE (color_id),
    CONSTRAINT chk_shop_color_skins_price CHECK (price >= 0),
    CONSTRAINT fk_shop_color_skins_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_shop_color_skins_modified_by FOREIGN KEY (modified_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shop_color_skins_translations (
    color_skin_translation_id INT AUTO_INCREMENT NOT NULL,
    color_skin_id INT NOT NULL,
    language_id INT NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    description TEXT NULL,
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modified_by INT NULL,
    modification_date DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_shop_color_skins_translations PRIMARY KEY (color_skin_translation_id),
    CONSTRAINT uq_shop_color_skins_translation UNIQUE (color_skin_id, language_id),
    CONSTRAINT fk_scst_skin FOREIGN KEY (color_skin_id) REFERENCES shop_color_skins (color_skin_id) ON DELETE CASCADE,
    CONSTRAINT fk_scst_language FOREIGN KEY (language_id) REFERENCES languages (language_id) ON DELETE CASCADE,
    CONSTRAINT fk_scst_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_scst_modified_by FOREIGN KEY (modified_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users_color_skins (
    user_color_skin_id INT AUTO_INCREMENT NOT NULL,
    user_id INT NOT NULL,
    color_skin_id INT NOT NULL,
    acquisition_source ENUM('SHOP', 'ADMIN', 'MIGRATION') NOT NULL DEFAULT 'SHOP',
    created_by INT NULL,
    creation_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_users_color_skins PRIMARY KEY (user_color_skin_id),
    CONSTRAINT uq_users_color_skins_entry UNIQUE (user_id, color_skin_id),
    CONSTRAINT fk_ucs_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_ucs_skin FOREIGN KEY (color_skin_id) REFERENCES shop_color_skins (color_skin_id) ON DELETE RESTRICT,
    CONSTRAINT fk_ucs_created_by FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO shop_color_skins (color_skin_id, color_id, price, swatch_hex, swatch_gradient, sort_order)
VALUES
    (1, 'red', 100, '#dc2626', NULL, 10),
    (2, 'black', 150, '#1f2937', NULL, 20),
    (3, 'violet', 200, '#d946ef', NULL, 30),
    (4, 'cowboy', 250, '#c2864e', 'linear-gradient(135deg, #c2864e 0%, #c2864e 48%, #4772ab 52%, #253b59 100%)', 40),
    (5, 'emerald', 200, '#10b981', 'linear-gradient(135deg, #34d399 0%, #059669 52%, #06b6d4 100%)', 50),
    (6, 'sunset', 250, '#f97316', 'linear-gradient(135deg, #fb923c 0%, #ef4444 45%, #7c3aed 100%)', 60);

INSERT IGNORE INTO shop_color_skins_translations (color_skin_id, language_id, display_name, description)
SELECT v.color_skin_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 1 AS color_skin_id, 'fr' AS language_code, 'Couleur Rouge' AS display_name, 'Débloque le coloris Rouge pour votre Hunter, votre Drone et votre Prop.' AS description
    UNION ALL SELECT 1, 'en', 'Red Color', 'Unlocks the Red color for your Hunter, Drone and Prop.'
    UNION ALL SELECT 2, 'fr', 'Couleur Noir', 'Débloque le coloris Noir furtif pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 2, 'en', 'Black Color', 'Unlocks the stealth Black color for your Hunter, Drone and Prop.'
    UNION ALL SELECT 3, 'fr', 'Couleur Violet (Fuchsia)', 'Débloque le coloris Violet Fuchsia pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 3, 'en', 'Violet Color (Fuchsia)', 'Unlocks the Violet Fuchsia color for your Hunter, Drone and Prop.'
    UNION ALL SELECT 4, 'fr', 'Thème Cowboy', 'Coloris bicolore Cuir Brun & Denim pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 4, 'en', 'Cowboy Theme', 'Brown leather and denim colors for your Hunter, Drone and Prop.'
    UNION ALL SELECT 5, 'fr', 'Thème Émeraude', 'Coloris Émeraude & Cyan pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 5, 'en', 'Emerald Theme', 'Emerald and cyan colors for your Hunter, Drone and Prop.'
    UNION ALL SELECT 6, 'fr', 'Thème Crépuscule', 'Coloris Corail & Indigo pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 6, 'en', 'Sunset Theme', 'Coral and indigo colors for your Hunter, Drone and Prop.'
) AS v
JOIN languages l ON l.language_code = v.language_code COLLATE utf8mb4_unicode_ci;

-- Reprend les six couleurs acquises avant leur stockage relationnel.
INSERT IGNORE INTO users_color_skins (user_id, color_skin_id, acquisition_source, created_by)
SELECT DISTINCT u.user_id, cs.color_skin_id, 'MIGRATION', u.user_id
FROM users u
JOIN shop_color_skins cs
  ON JSON_CONTAINS(
       COALESCE(JSON_EXTRACT(u.settings, '$.unlockedColors'), JSON_ARRAY()),
       JSON_QUOTE(cs.color_id)
     );
