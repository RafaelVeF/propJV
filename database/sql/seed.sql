-- Référentiel statique de base. Appliquer les migrations 003 à 005 après ce fichier.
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

-- Les catalogues Hunter et palettes sont créés et alimentés par les migrations 003 à 005.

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
