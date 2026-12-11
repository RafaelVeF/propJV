-- Référentiel statique essentiel de PropJV (idempotent, compatible MySQL 8+ et TiDB Cloud).
-- Les textes écrits dans ce fichier sont comparés aux colonnes utf8mb4_unicode_ci des tables :
-- la connexion doit utiliser la même collation, sinon « Illegal mix of collations » (TiDB Cloud).
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
-- Les cartes (maps), props et associations (maps_props) sont gérés séparément par catalog_sync.sql (généré via pnpm sync:catalog).

-- 1. Langues supportées
INSERT INTO languages (language_code, name) VALUES
('en', 'English'),
('fr', 'Français')
ON DUPLICATE KEY UPDATE
    name = VALUES(name);

-- 2. Catalogue des succès (icônes correspondantes : /assets/achievements/<internal_name>.svg)
INSERT INTO achievements (internal_name, reward, target_value) VALUES
('ach_first_win',      50,    1),
('ach_chameleon',     100,   15),
('ach_terminator',    300,   20),
('ach_win_25',        500,   25),
('ach_kill_1',         50,    1),
('ach_cleaner',       150,    5),
('ach_win_5',         100,    5),
('ach_win_10',        250,   10),
('ach_survive_time',  150,  600),
('ach_rich',          200, 1000),
('ach_taunt_spam',    100,   10),
('ach_props_smasher', 100,   10),
('ach_streak_3',      150,    3),
('ach_make_friend',    50,    1),
('ach_damage_dealer', 150,  500),
('ach_veteran',       150,   10),
-- Succès de la visite libre (JPO), débloqués par le client puis envoyés via POST /api/achievements/visit
('visit_explorateur',     50, 1),
('visit_futur_bde',       25, 1),
('visit_premiere_quete',  25, 1),
('visit_diplome',         50, 1),
('visit_debogueur',       25, 1),
('visit_camp',            25, 1),
('visit_collectionneur',  75, 1),
('visit_serviable',      100, 1)
ON DUPLICATE KEY UPDATE
    reward = VALUES(reward),
    target_value = VALUES(target_value);

-- 3. Traductions des succès
INSERT INTO achievements_translations (achievement_id, language_id, display_name, description)
SELECT a.achievement_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 'ach_first_win' AS internal_name, 'en' AS lang_code, 'First Victory' AS display_name, 'Win your very first match as Hider or Seeker.' AS description
    UNION ALL SELECT 'ach_first_win',      'fr', 'Première Victoire',      'Remportez votre toute première partie en tant que Prop ou Chasseur.'
    UNION ALL SELECT 'ach_chameleon',      'en', 'Compulsive Chameleon',   'Morph at least 15 times into different Props.'
    UNION ALL SELECT 'ach_chameleon',      'fr', 'Caméléon Compulsif',     'Métamorphosez-vous au moins 15 fois en Prop.'
    UNION ALL SELECT 'ach_terminator',     'en', 'Terminator',             'Eliminate 20 Props in total.'
    UNION ALL SELECT 'ach_terminator',     'fr', 'Terminator',             'Éliminez 20 Props au total.'
    UNION ALL SELECT 'ach_win_25',         'en', 'Living Legend',          'Achieve 25 victories overall.'
    UNION ALL SELECT 'ach_win_25',         'fr', 'Légende Vivante',        'Remportez 25 victoires au total.'
    UNION ALL SELECT 'ach_kill_1',         'en', 'First Blood',            'Eliminate your first Prop as a Seeker.'
    UNION ALL SELECT 'ach_kill_1',         'fr', 'Premier Sang',           'Éliminez votre premier Prop en tant que Chasseur.'
    UNION ALL SELECT 'ach_cleaner',        'en', 'The Cleaner',            'Eliminate 5 Props in total.'
    UNION ALL SELECT 'ach_cleaner',        'fr', 'Nettoyeur',              'Éliminez 5 Props au total.'
    UNION ALL SELECT 'ach_win_5',          'en', 'Podium Regular',         'Achieve 5 victories overall.'
    UNION ALL SELECT 'ach_win_5',          'fr', 'Habitué du Podium',      'Remportez 5 victoires au total.'
    UNION ALL SELECT 'ach_win_10',         'en', 'Game Master',            'Achieve 10 victories overall.'
    UNION ALL SELECT 'ach_win_10',         'fr', 'Maître du Jeu',          'Remportez 10 victoires au total.'
    UNION ALL SELECT 'ach_survive_time',   'en', 'Extreme Survivor',       'Survive for a total of 10 minutes (600 seconds) in matches.'
    UNION ALL SELECT 'ach_survive_time',   'fr', 'Survivant de l’Extrême', 'Cumulez 10 minutes (600 secondes) de jeu en partie.'
    UNION ALL SELECT 'ach_rich',           'en', 'Filthy Rich',            'Reach a balance of 1,000 coins in your bank.'
    UNION ALL SELECT 'ach_rich',           'fr', 'Plein aux As',           'Atteignez un solde de 1 000 pièces en banque.'
    UNION ALL SELECT 'ach_taunt_spam',     'en', 'Chicken Taunter',        'Trigger 10 taunts (Cot-cot!) to mock the Seekers.'
    UNION ALL SELECT 'ach_taunt_spam',     'fr', 'La Poule Mouillée',      'Déclenchez 10 railleries (Cot-cot !) pour narguer les Chasseurs.'
    UNION ALL SELECT 'ach_props_smasher',  'en', 'Demolition Squad',       'Destroy 10 scenery objects or decoy props.'
    UNION ALL SELECT 'ach_props_smasher',  'fr', 'Démolisseur',            'Détruisez 10 objets du décor ou faux props.'
    UNION ALL SELECT 'ach_streak_3',       'en', 'On Fire',                'Chain a win streak of 3 consecutive matches.'
    UNION ALL SELECT 'ach_streak_3',       'fr', 'Série Brûlante',         'Enchaînez une série de 3 victoires consécutives.'
    UNION ALL SELECT 'ach_make_friend',    'en', 'True Friendship',        'Have at least 1 accepted friend in your list.'
    UNION ALL SELECT 'ach_make_friend',    'fr', 'C’est Beau l’Amitié',    'Ayez au moins 1 ami dans votre liste d’amis.'
    UNION ALL SELECT 'ach_damage_dealer',  'en', 'Heavy Artillery',        'Deal a total of 500 damage to opponents.'
    UNION ALL SELECT 'ach_damage_dealer',  'fr', 'Gros Calibres',          'Infligez un total de 500 dégâts aux adversaires.'
    UNION ALL SELECT 'ach_veteran',        'en', 'PropJV Veteran',         'Play at least 10 full matches.'
    UNION ALL SELECT 'ach_veteran',        'fr', 'Vétéran de PropJV',      'Disputez au moins 10 parties complètes.'
    UNION ALL SELECT 'visit_explorateur',    'en', 'Department Explorer',     'Discover every place of the guided tour.'
    UNION ALL SELECT 'visit_explorateur',    'fr', 'Explorateur du département', 'Découvrez tous les lieux de la visite.'
    UNION ALL SELECT 'visit_futur_bde',      'en', 'Future BDE Member',       'Complete the student union quiz during the tour.'
    UNION ALL SELECT 'visit_futur_bde',      'fr', 'Futur membre du BDE',     'Terminez le quiz du BDE pendant la visite.'
    UNION ALL SELECT 'visit_premiere_quete', 'en', 'Helping Hand',            'Complete your first quest during the tour.'
    UNION ALL SELECT 'visit_premiere_quete', 'fr', 'Premier coup de main',    'Terminez une première quête pendant la visite.'
    UNION ALL SELECT 'visit_diplome',        'en', 'Guest of Honour',         'Receive the diploma from the thesis jury.'
    UNION ALL SELECT 'visit_diplome',        'fr', 'Visiteur d’honneur',      'Recevez le diplôme du Jury de soutenance.'
    UNION ALL SELECT 'visit_debogueur',      'en', 'Budding Debugger',        'Fix Nathan’s bug.'
    UNION ALL SELECT 'visit_debogueur',      'fr', 'Débogueur en herbe',      'Résolvez le bug de Nathan.'
    UNION ALL SELECT 'visit_camp',           'en', 'Pick a Side',             'Take sides in the Java vs C# debate.'
    UNION ALL SELECT 'visit_camp',           'fr', 'Choisis ton camp',        'Prenez parti dans le débat Java contre C#.'
    UNION ALL SELECT 'visit_collectionneur', 'en', 'Grand Duck Master',       'Gather the seven debugging ducks in the museum.'
    UNION ALL SELECT 'visit_collectionneur', 'fr', 'Grand maître du canard',  'Réunissez les sept canards de débogage au musée.'
    UNION ALL SELECT 'visit_serviable',      'en', 'Most Helpful Visitor',    'Complete every quest of the tour.'
    UNION ALL SELECT 'visit_serviable',      'fr', 'Le plus serviable du département', 'Terminez toutes les quêtes de la visite.'
) AS v
INNER JOIN achievements a ON a.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code
ON DUPLICATE KEY UPDATE
    display_name = VALUES(display_name),
    description = VALUES(description);

-- Catalogue cosmétique indépendant des classes de jeu
INSERT IGNORE INTO hunter_skins (internal_name, price, is_default, asset_path, sort_order)
SELECT v.internal_name, v.price, v.is_default, v.asset_path, v.sort_order
FROM (
    SELECT 'hunter_default' AS internal_name, 0 AS price, TRUE AS is_default,
           '/assets/characters/Hunter/IdleHuntRight.png' AS asset_path, 0 AS sort_order
    UNION ALL SELECT 'hunter_black', 0, TRUE,
           '/assets/characters/Black_Hunter/IdleHuntRight.png', 10
    UNION ALL SELECT 'hunter_cowboy', 300, FALSE,
           '/assets/characters/Cowboy_Hunter/IdleHuntRight.png', 20
) AS v;

INSERT IGNORE INTO hunter_skins_translations (skin_id, language_id, display_name, description)
SELECT hs.skin_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 'hunter_default' AS internal_name, 'en' AS lang_code, 'Hunter' AS display_name, 'Default Hunter appearance.' AS description
    UNION ALL SELECT 'hunter_default', 'fr', 'Chasseur', 'Apparence de base du Chasseur.'
    UNION ALL SELECT 'hunter_black', 'en', 'Black Hunter', 'Black Hunter cosmetic skin.'
    UNION ALL SELECT 'hunter_black', 'fr', 'Black Hunter', 'Tenue Black Hunter.'
    UNION ALL SELECT 'hunter_cowboy', 'en', 'Cowboy Hunter', 'Cowboy Hunter cosmetic skin.'
    UNION ALL SELECT 'hunter_cowboy', 'fr', 'Cowboy', 'Tenue Cowboy.'
) AS v
INNER JOIN hunter_skins hs ON hs.internal_name = v.internal_name COLLATE utf8mb4_unicode_ci
INNER JOIN languages l ON l.language_code = v.lang_code COLLATE utf8mb4_unicode_ci;

-- Palettes cosmétiques Hunter/Prop; les valeurs existantes ne sont pas écrasées au réamorçage.
INSERT IGNORE INTO shop_color_skins (color_skin_id, color_id, price, swatch_hex, swatch_gradient, sort_order) VALUES
(1, 'red', 100, '#dc2626', NULL, 10),
(2, 'black', 150, '#1f2937', NULL, 20),
(3, 'violet', 200, '#d946ef', NULL, 30),
(4, 'cowboy', 250, '#c2864e', 'linear-gradient(135deg, #c2864e 0%, #c2864e 48%, #4772ab 52%, #253b59 100%)', 40),
(5, 'emerald', 200, '#10b981', 'linear-gradient(135deg, #34d399 0%, #059669 52%, #06b6d4 100%)', 50),
(6, 'sunset', 250, '#f97316', 'linear-gradient(135deg, #fb923c 0%, #ef4444 45%, #7c3aed 100%)', 60);

INSERT IGNORE INTO shop_color_skins_translations (color_skin_id, language_id, display_name, description)
SELECT v.color_skin_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 1 AS color_skin_id, 'en' AS language_code, 'Red Color' AS display_name, 'Unlocks the Red color for your Hunter, Drone and Prop.' AS description
    UNION ALL SELECT 1, 'fr', 'Couleur Rouge', 'Débloque le coloris Rouge pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 2, 'en', 'Black Color', 'Unlocks the stealth Black color for your Hunter, Drone and Prop.'
    UNION ALL SELECT 2, 'fr', 'Couleur Noir', 'Débloque le coloris Noir furtif pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 3, 'en', 'Violet Color (Fuchsia)', 'Unlocks the Violet Fuchsia color for your Hunter, Drone and Prop.'
    UNION ALL SELECT 3, 'fr', 'Couleur Violet (Fuchsia)', 'Débloque le coloris Violet Fuchsia pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 4, 'en', 'Cowboy Theme', 'Brown leather and denim colors for your Hunter, Drone and Prop.'
    UNION ALL SELECT 4, 'fr', 'Thème Cowboy', 'Coloris bicolore Cuir Brun & Denim pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 5, 'en', 'Emerald Theme', 'Emerald and cyan colors for your Hunter, Drone and Prop.'
    UNION ALL SELECT 5, 'fr', 'Thème Émeraude', 'Coloris Émeraude & Cyan pour votre Hunter, votre Drone et votre Prop.'
    UNION ALL SELECT 6, 'en', 'Sunset Theme', 'Coral and indigo colors for your Hunter, Drone and Prop.'
    UNION ALL SELECT 6, 'fr', 'Thème Crépuscule', 'Coloris Corail & Indigo pour votre Hunter, votre Drone et votre Prop.'
) AS v
INNER JOIN languages l ON l.language_code = v.language_code COLLATE utf8mb4_unicode_ci;

UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex',swatch_hex,'secondaryHex',NULL,'eyeHex','#22d3ee') WHERE color_id='red' AND palette_json IS NULL;
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex','#50515a','secondaryHex',NULL,'eyeHex','#dc2626') WHERE color_id='black' AND palette_json IS NULL;
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex','#d946ef','secondaryHex',NULL,'eyeHex','#00ffd3') WHERE color_id='violet' AND palette_json IS NULL;
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#c2864e','secondaryHex','#4772ab','eyeHex','#ffdf2d') WHERE color_id='cowboy' AND palette_json IS NULL;
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#10b981','secondaryHex','#06b6d4','eyeHex','#bef264') WHERE color_id='emerald' AND palette_json IS NULL;
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#f97316','secondaryHex','#7c3aed','eyeHex','#fde047') WHERE color_id='sunset' AND palette_json IS NULL;

INSERT IGNORE INTO shop_color_skins (color_skin_id,color_id,price,swatch_hex,swatch_gradient,sort_order,palette_json,unlock_source,achievement_hint)
VALUES
 (7,'iron',0,'#94a3b8','linear-gradient(135deg, #b8c6d8 0%, #64748b 52%, #1e293b 100%)',70,JSON_OBJECT('mode','GRADIENT','primaryHex','#b8c6d8','secondaryHex','#334155','eyeHex','#60a5fa'),'ACHIEVEMENT','Trouvez le canard de fer pendant la visite libre'),
 (8,'bronze',0,'#b45309','linear-gradient(135deg, #fed7aa 0%, #c2641e 50%, #3b1908 100%)',80,JSON_OBJECT('mode','GRADIENT','primaryHex','#fed7aa','secondaryHex','#3b1908','eyeHex','#34d399'),'ACHIEVEMENT','Trouvez le canard de bronze pendant la visite libre'),
 (9,'silver',0,'#cbd5e1','linear-gradient(135deg, #ffffff 0%, #b8c6d8 52%, #3a4658 100%)',90,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#3a4658','eyeHex','#38bdf8'),'ACHIEVEMENT','Trouvez le canard argenté pendant la visite libre'),
 (10,'gold',0,'#facc15','linear-gradient(135deg, #fef9c3 0%, #eab308 50%, #683404 100%)',100,JSON_OBJECT('mode','GRADIENT','primaryHex','#fef9c3','secondaryHex','#683404','eyeHex','#f87171'),'ACHIEVEMENT','Trouvez le canard doré pendant la visite libre'),
 (11,'platinum',0,'#a5b4fc','linear-gradient(135deg, #ffffff 0%, #b4bef8 50%, #363a62 100%)',110,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#363a62','eyeHex','#c084fc'),'ACHIEVEMENT','Trouvez le canard de platine pendant la visite libre'),
 (12,'crystal',0,'#38bdf8','linear-gradient(135deg, #d8f8ff 0%, #38bdf8 48%, #a855f7 82%, #1e2a76 100%)',120,JSON_OBJECT('mode','GRADIENT','primaryHex','#d8f8ff','secondaryHex','#7e22ce','eyeHex','#f0abfc'),'ACHIEVEMENT','Trouvez le canard de cristal pendant la visite libre'),
 (13,'diamond',0,'#22d3ee','linear-gradient(135deg, #ffffff 0%, #9ce8ff 45%, #2492d8 80%, #0e4888 100%)',130,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#0e4888','eyeHex','#ffffff'),'ACHIEVEMENT','Trouvez le canard de diamant pendant la visite libre');

INSERT IGNORE INTO shop_color_skins_translations (color_skin_id,language_id,display_name,description)
SELECT cs.color_skin_id,l.language_id,v.display_name,v.description
FROM (
 SELECT 'iron' color_id,'fr' language_code,'Fer' display_name,'Palette obtenue en trouvant le canard de fer.' description UNION ALL
 SELECT 'iron','en','Iron','Earned by finding the iron duck.' UNION ALL
 SELECT 'bronze','fr','Bronze','Palette obtenue en trouvant le canard de bronze.' UNION ALL
 SELECT 'bronze','en','Bronze','Earned by finding the bronze duck.' UNION ALL
 SELECT 'silver','fr','Argent','Palette obtenue en trouvant le canard argenté.' UNION ALL
 SELECT 'silver','en','Silver','Earned by finding the silver duck.' UNION ALL
 SELECT 'gold','fr','Or','Palette obtenue en trouvant le canard doré.' UNION ALL
 SELECT 'gold','en','Gold','Earned by finding the golden duck.' UNION ALL
 SELECT 'platinum','fr','Platine','Palette obtenue en trouvant le canard de platine.' UNION ALL
 SELECT 'platinum','en','Platinum','Earned by finding the platinum duck.' UNION ALL
 SELECT 'crystal','fr','Cristal','Palette obtenue en trouvant le canard de cristal.' UNION ALL
 SELECT 'crystal','en','Crystal','Earned by finding the crystal duck.' UNION ALL
 SELECT 'diamond','fr','Diamant','Palette obtenue en trouvant le canard de diamant.' UNION ALL
 SELECT 'diamond','en','Diamond','Earned by finding the diamond duck.'
) v JOIN shop_color_skins cs ON cs.color_id=v.color_id COLLATE utf8mb4_unicode_ci
JOIN languages l ON l.language_code=v.language_code COLLATE utf8mb4_unicode_ci;

INSERT INTO shop_color_skin_id_seq (sequence_id,next_id)
SELECT 1,COALESCE(MAX(color_skin_id),0)+1 FROM shop_color_skins
ON DUPLICATE KEY UPDATE next_id=GREATEST(next_id,VALUES(next_id));

-- 4. Catalogue des taunts (fichiers audio dans apps/client/public/assets/audio/)
INSERT INTO taunts (internal_name, price, is_default, cooldown, asset_path) VALUES
('taunt_chicken',      0, TRUE,  4.0, '/assets/audio/chicken.ogg'),
('taunt_evil_laugh', 150, FALSE, 8.0, '/assets/audio/evil_laugh.ogg'),
('taunt_whistle',    100, FALSE, 5.0, '/assets/audio/whistle.ogg'),
('taunt_horn',       120, FALSE, 5.0, '/assets/audio/horn.wav'),
('taunt_boing',      140, FALSE, 4.5, '/assets/audio/boing.wav'),
('taunt_quack',      180, FALSE, 4.0, '/assets/audio/duck_quack.wav')
ON DUPLICATE KEY UPDATE
    price = VALUES(price),
    is_default = VALUES(is_default),
    cooldown = VALUES(cooldown),
    asset_path = VALUES(asset_path);

-- 5. Traductions des taunts
INSERT INTO taunts_translations (taunt_id, language_id, display_name)
SELECT t.taunt_id, l.language_id, v.display_name
FROM (
    SELECT 'taunt_chicken' AS internal_name, 'en' AS lang_code, 'Chicken Cluck' AS display_name
    UNION ALL SELECT 'taunt_chicken',    'fr', 'Cot-cot'
    UNION ALL SELECT 'taunt_evil_laugh', 'en', 'Evil Laugh'
    UNION ALL SELECT 'taunt_evil_laugh', 'fr', 'Rire machiavélique'
    UNION ALL SELECT 'taunt_whistle',    'en', 'Whistle'
    UNION ALL SELECT 'taunt_whistle',    'fr', 'Sifflement'
    UNION ALL SELECT 'taunt_horn',       'en', 'Clown Horn'
    UNION ALL SELECT 'taunt_horn',       'fr', 'Klaxon de clown'
    UNION ALL SELECT 'taunt_boing',      'en', 'Spring Boing'
    UNION ALL SELECT 'taunt_boing',      'fr', 'Ressort Boing'
    UNION ALL SELECT 'taunt_quack',      'en', 'Mocking Quack'
    UNION ALL SELECT 'taunt_quack',      'fr', 'Coin-coin moqueur'
) AS v
INNER JOIN taunts t ON t.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code
ON DUPLICATE KEY UPDATE
    display_name = VALUES(display_name);

-- 6. Catalogue des armes (aligné sur WEAPONS dans @prop-hunt/shared et apps/client/public/assets/weapons/)
INSERT INTO weapons (internal_name, weapon_type, damage, miss_penalty_health, asset_path) VALUES
('weapon_wave_gun', 'MELEE',  40, 2, '/assets/weapons/wave_gun.png'),
('weapon_rifle',    'RANGED', 20, 5, '/assets/weapons/rifle.png'),
('weapon_launcher', 'RANGED', 70, 5, '/assets/weapons/launcher.png')
ON DUPLICATE KEY UPDATE
    weapon_type = VALUES(weapon_type),
    damage = VALUES(damage),
    miss_penalty_health = VALUES(miss_penalty_health),
    asset_path = VALUES(asset_path);

-- 7. Traductions des armes
INSERT INTO weapons_translations (weapon_id, language_id, display_name, description)
SELECT w.weapon_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 'weapon_wave_gun' AS internal_name, 'en' AS lang_code, 'Wave Gun' AS display_name, 'Short-range sonic wave emitter.' AS description
    UNION ALL SELECT 'weapon_wave_gun', 'fr', 'Canon à ondes', 'Émetteur d’ondes soniques à courte portée.'
    UNION ALL SELECT 'weapon_rifle',    'en', 'Pulse Rifle',   'Reliable semi-automatic rifle.'
    UNION ALL SELECT 'weapon_rifle',    'fr', 'Fusil',         'Fusil semi-automatique standard des chasseurs.'
    UNION ALL SELECT 'weapon_launcher', 'en', 'Launcher',      'Explosive launcher with wide blast radius.'
    UNION ALL SELECT 'weapon_launcher', 'fr', 'Lanceur',       'Lance-grenades explosif à large rayon d’impact.'
) AS v
INNER JOIN weapons w ON w.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code
ON DUPLICATE KEY UPDATE
    display_name = VALUES(display_name),
    description = VALUES(description);

-- 8. Classes de Seekers (sprites dans apps/client/public/assets/characters/Hunter/)
INSERT INTO seeker_classes (internal_name, price, is_default, health, asset_path, melee_weapon_id, ranged_weapon_id)
SELECT v.internal_name, v.price, v.is_default, v.health, v.asset_path, wm.weapon_id, wr.weapon_id
FROM (
    SELECT 'seeker_recruit' AS internal_name, 0 AS price, TRUE AS is_default, 100 AS health,
           '/assets/characters/Hunter/MoveHuntSouth.png' AS asset_path,
           'weapon_wave_gun' AS melee_weapon, 'weapon_rifle' AS ranged_weapon
    UNION ALL
    SELECT 'seeker_juggernaut', 500, FALSE, 160,
           '/assets/characters/Hunter/IdleHuntRight.png',
           'weapon_wave_gun', 'weapon_launcher'
    UNION ALL
    SELECT 'seeker_black_hunter', 0, TRUE, 100,
           '/assets/characters/Black_Hunter/IdleHuntRight.png',
           'weapon_wave_gun', 'weapon_rifle'
    UNION ALL
    SELECT 'seeker_cowboy_hunter', 300, FALSE, 100,
           '/assets/characters/Cowboy_Hunter/IdleHuntRight.png',
           'weapon_wave_gun', 'weapon_rifle'
) AS v
INNER JOIN weapons wm ON wm.internal_name = v.melee_weapon
INNER JOIN weapons wr ON wr.internal_name = v.ranged_weapon
ON DUPLICATE KEY UPDATE
    price = VALUES(price),
    is_default = VALUES(is_default),
    health = VALUES(health),
    asset_path = VALUES(asset_path),
    melee_weapon_id = VALUES(melee_weapon_id),
    ranged_weapon_id = VALUES(ranged_weapon_id);

-- 9. Traductions des classes de Seekers
INSERT INTO seeker_classes_translations (seeker_class_id, language_id, display_name, description)
SELECT sc.seeker_class_id, l.language_id, v.display_name, v.description
FROM (
    SELECT 'seeker_recruit' AS internal_name, 'en' AS lang_code, 'Recruit' AS display_name, 'Balanced starter seeker class.' AS description
    UNION ALL SELECT 'seeker_recruit',       'fr', 'Recrue',        'Classe de base équilibrée.'
    UNION ALL SELECT 'seeker_juggernaut',    'en', 'Juggernaut',    'Tough armored seeker with devastating weapons.'
    UNION ALL SELECT 'seeker_juggernaut',    'fr', 'Colosse',       'Chercheur résistant équipé d’armes lourdes.'
    UNION ALL SELECT 'seeker_black_hunter',  'en', 'Black Hunter',  'Black Hunter cosmetic skin.'
    UNION ALL SELECT 'seeker_black_hunter',  'fr', 'Black Hunter',  'Tenue Black Hunter.'
    UNION ALL SELECT 'seeker_cowboy_hunter', 'en', 'Cowboy Hunter', 'Cowboy Hunter cosmetic skin.'
    UNION ALL SELECT 'seeker_cowboy_hunter', 'fr', 'Cowboy',        'Tenue Cowboy.'
) AS v
INNER JOIN seeker_classes sc ON sc.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code
ON DUPLICATE KEY UPDATE
    display_name = VALUES(display_name),
    description = VALUES(description);
