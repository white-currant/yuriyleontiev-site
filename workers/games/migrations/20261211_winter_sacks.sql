
-- Applying the schema does not launch the event. Run start-winter-sacks.sql once after deployment.
CREATE TABLE IF NOT EXISTS f_sack_event (
  id INTEGER PRIMARY KEY CHECK (id = 1), started INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS f_sacks (
  user INTEGER PRIMARY KEY REFERENCES f_farms(user) ON DELETE CASCADE,
  started INTEGER NOT NULL, harvest INTEGER NOT NULL CHECK (harvest IN (0,1)), claimed INTEGER
);
-- Snapshot all farms in the same statement as the start, including listed seeds and buried crops.
CREATE TRIGGER IF NOT EXISTS f_sack_start AFTER INSERT ON f_sack_event
BEGIN
  INSERT INTO f_sacks(user, started, harvest)
  SELECT f.user, NEW.started, EXISTS (
    SELECT 1 FROM (
      SELECT strain FROM f_inv WHERE user=f.user AND count>0
      UNION ALL SELECT strain FROM f_chest WHERE user=f.user AND count>0
      UNION ALL SELECT crop FROM f_plots WHERE user=f.user
      UNION ALL SELECT crop FROM f_cratercrop WHERE user=f.user
    ) AS owned JOIN f_strains s ON s.id=owned.strain
    WHERE CAST(json_extract(s.genes,'$.dust') AS REAL)>=10000
  ) FROM f_farms f;
END;
CREATE TRIGGER IF NOT EXISTS f_sack_new AFTER INSERT ON f_farms
BEGIN
  INSERT INTO f_sacks(user, started, harvest)
    SELECT NEW.user, started, 0 FROM f_sack_event WHERE NEW.created >= started AND NEW.created < started + 604800;
END;
-- A conditional claim and both payouts commit or roll back together.
CREATE TRIGGER IF NOT EXISTS f_sack_award AFTER UPDATE OF claimed ON f_sacks
WHEN OLD.claimed IS NULL AND NEW.claimed IS NOT NULL
BEGIN
  INSERT INTO f_barn(user,strain,count) VALUES(NEW.user,'p:fert',50)
    ON CONFLICT(user,strain) DO UPDATE SET count=count+excluded.count;
  UPDATE f_farms SET dust_context='{"reason":"winter_sack","details":{"shards":12,"unitPrice":10000}}',
    dust=dust+120000 WHERE user=NEW.user AND NEW.harvest=0;
END;
