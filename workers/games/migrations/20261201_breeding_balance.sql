-- Run before setting FARM_ADAPTIVE_BREEDING=1. With the flag unset, harvest uses the original balance.
CREATE TABLE IF NOT EXISTS f_breeding_power (
  user INTEGER PRIMARY KEY REFERENCES f_farms(user) ON DELETE CASCADE,
  power REAL NOT NULL CHECK(power >= 90)
);
-- Only ordinary strains are used for measuring progress. Mythic seeds are temporary.
CREATE VIEW IF NOT EXISTS f_regular_strain_power AS
SELECT id, MAX(90.0, CAST(json_extract(genes,'$.dust') AS REAL),
  60.0 * CAST(json_extract(genes,'$.dust') AS REAL) /
    MAX(5.0, CAST(json_extract(genes,'$.minutes') AS REAL))) AS power
FROM f_strains
WHERE COALESCE(json_extract(genes,'$.myth'),0) = 0
  AND COALESCE(json_extract(genes,'$.odd'),0) = 0
  AND COALESCE(json_extract(genes,'$.color'),'') <> 'anomaly';
-- Include zero-count inventory rows (historical acquisitions), as harvest preserves them.
INSERT INTO f_breeding_power(user,power)
SELECT h.user, MAX(s.power) FROM (
  SELECT user,strain FROM f_inv
  UNION SELECT user,strain FROM f_chest
  UNION SELECT user,crop FROM f_plots
  UNION SELECT user,crop FROM f_cratercrop
  UNION SELECT breeder,strain FROM f_strain_origin WHERE breeder IS NOT NULL
) h JOIN f_regular_strain_power s ON s.id = h.strain
JOIN f_farms f ON f.user = h.user
WHERE s.power IS NOT NULL GROUP BY h.user
ON CONFLICT(user) DO UPDATE SET power = MAX(f_breeding_power.power,excluded.power);
-- Inventory is the entry point for normal harvest, hybrid discoveries and purchases.
CREATE TRIGGER IF NOT EXISTS f_breeding_power_inv_insert AFTER INSERT ON f_inv
WHEN NEW.count > 0
BEGIN
  INSERT INTO f_breeding_power(user,power)
  SELECT NEW.user,power FROM f_regular_strain_power WHERE id=NEW.strain AND power IS NOT NULL
  ON CONFLICT(user) DO UPDATE SET power=MAX(f_breeding_power.power,excluded.power)
  WHERE excluded.power > f_breeding_power.power;
END;
CREATE TRIGGER IF NOT EXISTS f_breeding_power_inv_update AFTER UPDATE OF count, strain ON f_inv
WHEN NEW.count > 0 AND (NEW.count > OLD.count OR NEW.strain <> OLD.strain)
BEGIN
  INSERT INTO f_breeding_power(user,power)
  SELECT NEW.user,power FROM f_regular_strain_power WHERE id=NEW.strain AND power IS NOT NULL
  ON CONFLICT(user) DO UPDATE SET power=MAX(f_breeding_power.power,excluded.power)
  WHERE excluded.power > f_breeding_power.power;
END;
