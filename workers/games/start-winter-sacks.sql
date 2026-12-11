-- One shared seven-day window. Re-running cannot restart it.
INSERT OR IGNORE INTO f_sack_event(id, started) VALUES(1, unixepoch());
