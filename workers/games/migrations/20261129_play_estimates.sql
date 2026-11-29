CREATE TABLE IF NOT EXISTS g_play_estimates (
  user INTEGER NOT NULL,
  cutoff INTEGER NOT NULL,
  summary TEXT NOT NULL,
  PRIMARY KEY (user, cutoff)
) WITHOUT ROWID;
