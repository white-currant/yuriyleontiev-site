-- A payment, the project's progress and its ownership are updated by the same statement.
CREATE TABLE IF NOT EXISTS sg_plots (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL UNIQUE,
  budget INTEGER NOT NULL CHECK (budget > 0),
  funded INTEGER NOT NULL DEFAULT 0 CHECK (funded >= 0 AND funded <= budget),
  completed INTEGER,
  owner INTEGER REFERENCES f_farms(user) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS sg_plots_owner ON sg_plots(owner);
CREATE TABLE IF NOT EXISTS sg_plot_backers (
  id INTEGER PRIMARY KEY,
  plot TEXT NOT NULL REFERENCES sg_plots(id),
  user INTEGER REFERENCES f_farms(user) ON DELETE SET NULL,
  total INTEGER NOT NULL CHECK (total > 0),
  reached INTEGER NOT NULL,
  UNIQUE (plot, user)
);
CREATE TABLE IF NOT EXISTS sg_plot_daily (
  user INTEGER NOT NULL REFERENCES f_farms(user) ON DELETE CASCADE,
  day TEXT NOT NULL,
  spent INTEGER NOT NULL CHECK (spent > 0),
  PRIMARY KEY (user, day)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sg_plot_payments (
  id INTEGER PRIMARY KEY,
  user INTEGER NOT NULL REFERENCES f_farms(user) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  day TEXT NOT NULL,
  plot TEXT NOT NULL REFERENCES sg_plots(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  UNIQUE (user, nonce)
);
CREATE TRIGGER IF NOT EXISTS sg_plot_payment_apply AFTER INSERT ON sg_plot_payments
BEGIN
  INSERT INTO sg_plot_daily(user, day, spent) VALUES (NEW.user, NEW.day, NEW.amount)
    ON CONFLICT(user, day) DO UPDATE SET spent = sg_plot_daily.spent + excluded.spent;

  UPDATE f_farms SET dust = dust - NEW.amount,
    dust_context = json_object('reason', 'planet_contribution', 'details',
      json_object('plot', NEW.plot, 'amount', NEW.amount))
    WHERE user = NEW.user;

  INSERT INTO sg_plot_backers(plot, user, total, reached)
    VALUES (NEW.plot, NEW.user, NEW.amount, NEW.id)
    ON CONFLICT (plot, user) DO UPDATE SET total = total + NEW.amount, reached = NEW.id;

  UPDATE sg_plots SET funded = funded + NEW.amount,
    completed = CASE WHEN funded + NEW.amount = budget THEN unixepoch() ELSE NULL END,
    owner = CASE WHEN funded + NEW.amount = budget THEN (
      SELECT b.user FROM sg_plot_backers b
      WHERE b.plot = NEW.plot AND b.user IS NOT NULL
      ORDER BY b.total DESC, (SELECT COUNT(*) FROM sg_plots owned WHERE owned.owner = b.user), b.reached
      LIMIT 1
    ) ELSE NULL END
    WHERE id = NEW.plot;
END;

INSERT OR IGNORE INTO sg_plots (id, position, budget) VALUES
  ('zenith', 1, 50000000),
  ('crater', 2, 150000000),
  ('aurora', 3, 500000000);
