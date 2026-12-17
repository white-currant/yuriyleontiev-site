ALTER TABLE f_moon2047 ADD COLUMN lineup TEXT;
CREATE INDEX IF NOT EXISTS f_strains_moon_dust ON f_strains(json_extract(genes, '$.dust'));
