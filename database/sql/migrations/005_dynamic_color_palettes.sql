-- Catalogue runtime des palettes : les teintes et le mode de rendu sont lus depuis la DB.
-- Conservation des tables Hunter historiques pour audit/reprise; le jeu n'en dépend plus.

ALTER TABLE shop_color_skins MODIFY color_id VARCHAR(64) NOT NULL;
ALTER TABLE shop_color_skins ADD COLUMN palette_json JSON NULL;
ALTER TABLE shop_color_skins ADD COLUMN unlock_source VARCHAR(16) NOT NULL DEFAULT 'SHOP';
ALTER TABLE shop_color_skins ADD COLUMN achievement_hint VARCHAR(255) NULL;
ALTER TABLE shop_color_skins ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users_color_skins MODIFY acquisition_source ENUM('SHOP', 'ADMIN', 'MIGRATION', 'ACHIEVEMENT') NOT NULL DEFAULT 'SHOP';

UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex',swatch_hex,'secondaryHex',NULL,'eyeHex','#22d3ee') WHERE color_id = 'red';
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex','#50515a','secondaryHex',NULL,'eyeHex','#dc2626') WHERE color_id = 'black';
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex','#d946ef','secondaryHex',NULL,'eyeHex','#00ffd3') WHERE color_id = 'violet';
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#c2864e','secondaryHex','#4772ab','eyeHex','#ffdf2d') WHERE color_id = 'cowboy';
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#10b981','secondaryHex','#06b6d4','eyeHex','#bef264') WHERE color_id = 'emerald';
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','GRADIENT','primaryHex','#f97316','secondaryHex','#7c3aed','eyeHex','#fde047') WHERE color_id = 'sunset';

INSERT IGNORE INTO shop_color_skins (color_skin_id,color_id,price,swatch_hex,swatch_gradient,sort_order,palette_json,unlock_source,achievement_hint)
VALUES
 (7,'iron',0,'#94a3b8','linear-gradient(135deg,#b8c6d8 0%,#64748b 52%,#1e293b 100%)',70,JSON_OBJECT('mode','GRADIENT','primaryHex','#b8c6d8','secondaryHex','#334155','eyeHex','#60a5fa'),'ACHIEVEMENT','Trouvez le canard de fer pendant la visite libre'),
 (8,'bronze',0,'#b45309','linear-gradient(135deg,#fed7aa 0%,#c2641e 50%,#3b1908 100%)',80,JSON_OBJECT('mode','GRADIENT','primaryHex','#fed7aa','secondaryHex','#3b1908','eyeHex','#34d399'),'ACHIEVEMENT','Trouvez le canard de bronze pendant la visite libre'),
 (9,'silver',0,'#cbd5e1','linear-gradient(135deg,#ffffff 0%,#b8c6d8 52%,#3a4658 100%)',90,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#3a4658','eyeHex','#38bdf8'),'ACHIEVEMENT','Trouvez le canard argenté pendant la visite libre'),
 (10,'gold',0,'#facc15','linear-gradient(135deg,#fef9c3 0%,#eab308 50%,#683404 100%)',100,JSON_OBJECT('mode','GRADIENT','primaryHex','#fef9c3','secondaryHex','#683404','eyeHex','#f87171'),'ACHIEVEMENT','Trouvez le canard doré pendant la visite libre'),
 (11,'platinum',0,'#a5b4fc','linear-gradient(135deg,#ffffff 0%,#b4bef8 50%,#363a62 100%)',110,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#363a62','eyeHex','#c084fc'),'ACHIEVEMENT','Trouvez le canard de platine pendant la visite libre'),
 (12,'crystal',0,'#38bdf8','linear-gradient(135deg,#d8f8ff 0%,#38bdf8 48%,#a855f7 82%,#1e2a76 100%)',120,JSON_OBJECT('mode','GRADIENT','primaryHex','#d8f8ff','secondaryHex','#7e22ce','eyeHex','#f0abfc'),'ACHIEVEMENT','Trouvez le canard de cristal pendant la visite libre'),
 (13,'diamond',0,'#22d3ee','linear-gradient(135deg,#ffffff 0%,#9ce8ff 45%,#2492d8 80%,#0e4888 100%)',130,JSON_OBJECT('mode','GRADIENT','primaryHex','#ffffff','secondaryHex','#0e4888','eyeHex','#ffffff'),'ACHIEVEMENT','Trouvez le canard de diamant pendant la visite libre');

UPDATE shop_color_skins SET unlock_source = 'ACHIEVEMENT' WHERE color_id IN ('iron','bronze','silver','gold','platinum','crystal','diamond');
UPDATE shop_color_skins SET palette_json = JSON_OBJECT('mode','SOLID','primaryHex',swatch_hex,'secondaryHex',NULL,'eyeHex','#22d3ee') WHERE palette_json IS NULL;

CREATE TABLE IF NOT EXISTS shop_color_skin_id_seq (
    sequence_id TINYINT NOT NULL PRIMARY KEY,
    next_id INT NOT NULL
) ENGINE=InnoDB;
INSERT INTO shop_color_skin_id_seq (sequence_id,next_id)
SELECT 1,COALESCE(MAX(color_skin_id),0)+1 FROM shop_color_skins
ON DUPLICATE KEY UPDATE next_id=GREATEST(next_id,VALUES(next_id));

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

-- Reporte les anciens déblocages succès dans la source canonique de possession.
INSERT IGNORE INTO users_color_skins (user_id,color_skin_id,acquisition_source,created_by)
SELECT u.user_id,cs.color_skin_id,'ACHIEVEMENT',u.user_id FROM users u
JOIN shop_color_skins cs ON JSON_CONTAINS(COALESCE(JSON_EXTRACT(u.settings,'$.unlockedAchievementColors'),JSON_ARRAY()),JSON_QUOTE(cs.color_id))
WHERE cs.unlock_source='ACHIEVEMENT';

-- Les anciens skins noirs/cowboy deviennent les palettes communes correspondantes.
INSERT IGNORE INTO users_color_skins (user_id,color_skin_id,acquisition_source,created_by,creation_date)
SELECT uhs.user_id,cs.color_skin_id,'MIGRATION',uhs.created_by,uhs.creation_date
FROM users_hunter_skins uhs JOIN hunter_skins hs ON hs.skin_id=uhs.skin_id
JOIN shop_color_skins cs ON cs.color_id=CASE hs.internal_name WHEN 'hunter_black' THEN 'black' WHEN 'hunter_cowboy' THEN 'cowboy' END
WHERE hs.internal_name IN ('hunter_black','hunter_cowboy');

UPDATE users u JOIN hunter_skins hs ON hs.skin_id=CAST(JSON_UNQUOTE(JSON_EXTRACT(u.settings,'$.activeHunterSkinId')) AS UNSIGNED)
JOIN shop_color_skins cs ON cs.color_id=CASE hs.internal_name WHEN 'hunter_black' THEN 'black' WHEN 'hunter_cowboy' THEN 'cowboy' ELSE 'base' END
SET u.settings=JSON_SET(COALESCE(u.settings,JSON_OBJECT()),'$.hunterColor',cs.color_id)
WHERE hs.internal_name IN ('hunter_black','hunter_cowboy');
