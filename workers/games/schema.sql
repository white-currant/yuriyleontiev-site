CREATE TABLE IF NOT EXISTS g_rounds (id TEXT PRIMARY KEY, user INTEGER NOT NULL, track TEXT NOT NULL,
  options TEXT NOT NULL, started INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS g_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, name TEXT,
  delta INTEGER NOT NULL, reason TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS g_users (user INTEGER PRIMARY KEY, name TEXT, day TEXT, scored INTEGER DEFAULT 0,
  earned_today INTEGER DEFAULT 0, streak INTEGER DEFAULT 0, best_streak INTEGER DEFAULT 0,
  played INTEGER DEFAULT 0, correct INTEGER DEFAULT 0, recent TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS g_profiles (user INTEGER PRIMARY KEY, name TEXT, points INTEGER, karma INTEGER,
  title TEXT, next INTEGER, place INTEGER, updated INTEGER, avatar TEXT);
CREATE TABLE IF NOT EXISTS g_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS g_links (user INTEGER PRIMARY KEY, code TEXT, expires INTEGER, title TEXT, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS g_avatars (key TEXT PRIMARY KEY, data BLOB NOT NULL);
-- метка игрока для профиля в «Звёздном зале»: наружу уходит она, а не номер аккаунта
CREATE TABLE IF NOT EXISTS g_refs (ref TEXT PRIMARY KEY, user INTEGER NOT NULL);
-- «Лунная ферма»
-- water — сколько поливов осталось в лейке; на грядке grown — сколько уже выросло (сек), [wet_from, water_until) — окно полива
-- (колонки water, grown, wet_from, water_until добавлены 2026-11-13 разовым ALTER на рабочей базе)
CREATE TABLE IF NOT EXISTS f_farms (user INTEGER PRIMARY KEY, pub TEXT UNIQUE NOT NULL, dust INTEGER NOT NULL DEFAULT 10,
  unlocked INTEGER NOT NULL DEFAULT 3, created INTEGER NOT NULL, water INTEGER NOT NULL DEFAULT 5, dust_context TEXT);
CREATE TABLE IF NOT EXISTS f_farm_action_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, at_ms INTEGER NOT NULL,
  action TEXT NOT NULL, bed INTEGER, strain TEXT, quantity INTEGER, outcome TEXT NOT NULL, detail TEXT
);
CREATE INDEX IF NOT EXISTS f_farm_action_user_at ON f_farm_action_log (user, at_ms, id);
CREATE INDEX IF NOT EXISTS f_farm_action_verified ON f_farm_action_log (user, id) WHERE action = 'captcha';
CREATE TABLE IF NOT EXISTS f_farm_watch_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, at_ms INTEGER NOT NULL,
  route TEXT NOT NULL, http_status INTEGER NOT NULL, error TEXT
);
CREATE INDEX IF NOT EXISTS f_farm_watch_user_at ON f_farm_watch_log (user, at_ms, id);
CREATE TABLE IF NOT EXISTS f_action_rate (
  user INTEGER PRIMARY KEY, updated_ms INTEGER NOT NULL, credit_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS f_play_session (
  user INTEGER NOT NULL, telegram TEXT NOT NULL, permit TEXT NOT NULL, expires INTEGER NOT NULL,
  PRIMARY KEY (user, telegram)
);
CREATE TABLE IF NOT EXISTS f_browser_check (
  user INTEGER NOT NULL, telegram TEXT NOT NULL, id TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, telegram)
);
-- Контекст передаётся в том же UPDATE, что и пыль. Триггер пишет журнал и сразу очищает контекст.
CREATE TABLE IF NOT EXISTS f_dust_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, at INTEGER NOT NULL,
  before INTEGER NOT NULL, after INTEGER NOT NULL, reason TEXT NOT NULL, details TEXT
);
CREATE INDEX IF NOT EXISTS f_dust_log_user ON f_dust_log (user, id);
CREATE INDEX IF NOT EXISTS f_dust_log_user_at ON f_dust_log (user, at);
CREATE TABLE IF NOT EXISTS f_farm_check_state (user INTEGER PRIMARY KEY, checked_dust_id INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS f_dust_log_create AFTER INSERT ON f_farms
BEGIN
  INSERT INTO f_dust_log (user, at, before, after, reason)
  VALUES (NEW.user, unixepoch(), 0, NEW.dust, 'farm_created');
END;
CREATE TRIGGER IF NOT EXISTS f_dust_log_change AFTER UPDATE OF dust ON f_farms
WHEN OLD.dust != NEW.dust OR NEW.dust_context IS NOT NULL
BEGIN
  INSERT INTO f_dust_log (user, at, before, after, reason, details)
  SELECT NEW.user, unixepoch(), OLD.dust, NEW.dust,
         COALESCE(json_extract(NEW.dust_context, '$.reason'), 'unattributed'),
         json_extract(NEW.dust_context, '$.details')
  WHERE OLD.dust != NEW.dust;
  UPDATE f_farms SET dust_context = NULL WHERE user = NEW.user AND dust_context IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS f_dust_log_forget AFTER DELETE ON f_farms
BEGIN
  DELETE FROM f_dust_log WHERE user = OLD.user;
  UPDATE f_dust_log SET details = json_remove(details, '$.buyer', '$.seller')
  WHERE reason IN ('market_buy_item', 'market_sell_item', 'market_buy_seed', 'market_sell_seed', 'market_refund')
    AND (json_extract(details, '$.buyer') = OLD.user OR json_extract(details, '$.seller') = OLD.user);
END;
CREATE TABLE IF NOT EXISTS f_plots (user INTEGER NOT NULL, idx INTEGER NOT NULL, crop TEXT NOT NULL, planted INTEGER NOT NULL,
  grown INTEGER NOT NULL DEFAULT 0, wet_from INTEGER NOT NULL DEFAULT 0, water_until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, idx));
-- сорта (общие для всех: гибрид, выведенный одним, может купить другой), семена в мешке и в лавке, продажи
CREATE TABLE IF NOT EXISTS f_strains (id TEXT PRIMARY KEY, name TEXT NOT NULL, genes TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS f_strain_origin (
  strain TEXT PRIMARY KEY, breeder INTEGER, mutation TEXT, parent_a TEXT, parent_b TEXT,
  parent_a_id TEXT, parent_b_id TEXT
);
CREATE INDEX IF NOT EXISTS f_strains_created ON f_strains (created DESC, id DESC);
CREATE TABLE IF NOT EXISTS f_inv (user INTEGER NOT NULL, strain TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  listed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, strain));
-- амбар: собранный урожай (count штук сорта strain); продаётся станции или идёт на кухню
CREATE TABLE IF NOT EXISTS f_barn (user INTEGER NOT NULL, strain TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, strain));
CREATE TABLE IF NOT EXISTS f_tea_prank (user INTEGER PRIMARY KEY, deadline INTEGER NOT NULL, barn_slots INTEGER NOT NULL, inv_slots INTEGER NOT NULL, awarded INTEGER);
-- кухня: купленные строения (mill, oven) и задание в каждом (одно на строение)
CREATE TABLE IF NOT EXISTS f_builds (user INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user, kind));
CREATE TABLE IF NOT EXISTS f_chicken_pen (user INTEGER PRIMARY KEY, feed TEXT NOT NULL DEFAULT '[]', ready INTEGER NOT NULL DEFAULT 0, eggs INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS f_jobs (user INTEGER NOT NULL, kind TEXT NOT NULL, recipe TEXT NOT NULL, n INTEGER NOT NULL,
  started INTEGER NOT NULL, ready INTEGER NOT NULL, PRIMARY KEY (user, kind));
-- прокачка мельницы и печи (2026-11-16): уровень = число ячеек (нет строки — одна); что списано в ячейку — для отмены
CREATE TABLE IF NOT EXISTS f_levels (user INTEGER NOT NULL, kind TEXT NOT NULL, level INTEGER NOT NULL, PRIMARY KEY (user, kind));
CREATE TABLE IF NOT EXISTS f_jobtake (user INTEGER NOT NULL, slot TEXT NOT NULL, strain TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user, slot, strain));
-- амбар стал покупным (2026-11-14): у кого в амбаре уже был урожай — амбар даётся бесплатно (повтор безвреден)
INSERT OR IGNORE INTO f_builds (user, kind, at) SELECT DISTINCT user, 'barn', 0 FROM f_barn;
CREATE INDEX IF NOT EXISTS f_inv_listed ON f_inv (user, listed);
-- рынок читает только выставленные семена, а не инвентари всех игроков (экономия чтений, 2026-11-16)
CREATE INDEX IF NOT EXISTS f_inv_sale ON f_inv (listed) WHERE listed > 0;
-- прилавок (2026-11-14): урожай и продукты из амбара, выставленные игрокам. Выставленное лежит тут, а не в амбаре
-- (его нельзя ни смолоть, ни распылить); сняли с продажи — вернулось в амбар.
CREATE TABLE IF NOT EXISTS f_stall (user INTEGER NOT NULL, item TEXT NOT NULL, listed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, item));
CREATE INDEX IF NOT EXISTS f_stall_listed ON f_stall (listed);
-- своя цена продавца (2026-11-14): на семена и товары прилавка, в пределах 70–130% от цены игры; нет строки — цена игры
-- сундук (2026-11-14): лишние семена из инвентаря; в сундуке их не посадить и не продать, пока не достанешь
CREATE TABLE IF NOT EXISTS f_chest (user INTEGER NOT NULL, strain TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, strain));
-- события расцветок (2026-11-15): на грядке — уголь (огненный сгорел), комета (кометный созрел с прибавкой), иней (ледяной заморозил пустую грядку)
CREATE TABLE IF NOT EXISTS f_plotev (user INTEGER NOT NULL, idx INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, idx));
CREATE TABLE IF NOT EXISTS f_evlog (user INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS f_evlog_u ON f_evlog (user, kind, at);
-- звёздочки от упавшей кометы: лежат на ферме, игрок собирает нажатием (x, y — точка на картинке фермы)
CREATE TABLE IF NOT EXISTS f_stars (id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, dust INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS f_stars_u ON f_stars (user);
CREATE TABLE IF NOT EXISTS f_cratercrop (user INTEGER NOT NULL, idx INTEGER NOT NULL, crop TEXT NOT NULL, PRIMARY KEY (user, idx));
CREATE TABLE IF NOT EXISTS f_prices (user INTEGER NOT NULL, item TEXT NOT NULL, price INTEGER NOT NULL, PRIMARY KEY (user, item));
CREATE TABLE IF NOT EXISTS f_sales (id INTEGER PRIMARY KEY AUTOINCREMENT, seller INTEGER NOT NULL, buyer_name TEXT, strain TEXT NOT NULL,
  price INTEGER NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
-- коллекционные предметы всех игр (показываются и в игре, и в профиле гильдии).
-- «Лунная ферма»: kind = vinyl, item = трек; у любого трека любая редкость (tier) и отделка (finish: plain / foil / star)
CREATE TABLE IF NOT EXISTS g_items (user INTEGER NOT NULL, game TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL,
  tier TEXT NOT NULL, finish TEXT NOT NULL DEFAULT 'plain', count INTEGER NOT NULL DEFAULT 1, first_at INTEGER NOT NULL,
  PRIMARY KEY (user, game, kind, item, tier, finish));
DROP TABLE IF EXISTS f_vinyls;
CREATE TABLE IF NOT EXISTS f_gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, to_user INTEGER NOT NULL, from_name TEXT,
  dust INTEGER NOT NULL, at INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS f_gifts_to ON f_gifts (to_user, opened);
CREATE TABLE IF NOT EXISTS f_given (from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, day TEXT NOT NULL,
  PRIMARY KEY (from_user, to_user, day));
CREATE TABLE IF NOT EXISTS f_daily (user INTEGER NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user, day));
-- события моно-фермы (2026-11-15): вся открытая ферма одной расцветки → крупное событие; отметки на грядках (созвездие, мифическое соседство)
CREATE TABLE IF NOT EXISTS f_mono (user INTEGER NOT NULL, kind TEXT NOT NULL, started INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (user, started));
CREATE TABLE IF NOT EXISTS f_monomark (user INTEGER NOT NULL, idx INTEGER NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0, until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, idx, kind));
-- мшистые комочки (2026-11-15): после события «Мох захватил ферму» раскатываются по ферме с пылью, как звёздочки кометы
CREATE TABLE IF NOT EXISTS f_clumps (id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, dust INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS f_clumps_u ON f_clumps (user);
-- лента «Новости фермы» (2026-11-15): кто что выставил, купил, подарил, у кого началось большое событие
CREATE TABLE IF NOT EXISTS f_feed (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, actor INTEGER NOT NULL, target INTEGER, item TEXT, n INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS f_feed_at ON f_feed (at);
-- игрок разрешил боту писать ему в личку о событиях своей фермы
CREATE TABLE IF NOT EXISTS f_notify (user INTEGER PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL);
-- магазин станции (2026-11-15): у каждого игрока своя доска из трёх заказов на блюда; slot 0 — простой, 1 — сложный, 2 — особый
CREATE TABLE IF NOT EXISTS f_orders (user INTEGER NOT NULL, slot INTEGER NOT NULL, items TEXT NOT NULL, reward INTEGER NOT NULL, until INTEGER NOT NULL, ready INTEGER NOT NULL, PRIMARY KEY (user, slot));
-- индексы против полного перебора (2026-11-15: 92% чтения базы давали рейтинг «Сегодня» и чистки без индекса)
CREATE INDEX IF NOT EXISTS g_events_at ON g_events (at);
CREATE INDEX IF NOT EXISTS g_events_user ON g_events (user, id);
CREATE INDEX IF NOT EXISTS g_rounds_started ON g_rounds (started);
CREATE INDEX IF NOT EXISTS f_sales_seller ON f_sales (seller, seen);
-- вид фермы (2026-11-15): купленные цвета крыш и выбранный цвет
CREATE TABLE IF NOT EXISTS f_decor (user INTEGER NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user, kind, item));
CREATE TABLE IF NOT EXISTS f_style (user INTEGER PRIMARY KEY, roof TEXT);
-- украшения двора (2026-11-19): что стоит на каждом месте (fence, path, plaza) и какие мелочи спрятаны (bit:<id> = off); купленное — в f_decor
CREATE TABLE IF NOT EXISTS f_yard (user INTEGER NOT NULL, slot TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (user, slot));
-- скорлупа пропавших странных семян (2026-11-19): лежит в инвентаре, распыляется за 1 пыль
CREATE TABLE IF NOT EXISTS f_shell (user INTEGER PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);
-- очки за сутки по Минску (2026-11-15: рейтинг «Сегодня» читал все сегодняшние события — тысячи строк на открытие).
-- Каждое начисление само прибавляется сюда триггером; рейтинг читает по строке на игрока.
CREATE TABLE IF NOT EXISTS g_daypts (day INTEGER NOT NULL, user INTEGER NOT NULL, pts INTEGER NOT NULL DEFAULT 0, name TEXT, PRIMARY KEY (day, user));
-- индекс g_daypts_top убран (2026-11-16): за день в таблице десятки строк, а индекс переписывался на каждое начисление очков —
-- лишняя запись из пяти. Данные не трогает.
DROP INDEX IF EXISTS g_daypts_top;
-- суммы за день больше не копятся: вкладка «Сегодня» убрана (2026-11-16). Триггер снимаем — это минус строка записи с каждого начисления.
-- Таблица g_daypts остаётся пустой, на случай возврата вкладки.
DROP TRIGGER IF EXISTS g_events_daypts;
-- накопленное время в играх (2026-11-18, строчка «всего в игре» на карточке бота /gametime): действия старше 30 дней удаляются,
-- поэтому завершённые сутки складываются сюда. sec — секунды за сутки до upto (номер суток по Минску, не включая), since — первое действие.
CREATE TABLE IF NOT EXISTS g_playtime (user INTEGER PRIMARY KEY, sec INTEGER NOT NULL DEFAULT 0, upto INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS g_play_estimates (
  user INTEGER NOT NULL,
  cutoff INTEGER NOT NULL,
  summary TEXT NOT NULL,
  PRIMARY KEY (user, cutoff)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS g_play_slice (user INTEGER NOT NULL, at INTEGER NOT NULL, sec INTEGER NOT NULL, game TEXT NOT NULL, PRIMARY KEY (user, at));
CREATE INDEX IF NOT EXISTS g_play_slice_at ON g_play_slice (at);
-- Переход произошёл при публикации клиента, а не в полночь дня первой миграции.
INSERT OR IGNORE INTO g_meta (key, value) VALUES ('play_measured_at',
  CAST(CASE WHEN (SELECT value FROM g_meta WHERE key = 'play_measured_day') = '20783'
    THEN unixepoch('2026-11-26T18:21:45Z') ELSE unixepoch() END AS TEXT));
-- улей (2026-11-18): таймер мёда созревшего растения (planted — какая посадка, got — баночка уже в улье) и мёд, ждущий в улье
CREATE TABLE IF NOT EXISTS f_honey (user INTEGER NOT NULL, idx INTEGER NOT NULL, planted INTEGER NOT NULL, item TEXT NOT NULL, until INTEGER NOT NULL, got INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, idx));
CREATE TABLE IF NOT EXISTS f_hive (user INTEGER NOT NULL, item TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, item));
-- мокрые колосья (2026-11-19): собранные в лунный ливень сохнут в амбаре до dry_at, мельница их до того не мелет
CREATE TABLE IF NOT EXISTS f_wet (user INTEGER NOT NULL, strain TEXT NOT NULL, n INTEGER NOT NULL, dry_at INTEGER NOT NULL);
-- подземелье (2026-11-19): кости и текущий поход героя, рюкзак еды (ячейка — одно блюдо), очередь котла удобрений
CREATE TABLE IF NOT EXISTS d_hero (user INTEGER PRIMARY KEY, bones INTEGER NOT NULL DEFAULT 0, run TEXT, size TEXT, started INTEGER, hp INTEGER NOT NULL DEFAULT 100);
CREATE TABLE IF NOT EXISTS d_pack (user INTEGER NOT NULL, slot INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY (user, slot));
-- надкусанные блюда в рюкзаке (его решение 2026-11-20): left — сколько сытости осталось; в амбар такое не вернуть
CREATE TABLE IF NOT EXISTS d_bite (user INTEGER NOT NULL, slot INTEGER NOT NULL, left INTEGER NOT NULL, PRIMARY KEY (user, slot));
-- мифическое блюдо похода (его решение 2026-11-20): тратится, только если герой возродился; иначе остаётся в рюкзаке
CREATE TABLE IF NOT EXISTS d_myth (user INTEGER PRIMARY KEY, run TEXT NOT NULL, slot INTEGER NOT NULL, item TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS d_brew (user INTEGER PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, started INTEGER NOT NULL DEFAULT 0);
-- тайная комната (2026-11-19): поход со Странной похлёбкой и легендарные карты для будущей карточной игры (пока скрыты)
CREATE TABLE IF NOT EXISTS d_secret (user INTEGER PRIMARY KEY, run TEXT NOT NULL);
-- находка алтаря странной комнаты: card / coal / seed; выдаётся на ферму при итоге похода, погиб — пропала (2026-11-19)
-- возрождение похода (столбец armor = число возрождений, 0/1): мифическое блюдо, съеденное на спуск (его решение 2026-11-20)
CREATE TABLE IF NOT EXISTS d_armor (user INTEGER PRIMARY KEY, run TEXT NOT NULL, armor INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS d_altar (user INTEGER PRIMARY KEY, run TEXT NOT NULL, loot TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS d_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, user INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS d_cards_u ON d_cards (user);
-- журнал карт (его просьба 2026-11-20, «как блокчейн»): каждая карта — единственный экземпляр со сквозным номером (d_cards.id);
-- записи только добавляются; в каждой — отпечаток предыдущей (prev) и свой (hash = SHA-256), подделка истории рвёт цепочку
CREATE TABLE IF NOT EXISTS d_card_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL, ev TEXT NOT NULL, from_user INTEGER, to_user INTEGER, at INTEGER NOT NULL, info TEXT NOT NULL DEFAULT '', prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS d_card_log_c ON d_card_log (card);
-- фольга карты (его решение 2026-11-20): строка есть — карта фольговая
CREATE TABLE IF NOT EXISTS d_card_fx (card INTEGER PRIMARY KEY, finish TEXT NOT NULL);
-- сундуки похода: содержимое бросается при начале похода, opened отмечает открытие — поэтому дроп показывается без ожидания сети;
-- открытые карты и страницы выдаются при любом завершении похода, в том числе после гибели
CREATE TABLE IF NOT EXISTS d_chest (user INTEGER NOT NULL, run TEXT NOT NULL, slot INTEGER NOT NULL, loot TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user, run, slot));
-- найденные соответствия постоянного шифра; одна буква у игрока встречается только один раз
CREATE TABLE IF NOT EXISTS d_cipher (user INTEGER NOT NULL, letter TEXT NOT NULL, found INTEGER NOT NULL, PRIMARY KEY (user, letter));
-- переход старых карт на шкалу C / UC / R / SR / M / SEC; номера и журнал экземпляров не меняются
UPDATE d_cards SET kind = 'super' WHERE kind = 'epic';
UPDATE d_cards SET kind = 'mythic' WHERE kind = 'legend';
-- удобрение на грядке (2026-11-19): сколько пакетиков на этой посадке и сколько секунд роста они дали (по ним урезаются очки за сбор)
CREATE TABLE IF NOT EXISTS f_fert (user INTEGER NOT NULL, idx INTEGER NOT NULL, planted INTEGER NOT NULL, n INTEGER NOT NULL, credit INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, idx));

-- Подсчёт странных семян читает только подходящие записи.
CREATE INDEX IF NOT EXISTS f_inv_anomaly ON f_inv(strain, count) WHERE strain = 'anomaly';
CREATE INDEX IF NOT EXISTS f_chest_anomaly ON f_chest(strain, count) WHERE strain = 'anomaly';
CREATE INDEX IF NOT EXISTS f_plots_anomaly ON f_plots(crop) WHERE crop = 'anomaly';
CREATE INDEX IF NOT EXISTS f_inv_sale_strain ON f_inv(strain) WHERE listed > 0;

-- Строка ('*', '*') хранит ревизию каталога для кэша текстового поиска.
CREATE TABLE IF NOT EXISTS f_herbarium_counts (
  shape TEXT NOT NULL, color TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (shape, color)
);
INSERT OR IGNORE INTO f_herbarium_counts VALUES ('*', '*', 0);
CREATE TRIGGER IF NOT EXISTS f_herbarium_counts_insert AFTER INSERT ON f_strains
WHEN COALESCE(json_extract(NEW.genes, '$.myth'), 0) = 0
BEGIN
  INSERT INTO f_herbarium_counts VALUES (
    COALESCE(json_extract(NEW.genes, '$.shape'), ''), COALESCE(json_extract(NEW.genes, '$.color'), ''), 1
  ) ON CONFLICT(shape, color) DO UPDATE SET n = n + 1;
  UPDATE f_herbarium_counts SET n = n + 1 WHERE shape = '*' AND color = '*';
END;
CREATE TRIGGER IF NOT EXISTS f_herbarium_counts_delete AFTER DELETE ON f_strains
WHEN COALESCE(json_extract(OLD.genes, '$.myth'), 0) = 0
BEGIN
  UPDATE f_herbarium_counts SET n = n - 1
    WHERE shape = COALESCE(json_extract(OLD.genes, '$.shape'), '')
      AND color = COALESCE(json_extract(OLD.genes, '$.color'), '');
  UPDATE f_herbarium_counts SET n = n + 1 WHERE shape = '*' AND color = '*';
END;
CREATE TRIGGER IF NOT EXISTS f_herbarium_counts_update AFTER UPDATE OF genes, name, id ON f_strains
WHEN COALESCE(json_extract(OLD.genes, '$.myth'), 0) = 0
  OR COALESCE(json_extract(NEW.genes, '$.myth'), 0) = 0
BEGIN
  UPDATE f_herbarium_counts SET n = n - 1
    WHERE COALESCE(json_extract(OLD.genes, '$.myth'), 0) = 0
      AND shape = COALESCE(json_extract(OLD.genes, '$.shape'), '')
      AND color = COALESCE(json_extract(OLD.genes, '$.color'), '');
  INSERT INTO f_herbarium_counts
    SELECT COALESCE(json_extract(NEW.genes, '$.shape'), ''), COALESCE(json_extract(NEW.genes, '$.color'), ''), 1
    WHERE COALESCE(json_extract(NEW.genes, '$.myth'), 0) = 0
    ON CONFLICT(shape, color) DO UPDATE SET n = n + 1;
  UPDATE f_herbarium_counts SET n = n + 1 WHERE shape = '*' AND color = '*';
END;

-- У каждого садовода свой запас стартовых удобрений и список зачисленных сортов.
CREATE TABLE IF NOT EXISTS f_breeding_player (
  user INTEGER NOT NULL,
  started INTEGER NOT NULL,
  starter INTEGER NOT NULL,
  hybrids INTEGER NOT NULL DEFAULT 0,
  intro_seen INTEGER NOT NULL DEFAULT 0,
  goal INTEGER NOT NULL,
  reward INTEGER NOT NULL,
  PRIMARY KEY (user, started)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS f_breeding_hybrid (
  user INTEGER NOT NULL,
  started INTEGER NOT NULL,
  strain TEXT NOT NULL,
  PRIMARY KEY (user, started, strain)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS f_breeding_award AFTER INSERT ON f_breeding_hybrid
BEGIN
  UPDATE f_breeding_player SET hybrids = hybrids + 1
    WHERE user = NEW.user AND started = NEW.started AND hybrids < goal;
  INSERT INTO f_barn (user, strain, count)
    SELECT user, 'p:fert', reward FROM f_breeding_player
    WHERE user = NEW.user AND started = NEW.started AND hybrids = goal AND changes() = 1
    ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count;
END;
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

CREATE TABLE IF NOT EXISTS f_santa_letters (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  user INTEGER NOT NULL REFERENCES f_farms(user) ON DELETE CASCADE,
  started INTEGER NOT NULL, sent INTEGER NOT NULL,
  nickname TEXT NOT NULL, username TEXT NOT NULL,
  wish TEXT NOT NULL CHECK(length(wish) BETWEEN 1 AND 500),
  UNIQUE(user, started)
);

CREATE TABLE IF NOT EXISTS f_moon2047 (
  user INTEGER PRIMARY KEY,
  run TEXT NOT NULL,
  seed INTEGER NOT NULL,
  reward TEXT,
  lineup TEXT
);
CREATE INDEX IF NOT EXISTS f_strains_moon_dust ON f_strains(json_extract(genes, '$.dust'));

CREATE TABLE IF NOT EXISTS f_moon_outbox (
  run TEXT PRIMARY KEY, user INTEGER NOT NULL, peak INTEGER NOT NULL,
  moves INTEGER NOT NULL, strain TEXT NOT NULL, reward TEXT NOT NULL,
  dust INTEGER NOT NULL, done INTEGER NOT NULL, at INTEGER NOT NULL
);
