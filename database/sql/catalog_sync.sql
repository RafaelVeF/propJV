-- ============================================================================
-- FICHIER GÉNÉRÉ AUTOMATIQUEMENT PAR `pnpm sync:catalog` (scripts/sync-catalog.ts)
-- NE PAS MODIFIER MANUELLEMENT : relancer `pnpm sync:catalog` après toute édition Tiled.
-- Idempotent (ON DUPLICATE KEY UPDATE / INSERT IGNORE) — aucun DELETE ni TRUNCATE.
-- Compatible MySQL 8+ et TiDB Cloud. Prérequis : exécuter schema.sql, seed.sql et les migrations 003 à 005 avant.
-- ============================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 1. Synchronisation des cartes (maps)
INSERT INTO maps (internal_name, hiding_time, round_duration, asset_path) VALUES
('map_01_32p_bureaux', 30, 240, '/assets/maps/map_01_32p.tmj'),
('map_01_32p_salle_de_tp', 30, 240, '/assets/maps/map_01_32p.tmj'),
('map_01_32p_salle_examen', 30, 180, '/assets/maps/map_01_32p.tmj'),
('map_01_32p', 30, 360, '/assets/maps/map_01_32p.tmj')
ON DUPLICATE KEY UPDATE
    hiding_time = VALUES(hiding_time),
    round_duration = VALUES(round_duration),
    asset_path = VALUES(asset_path);

-- 2. Libellés officiels des 4 cartes (maps_translations)
INSERT INTO maps_translations (map_id, language_id, display_name)
SELECT m.map_id, l.language_id, v.display_name
FROM (
    SELECT 'map_01_32p_bureaux' AS internal_name, 'en' AS lang_code, 'Offices' AS display_name
    UNION ALL SELECT 'map_01_32p_bureaux', 'fr', 'Bureaux'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'en', 'Computer Lab'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'fr', 'Salle de TP'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'en', 'Exam Room'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'fr', 'Salle d''examen'
    UNION ALL SELECT 'map_01_32p', 'en', 'Full Map'
    UNION ALL SELECT 'map_01_32p', 'fr', 'Carte entière'
) AS v
INNER JOIN maps m ON m.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code
ON DUPLICATE KEY UPDATE
    display_name = VALUES(display_name);

-- 3. Synchronisation du catalogue des props (DEFAULT_PROPS + familles Tiled)
INSERT INTO props (internal_name, health, asset_path, width, height, hitbox_radius) VALUES
('prop_wall_painting', 50, '/assets/props/board/Tableau_Mur.png', 32, 32, 15),
('prop_chair', 40, '/assets/props/chair/Chair_F.png', 32, 64, 15),
('prop_desk', 80, '/assets/props/desk/Desk_F.png', 64, 32, 15),
('prop_bag', 45, '/assets/props/bag/Bag_F.png', 32, 32, 14),
('prop_can', 20, '/assets/props/can/Can_F.png', 32, 32, 10),
('prop_vending_machine', 150, '/assets/props/vending_machine/Vending_machine_F.png', 48, 64, 22),
('decor_archive_boxes', 40, '/assets/props/decor/Stockage/Archive_Boxes_F.png', 32, 32, 8),
('decor_armchair', 40, '/assets/props/decor/Detente/Armchair_F.png', 32, 32, 10),
('decor_bar_stool', 40, '/assets/props/decor/Detente/Bar_Stool_F.png', 32, 32, 8),
('decor_bar_table', 60, '/assets/props/decor/Detente/Bar_Table_F.png', 32, 64, 9),
('decor_bench', 60, '/assets/props/decor/Bench_F.png', 64, 32, 9),
('decor_brooms', 60, '/assets/props/decor/Balais/Brooms_F.png', 32, 64, 8),
('decor_cabinet', 100, '/assets/props/decor/Bureau/Cabinet_F.png', 64, 64, 10),
('decor_cleaning_cart', 100, '/assets/props/decor/Balais/Cleaning_Cart_F.png', 64, 64, 9),
('decor_cleaning_shelf', 60, '/assets/props/decor/Balais/Cleaning_Shelf_F.png', 32, 64, 13),
('decor_clock_wall', 40, '/assets/props/decor/Detente/Clock_Wall.png', 32, 32, 8),
('decor_coffee_machine_counter', 60, '/assets/props/decor/Detente/Coffee_Machine_Counter_F.png', 32, 64, 12),
('decor_coffee_table', 60, '/assets/props/decor/Detente/Coffee_Table_F.png', 64, 32, 9),
('decor_dartboard_wall', 40, '/assets/props/decor/Detente/Dartboard_Wall.png', 32, 32, 8),
('decor_extinguisher', 40, '/assets/props/decor/extinguisher.png', 32, 32, 8),
('decor_filing_cabinet', 60, '/assets/props/decor/Stockage/Filing_Cabinet_F.png', 32, 64, 11),
('decor_games_shelf', 60, '/assets/props/decor/Detente/Games_Shelf_F.png', 32, 64, 12),
('decor_indoor_plant', 60, '/assets/props/decor/Indoor_Plant_F.png', 32, 64, 9),
('decor_locker', 60, '/assets/props/decor/Locker_F.png', 32, 64, 11),
('decor_meeting_table', 150, '/assets/props/decor/Bureau/Meeting_Table_F.png', 256, 96, 22),
('decor_microwave_table', 60, '/assets/props/decor/Detente/Microwave_Table_F.png', 32, 64, 11),
('decor_mop_bucket', 40, '/assets/props/decor/Balais/Mop_Bucket_F.png', 32, 32, 8),
('decor_nas', 40, '/assets/props/decor/Serveur/NAS_F.png', 32, 32, 8),
('decor_office_chair', 60, '/assets/props/decor/Bureau/Office_Chair_F.png', 32, 64, 15),
('decor_pc_desk', 100, '/assets/props/decor/PC_Desk_F.png', 64, 64, 10),
('decor_pc_desk2', 100, '/assets/props/decor/PC_Desk2_F.png', 64, 64, 10),
('decor_poster_bde', 40, '/assets/props/decor/Poster_BDE.png', 32, 32, 8),
('decor_printer', 60, '/assets/props/decor/Bureau/Printer_F.png', 32, 64, 13),
('decor_radiator', 60, '/assets/props/decor/Radiator_F.png', 32, 64, 11),
('decor_radiator_low', 60, '/assets/props/decor/Radiator_Low_F.png', 64, 32, 14),
('decor_radiator_wide', 100, '/assets/props/decor/Radiator_Wide_F.png', 64, 64, 22),
('decor_recycling_bins', 60, '/assets/props/decor/Detente/Recycling_Bins_F.png', 64, 32, 8),
('decor_round_table', 100, '/assets/props/decor/Detente/Round_Table_F.png', 64, 64, 13),
('decor_rug', 140, '/assets/props/decor/Detente/Rug_H.png', 96, 64, 16),
('decor_server_rack', 60, '/assets/props/decor/Serveur/Server_Rack_F.png', 32, 64, 12),
('decor_server_rack_alert', 60, '/assets/props/decor/Serveur/Server_Rack_Alert_F.png', 32, 64, 12),
('decor_server_rack_glass', 60, '/assets/props/decor/Serveur/Server_Rack_Glass_F.png', 32, 64, 13),
('decor_server_rack_mesh', 60, '/assets/props/decor/Serveur/Server_Rack_Mesh_F.png', 32, 64, 12),
('decor_server_rack_open', 60, '/assets/props/decor/Serveur/Server_Rack_Open_F.png', 32, 64, 15),
('decor_server_tower', 40, '/assets/props/decor/Serveur/Server_Tower_F.png', 32, 32, 8),
('decor_shelf', 60, '/assets/props/decor/Stockage/Shelf_R.png', 32, 64, 11),
('decor_shelf_bins', 100, '/assets/props/decor/Stockage/Shelf_Bins_F.png', 64, 64, 12),
('decor_shelf_boxes', 100, '/assets/props/decor/Stockage/Shelf_Boxes_F.png', 64, 64, 12),
('decor_shelf_tech', 100, '/assets/props/decor/Stockage/Shelf_Tech_F.png', 64, 64, 12),
('decor_sink', 60, '/assets/props/decor/Toilette/Sink_F.png', 32, 64, 18),
('decor_sofa', 60, '/assets/props/decor/Detente/Sofa_F.png', 64, 32, 11),
('decor_storage_bins', 60, '/assets/props/decor/Stockage/Storage_Bins_F.png', 32, 64, 11),
('decor_toilet', 60, '/assets/props/decor/Toilette/Toilet_F.png', 32, 64, 16),
('decor_toilet_partition', 80, '/assets/props/decor/Toilette/Toilet_Partition_V.png', 32, 96, 8),
('decor_trashbin', 40, '/assets/props/decor/TrashBin.png', 32, 32, 8),
('decor_ups', 40, '/assets/props/decor/Serveur/UPS_F.png', 32, 32, 8),
('decor_utility_sink', 60, '/assets/props/decor/Balais/Utility_Sink_F.png', 32, 64, 15),
('decor_vacuum', 40, '/assets/props/decor/Balais/Vacuum_F.png', 32, 32, 8),
('decor_waterfountain', 60, '/assets/props/decor/WaterFountain_F.png', 32, 64, 8),
('decor_whiteboard', 100, '/assets/props/decor/WhiteBoard1.png', 64, 64, 16),
('decor_wood_desk', 60, '/assets/props/decor/Bureau/Wood_Desk_F.png', 64, 32, 9)
ON DUPLICATE KEY UPDATE
    health = VALUES(health),
    asset_path = VALUES(asset_path),
    width = VALUES(width),
    height = VALUES(height),
    hitbox_radius = VALUES(hitbox_radius);

-- 4. Libellés par défaut des props (props_translations)
INSERT IGNORE INTO props_translations (prop_id, language_id, display_name)
SELECT p.prop_id, l.language_id, v.display_name
FROM (
    SELECT 'prop_wall_painting' AS internal_name, 'en' AS lang_code, 'Wall Painting' AS display_name
    UNION ALL SELECT 'prop_wall_painting', 'fr', 'Tableau Mural'
    UNION ALL SELECT 'prop_chair', 'en', 'Chair'
    UNION ALL SELECT 'prop_chair', 'fr', 'Chaise'
    UNION ALL SELECT 'prop_desk', 'en', 'Desk'
    UNION ALL SELECT 'prop_desk', 'fr', 'Bureau'
    UNION ALL SELECT 'prop_bag', 'en', 'Backpack'
    UNION ALL SELECT 'prop_bag', 'fr', 'Sac à dos'
    UNION ALL SELECT 'prop_can', 'en', 'Soda Can'
    UNION ALL SELECT 'prop_can', 'fr', 'Canette'
    UNION ALL SELECT 'prop_vending_machine', 'en', 'Vending Machine'
    UNION ALL SELECT 'prop_vending_machine', 'fr', 'Distributeur'
    UNION ALL SELECT 'decor_archive_boxes', 'en', 'Archive Boxes'
    UNION ALL SELECT 'decor_archive_boxes', 'fr', 'Archive Boxes'
    UNION ALL SELECT 'decor_armchair', 'en', 'Armchair'
    UNION ALL SELECT 'decor_armchair', 'fr', 'Armchair'
    UNION ALL SELECT 'decor_bar_stool', 'en', 'Bar Stool'
    UNION ALL SELECT 'decor_bar_stool', 'fr', 'Bar Stool'
    UNION ALL SELECT 'decor_bar_table', 'en', 'Bar Table'
    UNION ALL SELECT 'decor_bar_table', 'fr', 'Bar Table'
    UNION ALL SELECT 'decor_bench', 'en', 'Bench'
    UNION ALL SELECT 'decor_bench', 'fr', 'Bench'
    UNION ALL SELECT 'decor_brooms', 'en', 'Brooms'
    UNION ALL SELECT 'decor_brooms', 'fr', 'Brooms'
    UNION ALL SELECT 'decor_cabinet', 'en', 'Cabinet'
    UNION ALL SELECT 'decor_cabinet', 'fr', 'Cabinet'
    UNION ALL SELECT 'decor_cleaning_cart', 'en', 'Cleaning Cart'
    UNION ALL SELECT 'decor_cleaning_cart', 'fr', 'Cleaning Cart'
    UNION ALL SELECT 'decor_cleaning_shelf', 'en', 'Cleaning Shelf'
    UNION ALL SELECT 'decor_cleaning_shelf', 'fr', 'Cleaning Shelf'
    UNION ALL SELECT 'decor_clock_wall', 'en', 'Clock Wall'
    UNION ALL SELECT 'decor_clock_wall', 'fr', 'Clock Wall'
    UNION ALL SELECT 'decor_coffee_machine_counter', 'en', 'Coffee Machine Counter'
    UNION ALL SELECT 'decor_coffee_machine_counter', 'fr', 'Coffee Machine Counter'
    UNION ALL SELECT 'decor_coffee_table', 'en', 'Coffee Table'
    UNION ALL SELECT 'decor_coffee_table', 'fr', 'Coffee Table'
    UNION ALL SELECT 'decor_dartboard_wall', 'en', 'Dartboard Wall'
    UNION ALL SELECT 'decor_dartboard_wall', 'fr', 'Dartboard Wall'
    UNION ALL SELECT 'decor_extinguisher', 'en', 'extinguisher'
    UNION ALL SELECT 'decor_extinguisher', 'fr', 'extinguisher'
    UNION ALL SELECT 'decor_filing_cabinet', 'en', 'Filing Cabinet'
    UNION ALL SELECT 'decor_filing_cabinet', 'fr', 'Filing Cabinet'
    UNION ALL SELECT 'decor_games_shelf', 'en', 'Games Shelf'
    UNION ALL SELECT 'decor_games_shelf', 'fr', 'Games Shelf'
    UNION ALL SELECT 'decor_indoor_plant', 'en', 'Indoor Plant'
    UNION ALL SELECT 'decor_indoor_plant', 'fr', 'Indoor Plant'
    UNION ALL SELECT 'decor_locker', 'en', 'Locker'
    UNION ALL SELECT 'decor_locker', 'fr', 'Locker'
    UNION ALL SELECT 'decor_meeting_table', 'en', 'Meeting Table'
    UNION ALL SELECT 'decor_meeting_table', 'fr', 'Meeting Table'
    UNION ALL SELECT 'decor_microwave_table', 'en', 'Microwave Table'
    UNION ALL SELECT 'decor_microwave_table', 'fr', 'Microwave Table'
    UNION ALL SELECT 'decor_mop_bucket', 'en', 'Mop Bucket'
    UNION ALL SELECT 'decor_mop_bucket', 'fr', 'Mop Bucket'
    UNION ALL SELECT 'decor_nas', 'en', 'NAS'
    UNION ALL SELECT 'decor_nas', 'fr', 'NAS'
    UNION ALL SELECT 'decor_office_chair', 'en', 'Office Chair'
    UNION ALL SELECT 'decor_office_chair', 'fr', 'Office Chair'
    UNION ALL SELECT 'decor_pc_desk', 'en', 'PC Desk'
    UNION ALL SELECT 'decor_pc_desk', 'fr', 'PC Desk'
    UNION ALL SELECT 'decor_pc_desk2', 'en', 'PC Desk2'
    UNION ALL SELECT 'decor_pc_desk2', 'fr', 'PC Desk2'
    UNION ALL SELECT 'decor_poster_bde', 'en', 'Poster BDE'
    UNION ALL SELECT 'decor_poster_bde', 'fr', 'Poster BDE'
    UNION ALL SELECT 'decor_printer', 'en', 'Printer'
    UNION ALL SELECT 'decor_printer', 'fr', 'Printer'
    UNION ALL SELECT 'decor_radiator', 'en', 'Radiator'
    UNION ALL SELECT 'decor_radiator', 'fr', 'Radiator'
    UNION ALL SELECT 'decor_radiator_low', 'en', 'Radiator Low'
    UNION ALL SELECT 'decor_radiator_low', 'fr', 'Radiator Low'
    UNION ALL SELECT 'decor_radiator_wide', 'en', 'Radiator Wide'
    UNION ALL SELECT 'decor_radiator_wide', 'fr', 'Radiator Wide'
    UNION ALL SELECT 'decor_recycling_bins', 'en', 'Recycling Bins'
    UNION ALL SELECT 'decor_recycling_bins', 'fr', 'Recycling Bins'
    UNION ALL SELECT 'decor_round_table', 'en', 'Round Table'
    UNION ALL SELECT 'decor_round_table', 'fr', 'Round Table'
    UNION ALL SELECT 'decor_rug', 'en', 'Rug'
    UNION ALL SELECT 'decor_rug', 'fr', 'Rug'
    UNION ALL SELECT 'decor_server_rack', 'en', 'Server Rack'
    UNION ALL SELECT 'decor_server_rack', 'fr', 'Server Rack'
    UNION ALL SELECT 'decor_server_rack_alert', 'en', 'Server Rack Alert'
    UNION ALL SELECT 'decor_server_rack_alert', 'fr', 'Server Rack Alert'
    UNION ALL SELECT 'decor_server_rack_glass', 'en', 'Server Rack Glass'
    UNION ALL SELECT 'decor_server_rack_glass', 'fr', 'Server Rack Glass'
    UNION ALL SELECT 'decor_server_rack_mesh', 'en', 'Server Rack Mesh'
    UNION ALL SELECT 'decor_server_rack_mesh', 'fr', 'Server Rack Mesh'
    UNION ALL SELECT 'decor_server_rack_open', 'en', 'Server Rack Open'
    UNION ALL SELECT 'decor_server_rack_open', 'fr', 'Server Rack Open'
    UNION ALL SELECT 'decor_server_tower', 'en', 'Server Tower'
    UNION ALL SELECT 'decor_server_tower', 'fr', 'Server Tower'
    UNION ALL SELECT 'decor_shelf', 'en', 'Shelf'
    UNION ALL SELECT 'decor_shelf', 'fr', 'Shelf'
    UNION ALL SELECT 'decor_shelf_bins', 'en', 'Shelf Bins'
    UNION ALL SELECT 'decor_shelf_bins', 'fr', 'Shelf Bins'
    UNION ALL SELECT 'decor_shelf_boxes', 'en', 'Shelf Boxes'
    UNION ALL SELECT 'decor_shelf_boxes', 'fr', 'Shelf Boxes'
    UNION ALL SELECT 'decor_shelf_tech', 'en', 'Shelf Tech'
    UNION ALL SELECT 'decor_shelf_tech', 'fr', 'Shelf Tech'
    UNION ALL SELECT 'decor_sink', 'en', 'Sink'
    UNION ALL SELECT 'decor_sink', 'fr', 'Sink'
    UNION ALL SELECT 'decor_sofa', 'en', 'Sofa'
    UNION ALL SELECT 'decor_sofa', 'fr', 'Sofa'
    UNION ALL SELECT 'decor_storage_bins', 'en', 'Storage Bins'
    UNION ALL SELECT 'decor_storage_bins', 'fr', 'Storage Bins'
    UNION ALL SELECT 'decor_toilet', 'en', 'Toilet'
    UNION ALL SELECT 'decor_toilet', 'fr', 'Toilet'
    UNION ALL SELECT 'decor_toilet_partition', 'en', 'Toilet Partition'
    UNION ALL SELECT 'decor_toilet_partition', 'fr', 'Toilet Partition'
    UNION ALL SELECT 'decor_trashbin', 'en', 'Trash Bin'
    UNION ALL SELECT 'decor_trashbin', 'fr', 'Trash Bin'
    UNION ALL SELECT 'decor_ups', 'en', 'UPS'
    UNION ALL SELECT 'decor_ups', 'fr', 'UPS'
    UNION ALL SELECT 'decor_utility_sink', 'en', 'Utility Sink'
    UNION ALL SELECT 'decor_utility_sink', 'fr', 'Utility Sink'
    UNION ALL SELECT 'decor_vacuum', 'en', 'Vacuum'
    UNION ALL SELECT 'decor_vacuum', 'fr', 'Vacuum'
    UNION ALL SELECT 'decor_waterfountain', 'en', 'Water Fountain'
    UNION ALL SELECT 'decor_waterfountain', 'fr', 'Water Fountain'
    UNION ALL SELECT 'decor_whiteboard', 'en', 'White Board'
    UNION ALL SELECT 'decor_whiteboard', 'fr', 'White Board'
    UNION ALL SELECT 'decor_wood_desk', 'en', 'Wood Desk'
    UNION ALL SELECT 'decor_wood_desk', 'fr', 'Wood Desk'
) AS v
INNER JOIN props p ON p.internal_name = v.internal_name
INNER JOIN languages l ON l.language_code = v.lang_code;

-- 5. Association des props transformables par carte (maps_props)
INSERT IGNORE INTO maps_props (prop_id, map_id)
SELECT p.prop_id, m.map_id
FROM (
    SELECT 'map_01_32p_bureaux' AS map_name, 'decor_archive_boxes' AS prop_name
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_armchair'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_bar_stool'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_bar_table'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_bench'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_cabinet'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_cleaning_cart'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_cleaning_shelf'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_coffee_machine_counter'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_coffee_table'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_extinguisher'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_filing_cabinet'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_games_shelf'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_indoor_plant'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_locker'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_meeting_table'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_microwave_table'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_mop_bucket'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_nas'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_office_chair'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_pc_desk'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_pc_desk2'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_printer'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_radiator'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_radiator_low'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_radiator_wide'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_recycling_bins'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_round_table'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_rack'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_rack_alert'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_rack_glass'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_rack_mesh'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_rack_open'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_server_tower'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_shelf'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_shelf_bins'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_shelf_boxes'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_shelf_tech'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_sink'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_sofa'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_storage_bins'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_toilet'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_toilet_partition'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_trashbin'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_ups'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_utility_sink'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_vacuum'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_waterfountain'
    UNION ALL SELECT 'map_01_32p_bureaux', 'decor_wood_desk'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_bag'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_can'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_chair'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_desk'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_vending_machine'
    UNION ALL SELECT 'map_01_32p_bureaux', 'prop_wall_painting'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_archive_boxes'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_armchair'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_bar_stool'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_bar_table'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_bench'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_cabinet'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_cleaning_cart'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_cleaning_shelf'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_coffee_machine_counter'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_coffee_table'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_extinguisher'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_filing_cabinet'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_games_shelf'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_indoor_plant'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_locker'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_meeting_table'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_microwave_table'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_mop_bucket'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_nas'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_office_chair'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_pc_desk'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_pc_desk2'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_printer'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_radiator'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_radiator_low'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_radiator_wide'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_recycling_bins'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_round_table'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_rack'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_rack_alert'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_rack_glass'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_rack_mesh'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_rack_open'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_server_tower'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_shelf'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_shelf_bins'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_shelf_boxes'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_shelf_tech'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_sink'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_sofa'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_storage_bins'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_toilet'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_toilet_partition'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_trashbin'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_ups'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_utility_sink'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_vacuum'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_waterfountain'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'decor_wood_desk'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_bag'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_can'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_chair'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_desk'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_vending_machine'
    UNION ALL SELECT 'map_01_32p_salle_de_tp', 'prop_wall_painting'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_archive_boxes'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_armchair'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_bar_stool'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_bar_table'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_bench'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_cabinet'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_cleaning_cart'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_cleaning_shelf'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_coffee_machine_counter'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_coffee_table'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_extinguisher'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_filing_cabinet'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_games_shelf'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_indoor_plant'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_locker'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_meeting_table'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_microwave_table'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_mop_bucket'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_nas'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_office_chair'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_pc_desk'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_pc_desk2'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_printer'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_radiator'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_radiator_low'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_radiator_wide'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_recycling_bins'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_round_table'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_rack'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_rack_alert'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_rack_glass'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_rack_mesh'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_rack_open'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_server_tower'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_shelf'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_shelf_bins'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_shelf_boxes'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_shelf_tech'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_sink'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_sofa'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_storage_bins'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_toilet'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_toilet_partition'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_trashbin'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_ups'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_utility_sink'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_vacuum'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_waterfountain'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'decor_wood_desk'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_bag'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_can'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_chair'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_desk'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_vending_machine'
    UNION ALL SELECT 'map_01_32p_salle_examen', 'prop_wall_painting'
    UNION ALL SELECT 'map_01_32p', 'decor_archive_boxes'
    UNION ALL SELECT 'map_01_32p', 'decor_armchair'
    UNION ALL SELECT 'map_01_32p', 'decor_bar_stool'
    UNION ALL SELECT 'map_01_32p', 'decor_bar_table'
    UNION ALL SELECT 'map_01_32p', 'decor_bench'
    UNION ALL SELECT 'map_01_32p', 'decor_cabinet'
    UNION ALL SELECT 'map_01_32p', 'decor_cleaning_cart'
    UNION ALL SELECT 'map_01_32p', 'decor_cleaning_shelf'
    UNION ALL SELECT 'map_01_32p', 'decor_coffee_machine_counter'
    UNION ALL SELECT 'map_01_32p', 'decor_coffee_table'
    UNION ALL SELECT 'map_01_32p', 'decor_extinguisher'
    UNION ALL SELECT 'map_01_32p', 'decor_filing_cabinet'
    UNION ALL SELECT 'map_01_32p', 'decor_games_shelf'
    UNION ALL SELECT 'map_01_32p', 'decor_indoor_plant'
    UNION ALL SELECT 'map_01_32p', 'decor_locker'
    UNION ALL SELECT 'map_01_32p', 'decor_meeting_table'
    UNION ALL SELECT 'map_01_32p', 'decor_microwave_table'
    UNION ALL SELECT 'map_01_32p', 'decor_mop_bucket'
    UNION ALL SELECT 'map_01_32p', 'decor_nas'
    UNION ALL SELECT 'map_01_32p', 'decor_office_chair'
    UNION ALL SELECT 'map_01_32p', 'decor_pc_desk'
    UNION ALL SELECT 'map_01_32p', 'decor_pc_desk2'
    UNION ALL SELECT 'map_01_32p', 'decor_printer'
    UNION ALL SELECT 'map_01_32p', 'decor_radiator'
    UNION ALL SELECT 'map_01_32p', 'decor_radiator_low'
    UNION ALL SELECT 'map_01_32p', 'decor_radiator_wide'
    UNION ALL SELECT 'map_01_32p', 'decor_recycling_bins'
    UNION ALL SELECT 'map_01_32p', 'decor_round_table'
    UNION ALL SELECT 'map_01_32p', 'decor_server_rack'
    UNION ALL SELECT 'map_01_32p', 'decor_server_rack_alert'
    UNION ALL SELECT 'map_01_32p', 'decor_server_rack_glass'
    UNION ALL SELECT 'map_01_32p', 'decor_server_rack_mesh'
    UNION ALL SELECT 'map_01_32p', 'decor_server_rack_open'
    UNION ALL SELECT 'map_01_32p', 'decor_server_tower'
    UNION ALL SELECT 'map_01_32p', 'decor_shelf'
    UNION ALL SELECT 'map_01_32p', 'decor_shelf_bins'
    UNION ALL SELECT 'map_01_32p', 'decor_shelf_boxes'
    UNION ALL SELECT 'map_01_32p', 'decor_shelf_tech'
    UNION ALL SELECT 'map_01_32p', 'decor_sink'
    UNION ALL SELECT 'map_01_32p', 'decor_sofa'
    UNION ALL SELECT 'map_01_32p', 'decor_storage_bins'
    UNION ALL SELECT 'map_01_32p', 'decor_toilet'
    UNION ALL SELECT 'map_01_32p', 'decor_toilet_partition'
    UNION ALL SELECT 'map_01_32p', 'decor_trashbin'
    UNION ALL SELECT 'map_01_32p', 'decor_ups'
    UNION ALL SELECT 'map_01_32p', 'decor_utility_sink'
    UNION ALL SELECT 'map_01_32p', 'decor_vacuum'
    UNION ALL SELECT 'map_01_32p', 'decor_waterfountain'
    UNION ALL SELECT 'map_01_32p', 'decor_wood_desk'
    UNION ALL SELECT 'map_01_32p', 'prop_bag'
    UNION ALL SELECT 'map_01_32p', 'prop_can'
    UNION ALL SELECT 'map_01_32p', 'prop_chair'
    UNION ALL SELECT 'map_01_32p', 'prop_desk'
    UNION ALL SELECT 'map_01_32p', 'prop_vending_machine'
    UNION ALL SELECT 'map_01_32p', 'prop_wall_painting'
) AS v
INNER JOIN props p ON p.internal_name = v.prop_name
INNER JOIN maps m ON m.internal_name = v.map_name;
