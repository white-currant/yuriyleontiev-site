// «Лунная ферма» — вторая игра Звёздной гильдии. Подключается из index.ts (setup + маршруты /api/farm/*).
//
// Рост считается по часам, а не моделируется. Растёт растение, только пока полито: на грядке хранится,
// сколько оно уже выросло (grown), и окно полива [wet_from, water_until). Не полил — рост на паузе;
// сухое дольше DRY_LIMIT — засыхает (кроме сортов со свойством «стойкий»). Лейку наполняют в колодце.
// Очки в звание: за посадку и за полив — по 1, за урожай — по культуре (дневного предела нет — решение 2026-11-13).
// Скрещивание: если при сборе рядом, по стороне или по диагонали, созрел другой сорт — иногда выпадает семя-гибрид:
// форма от собираемого, цвет от соседа, свойства — среднее родителей с мутацией, иногда особое свойство.
// Урожай кладётся в амбар (f_barn): превратить в звёздную пыль или (дальше) пустить на кухню.
// Сорта хранятся в f_strains (общие для всех), семена — в инвентаре f_inv; часть можно выставить в свою лавку,
// соседи покупают их за пыль по цене, которую считает игра по свойствам (решение пользователя: цена фиксированная).
// Изредка при сборе выпадает пластинка — один трек Yuriy Leontiev; редкость и отделка — у находки.
// Погода — событие дня (weatherOn): звёздный дождь, лунный ливень, засуха, солнечный ветер, полнолуние или ясная ночь. Зимой действует отдельное оформление погоды.
// Соседи: можно заглянуть на чужой участок, оставить подарок (5 пыли, раз в день) и купить семена в его лавке.

function dustContext(reason: string, details?: object) {
  return JSON.stringify({ reason, details });
}

type Strain = { id: string; name: string; shape: string; color: string; minutes: number; dust: number; vinyl: number;
                thirst: number; points: number; bonus: string | null; gen: number; cost?: number; base?: boolean; hidden?: boolean; odd?: boolean; price?: number; tier?: string; myth?: boolean; nonce?: string; created?: number };
// базовые сорта: семена покупаются в «Семенной лавке станции» (cost — цена одного), дальше возвращаются с урожаем;
// thirst — на сколько минут хватает одного полива
// Баланс (его правка 2026-11-15, жалоба Evilin «у мха 24 пыли в час — где баланс»): разные стратегии, не к среднему.
// Мох — для активной игры (больше пыли и очков в час), долгие — за заход (у хрусталя в 8 раз больше очков за сбор).
// Было: мох 2 очка, ягоды 16 пыли / 4 очка, хрусталь 70 пыли / 8 очков.
export const CROPS: Record<string, Strain> = {
  moss:    { id: "moss",    name: "Лунный мох",        shape: "moss",    color: "moss",    minutes: 10,  dust: 4,  vinyl: 0.03, thirst: 15, points: 1, bonus: null, gen: 0, cost: 2,  base: true },
  berry:   { id: "berry",   name: "Звёздные ягоды",    shape: "berry",   color: "berry",   minutes: 60,  dust: 18, vinyl: 0.10, thirst: 30, points: 6, bonus: null, gen: 0, cost: 6,  base: true },
  crystal: { id: "crystal", name: "Кометный хрусталь", shape: "crystal", color: "crystal", minutes: 240, dust: 90, vinyl: 0.25, thirst: 90, points: 16, bonus: null, gen: 0, cost: 25, base: true },
  // зерно (2026-11-14): само по себе дешёвое, нужно ради муки на мельнице. У станции один вид — пшеница;
  // другие колосья открываются скрещиванием и мутациями, как у остальных растений (его правка 2026-11-14).
  wheat:   { id: "wheat",   name: "Солнечные колосья", shape: "grain",   color: "sun",     minutes: 20,  dust: 5,  vinyl: 0.04, thirst: 25, points: 2, bonus: null,    gen: 0, cost: 3,  base: true },
  // сняты с продажи в тот же день (ни у кого не было) — оставлены скрытыми, чтобы старые ссылки не ломались
  millet:  { hidden: true, id: "millet",  name: "Огненные колосья",  shape: "grain",   color: "ember",   minutes: 45,  dust: 9,  vinyl: 0.06, thirst: 20, points: 2, bonus: "seedy", gen: 0, cost: 5,  base: true },
  rye:     { hidden: true, id: "rye",     name: "Туманные колосья",  shape: "grain",   color: "nebula",  minutes: 120, dust: 26, vinyl: 0.12, thirst: 60, points: 4, bonus: "hardy", gen: 0, cost: 10, base: true },
  // ночная аномалия (его идея 2026-11-18): странное семя изредка ночью лежит в общей лавке среди семян игроков, продавец — Атот,
  // чьё имя написано тем же шифром, что пророчество над алтарём; кто заметит и успеет — тот купит. Растёт двое суток (полив раз в сутки; луч солнца и лунная пыль его не торопят), урожай — глаза (ингредиент чёрной «Странной похлёбки»), семя — одно (двойное убрано его решением 2026-11-18, чтобы не расходилось по игрокам).
  // Не вид (в справочник не идёт). Скрещивается редко (вчетверо реже), гибриды — «Странные …», тоже не виды. Продаётся и распыляется.
  anomaly: { hidden: true, odd: true, id: "anomaly", name: "Странное семя", shape: "anomaly", color: "anomaly", minutes: 2880, dust: 60, vinyl: 0, thirst: 1440, points: 0, bonus: null, gen: 0, cost: 30, base: true },
};
export const BONUSES: Record<string, string> = {
  rain: "в звёздный дождь урожай ×3, а не ×2",
  lucky: "артефакты выпадают вдвое чаще",
  hardy: "полива хватает вдвое дольше, а без воды не погибнет — просто ждёт",   // его правка 2026-11-16: было «не засыхает без воды» — читалось как «поливать не нужно»
  rich: "иногда урожай двойной — в среднем каждый четвёртый",
  seedy: "при сборе даёт больше семян",
};
export const PLOTS_MAX = 9;                  // двор 3×3
// на старте открыты 3 грядки, 4–9-я покупаются; цена растёт круто (в 2,5–3 раза за шаг), чтобы при постоянной игре
// новая грядка оставалась целью на дни, а не на часы (правка 2026-11-13: было 30 / 90 / 200 / 400 / 700 / 1200)
const PLOT_PRICE = [0, 0, 0, 60, 200, 600, 1500, 4000, 10000];
const STARTER: [string, number][] = [["moss", 5], ["berry", 2]];   // стартовый мешок семян
const GIFT_DUST = 5, GIFTS_PER_DAY = 5;
const CAN_MAX = 5;                           // лейка: поливов до следующего похода к колодцу
const DRY_LIMIT = 48 * 3600;                 // столько сухое растение ждёт полива, потом засыхает: двое суток, чтобы не сохло за ночь (его правка 2026-11-14, было 8 ч)
const POINTS_HARVEST_MIN = 2;                // сбор — всегда больше, чем действие
// «умное регулирование» странных семян (его схема 2026-11-18): семена лежат вечно, но во всей игре их (в мешках, сундуках и на грядках)
// не больше ODD_SHARE от активных за неделю игроков (не меньше ODD_MIN). Пока лимит занят, собранное странное растение семени не оставляет —
// кроме растения из «свежего» семени (куплено или найдено в тайнике), если у игрока других странных семян нет: новичка лимит не трогает.
const ODD_SHARE = 0.15, ODD_MIN = 2;
async function oddCap() {
  const [[n]] = await q("SELECT COUNT(DISTINCT user) FROM g_events WHERE reason = 'Лунная ферма' AND at > ?", [now() - 7 * DAY]);
  return Math.max(ODD_MIN, Math.round(Number(n) * ODD_SHARE));
}
async function oddInGame() {
  const [[n]] = await q(`SELECT COALESCE((SELECT SUM(count) FROM f_inv WHERE strain = 'anomaly'), 0) + COALESCE((SELECT SUM(count) FROM f_chest WHERE strain = 'anomaly'), 0)
                              + (SELECT COUNT(*) FROM f_plots WHERE crop = 'anomaly')`);
  return Number(n);
}
// у одного игрока — не больше двух странных семян: в мешке, в сундуке и уже посаженных (его решение 2026-11-19)
// Третье купить можно, но тогда одно семя из мешка (или сундука) пропадает (его решение 2026-11-19); посаженные не трогаем —
// если оба уже растут, вытеснять нечего и купить нельзя.
const ODD_PER_USER = 2, ODD_FULL = "Оба странных растения уже растут — третьему места нет";
async function oddEvictable(uid: number) {
  const [[n]] = await q(`SELECT COALESCE((SELECT count FROM f_inv WHERE user = ? AND strain = 'anomaly'), 0) + COALESCE((SELECT count FROM f_chest WHERE user = ? AND strain = 'anomaly'), 0)`, [uid, uid]);
  return Number(n);
}
async function oddEvict(uid: number) {                                   // одно семя пропадает: сначала из мешка, потом из сундука; на его месте — скорлупа
  const gone = (await q("UPDATE f_inv SET count = count - 1, listed = MIN(listed, count - 1) WHERE user = ? AND strain = 'anomaly' AND count > 0 RETURNING 1", [uid])).length > 0
            || (await q("UPDATE f_chest SET count = count - 1 WHERE user = ? AND strain = 'anomaly' AND count > 0 RETURNING 1", [uid])).length > 0;
  if (gone) await q("INSERT INTO f_shell (user, count) VALUES (?, 1) ON CONFLICT(user) DO UPDATE SET count = count + 1", [uid]);
  return gone;
}
export const SHELL_DUST = 1;
export async function dustShell(u: any) {                                // распылить скорлупу — ✦1
  if (!(await q("UPDATE f_shell SET count = count - 1 WHERE user = ? AND count > 0 RETURNING 1", [u.id])).length) return { error: "Скорлупы нет" };
  await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("shell_to_dust"), SHELL_DUST, u.id]);
  return { dust: SHELL_DUST, farm: await farmState(u) };
}
async function oddHeld(uid: number) {
  const [[n]] = await q(`SELECT COALESCE((SELECT count FROM f_inv WHERE user = ? AND strain = 'anomaly'), 0) + COALESCE((SELECT count FROM f_chest WHERE user = ? AND strain = 'anomaly'), 0)
                              + (SELECT COUNT(*) FROM f_plots WHERE user = ? AND crop = 'anomaly')`, [uid, uid, uid]);
  return Number(n);
}
async function oddFresh(uid: number) { await q("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'odd:fresh', ?)", [uid, now()]); }   // купил или нашёл — «свежее» семя
const POINTS_PLANT = 1, POINTS_WATER = 1;    // очки в звание за посадку и за полив сухой грядки (награда за саму игру, решение 2026-11-13)
const SEEDS_MIN = 2, SEEDS_EXTRA = 0.35;     // семян с урожая: 2, с шансом 35% — 3
const SEED_DROP_SECONDS = 5 * 60, SEED_DROP_KEY = "seed:hybrid:";
const SEED_DROP_READ = "SELECT kind, at FROM f_evlog WHERE user = ? AND kind >= 'seed:hybrid:' AND kind < 'seed:hybrid;' AND at > ?";
function clearDropBeforePurchase(uid: number, strain: string) {
  return DB.prepare(`DELETE FROM f_evlog WHERE user = ? AND kind = ?
                     AND NOT EXISTS (SELECT 1 FROM f_inv WHERE user = ? AND strain = ? AND count > 0)`)
    .bind(uid, SEED_DROP_KEY + strain, uid, strain);
}
const CROSS_CHANCE = 0.4;                    // шанс семени-гибрида, если рядом созрел другой сорт
const ODD_CROSS = 0.25;                      // со странным растением или «странным» гибридом — вчетверо реже
const ODD_PASS = 0.25;                       // «странный» гибрид передаёт странность потомку в четверти случаев
const SITE = "https://yuriyleontiev.music";

let q: (sql: string, args?: any[]) => Promise<any[][]>;
let DB: any;
let now: () => number, today: () => string, nameOf: (u: any) => string;
let prefetch: (list: [string, any[]][]) => Promise<any[][][]>, preClear: () => void;
let breedingStart = 0;
export function setup(deps: any) {
  ({ q, DB, now, today, nameOf, prefetch, preClear } = deps);
  const configured = Number(deps.breedingStart);
  breedingStart = Number.isSafeInteger(configured) && configured > 0 ? configured : 0;
}

// ---------- пластинки: одна пластинка — один трек (каталог games/vinyls.json сайта, кэш на час) ----------
// У любого трека есть все варианты: редкость и отделка выпадают при каждой находке, а не закреплены за треком.
// Находки лежат в общей таблице предметов g_items (game = farm, kind = vinyl) — их показывает и профиль гильдии.
const TIER_ODDS: [string, number][] = [["common", 62], ["rare", 25], ["epic", 10], ["legendary", 3]];
const FINISH_ODDS: [string, number][] = [["plain", 85], ["foil", 12], ["star", 3]];
// коллекционные карты: C / UC / R / SR / M / SEC. Фольга остаётся независимой отделкой.
const CARD_DROPS_OUTSIDE_STRANGE_ROOM = false;
const CARD_ODDS: [string, number][] = [["common", 45], ["uncommon", 28], ["rare", 18], ["super", 6], ["mythic", 2.5], ["secret", .5]];
const CHEST_CARD_ODDS: [string, number][] = [["common", 41], ["uncommon", 28], ["rare", 22], ["super", 6], ["mythic", 2.5], ["secret", .5]];
const DUP_DUST: Record<string, number> = { common: 5, rare: 10, epic: 25, legendary: 60 };
let catalog: { id: string; date: string }[] = [], catalogAt = 0;
async function catalogList() {
  if (catalog.length && now() - catalogAt < 3600) return catalog;
  try {
    const d: any = await (await fetch(`${SITE}/games/vinyls.json`, { cf: { cacheTtl: 3600 } } as any)).json();
    catalog = d.tracks.map((t: any) => ({ id: String(t.id), date: String(t.date || "") }));
    catalogAt = now();
  } catch { /* сайт недоступен — пластинки в этот раз не выпадут */ }
  return catalog;
}
function roll(odds: [string, number][]) {
  let x = Math.random() * odds.reduce((a, o) => a + o[1], 0);
  for (const [name, w] of odds) { x -= w; if (x <= 0) return name; }
  return odds[0][0];
}
async function dropVinyl(user: number, chance: number) {
  if (Math.random() >= chance) return null;
  const list = await catalogList();
  if (!list.length) return null;
  // треки новых релизов (до 60 дней) выпадают втрое чаще — так продвигаются свежие релизы
  const fresh = (t: any) => (Date.now() - Date.parse(t.date)) / 86400000 < 60;
  const weights = list.map((t) => (fresh(t) ? 3 : 1));
  let x = Math.random() * weights.reduce((a, b) => a + b, 0), pick = list[0];
  for (let i = 0; i < list.length; i++) { x -= weights[i]; if (x <= 0) { pick = list[i]; break; } }
  const tier = roll(TIER_ODDS), finish = roll(FINISH_ODDS);
  const [row] = await q(`INSERT INTO g_items (user, game, kind, item, tier, finish, count, first_at) VALUES (?, 'farm', 'vinyl', ?, ?, ?, 1, ?)
                         ON CONFLICT(user, game, kind, item, tier, finish) DO UPDATE SET count = count + 1 RETURNING count`,
                        [user, pick.id, tier, finish, now()]);
  const dup = Number(row[0]) > 1;
  const bonus = dup ? DUP_DUST[tier] * (finish === "plain" ? 1 : 2) : 0;
  if (bonus) await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("duplicate_vinyl", { track: pick.id, tier, finish }), bonus, user]);   // точный повтор — в пыль
  return { id: pick.id, tier, finish, duplicate: dup, dust: bonus };
}

// ---------- сорта ----------
// Цена в лавке и «редкость» сорта считаются по свойствам: урожай, шанс пластинки, особое свойство, поколение.
const SEED_PRICE = { minimum: 3, dust: 0.5, vinyl: 120, bonus: 15, generation: 2 };
function priceOf(s: Pick<Strain,"dust"|"vinyl"|"bonus"|"gen">) {
  const p = SEED_PRICE;
  return Math.max(p.minimum, Math.round(s.dust * p.dust + s.vinyl * p.vinyl + (s.bonus ? p.bonus : 0) + s.gen * p.generation));
}
function tierOf(p: number) { return p >= 70 ? "legendary" : p >= 40 ? "epic" : p >= 20 ? "rare" : "common"; }
// за сбор всегда больше, чем за действие (посадка, полив — по 1): не меньше POINTS_HARVEST_MIN, в т.ч. у старых сортов
// очки за сбор (его решение 2026-11-17, после вопроса Глеба «нищий мох даёт столько же, сколько легендарная тыква»):
// у каждого растения своё число — от времени роста, а сорт задаёт ставку «очков в час» (вместе с посадкой и поливом,
// если сажать сразу после сбора): обычный 24, хороший 30, редкий 36, легендарный 48. Лучший сорт всегда приносит больше
// и за сбор, и в час. Время сверх часа считается за половину: долгое растение растёт, пока игрока нет, — иначе оно обгоняло бы игру.
const TIER_RATE: Record<string, number> = { common: 24, rare: 30, epic: 36, legendary: 48 };
function harvestPoints(minutes: number, tier: string) {
  const eff = minutes <= 60 ? minutes : 60 + (minutes - 60) / 2;
  return Math.max(POINTS_HARVEST_MIN, Math.round((TIER_RATE[tier] || 24) * eff / 60 - POINTS_PLANT - POINTS_WATER));
}
function view(s: Strain): Strain { const price = priceOf(s), tier = tierOf(price); return { ...s, points: s.odd ? 20 : harvestPoints(s.minutes, tier), price, tier }; }   // странное: двое суток роста — не повод для сотен очков
// формы растений и раскраски. Базовые — у сортов станции; остальные появляются только мутацией при скрещивании.
// Прилагательные: [мужской, множественное, женский]; у существительного — какая форма ему нужна.
const ADJ: Record<string, [string, string, string]> = {
  moss: ["Лунный", "Лунные", "Лунная"], berry: ["Звёздный", "Звёздные", "Звёздная"], crystal: ["Кометный", "Кометные", "Кометная"],
  sun: ["Солнечный", "Солнечные", "Солнечная"], nebula: ["Туманный", "Туманные", "Туманная"], ember: ["Огненный", "Огненные", "Огненная"],
  frost: ["Ледяной", "Ледяные", "Ледяная"], night: ["Полуночный", "Полуночные", "Полуночная"], aurora: ["Сияющий", "Сияющие", "Сияющая"],
};
const BADJ: Record<string, [string, string, string]> = { rain: ["Дождевой", "Дождевые", "Дождевая"], lucky: ["Счастливый", "Счастливые", "Счастливая"],
  hardy: ["Стойкий", "Стойкие", "Стойкая"], rich: ["Щедрый", "Щедрые", "Щедрая"], seedy: ["Плодовитый", "Плодовитые", "Плодовитая"] };
const NOUN: Record<string, [string, number]> = { moss: ["мох", 0], berry: ["ягоды", 1], crystal: ["хрусталь", 0],
  flower: ["звездоцвет", 0], mushroom: ["грибы", 1], pumpkin: ["тыква", 2], cactus: ["кактус", 0], grain: ["колосья", 1] };
const SHAPES = Object.keys(NOUN), COLORS = Object.keys(ADJ);
export const SPECIES_TOTAL = SHAPES.length * COLORS.length;          // всего видов (форма × расцветка) — как в справочнике
const MYTH_ADJ: [string, string, string] = ["Мифический", "Мифические", "Мифическая"];
// расцветка «странная» — не в COLORS: мутацией не выпадает и в справочнике видов не считается
const ODD_ADJ: [string, string, string] = ["Странный", "Странные", "Странная"];
const oddish = (g: any) => !!g && (g.odd || g.color === "anomaly");
const MUTATE_SHAPE = 0.12, MUTATE_COLOR = 0.12;      // шанс, что гибрид получит новую форму / новый цвет, которых нет у родителей
function nameFor(g: any) {
  const [noun, form] = NOUN[g.shape];
  const words = [...(g.bonus ? [BADJ[g.bonus][form]] : []), g.myth ? MYTH_ADJ[form] : (ADJ[g.color] || ODD_ADJ)[form], noun];
  const t = words.join(" ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
let MERGED = false;
async function sortByName(name: string): Promise<Strain | null> {
  for (const k in CROPS) if (!CROPS[k].hidden && CROPS[k].name === name) return view(CROPS[k]);
  const [r] = await q("SELECT id, name, genes FROM f_strains WHERE name = ? ORDER BY created, id LIMIT 1", [name]);
  return r ? view({ id: String(r[0]), name: String(r[1]), ...JSON.parse(String(r[2])) }) : null;
}
// ОТЛОЖЕНО (его решение 2026-11-14: сначала понятно показать и дать сравнить гибриды) — не вызывается.
// Разовое объединение одноимённых сортов (2026-11-14): свойства — среднее всех вариантов, все запасы игроков
// (инвентарь, сундук, грядки, амбар, прилавок, задания кухни, история продаж) переходят на один сорт; количество суммируется.
// Свои цены на старые варианты сбрасываются к цене игры. Повторно не запускается (g_meta farm_merge_v1).
export async function mergeSortsOnce() {
  STRAIN_MEM.clear();                                           // объединение меняет записи сортов — память сбрасываем
  if (!(await q("INSERT OR IGNORE INTO g_meta (key, value) VALUES ('farm_merge_v1', ?) RETURNING 1", [String(now())])).length) return null;
  const rows = await q("SELECT id, name, genes FROM f_strains ORDER BY created, id");
  const by: Record<string, { id: string; g: any }[]> = {};
  for (const [id, name, genes] of rows) (by[String(name)] = by[String(name)] || []).push({ id: String(id), g: JSON.parse(String(genes)) });
  const report: string[] = [];
  for (const name of Object.keys(by)) {
    const list = by[name];
    let base: string | null = null;
    for (const k in CROPS) if (!CROPS[k].hidden && CROPS[k].name === name) base = k;
    if (list.length < 2 && !base) continue;
    const keep = base || list[0].id, olds = list.map((x) => x.id).filter((id) => id !== keep);
    if (!base) {                                                     // среднее по всем вариантам
      const avg = (k: string) => list.reduce((a, x) => a + Number(x.g[k] || 0), 0) / list.length, g = { ...list[0].g };
      g.minutes = Math.max(5, Math.round(avg("minutes") / 5) * 5); g.dust = Math.max(1, Math.round(avg("dust")));
      g.vinyl = Math.round(avg("vinyl") * 100) / 100; g.thirst = Math.max(10, Math.round(avg("thirst") / 5) * 5);
      g.points = Math.max(POINTS_HARVEST_MIN, Math.round(g.minutes / 30)); g.gen = Math.min(...list.map((x) => Number(x.g.gen || 1)));
      await q("UPDATE f_strains SET genes = ? WHERE id = ?", [JSON.stringify(g), keep]);
    }
    for (const old of olds) {
      const moveCount = (t: string, col: string, extra = "") => [
        DB.prepare(`INSERT INTO ${t} (user, ${col}, count${extra ? ", " + extra : ""}) SELECT user, ?, count${extra ? ", " + extra : ""} FROM ${t} WHERE ${col} = ? AND true
                    ON CONFLICT(user, ${col}) DO UPDATE SET count = count + excluded.count${extra ? `, ${extra} = ${extra} + excluded.${extra}` : ""}`).bind(keep, old),
        DB.prepare(`DELETE FROM ${t} WHERE ${col} = ?`).bind(old)];
      if (base) await q("UPDATE f_inv SET listed = 0 WHERE strain = ?", [old]);    // семена станции не продаются — снять с продажи
      const stmts = [
        ...moveCount("f_inv", "strain", "listed"), ...moveCount("f_chest", "strain"), ...moveCount("f_barn", "strain"),
        DB.prepare(`INSERT INTO f_stall (user, item, listed) SELECT user, ?, listed FROM f_stall WHERE item = ? AND true
                    ON CONFLICT(user, item) DO UPDATE SET listed = listed + excluded.listed`).bind(keep, old),
        DB.prepare("DELETE FROM f_stall WHERE item = ?").bind(old),
        DB.prepare("UPDATE f_plots SET crop = ? WHERE crop = ?").bind(keep, old),
        DB.prepare("UPDATE f_sales SET strain = ? WHERE strain = ?").bind(keep, old),
        DB.prepare("DELETE FROM f_prices WHERE item IN (?, ?)").bind(old, "s:" + old),
      ];
      // мука и выпечка этого сорта: «p:<рецепт>@старый» → «@новый»
      for (const [t, col, cnt] of [["f_barn", "strain", "count"], ["f_stall", "item", "listed"]] as const) {
        const ps = await q(`SELECT DISTINCT ${col} FROM ${t} WHERE ${col} LIKE ?`, ["p:%@" + old]);
        for (const [pid] of ps) {
          const nid = String(pid).slice(0, String(pid).length - old.length) + keep;
          stmts.push(DB.prepare(`INSERT INTO ${t} (user, ${col}, ${cnt}) SELECT user, ?, ${cnt} FROM ${t} WHERE ${col} = ? AND true
                                 ON CONFLICT(user, ${col}) DO UPDATE SET ${cnt} = ${cnt} + excluded.${cnt}`).bind(nid, pid),
                     DB.prepare(`DELETE FROM ${t} WHERE ${col} = ?`).bind(pid),
                     DB.prepare("DELETE FROM f_prices WHERE item = ?").bind(pid));
        }
      }
      stmts.push(DB.prepare(`INSERT INTO f_jobtake (user, slot, strain, n) SELECT user, slot, ?, n FROM f_jobtake WHERE strain = ? AND true
                             ON CONFLICT(user, slot, strain) DO UPDATE SET n = n + excluded.n`).bind(keep, old),
                 DB.prepare("DELETE FROM f_jobtake WHERE strain = ?").bind(old));
      const js = await q("SELECT user, kind, recipe FROM f_jobs WHERE recipe LIKE ?", ["%@" + old]);
      for (const [user, kind, recipe] of js)
        stmts.push(DB.prepare("UPDATE f_jobs SET recipe = ? WHERE user = ? AND kind = ?").bind(String(recipe).slice(0, String(recipe).length - old.length) + keep, user, kind));
      await DB.batch(stmts);
      report.push(`${name}: ${old} → ${keep}`);
    }
  }
  return report;
}
async function hashId(g: any) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(g))));
  return "h" + [...d.slice(0, 5)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Экономия чтений базы (2026-11-16, бесплатный лимит D1 — 5 млн строк в сутки): запись о сорте после создания не меняется
// (id — хэш его свойств), поэтому прочитанные сорта живут в памяти сервера. Раньше каждый запрос фермы перечитывал их заново —
// это была пятая часть всех чтений. Память у каждого экземпляра сервера своя и короткая; не нашёл в ней — читаем из базы.
const STRAIN_MEM = new Map<string, { name: string; genes: any; created: number }>(), STRAIN_NONE = new Map<string, number>();   // NONE — чего в базе нет (на 10 минут)
export async function strains(ids: string[]): Promise<Record<string, Strain>> {
  const out: Record<string, Strain> = {};
  for (const k in CROPS) if (!CROPS[k].hidden) out[k] = view(CROPS[k]);
  for (const i of ids) if (CROPS[i]?.hidden) out[i] = view(CROPS[i]);
  // ключи сорта муки и сырья («g:sun:2», «r:moss:2») — не растения, в таблице сортов их не бывает: не ищем
  const need = [...new Set(ids.filter((i) => i && !CROPS[i] && !/^[grh]:/.test(i)))], t = now();   // «h:…» — сорт мёда
  const miss = need.filter((i) => !STRAIN_MEM.has(i) && !((STRAIN_NONE.get(i) || 0) > t - 600));
  if (miss.length) {
    if (STRAIN_MEM.size > 5000) STRAIN_MEM.clear();
    if (STRAIN_NONE.size > 5000) STRAIN_NONE.clear();
    for (let k = 0; k < miss.length; k += 90) {                  // D1 принимает не больше 100 параметров на запрос
      const part = miss.slice(k, k + 90);
      const rows = await q(`SELECT id, name, genes, created FROM f_strains WHERE id IN (${part.map(() => "?").join(",")})`, part);
      for (const [id, name, genes, created] of rows) STRAIN_MEM.set(String(id), { name: String(name), genes: JSON.parse(genes), created: Number(created) });
      for (const id of part) if (!STRAIN_MEM.has(id)) STRAIN_NONE.set(id, t);
    }
  }
  for (const id of need) { const m = STRAIN_MEM.get(id); if (m) out[id] = view({ id, name: m.name, ...m.genes, created: m.created }); }
  return out;
}
// гибрид: форма — от собираемого растения, цвет — от соседа; свойства — среднее родителей ± мутация
async function breed(a: Strain, b: Strain, mutX = 1) {
  const r = Math.random, avg = (k: keyof Strain) => ((a[k] as number) + (b[k] as number)) / 2, mut = () => 0.85 + r() * 0.4;
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const pick = (list: string[], not: string[]) => { const l = list.filter((x) => !not.includes(x)); return l[Math.floor(r() * l.length)]; };
  let mutation: string | null = null, shape = a.shape, color = b.color;
  const odd = a.odd || b.odd, kin = !odd && (a.color === "anomaly" || b.color === "anomaly");
  if (odd) { shape = a.odd ? b.shape : a.shape; color = "anomaly"; }               // со странным растением: форма — от другого родителя, расцветка странная
  else if (kin) {                                                                    // «странный» родитель передаёт странность редко
    const plain = [b.color, a.color].find((c) => c !== "anomaly");
    color = r() < ODD_PASS ? "anomaly" : plain || pick(COLORS, []);
  }
  if (r() < MUTATE_SHAPE * mutX) { shape = pick(SHAPES, [a.shape, b.shape]); mutation = "shape"; }
  if (!odd && color !== "anomaly" && r() < MUTATE_COLOR * mutX) { color = pick(COLORS, [a.color, b.color]); mutation = mutation ? "both" : "color"; }
  const g: any = {
    shape, color,
    minutes: Math.round(clamp(avg("minutes") * mut(), 5, 480)),          // до минуты, а не до 5 (его решение 2026-11-16, вопрос Denis: «почему 20, а не 15»)
    dust: Math.max(1, Math.round(avg("dust") * mut())),
    vinyl: Math.round(clamp(avg("vinyl") * mut(), 0.01, 0.5) * 100) / 100,
    thirst: Math.round(clamp(avg("thirst") * mut(), 10, 240) / 5) * 5,
    bonus: null as string | null, gen: Math.max(a.gen, b.gen) + 1,
  };
  if (r() < 0.1) {                                       // скачок: одно свойство заметно лучше
    const k = ["dust", "minutes", "vinyl", "thirst"][Math.floor(r() * 4)];
    if (k === "dust") g.dust = Math.round(g.dust * 1.5);
    if (k === "minutes") g.minutes = Math.max(5, Math.round(g.minutes * 0.7));
    if (k === "vinyl") g.vinyl = Math.min(0.5, Math.round(g.vinyl * 150) / 100);
    if (k === "thirst") g.thirst = Math.min(240, Math.round(g.thirst * 1.5 / 5) * 5);
  }
  const inherited = [a.bonus, b.bonus].filter(Boolean) as string[];
  if (inherited.length && r() < 0.6) g.bonus = inherited[Math.floor(r() * inherited.length)];
  else if (r() < 0.15) { const all = Object.keys(BONUSES); g.bonus = all[Math.floor(r() * all.length)]; }
  g.points = Math.max(POINTS_HARVEST_MIN, Math.round(g.minutes / 30));
  const id = await hashId(g), name = nameFor(g);
  return { strain: view({ id, name, ...g }), genes: JSON.stringify(g), mutation };
}

// ---------- погода: событие дня, одна на всех ----------
// Каждые сутки (по Минску) — своя погода. Выбирается детерминированно из даты, поэтому её не надо хранить
// и можно показать прогноз на завтра. Особая погода не повторяется два дня подряд.
export const WEATHER: Record<string, { name: string; icon: string; effect: string; w: number }> = {
  clear:    { name: "Ясная ночь",      icon: "☾",  effect: "обычный день",                         w: 40 },
  stardust: { name: "Звёздный дождь",  icon: "✨", effect: "урожай вдвое больше",                    w: 15 },
  shower:   { name: "Лунный ливень",   icon: "🌧", effect: "поливать не нужно — грядки политы сами; пчёлы пережидают в улье, колосья после сбора час сохнут, огонь не разгорается, огненные и солнечные растут медленнее", w: 15 },
  drought:  { name: "Засуха",          icon: "☀",  effect: "полива хватает вдвое меньше",           w: 12 },
  wind:     { name: "Солнечный ветер", icon: "🌬", effect: "ветер разносит пыльцу — гибриды вдвое чаще", w: 10 },
  fullmoon: { name: "Полнолуние",      icon: "🌕", effect: "артефакты выпадают вдвое чаще", w: 8 },
};
const WINTER_WEATHER: typeof WEATHER = {
  clear: { name: "Снегопад", icon: "❄", effect: "растения растут как обычно", w: 50 },
  stardust: WEATHER.stardust,
  shower: { ...WEATHER.shower, name: "Лунная метель", icon: "🌨" },
  wind: WEATHER.wind,
  fullmoon: { ...WEATHER.fullmoon, w: 10 },
};
const TZ = 3 * 3600, DAY = 86400;
// Границы сезона по игровым суткам. 14 января входит в сезон.
const WINTER_START = Date.UTC(2026, 11, 4) / 1000 - TZ;
const WINTER_END = Date.UTC(2027, 0, 15) / 1000 - TZ;
// Сохраняем расклад погоды за прошедшие дни: по нему рассчитывается рост.
const MORE_FULL_MOON = Date.UTC(2026, 11, 11) / 1000 - TZ;
const winterAt = (t: number) => t >= WINTER_START && t < WINTER_END;
function weatherWeights(t: number) {
  const weights = winterAt(t) ? WINTER_WEATHER : WEATHER;
  if (t < MORE_FULL_MOON) return weights;
  return {
    ...weights,
    clear: { ...weights.clear, w: weights.clear.w - 10 },
    fullmoon: { ...weights.fullmoon, w: weights.fullmoon.w + 10 },
  };
}
const dayStart = (t: number) => Math.floor((t + TZ) / DAY) * DAY - TZ;     // начало суток по Минску
function rawWeather(d: number, salt: string) {
  let h = 2166136261;
  for (const ch of `moonfarm:${salt}:${d}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const t = d * DAY - TZ, weights = weatherWeights(t);
  // Перемешиваем разряды хеша, чтобы соседние числа в дате не группировали одну погоду.
  if (t >= MORE_FULL_MOON) {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h = (h ^ (h >>> 16)) >>> 0;
  }
  let x = (t >= MORE_FULL_MOON ? h / 0x100000000 : (h % 1000) / 1000) * 100;
  for (const [k, w] of Object.entries(weights)) { x -= w.w; if (x < 0) return k; }
  return "clear";
}
function dayWeather(d: number, depth = 0): string {         // особая погода не повторяется два дня подряд
  const prev = depth < 3 ? dayWeather(d - 1, depth + 1) : rawWeather(d - 1, "a");
  for (const salt of ["a", "b", "c", "d"]) { const w = rawWeather(d, salt); if (w === "clear" || w !== prev) return w; }
  return "clear";
}
export const WTEST = { force: "", moss: -1 };              // только для проверки у себя: принудительная погода; moss ≥ 0 — свой шанс мха
export function weatherOn(t: number) {
  const id = WTEST.force || dayWeather(Math.floor((t + TZ) / DAY));
  return winterAt(t) && id === "drought" ? "clear" : id;
}
function weatherForDay(t: number) {
  const id = weatherOn(t), winter = winterAt(t), from = dayStart(t);
  const weights = weatherWeights(t);
  return { id, ...weights[id], winter, from, until: from + DAY, weights: Object.fromEntries(Object.entries(weights).map(([key, info]) => [key, info.w])) };
}
export function weatherView(t: number) {
  return { today: weatherForDay(t), tomorrow: weatherForDay(t + DAY), winter_until: WINTER_END };
}
function showersIn(a: number, b: number) {                 // интервалы лунного ливня внутри [a, b)
  const out: [number, number][] = [];
  for (let d = dayStart(a), n = 0; d < b && n < 30; d += DAY, n++) if (weatherOn(d + 1) === "shower") out.push([Math.max(a, d), Math.min(b, d + DAY)]);
  return out;
}

// ---------- рост и полив ----------
// p = [idx, crop, planted, grown, wet_from, water_until]
// Растёт, пока полито: окно полива [wet_from, water_until) плюс дни лунного ливня (после wet_from).
// boost — окна Солнцестояния: рост в них идёт вдвое быстрее (влажное время внутри окна считается дважды)
// огненные и солнечные в лунный ливень растут на четверть медленнее (его решение 2026-11-19: сыро и нет солнца)
const RAIN_SLOW = 0.25;
function rainSlow(s?: Strain) { return s && (s.color === "sun" || s.color === "ember") ? RAIN_SLOW : 0; }
function growth(p: any[], t: number, boost: [number, number][] = [], slow = 0) {
  const a = Number(p[4]), w = Math.min(t, Number(p[5])), parts: [number, number][] = [], sh = showersIn(a, t);
  if (w > a) parts.push([a, w]);
  for (const [s0, s1] of sh) { const b0 = Math.max(s0, w > a ? w : a); if (s1 > b0) parts.push([b0, s1]); }   // ливень вне окна полива
  let wet = 0;
  for (const [x0, x1] of parts) { wet += x1 - x0; for (const [b0, b1] of boost) wet += Math.max(0, Math.min(x1, b1, t) - Math.max(x0, b0));
    if (slow) for (const [s0, s1] of sh) wet -= slow * Math.max(0, Math.min(x1, s1) - Math.max(x0, s0)); }
  return Number(p[3]) + wet;
}
function lastWet(p: any[], t: number) {                   // когда грядка последний раз была влажной
  let x = Math.max(Number(p[5]), Number(p[2]));
  for (const [, s1] of showersIn(Number(p[2]), t)) x = Math.max(x, s1);
  return x;
}
// Рядом (через сторону) со странным растением или «странным» гибридом растение созревает раньше.
// Его решения 2026-11-18: ускоряет и само странное растение, пока растёт; сила — 12% срока (было 25% — «такая большая разница»);
// странное растение ускоряет весь свой рост, пока не созреет (его правка 2026-11-19; было — первые сутки, ODD_FOR остался для старых страниц).
// Сутки идут от первой посадки (f_evlog «odd:win»): лопата и пересадка отсчёт не обнуляют, новый начинается после сбора.
// Баланс: ускорение — не порог, а доля. Считается та часть жизни растения, которую сосед простоял рядом и ещё ускорял: посадили
// вместе или сосед уже рос — все 12%; подсадили странное к почти созревшему — почти ничего. Несколько соседей не складываются.
// Странное растение само не ускоряется. «Странные» гибриды (растут как обычные) ускоряют, пока стоят.
const ODD_NEAR = 0.88, ODD_FOR = DAY;
async function oddWin(uid: number): Promise<number> {              // когда у игрока пошли сутки ускорения; 0 — не идут
  const [r] = await q("SELECT at FROM f_evlog WHERE user = ? AND kind = 'odd:win' ORDER BY at DESC LIMIT 1", [uid]);
  return r ? Number(r[0]) : 0;
}
function fastAt(all: any[][], ss: Record<string, Strain>, idx: number, win = 0, t = now()): number {
  const p = all.find((x) => Number(x[0]) === idx);
  if (!p || ss[String(p[1])]?.odd) return 0;
  const born = Number(p[2]), life = Math.max(1, t - born);
  let share = 0;
  for (const x of all) if (near4(idx).includes(Number(x[0])) && ss[x[1]]?.color === "anomaly") {
    // странное растение ускоряет весь свой рост, пока не созреет (его решение 2026-11-19: семян в игре мало, они ходят из рук в руки;
    // было — только первые сутки); созревшее больше не ускоряет — иначе его держали бы на грядке ради ускорения
    const xs = ss[x[1]], until = xs.odd ? (growth(x, t) >= xs.minutes * 60 ? ripeAt(x, xs, t, [], 0) : Infinity) : Infinity;
    share = Math.max(share, Math.min(1, Math.max(0, Math.min(t, until) - Math.max(born, Number(x[2]))) / life));
  }
  return share;
}
function stateOf(p: any[], s: Strain, t: number, boost: [number, number][] = [], fast: number | boolean = 0) {
  const ripe = growth(p, t, boost, rainSlow(s)) >= s.minutes * 60 * (1 - (1 - ODD_NEAR) * Number(fast));
  const dryFor = weatherOn(t) === "shower" ? 0 : t - lastWet(p, t);
  return { ripe, dead: !ripe && s.bonus !== "hardy" && dryFor > DRY_LIMIT };
}
const PLOT_COLS = "idx, crop, planted, grown, wet_from, water_until";

// ---------- участок ----------
async function ensureFarm(u: any) {
  const pub = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const fresh = await q("INSERT OR IGNORE INTO f_farms (user, pub, created, unlocked) VALUES (?, ?, ?, 3) RETURNING 1", [u.id, pub, now()]);
  if (fresh.length) await DB.batch(STARTER.map(([k, n]) =>                 // новичку — стартовый мешок семян
    DB.prepare("INSERT OR IGNORE INTO f_inv (user, strain, count, listed) VALUES (?, ?, ?, 0)").bind(u.id, k, n)));
}
async function rainUntil() {                              // звёздный дождь — теперь просто погода дня
  const w = weatherView(now()).today;
  return w.id === "stardust" ? w.until : 0;
}
function plotView(p: any[] | undefined, idx: number, unlocked: number, ev?: any, honey?: any, fert?: { n: number; c: number }) {
  if (idx >= unlocked) return { idx, locked: true, price: PLOT_PRICE[idx] };
  if (ev && ev.kind === "crater") return { idx, crop: null, crater: true, ...(ev.until === 1 ? { big: true } : {}) };
  if (!p) return ev && ev.kind === "frost" ? { idx, crop: null, frost: ev.until } : { idx, crop: null };
  const v: any = { idx, crop: p[1], planted: Number(p[2]), grown: Number(p[3]), wet_from: Number(p[4]), water_until: Number(p[5]) };
  if (ev && ev.kind === "coal") v.coal = true;
  if (ev && ev.kind === "burning") v.burning = ev.until;                // Огненная ночь: грядка горит до этого времени
  if (ev && ev.kind === "comet") v.comet = true;
  if (honey) v.honey = honey;                                         // мёд: { item, until, got } — пчёлы собирают до until
  if (fert) { v.fert = fert.n; v.fert_c = fert.c; }                  // удобрение на этой посадке: 1 или 2 пакетика и сколько секунд роста дали
  return v;
}

// ---------- события расцветок (его решения 2026-11-15) ----------
// огненный: пока растёт, может вспыхнуть — на грядке остаётся уголь (ценный товар);
// кометный: может прилететь комета — растение сразу созревает, при сборе прибавка пыли (редко, не чаще раза в сутки);
// ледяной: при сборе может заморозить грядку на сутки; огненное растение, посаженное рядом, растапливает сразу;
// солнечный: при сборе луч с неба может ударить в другую растущую грядку — она тут же созревает.
// точки на траве, куда падают звёздочки от кометы (координаты картинки фермы 184×190, мимо построек)
const STAR_SPOTS: [number, number][] = [[24, 118], [58, 102], [150, 108], [170, 128], [118, 172], [72, 178], [152, 168], [96, 92], [16, 146], [176, 150], [132, 88], [40, 186]];
const EV_BURN = 0.04, EV_COMET = 0.012, EV_FROST = 0.05, EV_SUN = 0.06, FROST_FOR = 86400, COMET_DUST_X = 3;
export const COAL_DUST = 120;
const BURN_PER_DAY = 3;                                      // вспышек на ферму за сутки (без Огненной ночи)
const near4 = (i: number) => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter((x) => x >= 0 && x < PLOTS_MAX);
// наступившие события: уголь и комета появляются к своему времени; просроченный иней тает. Возвращает события по грядкам.
const PLOT_EVENTS_SQL = "SELECT idx, kind, at, until FROM f_plotev WHERE user = ?";
async function plotEvents(uid: number, known?: any[][]) {
  const t = now(), rows = known ?? await q(PLOT_EVENTS_SQL, [uid]), out: Record<number, any> = {};
  // огненное растение на соседней грядке растапливает иней, даже если его посадили раньше, чем грядка замёрзла (Yehor, 2026-11-16)
  let fireAt: number[] = [];
  if (rows.some((r) => String(r[1]) === "frost")) {
    const pl = await q("SELECT idx, crop FROM f_plots WHERE user = ?", [uid]), ps = await strains(pl.map((p) => String(p[1])));
    fireAt = pl.filter((p) => ps[String(p[1])]?.color === "ember").map((p) => Number(p[0]));
  }
  for (const [idx, kind, at, until] of rows) {
    const i = Number(idx), k = String(kind);
    if (k === "frost") { if (Number(until) <= t || fireAt.some((f) => near4(f).includes(i))) { await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'frost'", [uid, i]); continue; } out[i] = { kind: k, until: Number(until) }; continue; }
    if (k === "burning") {                                            // Огненная ночь: догорела — на грядке уголь
      if (Number(until) <= t) { await q("UPDATE f_plotev SET kind = 'coal', until = 0 WHERE user = ? AND idx = ? AND kind = 'burning'", [uid, i]); out[i] = { kind: "coal", until: 0 }; }
      else out[i] = { kind: k, until: Number(until) };
      continue;
    }
    if (Number(at) > t) continue;                                     // ещё не случилось
    if (k === "comet_due") {                                          // комета упала: на грядке кратер, по ферме звёздочки с пылью
      const [p] = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ? AND idx = ?`, [uid, i]);
      if (!p) { await q("DELETE FROM f_plotev WHERE user = ? AND idx = ?", [uid, i]); continue; }
      const s = (await strains([String(p[1])]))[String(p[1])], total = Math.max(12, Math.round((s ? s.dust : 10) * COMET_DUST_X)), n = 4 + Math.floor(Math.random() * 3);
      const spots = STAR_SPOTS.slice().sort(() => Math.random() - 0.5).slice(0, n), w = spots.map(() => 0.6 + Math.random());
      const sumW = w.reduce((a, b) => a + b, 0); let left = total;
      const stmts = [DB.prepare("DELETE FROM f_plots WHERE user = ? AND idx = ?").bind(uid, i),
        DB.prepare("UPDATE f_plotev SET kind = 'crater' WHERE user = ? AND idx = ?").bind(uid, i),
        DB.prepare("INSERT OR REPLACE INTO f_cratercrop (user, idx, crop) VALUES (?, ?, ?)").bind(uid, i, String(p[1])),
        DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'comet', ?)").bind(uid, t)];
      spots.forEach(([x, y], j) => { const d = j === spots.length - 1 ? left : Math.max(1, Math.round(total * w[j] / sumW)); left -= d;
        stmts.push(DB.prepare("INSERT INTO f_stars (user, x, y, dust, at) VALUES (?, ?, ?, ?, ?)").bind(uid, x + Math.round(Math.random() * 6 - 3), y + Math.round(Math.random() * 4 - 2), Math.max(1, d), t)); });
      await DB.batch(stmts);
      out[i] = { kind: "crater", until: 0 }; continue;
    }
    if (k === "burn_due" && weatherOn(Number(at)) === "shower") {         // в ливень огонь не разгорается — вспышки и угля нет (его решение 2026-11-19)
      await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'burn_due'", [uid, i]); continue;
    }
    if (k === "burn_due") {
      await DB.batch([DB.prepare("UPDATE f_plotev SET kind = 'coal' WHERE user = ? AND idx = ?").bind(uid, i),
                      DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'burn', ?)").bind(uid, t)]);
      out[i] = { kind: "coal" }; continue;
    }
    out[i] = { kind: k, until: Number(until) };
  }
  return out;
}
const SEEN_EVENTS_SQL = `SELECT known.column1 FROM (
  VALUES ('burn'), ('comet'), ('frost'), ('sun'), ('wanderer'), ('myth_lost'),
    ('mono_comet'), ('mono_constellation'), ('mono_fire'), ('mono_moss'), ('mono_myth'), ('mono_solstice')
) AS known WHERE EXISTS (
  SELECT 1 FROM f_evlog WHERE user = ? AND kind = known.column1
) ORDER BY known.column1`;
async function seenEvents(uid: number) { return (await q(SEEN_EVENTS_SQL, [uid])).map((r) => String(r[0])); }
// уголь с грядки — в амбар (без амбара — сразу пылью)
// звёздочка кометы — в пыль; кратер — восстановить грядку (бесплатно), семя растения, на которое упала комета, возвращается
export async function takeStar(u: any, id: number) {
  await ensureFarm(u);
  const [r] = await q("DELETE FROM f_stars WHERE id = ? AND user = ? RETURNING dust", [id, u.id]);
  if (!r) return { error: "Звёздочку уже собрали" };
  await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("collect_star", { id }), Number(r[0]), u.id]);
  return { dust: Number(r[0]), farm: await farmState(u) };
}
export async function fixCrater(u: any, idx: number) {
  await ensureFarm(u);
  const [row] = await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'crater' RETURNING until", [u.id, idx]);
  if (!row) return { error: "Тут нет кратера" };
  const idxs = [idx];                                           // большой кратер кометного дождя убирается целиком
  if (Number(row[0]) === 1) for (const r of await q("DELETE FROM f_plotev WHERE user = ? AND kind = 'crater' AND until = 1 RETURNING idx", [u.id])) idxs.push(Number(r[0]));
  let first: string | null = null, seeds = 0;
  for (const i of idxs) {
    const [c] = await q("DELETE FROM f_cratercrop WHERE user = ? AND idx = ? RETURNING crop", [u.id, i]);
    if (!c) continue;
    await q("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [u.id, String(c[0])]);
    first = first || String(c[0]); seeds++;
  }
  return { seed: first, seeds, farm: await farmState(u) };
}
export async function takeCoal(u: any, idx: number) {
  await ensureFarm(u); await plotEvents(u.id);
  if (!(await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'coal' RETURNING 1", [u.id, idx])).length) return { error: "Тут нет угля" };
  await q("DELETE FROM f_plots WHERE user = ? AND idx = ?", [u.id, idx]);
  const hasBarn = (await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length > 0;
  if (hasBarn) await q("INSERT INTO f_barn (user, strain, count) VALUES (?, 'p:coal', 1) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [u.id]);
  else await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("coal_to_dust", { bed: idx }), COAL_DUST, u.id]);
  return { barn: hasBarn, dust: hasBarn ? 0 : COAL_DUST, farm: await farmState(u) };
}

// ---------- события моно-фермы (его решения 2026-11-15) ----------
// Все открытые грядки (не меньше 5) засажены одной расцветкой → крупное событие, не чаще раза в 3 суток:
// солнечная — «Солнцестояние» (сутки рост ×2, на ферме солнечные лучи и тёплое свечение);
// звёздная — «Созвездие» (на случайных грядках складывается созвездие; следующий сбор с каждой его грядки — урожай ×2);
// туманная — «Мифическое семя» (одно семя случайного растения: светится фиолетовым, плод ×3, семян не даёт;
//   пока растёт, следующий сбор с каждой соседней грядки — пыль ×3; созревшее ждёт сутки, потом рассыпается).
// вся ферма во мху любой расцветки — «Мох захватил ферму» (его шутка 2026-11-15 над любителем мха): сутки что ни посади — пробивается мох,
//   семя не тратится; урожай мха ×2; ферма зарастает; когда мох отцветает — по ферме раскатываются мшистые комочки с пылью.
// лунная расцветка — «Лунное эхо» (×2 к продаже еды по заказам) — потом, с заказами.
const MONO_MIN = 5, MONO_EVERY = 3 * DAY, SOLSTICE_FOR = DAY, CONST_FOR = 3 * DAY, MYTH_WAIT = DAY, CONST_N = 4;
// огненная — «Огненная ночь»: вся ферма разом сгорает, на каждой грядке остаётся звёздный уголь (урожай пропадает);
// кометная — «Кометный дождь»: на месте грядок один большой кратер, по ферме много осколков со звёздной пылью;
//   кратер убирают лопатой — все грядки возвращаются, семена тоже.
const MONO_OF: Record<string, string> = { sun: "solstice", berry: "constellation", nebula: "myth", ember: "fire", crystal: "comet",
  moss: "moss" };   // лунная расцветка любых видов — то же событие, что и сплошной мох (его правка 2026-11-18)
const COMET_RAIN_X = 2;
const FIRE_FOR = 6 * 3600;                                   // Огненная ночь: сколько горят грядки (его правка 2026-11-15)                                      // осколков в сумме — вдвое от цены всех растений на ферме
const MONO_CHANCE = 0.15;                                    // отдельный суточный жребий для каждого события
const MOSS_FOR = DAY, MOSS_DUST = 8;                         // мох держится сутки; комочков в сумме — по 8 пыли за открытую грядку
async function mossNow(uid: number) { return (await q("SELECT 1 FROM f_mono WHERE user = ? AND kind = 'moss' AND until > ?", [uid, now()])).length > 0; }
async function mossEnd(uid: number) {                       // мох отцвёл — раскатать комочки (один раз на событие)
  const t = now(), rows = await q("SELECT started FROM f_mono WHERE user = ? AND kind = 'moss' AND until <= ?", [uid, t]);
  for (const [started] of rows) {
    const key = "mossend:" + started;
    if ((await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?", [uid, key])).length) continue;
    const [[open]] = await q("SELECT unlocked FROM f_farms WHERE user = ?", [uid]), total = MOSS_DUST * Number(open), n = 5 + Math.floor(Math.random() * 3);
    const spots = STAR_SPOTS.slice().sort(() => Math.random() - 0.5).slice(0, n), w = spots.map(() => 0.6 + Math.random()), sumW = w.reduce((a, b) => a + b, 0);
    let left = total;
    await DB.batch([DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, ?, ?)").bind(uid, key, t),
      ...spots.map(([x, y], j) => { const d = j === spots.length - 1 ? left : Math.max(1, Math.round(total * w[j] / sumW)); left -= d;
        return DB.prepare("INSERT INTO f_clumps (user, x, y, dust, at) VALUES (?, ?, ?, ?, ?)").bind(uid, x + Math.round(Math.random() * 6 - 3), y + Math.round(Math.random() * 4 - 2), Math.max(1, d), t); })]);
  }
}
export async function takeClump(u: any, id: number) {
  await ensureFarm(u);
  const [r] = await q("DELETE FROM f_clumps WHERE id = ? AND user = ? RETURNING dust", [id, u.id]);
  if (!r) return { error: "Комочек уже собрали" };
  await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("collect_moss_clump", { id }), Number(r[0]), u.id]);
  return { dust: Number(r[0]), farm: await farmState(u) };
}
async function boostOf(uid: number): Promise<[number, number][]> {
  return (await q("SELECT started, until FROM f_mono WHERE user = ? AND kind = 'solstice'", [uid])).map((r) => [Number(r[0]), Number(r[1])] as [number, number]);
}
async function monoView(uid: number) {
  const t = now();
  // просроченные отметки: сначала читаем, удаляем — только если такие есть (раньше удаление шло при каждой загрузке фермы)
  const all = await q("SELECT idx, kind, n, until FROM f_monomark WHERE user = ? ORDER BY n", [uid]);
  const gone = (r: any[]) => Number(r[3]) > 0 && Number(r[3]) <= t && String(r[1]) !== "mythripe";
  if (all.some(gone)) await q("DELETE FROM f_monomark WHERE user = ? AND until > 0 AND until <= ? AND kind != 'mythripe'", [uid, t]);
  const monos = (await q("SELECT kind, started, until FROM f_mono WHERE user = ? AND until > ? ORDER BY started DESC", [uid, t]))
    .map(([kind, started, until]) => ({ kind: String(kind), started: Number(started), until: Number(until) }));
  const marks = all.filter((r) => !gone(r))
    .map(([idx, kind, n, until]) => ({ idx: Number(idx), kind: String(kind), n: Number(n), until: Number(until) }));
  return { mono: monos[0] || null, monos, marks, boost: await boostOf(uid), odd_win: await oddWin(uid), odd_for: ODD_FOR, odd_near: ODD_NEAR };
}
async function mythSeed(uid: number) {                         // мифический вариант случайного растения: из станции или из своего мешка
  const inv = (await q("SELECT strain FROM f_inv WHERE user = ? AND count > 0", [uid])).map((r) => String(r[0]));
  const pool = Object.values(await strains(inv)).filter((x) => !x.myth && !x.hidden);
  const b = pool[Math.floor(Math.random() * pool.length)];
  const g: any = { shape: b.shape, color: b.color, minutes: b.minutes, dust: b.dust * 3, vinyl: b.vinyl, thirst: b.thirst,
                   bonus: b.bonus, gen: b.gen, points: b.points, myth: true,
                   nonce: [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, "0")).join("") };
  const id = await hashId(g), name = nameFor(g);
  await q("INSERT OR IGNORE INTO f_strains (id, name, genes, created) VALUES (?, ?, ?, ?)", [id, name, JSON.stringify(g), now()]);
  STRAIN_NONE.delete(id);
  await q("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [uid, id]);
  return view({ id, name, ...g });
}
async function checkMono(uid: number) {
  const t = now(), [[unlocked, sack]] = await q(`SELECT unlocked, ${SACK_ACTIVE} FROM f_farms WHERE user = ?`, [...sackArgs(uid,t), uid]), open = Number(unlocked);
  if (open < MONO_MIN) return null;
  const plots = await q("SELECT idx, crop FROM f_plots WHERE user = ? AND idx < ?", [uid, open]);
  // Count a landed sack as occupied without adding a crop to any event targets.
  if (plots.length < open && !(sack && plots.length === open - 1 && !plots.some(([i]) => Number(i) === 4)
      && !(await q("SELECT 1 FROM f_plotev WHERE user = ? AND idx = 4 AND kind IN ('crater','coal','burning')", [uid])).length)) return null;
  const ss = await strains(plots.map((p) => String(p[1]))), colors = new Set(plots.map((p) => ss[String(p[1])]?.color));
  const allMoss = plots.every((p) => ss[String(p[1])]?.shape === "moss");     // мох любой расцветки — главнее расцветки
  const kind = allMoss ? "moss" : colors.size === 1 ? MONO_OF[String([...colors][0])] : "";
  if (!kind) return null;
  if (kind === "fire" && weatherOn(t) === "shower") return null;   // Огненная ночь в ливень не начинается (его решение 2026-11-19); жребий дня не тратится
  if ((await q("SELECT 1 FROM f_mono WHERE user = ? AND kind = ? AND started > ? LIMIT 1", [uid, kind, t - MONO_EVERY])).length) return null;
  {
    const day = Math.floor((t + TZ) / DAY), roll = "monoroll:" + kind + ":" + day;
    if (!(await q(`INSERT INTO f_evlog (user, kind, at)
      SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ?1 AND kind IN (?2, ?4)) RETURNING 1`,
      [uid, roll, t, kind === "moss" ? "mossroll:" + day : null])).length) return null;
    if (Math.random() >= (WTEST.moss >= 0 ? WTEST.moss : MONO_CHANCE)) return null;
  }
  const until = t + (kind === "solstice" ? SOLSTICE_FOR : kind === "constellation" ? CONST_FOR : kind === "moss" ? MOSS_FOR : kind === "fire" ? FIRE_FOR : DAY);
  if (!(await q("INSERT OR IGNORE INTO f_mono (user, kind, started, until) VALUES (?, ?, ?, ?) RETURNING 1", [uid, kind, t, until])).length) return null;
  await q("INSERT INTO f_evlog (user, kind, at) VALUES (?, ?, ?)", [uid, "mono_" + kind, t]);
  await logFeed("event", uid, null, kind);
  const out: any = { kind, until };
  if (kind === "constellation") {
    const idxs = plots.map(([i]) => Number(i)).sort(() => Math.random() - 0.5).slice(0, CONST_N);   // порядок случайный — линии идут зигзагом, а не обводят грядку
    await DB.batch(idxs.map((i, n) => DB.prepare("INSERT OR REPLACE INTO f_monomark (user, idx, kind, n, at, until) VALUES (?, ?, 'star', ?, ?, ?)").bind(uid, i, n, t, until)));
    out.plots = idxs;
  }
  if (kind === "myth") { const m = await mythSeed(uid); out.seed = { id: m.id, name: m.name }; }
  if (kind === "fire")                                         // ферма горит FIRE_FOR, потом на каждой грядке уголь; лейкой можно потушить раньше
    await DB.batch(plots.map((p) => DB.prepare("INSERT OR REPLACE INTO f_plotev (user, idx, kind, at, until) VALUES (?, ?, 'burning', ?, ?)").bind(uid, Number(p[0]), t, t + FIRE_FOR)));
  if (kind === "comet") {                                      // большой кратер на все грядки (until = 1 — метка «большой») и осколки по ферме
    const total = Math.max(60, COMET_RAIN_X * plots.reduce((a, p) => a + (ss[String(p[1])]?.dust || 0), 0));
    const spots = STAR_SPOTS.slice().sort(() => Math.random() - 0.5).slice(0, 10 + Math.floor(Math.random() * 3)), w = spots.map(() => 0.6 + Math.random()), sumW = w.reduce((a, b) => a + b, 0);
    let left = total;
    await DB.batch([
      ...plots.flatMap((p) => [DB.prepare("DELETE FROM f_plots WHERE user = ? AND idx = ?").bind(uid, Number(p[0])),
        DB.prepare("INSERT OR REPLACE INTO f_plotev (user, idx, kind, at, until) VALUES (?, ?, 'crater', ?, 1)").bind(uid, Number(p[0]), t),
        DB.prepare("INSERT OR REPLACE INTO f_cratercrop (user, idx, crop) VALUES (?, ?, ?)").bind(uid, Number(p[0]), String(p[1]))]),
      // Звёзды Созвездия привязаны к грядкам. Остальные отметки относятся к погибшим посадкам.
      DB.prepare("DELETE FROM f_monomark WHERE user = ? AND idx < ? AND kind != 'star'").bind(uid, open),
      ...spots.map(([x, y], j) => { const d = j === spots.length - 1 ? left : Math.max(1, Math.round(total * w[j] / sumW)); left -= d;
        return DB.prepare("INSERT INTO f_stars (user, x, y, dust, at) VALUES (?, ?, ?, ?, ?)").bind(uid, x + Math.round(Math.random() * 6 - 3), y + Math.round(Math.random() * 4 - 2), Math.max(1, d), t); })]);
    out.dust = total;
  }
  return out;
}
// мифическое растение: созрело — ждёт сутки, потом рассыпается; вместе с ним гаснут отметки соседей
// событие «Мифическое семя» кончается вместе с мифическим растением (его жалоба 2026-11-20: собрал давно, а событие идёт до конца суток):
// собрал, выкопал или пропало — until = сейчас (строку не удаляем: по started считается пауза до следующего большого события)
async function mythEnd(uid: number) { const t = now(); await q("UPDATE f_mono SET until = ? WHERE user = ? AND kind = 'myth' AND until > ?", [t, uid, t]); }
async function mythTick(uid: number) {
  const t = now(), boost = await boostOf(uid), plots = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [uid]);
  const ss = await strains(plots.map((p) => String(p[1])));
  if (!plots.some((p) => ss[String(p[1])]?.myth)) return;                  // мифического нет — дальше считать нечего
  const win = await oddWin(uid);
  for (const p of plots) {
    const s = ss[String(p[1])], i = Number(p[0]);
    if (!s || !s.myth || !stateOf(p, s, t, boost, fastAt(plots, ss, i, win)).ripe) continue;
    await q("INSERT OR IGNORE INTO f_monomark (user, idx, kind, at, until) VALUES (?, ?, 'mythripe', ?, ?)", [uid, i, t, t + MYTH_WAIT]);
    const [m] = await q("SELECT until FROM f_monomark WHERE user = ? AND idx = ? AND kind = 'mythripe'", [uid, i]);
    if (m && Number(m[0]) <= t) await DB.batch([
      DB.prepare("DELETE FROM f_plots WHERE user = ? AND idx = ?").bind(uid, i),
      DB.prepare("DELETE FROM f_monomark WHERE user = ? AND kind IN ('myth', 'mythripe')").bind(uid),
      DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'myth_lost', ?)").bind(uid, t),
      DB.prepare("UPDATE f_mono SET until = ? WHERE user = ? AND kind = 'myth' AND until > ?").bind(t, uid, t)]);
  }
}
// мука и выпечка, смолотые до сортов, — разложить по новым ключам (раз для каждого игрока; ничего не теряется, одинаковое складывается)
const NORM_MEM = new Map<number, number>(), NORM_EVERY = 1800;   // когда у игрока последний раз искали товары старого формата
async function normFlour(uid: number) {
  // Раньше пять запросов шли при каждой загрузке фермы и почти всегда ничего не находили (14% всех чтений). Старый формат новым
  // товарам не выдаётся; попасть к игроку он может разве что покупкой у того, кто давно не заходил, — подхватим через полчаса.
  const last = NORM_MEM.get(uid) || 0; if (now() - last < NORM_EVERY) return;
  if (NORM_MEM.size > 5000) NORM_MEM.clear(); NORM_MEM.set(uid, now());
  const old = "({c} LIKE '%@%' AND {c} NOT LIKE '%@g:%' AND {c} NOT LIKE '%@r:%' AND {c} NOT LIKE '%@h:%' OR {c} IN ('p:soup', 'soup'))";   // простой суп — из обычного мха
  const rows = [...(await q(`SELECT 'barn', strain, count FROM f_barn WHERE user = ? AND ${old.replaceAll("{c}", "strain")}`, [uid])),
                ...(await q(`SELECT 'stall', item, listed FROM f_stall WHERE user = ? AND ${old.replaceAll("{c}", "item")}`, [uid])),
                ...(await q(`SELECT 'job', recipe, 0 FROM f_jobs WHERE user = ? AND ${old.replaceAll("{c}", "recipe")}`, [uid])),
                ...(await q(`SELECT 'price', item, 0 FROM f_prices WHERE user = ? AND ${old.replaceAll("{c}", "item")}`, [uid])),
                ...(await q(`SELECT 'chest', strain, count FROM f_chest WHERE user = ? AND ${old.replaceAll("{c}", "strain")}`, [uid]))];
  if (!rows.length) return;
  const ss = await strains(rows.map((r) => sortOf(String(r[1]))));
  const conv = (id: string) => { const rec = recipeOf(id), r = RECIPES[rec], g = ss[sortOf(id)];
    if (rec === "soup" && !sortOf(id)) return (id.startsWith("p:") ? "p:" : "") + "soup@r:moss:2";
    if (r && g && RAW_MAIN[rec] === g.shape) return (id.startsWith("p:") ? "p:" : "") + rec + "@" + rawKey(g);
    if (!r || !g || !(rec === "flour" || r.needs["p:flour"])) return null;
    return (id.startsWith("p:") ? "p:" : "") + rec + "@" + flourGradeKey(g); };
  for (const [where, id, n] of rows) {
    const to = conv(String(id)); if (!to || to === id) continue;
    if (where === "barn") await DB.batch([DB.prepare("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count").bind(uid, to, Number(n)),
                                          DB.prepare("DELETE FROM f_barn WHERE user = ? AND strain = ?").bind(uid, id)]);
    if (where === "stall") await DB.batch([DB.prepare("INSERT INTO f_stall (user, item, listed) VALUES (?, ?, ?) ON CONFLICT(user, item) DO UPDATE SET listed = listed + excluded.listed").bind(uid, to, Number(n)),
                                           DB.prepare("DELETE FROM f_stall WHERE user = ? AND item = ?").bind(uid, id)]);
    if (where === "chest") await DB.batch([DB.prepare("INSERT INTO f_chest (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count").bind(uid, to, Number(n)),
                                           DB.prepare("DELETE FROM f_chest WHERE user = ? AND strain = ?").bind(uid, id)]);
    if (where === "job") await q("UPDATE f_jobs SET recipe = ? WHERE user = ? AND recipe = ?", [to, uid, id]);
    if (where === "price") await DB.batch([DB.prepare("UPDATE OR IGNORE f_prices SET item = ? WHERE user = ? AND item = ?").bind(to, uid, id),
                                           DB.prepare("DELETE FROM f_prices WHERE user = ? AND item = ?").bind(uid, id)]);
  }
}
// Всё, что загрузка фермы читает наверняка, — одним пакетом (см. prefetch в index.ts). Тексты запросов здесь должны слово в слово
// совпадать с теми, что ниже по ходу; разойдутся — ничего не сломается, просто этот запрос пойдёт в базу отдельно.
const FARM_INV = "SELECT strain, count, listed FROM f_inv WHERE user = ? AND count > 0";
const FARM_BARN = "SELECT strain, count FROM f_barn WHERE user = ? AND count > 0";
const FARM_CHEST = "SELECT strain, count FROM f_chest WHERE user = ? AND count > 0";
type FarmStoragePart = "inv" | "barn" | "chest";

async function inventoryRows(uid: number, preferred?: string[]) {
  const rows = preferred
    ? await q(`${FARM_INV} AND count > listed LIMIT 16`, [uid])
    : await q(FARM_INV, [uid]);
  if (preferred?.length) {
    const entries = await q(`${FARM_INV} AND strain IN (SELECT value FROM json_each(?))`, [uid, JSON.stringify(preferred)]);
    rows.push(...entries.filter(([id]) => !rows.some(([known]) => known === id)));
  }
  return rows.map(([strain, count, listed]) => ({ strain: String(strain), count: Number(count), listed: Number(listed) }));
}

async function barnRows(uid: number, light = false) {
  const rows = light
    ? await q(`${FARM_BARN} AND strain IN (SELECT value FROM json_each(?))`,
      [uid, JSON.stringify(["p:fert", ...Object.values(GEM_KINDS).map((gem) => gem.dust)])])
    : await q(FARM_BARN, [uid]);
  return rows.map(([strain, count]) => ({ strain: String(strain), count: Number(count) }));
}

async function chestRows(uid: number) {
  return (await q(FARM_CHEST, [uid])).map(([strain, count]) => ({ strain: String(strain), count: Number(count) }));
}

async function seedDropsFor(uid: number, t: number, inv: Awaited<ReturnType<typeof inventoryRows>>) {
  const recent = new Map<string, number>((await q(SEED_DROP_READ, [uid, t - SEED_DROP_SECONDS]))
    .map(([kind, at]) => [String(kind).slice(SEED_DROP_KEY.length), Number(at) + SEED_DROP_SECONDS]));
  return Object.fromEntries(inv.filter((it) => it.count > it.listed && recent.has(it.strain))
    .map((it) => [it.strain, recent.get(it.strain)]));
}

async function barnCatalog(barn: Awaited<ReturnType<typeof barnRows>>) {
  const ids = barn.map((entry) => entry.strain);
  const crops = await strains(ids.filter((id) => !id.startsWith("p:")));
  for (const entry of barn) {
    const id = entry.strain, crop = crops[id], sort = sortOf(id);
    if (crop) ids.push(...cropProductKeys(crop));
    if (recipeOf(id) === "flour" && sort) for (const rk in RECIPES)
      if (RECIPES[rk].needs["p:flour"]) ids.push("p:" + rk + "@" + sort);
  }
  return ids;
}

export async function farmStorage(u: any, requested: unknown) {
  if (!Array.isArray(requested) || !requested.length || requested.length > 3 || requested.some((part) => !["inv", "barn", "chest"].includes(part)))
    return { error: "Раздел не найден" };
  const parts = new Set<FarmStoragePart>(requested);
  const uid = u.id;
  await ensureFarm(u);
  if (parts.has("barn")) await normFlour(uid);
  const [inv, barn, chest] = await Promise.all([
    parts.has("inv") ? inventoryRows(uid) : [],
    parts.has("barn") ? barnRows(uid) : [],
    parts.has("chest") ? chestRows(uid) : [],
  ]);
  const catalog = await barnCatalog(barn);
  return {
    ...(parts.has("inv") ? { inv, seed_drops: await seedDropsFor(uid, now(), inv) } : {}),
    ...(parts.has("barn") ? { barn, wet: await wetOf(uid) } : {}),
    ...(parts.has("chest") ? { chest } : {}),
    strains: await strains([...inv.map((entry) => entry.strain), ...chest.map((entry) => entry.strain),
      ...catalog.filter((id) => !id.startsWith("p:")), ...catalog.map(sortOf).filter(Boolean)]),
    products: (await productsFor(catalog)).products,
  };
}

function farmReads(uid: number, t: number, light: boolean): [string, any[]][] {
  return [
    ["SELECT started, until FROM f_mono WHERE user = ? AND kind = 'solstice'", [uid]],
    ["SELECT at FROM f_evlog WHERE user = ? AND kind = 'odd:win' ORDER BY at DESC LIMIT 1", [uid]],
    [`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [uid]],
    ["SELECT started FROM f_mono WHERE user = ? AND kind = 'moss' AND until <= ?", [uid, t]],
    [PLOT_EVENTS_SQL, [uid]],
    ["SELECT dust, unlocked, pub, water FROM f_farms WHERE user = ?", [uid]],
    ...(!light ? [[FARM_INV, [uid]] as [string, any[]]] : []),
    [SEED_DROP_READ, [uid, t - SEED_DROP_SECONDS]],
    ["SELECT from_name, dust FROM f_gifts WHERE to_user = ? AND opened = 0 ORDER BY id LIMIT 20", [uid]],
    ["SELECT buyer_name, strain, price FROM f_sales WHERE seller = ? AND seen = 0 ORDER BY id LIMIT 20", [uid]],
    ...(!light ? [[FARM_BARN, [uid]] as [string, any[]]] : []),
    ["SELECT item, listed FROM f_stall WHERE user = ? AND listed > 0", [uid]],
    ...(!light ? [[FARM_CHEST, [uid]] as [string, any[]]] : []),
    ["SELECT kind FROM f_builds WHERE user = ?", [uid]],
    ["SELECT j.kind, j.recipe, j.n, j.started, j.ready, EXISTS(SELECT 1 FROM f_jobtake t WHERE t.user = j.user AND t.slot = j.kind) FROM f_jobs j WHERE j.user = ?", [uid]],
    ["SELECT kind, level FROM f_levels WHERE user = ?", [uid]],
    [SEEN_EVENTS_SQL, [uid]],
    ["SELECT id, x, y, dust FROM f_stars WHERE user = ?", [uid]],
    ["SELECT id, x, y, dust FROM f_clumps WHERE user = ?", [uid]],
    ["SELECT item FROM f_decor WHERE user = ? AND kind = 'roof'", [uid]],
    ["SELECT roof FROM f_style WHERE user = ?", [uid]],
    ["SELECT item, price FROM f_prices WHERE user = ?", [uid]],
    ["SELECT idx, kind, n, until FROM f_monomark WHERE user = ? ORDER BY n", [uid]],
    ["SELECT kind, started, until FROM f_mono WHERE user = ? AND until > ? ORDER BY started DESC", [uid, t]],
    ["SELECT MAX(id) FROM f_feed WHERE actor != ? AND at > ?", [uid, t - 3 * DAY]],
    ["SELECT slot, items, reward, until, ready FROM f_orders WHERE user = ?", [uid]],
    ["SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?", [uid, "ordskip:" + Math.floor((t + TZ) / DAY)]],
    ["SELECT at FROM f_builds WHERE user = ? AND kind = 'hive'", [uid]],
    ["SELECT idx, planted, item, until, got FROM f_honey WHERE user = ?", [uid]],
    ["SELECT item, count FROM f_hive WHERE user = ? AND count > 0", [uid]],
  ];
}
// нашествие слизней (его промо подземелья, 2026-11-20): разовое событие у каждого — зашёл на ферму, 30 секунд приходят слизни,
// тап — исчез; без наказаний. Флаг «promo:slimes» в f_evlog (с двоеточием — не считается погодным событием), снимается, когда прогнал всех
export async function slimesDone(u: any) {
  // После открытия подземелья оставляем старые флаги как отметку незавершённого события.
  if (!dgOpen()) await q("DELETE FROM f_evlog WHERE user = ? AND kind = 'promo:slimes'", [u.id]);
  return { ok: true };
}

const BREEDING_DURATION = 3 * DAY, BREEDING_GOAL = 12, BREEDING_STARTER = 100, BREEDING_REWARD = 100;
const BREEDING_PLAYER_SQL = `INSERT OR IGNORE INTO f_breeding_player (user, started, starter, goal, reward)
  VALUES (?, ?, ?, ?, ?)`;
const BREEDING_PROGRESS_SQL = "SELECT starter, hybrids, goal, reward, intro_seen FROM f_breeding_player WHERE user = ? AND started = ?";
function breedingPlayerArgs(uid: number, started: number) {
  return [uid, started, BREEDING_STARTER, BREEDING_GOAL, BREEDING_REWARD];
}
async function breedingState(uid: number, t: number, started: number, preloaded?: any[][]) {
  if (!started || t < started) return {};
  const until = started + BREEDING_DURATION;
  let [row] = preloaded ?? await q(BREEDING_PROGRESS_SQL, [uid, started]);
  if (!row && t < until) {
    [row] = await q(BREEDING_PLAYER_SQL + " RETURNING starter, hybrids, goal, reward, intro_seen", breedingPlayerArgs(uid, started));
    if (!row) [row] = await q(BREEDING_PROGRESS_SQL, [uid, started]);
  }
  if (!row) return {};
  const [starter, hybrids, goal, reward, introSeen] = row.map(Number);
  if (t >= until) return starter > 0 ? { breeding_starter: starter } : {};
  return { breeding: { started, until, starter, grant: BREEDING_STARTER, hybrids, goal, reward, intro_seen: introSeen === 1 } };
}
export async function breedingCodes(uid: number, started: number) {
  const t = now();
  if (!started || started !== breedingStart || t < started || t >= started + BREEDING_DURATION) return { codes: [] };
  const rows = await q(`SELECT strain FROM f_breeding_hybrid
    WHERE user = ? AND started = ? ORDER BY strain LIMIT ?`, [uid, started, BREEDING_GOAL]);
  return { codes: rows.map(([strain]) => String(strain)) };
}
export async function breedingIntroSeen(uid: number, started: number) {
  const t = now();
  if (!started || started !== breedingStart || t < started || t >= started + BREEDING_DURATION) return { show: false };
  const rows = await q("UPDATE f_breeding_player SET intro_seen = 1 WHERE user = ? AND started = ? AND intro_seen = 0 RETURNING 1", [uid, started]);
  return { show: rows.length > 0 };
}

const TEA_PRANK_PLAYER = 8808980009;

async function teaPrank(uid: number) {
  const [row] = await q("SELECT deadline, barn_slots, inv_slots, awarded FROM f_tea_prank WHERE user = ?", [uid]);
  if (!row) return { deadline: 0, barn: 0, inv: 0, awarded: null, remaining: 0 };
  const [deadline, barn, inv, awarded] = row;
  return { deadline: Number(deadline), barn: Number(barn), inv: Number(inv), awarded: awarded == null ? null : Number(awarded),
    remaining: Math.max(0, Number(deadline) - Date.now()) };
}

const SLIME_EVENT_AT = Date.UTC(2026, 10, 20, 17, 1, 59) / 1000;
const MEDAL_EVENTS = ["winter_sack", "winter_sack_green", "solstice", "constellation", "moss", "fire", "comet"];

export async function achievementsOf(uid: number) {
  const [tea, events, farms] = await Promise.all([
    Number(uid) === TEA_PRANK_PLAYER ? teaPrank(uid) : null,
    q(`SELECT kind, started FROM f_mono WHERE user = ?1 AND started <= ?2
      UNION ALL
      SELECT CASE WHEN harvest=1 THEN 'winter_sack_green' ELSE 'winter_sack' END, started + ${SACK_TIME} FROM f_sacks WHERE user = ?1 AND started + ${SACK_TIME} <= ?2
      UNION ALL
      SELECT 'breeding', started FROM f_breeding_player WHERE user = ?1 AND started <= ?2 AND hybrids >= goal
      ORDER BY started DESC, kind`, [uid, now()]),
    q(`SELECT created, EXISTS (SELECT 1 FROM f_evlog WHERE user = ?1 AND kind = 'promo:slimes')
       FROM f_farms WHERE user = ?1`, [uid]),
  ]);
  const datesByEvent = new Map<string, number[]>();
  for (const [kind, started] of events) {
    const id = String(kind);
    if (id !== "breeding" && !MEDAL_EVENTS.includes(id)) continue;
    const dates = datesByEvent.get(id);
    if (dates) dates.push(Number(started));
    else datesByEvent.set(id, [Number(started)]);
  }
  const medals = Array.from(datesByEvent, ([id, event_dates]) => ({
    id, event_at: event_dates[event_dates.length - 1], event_dates,
  })).sort((a, b) => b.event_at - a.event_at);
  if (tea && tea.awarded != null) {
    const eventAt = Math.floor(tea.deadline / 1000) - 60;
    medals.unshift({ id: "tea", event_at: eventAt, event_dates: [eventAt] });
  }
  if (farms.length) {
    const [created, slimePending] = farms[0];
    // При завершении старого промо флаг удалялся.
    if (Number(created) <= SLIME_EVENT_AT && !Number(slimePending))
      medals.push({ id: "slimes", event_at: SLIME_EVENT_AT, event_dates: [SLIME_EVENT_AT] });
  }
  return medals;
}

export async function startTeaPrank(uid: number) {
  if (Number(uid) !== TEA_PRANK_PLAYER) return { error: "Записка не найдена" };
  const existing = await teaPrank(uid);
  if (existing.deadline) return existing;
  const [[barn]] = await q("SELECT COUNT(*) FROM f_barn WHERE user = ? AND count > 0", [uid]);
  const inventory = await q("SELECT strain, count - listed FROM f_inv WHERE user = ? AND count > listed", [uid]);
  const varieties = await strains(inventory.map(([id]) => String(id)));
  const groups = new Set<string>();
  let inv = Number((await q("SELECT count FROM f_shell WHERE user = ?", [uid]))[0]?.[0] || 0);
  for (const [id, count] of inventory) {
    if (id === "anomaly") inv += Number(count);
    else if (varieties[id]) groups.add(varieties[id].name);
  }
  inv += groups.size;
  await q("INSERT OR IGNORE INTO f_tea_prank (user, deadline, barn_slots, inv_slots) VALUES (?, ?, ?, ?)", [uid, Date.now() + 60000, Number(barn), inv]);
  return teaPrank(uid);
}

export async function finishTeaPrank(uid: number, slots: unknown) {
  if (Number(uid) !== TEA_PRANK_PLAYER) return { error: "Записка не найдена" };
  const state = await teaPrank(uid);
  if (!state.deadline) return { error: "Чайная минута ещё не началась" };
  if (state.awarded != null || state.remaining > 0) return state;
  const limit = state.barn + state.inv;
  if (!Array.isArray(slots) || slots.length > limit || slots.some(slot =>
    typeof slot !== "string" || !/^[bi](0|[1-9]\d*)$/.test(slot) || Number(slot.slice(1)) >= (slot[0] === "b" ? state.barn : state.inv)))
    return { error: "Некорректные отметки чая" };
  const count = new Set(slots).size;
  // Начисление и закрытие события идут одной транзакцией, в том числе при повторной отправке.
  await DB.batch([
    DB.prepare(`INSERT INTO f_barn (user, strain, count)
      SELECT user, 'p:tea', ? FROM f_tea_prank WHERE user = ? AND awarded IS NULL AND deadline <= ? AND ? > 0
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(count, uid, Date.now(), count),
    DB.prepare("UPDATE f_tea_prank SET awarded = ? WHERE user = ? AND awarded IS NULL AND deadline <= ?").bind(count, uid, Date.now()),
  ]);
  return teaPrank(uid);
}

const SACK_TIME = 7 * DAY;
const SACK_ACTIVE = "EXISTS(SELECT 1 FROM f_sacks WHERE user = ? AND started <= ? AND started > ? AND claimed IS NULL)";
function sackArgs(uid: number, t: number) { return [uid, t, t - SACK_TIME]; }
const SACK_SQL = "SELECT s.started, s.harvest, EXISTS(SELECT 1 FROM f_santa_letters l WHERE l.user=s.user AND l.started=s.started) AS sent FROM f_sacks s WHERE s.user = ? AND s.claimed IS NULL AND s.started <= ?";
function sackView(rows: any[][]) {
  if (!rows.length) return null;
  const [start, harvest, sent] = rows[0];
  return { letterSent: !!Number(sent), waiting: false, started: Number(start), until: Number(start) + SACK_TIME, harvest: !!Number(harvest) };
}

export async function sendSantaLetter(u: any, value: unknown) {
  const wish = typeof value === "string" ? value.trim() : "";
  if (!wish || wish.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(wish))
    return { error: "Напиши пожелание до 500 символов." };
  const t = now();
  const [saved] = await q(`INSERT INTO f_santa_letters(user,started,sent,nickname,username,wish)
    SELECT s.user,s.started,?,COALESCE(NULLIF(l.title,''),NULLIF(p.name,''),?),?,?
    FROM f_sacks s LEFT JOIN g_links l ON l.user=s.user AND l.state='linked'
    LEFT JOIN g_profiles p ON p.user=s.user
    WHERE s.user=? AND s.started<=? AND s.started>? AND s.claimed IS NULL
    ON CONFLICT(user,started) DO NOTHING RETURNING seq`,
    [t, nameOf(u), u.username || "", wish, u.id, t, t-SACK_TIME]);
  if (saved) return { sent: true };
  const [active] = await q(SACK_SQL, [u.id,t]);
  if (active && Number(active[0])+SACK_TIME > t && Number(active[2])) return { sent: true, already: true };
  return { error: "Письма можно отправлять только в течение недели подарков." };
}

export async function santaLetters(after: number) {
  const [[start] = []] = await q("SELECT started FROM f_sack_event WHERE id=1");
  const rows = await q("SELECT seq,user,started,sent,nickname,username,wish FROM f_santa_letters WHERE seq>? ORDER BY seq LIMIT 100", [after]);
  return { rows, done: !!start && now() >= Number(start)+SACK_TIME+300 && rows.length < 100 };
}

export async function claimSack(u: any) {
  const t = now();
  const [paid] = await q(`UPDATE f_sacks SET claimed = ? WHERE user = ? AND claimed IS NULL
    AND started <= ? RETURNING harvest`, [t, u.id, t - SACK_TIME]);
  if (!paid) return { error: "Мешок ещё не рассыпался или награда уже получена" };
  return { fertilizer: 50, dust: Number(paid[0]) ? 0 : 120000, farm: await farmState(u) };
}

export async function farmState(u: any, preferred?: string[]) {
  if (Number(u.id) === TEA_PRANK_PLAYER) preferred = undefined; // розыгрыш использует слоты полного инвентаря
  // первым в пакете — «завести ферму, если её нет» (то же, что ensureFarm); новичку следом — стартовый мешок
  const pub0 = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, "0")).join(""), t0 = now();
  const started = breedingStart, eventRead = started > 0 && t0 >= started;
  const reads = farmReads(u.id, t0, !!preferred);
  reads.push([SACK_SQL, [u.id, t0]]);
  if (eventRead) reads.push([BREEDING_PROGRESS_SQL, [u.id, started]]);
  let pre: any[][][] | null = null;
  try { pre = await prefetch([["INSERT OR IGNORE INTO f_farms (user, pub, created, unlocked) VALUES (?, ?, ?, 3) RETURNING 1", [u.id, pub0, t0]], ...reads]); }
  catch (e) { console.error("prefetch", e); preClear(); await ensureFarm(u); }      // пакет не прошёл — грузим по-старому, по одному запросу
  if (pre && pre[0].length) await DB.batch(STARTER.map(([k, n]) => DB.prepare("INSERT OR IGNORE INTO f_inv (user, strain, count, listed) VALUES (?, ?, ?, 0)").bind(u.id, k, n)));
  try { return await farmState1(u, t0, started, eventRead ? pre?.at(-1) : undefined, preferred); } finally { preClear(); }
}
async function farmState1(u: any, t: number, started: number, eventRows?: any[][], preferred?: string[]) {
  if (!preferred) await normFlour(u.id);
  await mythTick(u.id); await mossEnd(u.id);
  const EVS = await plotEvents(u.id), HON = await honeyTick(u.id, EVS) || {};
  const hive = await hiveContents(u.id);
  const [[dust, unlocked, pub, water]] = await q("SELECT dust, unlocked, pub, water FROM f_farms WHERE user = ?", [u.id]);
  const plots = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [u.id]);
  const by = new Map(plots.map((p) => [Number(p[0]), p]));
  const inv = await inventoryRows(u.id, preferred);
  const seedDrops = await seedDropsFor(u.id, t, inv);
  const gifts = await q("SELECT from_name, dust FROM f_gifts WHERE to_user = ? AND opened = 0 ORDER BY id LIMIT 20", [u.id]);
  const sales = await q("SELECT buyer_name, strain, price FROM f_sales WHERE seller = ? AND seen = 0 ORDER BY id LIMIT 20", [u.id]);
  const barn = await barnRows(u.id, !!preferred);
  const stall = (await q("SELECT item, listed FROM f_stall WHERE user = ? AND listed > 0", [u.id])).map(([item, listed]) => ({ item: String(item), listed: Number(listed) }));
  const chest = preferred ? [] : await chestRows(u.id);
  const bs = [...await barnCatalog(barn), ...stall.map((x) => x.item), ...hive.map((x) => x.item), ...Object.values(HON).map((h) => h.item)];
  const FER: Record<number, { n: number; c: number }> = {};    // удобрение на текущих посадках
  for (const [i, n, pl, c] of await q("SELECT idx, n, planted, credit FROM f_fert WHERE user = ?", [u.id])) if (by.get(Number(i)) && Number(by.get(Number(i))[2]) === Number(pl)) FER[Number(i)] = { n: Number(n), c: Number(c) };
  const kit = await kitchenOf(u.id);                           // один раз на запрос: раньше постройки, работы и уровни читались дважды, а работы — трижды
  const chicken_pen = kit.builds.includes("chicken_pen") ? { ...await chickenPenState(u.id, t), has_barn: kit.builds.includes("barn") } : null;
  const sack = sackView(await q(SACK_SQL, [u.id, t]));
  if (sack) sack.waiting = by.has(4) || ["coal", "crater", "burning"].includes(EVS[4]?.kind);
  const breeding = await breedingState(u.id, now(), started, eventRows);
  return {
    ...breeding, sack, harvest_pack: true,
    ...(preferred ? { storage_partial: ["inv", "barn", "chest"] } : {}),
    chicken_pen,
    ...(Number(u.id) === TEA_PRANK_PLAYER ? { tea_prank: await teaPrank(u.id) } : {}),
    dust: Number(dust), unlocked: Number(unlocked), max: PLOTS_MAX, pub, water: Number(water), can_max: CAN_MAX, dry_limit: DRY_LIMIT,
    plots: Array.from({ length: PLOTS_MAX }, (_, i) => plotView(by.get(i), i, Number(unlocked), EVS[i], HON[i], FER[i])), events_seen: await seenEvents(u.id),
    stars: (await q("SELECT id, x, y, dust FROM f_stars WHERE user = ?", [u.id])).map(([id, x, y, d]) => ({ id: Number(id), x: Number(x), y: Number(y), dust: Number(d) })),
    clumps: (await q("SELECT id, x, y, dust FROM f_clumps WHERE user = ?", [u.id])).map(([id, x, y, d]) => ({ id: Number(id), x: Number(x), y: Number(y), dust: Number(d) })),
    strains: await strains([...plots.map((p) => p[1]), ...inv.map((i) => i.strain), ...sales.map((x) => x[1]), ...bs.filter((x) => !x.startsWith("p:")), ...bs.map(sortOf).filter(Boolean), ...chest.map((x) => x.strain), ...(chicken_pen?.feed.map((x) => x.strain) || [])]),
    ...kit, ...(await decorView(u.id)), recipes: RECIPES, satmap: satMap(), products: (await productsFor([...bs, ...kit.jobs.map((j: any) => "p:" + j.recipe)])).products, build_list: BUILDS,
    bonuses: BONUSES, rain_until: await rainUntil(), now: now(), weather: weatherView(now()), wanderer: await metWanderer(u.id, await wandererView(u.id)), notice: await noticeFor(u.id), showers: showersIn(now() - 3 * DAY, now() + DAY),
    slimes: !dgOpen() && (await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = 'promo:slimes'", [u.id])).length > 0,   // только до открытия подземелья (его решение: после 00:00 не запускать)   // нашествие слизней (промо подземелья, 2026-11-20)
    inv, seed_drops: seedDrops, barn, stall, chest, hive, shells: Number((await q("SELECT count FROM f_shell WHERE user = ?", [u.id]))[0]?.[0] || 0), shell_dust: SHELL_DUST, wet: preferred ? [] : await wetOf(u.id), seed_dust: SEED_DUST, stall_markup: STALL_MARKUP, prices: await ownPrices(u.id), price_range: [PRICE_LO, PRICE_HI], gifts: gifts.map((g) => ({ from: g[0], dust: Number(g[1]) })),
    sales: sales.map(([buyer, strain, price]) => ({ buyer, strain, price: Number(price) })), ...(await monoView(u.id)), feed_top: await feedTop(u.id),
    orders: await ordersOf(u.id, kit.builds),
  };
}

// лопата (2026-11-15): выкопать посаженное — семя обратно в инвентарь, очко за посадку списывается (иначе сажай-копай ради очков)
export async function dig(u: any, idx: number) {
  if (!(idx >= 0 && idx < PLOTS_MAX)) return { error: "Нет такой грядки" };
  await ensureFarm(u);
  if (idx === 4 && (await q(`SELECT 1 WHERE ${SACK_ACTIVE} AND NOT EXISTS(SELECT 1 FROM f_plots WHERE user = ? AND idx = 4)`, [...sackArgs(u.id,now()), u.id])).length)
    return { error: "Мешок нельзя выкопать" };
  const EVD = await plotEvents(u.id);
  if (EVD[idx]?.kind === "crater") return { error: "Сначала убери кратер" };
  if (EVD[idx] && (EVD[idx].kind === "burning" || EVD[idx].kind === "coal")) return { error: EVD[idx].kind === "burning" ? "Грядка горит — потуши её лейкой" : "Сначала забери уголь" };
  const del = await q("DELETE FROM f_plots WHERE user = ? AND idx = ? RETURNING crop, planted, water_until", [u.id, idx]);
  await q("DELETE FROM f_honey WHERE user = ? AND idx = ?", [u.id, idx]);
  await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind NOT IN ('frost', 'crater')", [u.id, idx]);
  // дикий мох (вырос сам, пока мох захватил ферму — семя не тратилось): выкопал — семени нет (дюп, сообщил Askat 2026-11-16)
  const wild = (await q("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind = 'wild' RETURNING 1", [u.id, idx])).length > 0;
  await q("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind IN ('g2', 'gseed', 'gcross')", [u.id, idx]);          // самоцветная пыль пропадает вместе с растением
  if (del.length && (await strains([String(del[0][0])]))[String(del[0][0])]?.myth)            // выкопал мифическое — соседство гаснет, второй раз не зажжётся
    { await q("DELETE FROM f_monomark WHERE user = ? AND kind IN ('myth', 'mythripe')", [u.id]); await mythEnd(u.id); }
  if (!del.length) return { error: "Тут ничего не растёт" };
  const crop = String(del[0][0]), t = now();
  // выкопал — очки за посадку и за полив этой посадки забираем: иначе «посадил → полил → выкопал» накручивал очки
  const back = POINTS_PLANT + (Number(del[0][2]) > Number(del[0][1]) ? POINTS_WATER : 0);
  await DB.batch([
    ...(wild ? [] : [DB.prepare("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1").bind(u.id, crop)]),
    DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) VALUES (?, ?, ?, ?, ?)").bind(u.id, nameOf(u), -back, "Лунная ферма", t),
  ]);
  return { crop, wild, points: -back, farm: await farmState(u) };
}
type PlotAction = "plant" | "water" | "harvest";
function plotAudit(uid: number, at: number, action: PlotAction, idx: number, strain: string | null,
                   quantity: number | null, outcome = "ok", detail: string | null = null, afterChange = false) {
  return DB.prepare(`INSERT INTO f_farm_action_log (user, at_ms, action, bed, strain, quantity, outcome, detail)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? ${afterChange ? "WHERE changes() = 1" : ""}`)
    .bind(uid, at, action, Number.isSafeInteger(idx) && idx >= 0 && idx < 9 ? idx : null, strain, quantity, outcome, detail);
}
export async function auditPlotRejection(uid: number, at: number, action: PlotAction, idx: number, reason: string) {
  await plotAudit(uid, at, action, idx, null, null, "rejected", reason).raw();
}
export async function plant(u: any, idx: number, crop: string, receivedAt = Date.now(), compact = false) {
  if (!(Number.isInteger(idx) && idx >= 0 && idx < PLOTS_MAX) || !crop) return { error: "Нет такой грядки или семян" };
  await ensureFarm(u);
  if (idx === 4 && (await q(`SELECT 1 WHERE ${SACK_ACTIVE}`, sackArgs(u.id,now()))).length)
    return { error: "Центральная грядка отведена под мешок" };
  const [[unlocked]] = await q("SELECT unlocked FROM f_farms WHERE user = ?", [u.id]);
  if (idx >= Number(unlocked)) return { error: "Грядка ещё закрыта" };
  if ((await q("SELECT 1 FROM f_plots WHERE user = ? AND idx = ?", [u.id, idx])).length) return { error: "Грядка занята" };
  const previousEvents = compact ? await q(PLOT_EVENTS_SQL, [u.id]) : undefined;
  await plotEvents(u.id, previousEvents);
  if ((await q("SELECT 1 FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'frost'", [u.id, idx])).length) return { error: "Грядка замёрзла" };
  if ((await q("SELECT 1 FROM f_plotev WHERE user = ? AND idx = ? AND kind = 'crater'", [u.id, idx])).length) return { error: "Сначала убери кратер" };
  const t = now();
  // мох захватил ферму: что ни посади — пробивается лунный мох, а семя остаётся в мешке
  const mossy = crop !== "moss" && await mossNow(u.id);
  // сажаем всегда из мешка; выставленные в лавку не трогаем
  const ok = mossy ? await q("SELECT 1 FROM f_inv WHERE user = ? AND strain = ? AND count - listed > 0", [u.id, crop])
                   : await q("UPDATE f_inv SET count = count - 1 WHERE user = ? AND strain = ? AND count - listed > 0 RETURNING count, listed", [u.id, crop]);
  if (!ok.length) return { error: "Таких семян у тебя нет" };
  if (mossy) crop = "moss";
  // посадили сухим — сразу после посадки нужно полить
  await DB.batch([
    DB.prepare(`INSERT INTO f_plots (user, ${PLOT_COLS}) VALUES (?, ?, ?, ?, 0, ?, ?)`).bind(u.id, idx, crop, t, t, t),
    mossy ? DB.prepare("INSERT OR REPLACE INTO f_monomark (user, idx, kind, at) VALUES (?, ?, 'wild', ?)").bind(u.id, idx, t)
          : DB.prepare("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind = 'wild'").bind(u.id, idx),
    DB.prepare("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind IN ('g2', 'gseed', 'gcross', 'oddfresh')").bind(u.id, idx),   // старая самоцветная пыль на новую посадку не переходит
    plotAudit(u.id, receivedAt, "plant", idx, crop, 1),
    DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) VALUES (?, ?, ?, ?, ?)").bind(u.id, nameOf(u), POINTS_PLANT, "Лунная ферма", t),
  ]);
  if (crop === "anomaly" && (await q("DELETE FROM f_evlog WHERE rowid = (SELECT rowid FROM f_evlog WHERE user = ? AND kind = 'odd:fresh' LIMIT 1) RETURNING 1", [u.id])).length)
    await q("INSERT OR REPLACE INTO f_monomark (user, idx, kind, at) VALUES (?, ?, 'oddfresh', ?)", [u.id, idx, t]);   // посажено свежее семя
  const s = (await strains([crop]))[crop];
  if (s && s.odd) {                                                   // сутки ускорения соседей: от первой посадки; лопата и пересадка их не обнуляют
    const w = await oddWin(u.id), [[n]] = await q("SELECT COUNT(*) FROM f_plots WHERE user = ? AND crop = ?", [u.id, crop]);
    if (!w) await q("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'odd:win', ?)", [u.id, t]);
    else if (t - w > 3 * DAY && Number(n) <= 1) await q("UPDATE f_evlog SET at = ? WHERE user = ? AND kind = 'odd:win'", [t, u.id]);   // семя долго лежало (продали, подарили) — отсчёт заново
  }
  let thawed: number[] = [];
  if (s && s.color === "ember") {                                    // огонь растапливает иней на соседних грядках
    const ice = near4(idx);
    const del = await q(`DELETE FROM f_plotev WHERE user = ? AND kind = 'frost' AND idx IN (${ice.map(() => "?").join(",")}) RETURNING idx`, [u.id, ...ice]);
    thawed = del.map((r) => Number(r[0]));
    if (Math.random() < EV_BURN) {                                   // вспыхнет где-то посреди роста
      // не больше BURN_PER_DAY вспышек за сутки на ферму (его решение 2026-11-18: навар на быстрых огненных сортах — да, но небольшой);
      // считаем случившиеся за сутки и уже назначенные. Огненная ночь сюда не входит.
      const [[had]] = await q("SELECT (SELECT COUNT(*) FROM f_evlog WHERE user = ?1 AND kind = 'burn' AND at > ?2) + (SELECT COUNT(*) FROM f_plotev WHERE user = ?1 AND kind = 'burn_due')", [u.id, t - DAY]);
      if (Number(had) < BURN_PER_DAY)
        await q("INSERT OR REPLACE INTO f_plotev (user, idx, kind, at) VALUES (?, ?, 'burn_due', ?)", [u.id, idx, t + Math.round(s.minutes * 60 * (0.3 + Math.random() * 0.6))]);
    }
  }
  if (s && s.color === "crystal" && Math.random() < EV_COMET) {      // комета — не чаще раза в сутки на ферму
    const recent = await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = 'comet' AND at > ?", [u.id, t - 86400]);
    const pending = await q("SELECT 1 FROM f_plotev WHERE user = ? AND kind IN ('comet_due', 'crater')", [u.id]);
    if (!recent.length && !pending.length)
      await q("INSERT OR REPLACE INTO f_plotev (user, idx, kind, at) VALUES (?, ?, 'comet_due', ?)", [u.id, idx, t + Math.round(s.minutes * 60 * (0.2 + Math.random() * 0.5))]);
  }
  if (s && s.myth && !(await q("SELECT 1 FROM f_evlog WHERE kind = ?", ["mythp:" + s.id])).length) {   // соседство — один раз на семя
    const [[open]] = await q("SELECT unlocked FROM f_farms WHERE user = ?", [u.id]), nb = near4(idx).filter((i) => i < Number(open));
    await DB.batch([DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, ?, ?)").bind(u.id, "mythp:" + s.id, t),
      ...nb.map((i) => DB.prepare("INSERT OR REPLACE INTO f_monomark (user, idx, kind, at) VALUES (?, ?, 'myth', ?)").bind(u.id, i, t))]);
  }
  const mono = await checkMono(u.id);
  const result = { points: POINTS_PLANT, thawed, mono, mossy };
  if (compact && previousEvents?.length === 0 && s && !s.odd && !s.myth && !mono && !mossy && !thawed.length) {
    const [count, listed] = ok[0];
    return { ...result, farm_patch: {
      kind: "plant", plot: plotView([idx, crop, t, 0, t, t], idx, Number(unlocked)),
      seed: { strain: crop, count: Number(count), listed: Number(listed) },
      honey: await compactHoney(u.id, await honeyTick(u.id, {})), now: now(),
    } };
  }
  return { ...result, farm: await farmState(u) };
}

// ---------- ночная аномалия в общей лавке (его решение 2026-11-18) ----------
// Ночь по Минску, 00–04. Ночь-кандидат — по хешу даты (примерно одна из шести), но не раньше чем через 7 ночей после прошлой:
// выходит не чаще раза в неделю, обычно раз в 9–16 дней, когда именно — не угадать. В такую ночь семя лежит среди семян
// игроков всю ночь, с 00 до 04 (его правка 2026-11-18, было 40–60 минут); продавец — Атот тем же шифром. Забирает первый, кто успел (f_evlog, user 0).
export const ANOM_PUB = "~";
const ANOM_EPOCH = Date.UTC(2026, 10, 18) / 1000, ANOM_GAP = 7, ANOM_P = 6;
const fnv = (str: string) => { let h = 2166136261; for (const ch of str) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619); } return h >>> 0; };
// Запуск (его решение 2026-11-18): пока семя никто не купил, оно лежит каждую ночь. Первая покупка игроком запускает цикл выше —
// следующая ночь не раньше чем через ANOM_GAP ночей после неё. Его собственная покупка в ночь 0 («anomclaim:0») запуском не считается.
const ANOM_DAYS = new Map<number, boolean>();
async function anomStart(): Promise<number | null> {             // ночь первой покупки; не запоминаем: несостоявшаяся покупка свою отметку снимает
  const rows = await q("SELECT kind FROM f_evlog WHERE user = 0 AND kind LIKE 'anomclaim:%' AND kind != 'anomclaim:0'");
  const ds = rows.map((r) => Number(String(r[0]).split(":")[1])).filter((x) => x >= 0);
  return ds.length ? Math.min(...ds) : null;
}
function anomDay(d: number, start: number | null): boolean {    // d — номер ночи по Минску от эпохи
  if (d < 0) return false;
  if (start == null || d <= start) return true;                 // цикл ещё не запущен — каждую ночь
  const m = ANOM_DAYS.get(d); if (m !== undefined) return m;
  let last = start;                                             // считаем вперёд от ночи запуска — от даты вызова не зависит
  for (let i = start + 1; i <= d; i++) {
    let v = ANOM_DAYS.get(i);
    if (v === undefined) { v = i - last >= ANOM_GAP && fnv("anom:" + i) % ANOM_P === 0; ANOM_DAYS.set(i, v); }
    if (v) last = i;
  }
  return ANOM_DAYS.get(d)!;
}
const ANOM_SELLER = "Ϟ͓ѫ̷ѱѫ̷";                              // «Атот» тем же постоянным шифром, что пророчество над алтарём
export let ANOM_FORCE = 0;                                      // стенд: 1 — продаётся прямо сейчас
export function anomalyMarket(t = now(), start: number | null = null) {
  const loc = t + TZ, d = Math.floor((loc - ANOM_EPOCH) / DAY), sec = loc - ANOM_EPOCH - d * DAY;
  if (!ANOM_FORCE && (sec >= 4 * 3600 || !anomDay(d, start))) return null;
  const h = fnv("anomw:" + d), from = ANOM_EPOCH - TZ + d * DAY, until = from + 4 * 3600;
  if (!ANOM_FORCE && (t < from || t >= until)) return null;
  return { key: "anomclaim:" + d, price: 25 + (h >>> 16) % 26, seller: ANOM_SELLER, until };
}
// иногда за ночь лежит больше одного семени (номер ночи → сколько). Ночь 0 (18.11.2026): он купил первое и попросил выложить ещё одно
const ANOM_LOTS: Record<number, number> = { 0: 2 };
async function anomalyLive(t = now()) {
  if (!ANOM_FORCE && (t + TZ - ANOM_EPOCH) % DAY >= 4 * 3600) return null;   // не ночь — в базу не ходим
  const o = anomalyMarket(t, await anomStart());
  if (!o) return null;
  const d = Number(o.key.split(":")[1]), lots = ANOM_LOTS[d] || 1;
  for (let i = 1; i <= lots; i++) {                                // первое некупленное
    const key = i === 1 ? o.key : o.key + ":" + i;
    if (!(await q("SELECT 1 FROM f_evlog WHERE user = 0 AND kind = ?", [key])).length) return { ...o, key };
  }
  return null;
}
async function buyAnomaly(u: any, expectedPrice?: number) {
  const o = await anomalyLive();
  if (!o) return { error: "Его здесь больше нет", market_changed: true };
  if (expectedPrice != null && o.price !== expectedPrice) return { error: "Цена изменилась. Проверь новую цену.", market_changed: true };
  await ensureFarm(u);
  const full = (await oddHeld(u.id)) >= ODD_PER_USER;
  if (full && !(await oddEvictable(u.id))) return { error: ODD_FULL };
  if (!(await q("INSERT INTO f_evlog (user, kind, at) SELECT 0, ?, ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = 0 AND kind = ?) RETURNING 1",
                [o.key, now(), o.key])).length) return { error: "Уже раскупили", market_changed: true };
  if (!(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("buy_seed_from_station", { item: "anomaly", quantity: 1 }), o.price, u.id, o.price])).length) {
    await q("DELETE FROM f_evlog WHERE user = 0 AND kind = ?", [o.key]); return { error: "Не хватает звёздной пыли" }; }
  const evicted = full && (await oddEvict(u.id));
  await q(`INSERT INTO f_inv (user, strain, count, listed) VALUES (?, 'anomaly', 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1`, [u.id]);
  await oddFresh(u.id);
  return { ok: true, price: o.price, remaining: 0, odd_evicted: evicted, farm: await farmState(u) };
}

// «Семенная лавка станции»: базовые семена в мешок за пыль
export async function buySeeds(u: any, crop: string, n: number, compact = false) {
  const c = CROPS[crop], k = Math.max(1, Math.min(20, Math.round(n) || 1));
  if (!c || c.hidden) return { error: "Таких семян в лавке станции нет" };
  await ensureFarm(u);
  const cost = (c.cost || 0) * k;
  const [paid, seeds] = await DB.batch([
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING dust")
      .bind(dustContext("buy_seed_from_station", { item: crop, quantity: k }), cost, u.id, cost),
    DB.prepare(`INSERT INTO f_inv (user, strain, count, listed)
      SELECT ?, ?, ?, 0 WHERE changes() = 1
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count RETURNING strain, count, listed`)
      .bind(u.id, crop, k),
  ]);
  if (!paid.results?.length) return { error: "Не хватает звёздной пыли" };
  if (compact) return { bought: k, farm_patch: { kind: "balance", dust: Number(paid.results[0].dust),
    seed: seeds.results[0], now: now() } };
  return { bought: k, farm: await farmState(u) };
}

export async function fill(u: any, compact = false) {
  await ensureFarm(u);
  await q("UPDATE f_farms SET water = ? WHERE user = ?", [CAN_MAX, u.id]);
  if (compact) return { farm_patch: { kind: "balance", water: CAN_MAX, now: now() } };
  return { farm: await farmState(u) };
}

export async function water(u: any, idx: number, receivedAt = Date.now(), compact = false) {
  const previousEvents = compact ? await q(PLOT_EVENTS_SQL, [u.id]) : undefined;
  const EVW = await plotEvents(u.id, previousEvents);
  if (EVW[idx] && EVW[idx].kind === "burning") {                 // потушить горящую грядку: полив из лейки, уголь — сразу
    if (!(await q("UPDATE f_farms SET water = water - 1 WHERE user = ? AND water > 0 RETURNING 1", [u.id])).length) return { error: "Лейка пуста — набери воды в колодце" };
    const [doused] = await DB.batch([
      DB.prepare("UPDATE f_plotev SET kind = 'coal', until = 0 WHERE user = ? AND idx = ? AND kind = 'burning' RETURNING 1").bind(u.id, idx),
      plotAudit(u.id, receivedAt, "water", idx, null, 1, "doused", null, true),
    ]);
    if (!doused.results?.length) {
      await q("UPDATE f_farms SET water = water + 1 WHERE user = ?", [u.id]); return { error: "Уже потушено" };
    }
    return { doused: true, farm: await farmState(u) };
  }
  const [p] = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ? AND idx = ?`, [u.id, idx]);
  if (!p) return { error: "Грядка пустая" };
  const all0 = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [u.id]), ss0 = await strains(all0.map((x) => x[1]));
  const s = ss0[p[1]], t = now(), boost = await boostOf(u.id), st = stateOf(p, s, t, boost, fastAt(all0, ss0, idx, await oddWin(u.id)));
  if (st.dead) return { error: "Растение засохло — его можно только убрать" };
  if (st.ripe) return { error: "Уже созрело — собирай" };
  if (weatherOn(t) === "shower") return { error: "Сегодня " + weatherForDay(t).name.toLowerCase() + " — грядки политы сами" };
  // поливается только сухая грядка: иначе лейкой можно было бы «накликивать» очки
  if (t < Number(p[5])) return { error: "Грядка ещё влажная" };
  const [water] = await q("UPDATE f_farms SET water = water - 1 WHERE user = ? AND water > 0 RETURNING water", [u.id]);
  if (!water) return { error: "Лейка пуста — набери воды в колодце" };
  // накопленный рост фиксируем и открываем новое окно полива
  // окно полива открывает ровно один запрос (условие water_until <= сейчас) — двойное нажатие не даст очки дважды
  const grown = growth(p, t, boost, rainSlow(s));
  const wetUntil = t + s.thirst * 60 * (weatherOn(t) === "drought" ? 0.5 : 1) * (s.bonus === "hardy" ? 2 : 1);
  const [done] = await DB.batch([
    DB.prepare("UPDATE f_plots SET grown = ?, wet_from = ?, water_until = ? WHERE user = ? AND idx = ? AND crop = ? AND planted = ? AND water_until <= ? RETURNING 1")
      .bind(grown, t, wetUntil, u.id, idx, s.id, p[2], t),
    plotAudit(u.id, receivedAt, "water", idx, s.id, 1, "ok", null, true),
    DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1")
      .bind(u.id, nameOf(u), POINTS_WATER, "Лунная ферма", t),
  ]);
  if (!done.results?.length) { await q("UPDATE f_farms SET water = water + 1 WHERE user = ?", [u.id]); return { error: "Грядка ещё влажная" }; }
  if (compact && previousEvents?.length === 0 && !s.myth && !s.odd) return {
    points: POINTS_WATER,
    farm_patch: { kind: "water", plot: { idx, crop: s.id, planted: Number(p[2]), grown, wet_from: t, water_until: wetUntil },
      water: Number(water[0]), honey: await compactHoney(u.id, await honeyTick(u.id, {})), now: now() },
  };
  return { points: POINTS_WATER, farm: await farmState(u) };
}

type Pick = { idx: number; planted: number; crop: string };
export function validPicks(picks: unknown): picks is Pick[] {
  return Array.isArray(picks) && picks.length > 0 && picks.length <= PLOTS_MAX &&
    picks.every(p => p && Number.isInteger(p.idx) && p.idx >= 0 && p.idx < PLOTS_MAX &&
      Number.isSafeInteger(p.planted) && p.planted > 0 && typeof p.crop === "string" && p.crop.length > 0 && p.crop.length <= 128) &&
    new Set(picks.map(p => p.idx)).size === picks.length;
}

// Preserve tap order: each harvest changes the available parents, honey and weather effects.
export async function harvestPack(u: any, picks: Pick[], receivedAt = Date.now()) {
  if (!validPicks(picks)) return { error: "Проверь выбранные грядки" };
  const loot: any[] = [], patches: any[] = [];
  for (const pick of picks) {
    const { farm_patch, ...reward }: any = await harvest(u, pick.idx, receivedAt, true, pick);
    if (reward.error) await auditPlotRejection(u.id, receivedAt, "harvest", pick.idx, reward.error);
    loot.push({ idx: pick.idx, strain: pick.crop, ...reward });
    if (farm_patch) patches.push(farm_patch);
  }
  // One authoritative refresh at most, including rejected or unusual plots.
  if (patches.length !== picks.length) return { loot, farm: await farmState(u) };
  return { loot, farm_patch: { kind: "harvest-pack", patches } };
}

export async function harvest(u: any, idx: number, receivedAt = Date.now(), compact = false, pick?: Pick) {
  const previousEvents = compact ? await q(PLOT_EVENTS_SQL, [u.id]) : undefined;
  const EV = await plotEvents(u.id, previousEvents);
  if (EV[idx] && EV[idx].kind === "coal") {
    if (pick) return { error: "На грядке уже уголь" };
    const result = await takeCoal(u, idx);
    if (!result.error) await plotAudit(u.id, receivedAt, "harvest", idx, "p:coal", 1, "coal").raw();
    return result;
  }
  if (EV[idx] && EV[idx].kind === "burning") return { error: "Грядка горит — потуши её лейкой или дождись угля" };
  const [p] = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ? AND idx = ?`, [u.id, idx]);
  if (!p) return { error: "Грядка пустая" };
  if (pick && (p[1] !== pick.crop || Number(p[2]) !== pick.planted)) return { error: "На грядке уже другая посадка" };
  const honey = await honeyTick(u.id, EV);                                             // таймер мёда — свежий (ливень мог сдвинуть конец), досидевшее — в улей
  const t = now(), all = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [u.id]), boost = await boostOf(u.id);
  const ss = await strains(all.map((x) => x[1])), s = ss[p[1]], win = await oddWin(u.id), st = stateOf(p, s, t, boost, fastAt(all, ss, idx, win));
  if (!st.ripe && !st.dead) return { error: "Ещё не созрело" };
  // грядку забирает ровно один запрос: повторное нажатие не заплатит дважды
  if (!(await q("DELETE FROM f_plots WHERE user = ? AND idx = ? AND planted = ? AND crop = ? RETURNING 1", [u.id, idx, p[2], p[1]])).length) return { error: "Уже собрано" };
  const evHere = EV[idx] && EV[idx].kind;
  const hon = await q("DELETE FROM f_honey WHERE user = ? AND idx = ? RETURNING planted, until, got, item", [u.id, idx]);   // не досидело до конца таймера — мёда не будет
  const honeyLost = hon.length > 0 && Number(hon[0][0]) === Number(p[2]) && !Number(hon[0][2]) && Number(hon[0][1]) > t;
  if (hon.length && Number(hon[0][0]) === Number(p[2]) && !Number(hon[0][2]) && Number(hon[0][1]) <= t)   // таймер вышел, а улей ещё не знал — баночка сейчас
    await q("INSERT INTO f_hive (user, item, count) VALUES (?, ?, 1) ON CONFLICT(user, item) DO UPDATE SET count = count + 1", [u.id, String(hon[0][3])]);
  await q("DELETE FROM f_plotev WHERE user = ? AND idx = ? AND kind NOT IN ('frost', 'crater')", [u.id, idx]);   // несостоявшиеся события грядки — прочь
  if (s && s.myth) { await q("DELETE FROM f_monomark WHERE user = ? AND kind IN ('myth', 'mythripe')", [u.id]); await mythEnd(u.id); }
  if (s && s.odd && !all.some((x) => Number(x[0]) !== idx && ss[x[1]]?.odd))                 // странное собрано (или убрано засохшим) — следующая посадка начнёт новые сутки
    await q("DELETE FROM f_evlog WHERE user = ? AND kind = 'odd:win'", [u.id]);
  if (st.dead) {                                                       // засохшее — просто убрали (звезда созвездия на грядке остаётся)
    await plotAudit(u.id, receivedAt, "harvest", idx, s.id, 0, "withered").raw();
    return { withered: true, farm: pick ? undefined : await farmState(u) };
  }
  if (s && s.odd) await q("INSERT INTO f_evlog (user, kind, at) SELECT ?, 'odd:reaped', ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ? AND kind = 'odd:reaped')", [u.id, t, u.id]);   // первое странное собрано — гости дальше видят его как есть
  const marks = (await q("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind IN ('star', 'myth', 'wild', 'g2', 'gseed', 'gcross') RETURNING kind, until", [u.id, idx]))
    .filter(([kind, until]) => kind !== "star" || Number(until) > t).map(([kind]) => String(kind));
  const rain = (await rainUntil()) > t;
  const double = s.bonus === "rich" && Math.random() < 0.25;
  // урожай идёт в амбар (решение 2026-11-14): превратить в звёздную пыль (по цене сорта) или пустить на кухню
  // без амбара (его покупают) урожай сразу превращается в пыль, как было до кухни
  const star = marks.includes("star");                                    // грядка созвездия — урожай ×2
  const mossX = s.shape === "moss" && await mossNow(u.id);               // пока мох захватил ферму — урожай мха ×2
  const gem2 = marks.includes("g2");                                     // бирюзовая самоцветная пыль — урожай ×2, складывается с остальным
  const crop = (s.odd ? 2 : 1) * (rain ? (s.bonus === "rain" ? 3 : 2) : 1) * (double ? 2 : 1) * (star ? 2 : 1) * (mossX ? 2 : 1) * (gem2 ? 2 : 1);   // странное — пара глаз
  // сосед мифического растения (оно ещё на грядке): пыль ×3 — сверх урожая сразу +2 его цены
  const mythNear = !s.myth && marks.includes("myth") && all.some((x) => near4(idx).includes(Number(x[0])) && ss[x[1]]?.myth);
  // удобрение (его решение 2026-11-19): очки за сбор — по фактическому времени роста, только за ускорение удобрением
  const [fz] = await q("DELETE FROM f_fert WHERE user = ? AND idx = ? RETURNING planted, credit", [u.id, idx]);
  const fFrac = fz && Number(fz[0]) === Number(p[2]) ? Math.min(.7, Number(fz[1]) / (s.minutes * 60)) : 0;
  const points = fFrac ? Math.max(POINTS_HARVEST_MIN, Math.round(s.points * (1 - fFrac))) : s.points;
  const [[barnFlag, sackType]] = await q(`SELECT EXISTS(SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'),
    (SELECT harvest FROM f_sacks WHERE user = ? AND started <= ? AND started > ? AND claimed IS NULL)`,
    [u.id, u.id, t, t - SACK_TIME]);
  const hasBarn = !!Number(barnFlag);
  const landed = idx !== 4 && !all.some(([i]) => Number(i) === 4) && !["coal","crater","burning"].includes(EV[4]?.kind);
  const sackFert = landed && sackType != null ? (sackType === 1 && Math.random() < .25 ? 4 : 3) : 0;
  const cometDust = evHere === "comet" ? COMET_DUST_X * s.dust : 0;      // комета: прибавка пыли сразу, сверх урожая
  const mythDust = mythNear ? crop * s.dust * 2 : 0;
  const dust = (hasBarn ? 0 : crop * s.dust) + cometDust + mythDust;
  // колосья, собранные в лунный ливень, — мокрые (его решение 2026-11-19): час сохнут в амбаре, смолоть их до того нельзя
  const wetGrain = hasBarn && s.shape === "grain" && weatherOn(t) === "shower";
  const writes: any[] = [hasBarn
    ? DB.prepare(`INSERT INTO f_barn (user, strain, count) VALUES (?, ?, ?)
                  ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count RETURNING count`).bind(u.id, s.odd ? "p:eye" : s.id, crop)
    : DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ? RETURNING dust").bind(dustContext("harvest_to_dust", { item: s.id, quantity: crop, unitPrice: s.dust }), crop * s.dust, u.id)];
  if (sackFert) writes.push(DB.prepare(`INSERT INTO f_barn(user,strain,count) VALUES(?,'p:fert',?)
    ON CONFLICT(user,strain) DO UPDATE SET count=count+excluded.count RETURNING count`).bind(u.id, sackFert));
  writes.push(plotAudit(u.id, receivedAt, "harvest", idx, s.id, crop));
  if (wetGrain) writes.push(DB.prepare("INSERT INTO f_wet (user, strain, n, dry_at) VALUES (?, ?, ?, ?)").bind(u.id, s.id, crop, t + WET_DRY));
  if (cometDust + mythDust) writes.push(DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?").bind(dustContext("harvest_bonus", { item: s.id, cometDust, mythDust }), cometDust + mythDust, u.id));
  if (points > 0) writes.push(DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) VALUES (?, ?, ?, ?, ?)")
    .bind(u.id, nameOf(u), points, "Лунная ферма", t));
  // с урожаем возвращаются семена той же культуры: не меньше 2 (посадил одно — получил больше), обычно 2, иногда 3;
  // «плодовитый» сорт даёт ещё одно. Так хозяйство растёт, а удачный гибрид можно размножить и продать.
  const fresh = s.odd && (await q("DELETE FROM f_monomark WHERE user = ? AND idx = ? AND kind = 'oddfresh' RETURNING 1", [u.id, idx])).length > 0;
  const oddStock = s.odd ? Number((await q(`SELECT COALESCE((SELECT count FROM f_inv WHERE user = ? AND strain = 'anomaly'), 0)
                                                 + COALESCE((SELECT count FROM f_chest WHERE user = ? AND strain = 'anomaly'), 0)`, [u.id, u.id]))[0][0]) : 0;
  const seeds = s.odd ? ((await oddHeld(u.id)) >= ODD_PER_USER ? 0 : (fresh && oddStock === 0) || (await oddInGame()) + 1 <= (await oddCap()) ? 1 : 0) : s.color === "anomaly" ? 1 : (s.myth ? 0 : SEEDS_MIN + (Math.random() < SEEDS_EXTRA ? 1 : 0) + (s.bonus === "seedy" ? 1 : 0)) * (marks.includes("gseed") ? 3 : 1);   // травяная пыль — семян втрое   // мифическое семян не даёт
  if (seeds) writes.push(DB.prepare(`INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, ?, 0)
                                     ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count RETURNING count, listed`).bind(u.id, s.id, seeds));
  const [payout, ...extra] = await DB.batch(writes);
  const seedRows = seeds ? [{ strain: s.id, ...extra.at(-1)!.results[0] }] : [];
  // Скрещивание учитывает грядки, соприкасающиеся стороной или углом.
  let hybrid: any = null, seedDropUntil = 0, breedingAdvanced = false;
  const row = Math.floor(idx / 3), col = idx % 3;
  const neighbors = all.filter(([i, crop]) => crop !== p[1] && ss[crop] && !ss[crop].myth &&
    Math.max(Math.abs(Math.floor(Number(i) / 3) - row), Math.abs(Number(i) % 3 - col)) === 1);
  const near = neighbors.filter((x) => stateOf(x, ss[x[1]], t, boost, fastAt(all, ss, Number(x[0]), win)).ripe);
  // Virtual pollen only. Never create a sellable seed, overwrite a plot, or inherit a special flag.
  if (landed && sackType === 0 && !s.myth) {
    const parent = { ...CROPS.wheat, id: "winter-sack", name: "Мешок селекционера", dust: 10000,
      minutes: s.minutes, thirst: s.thirst, vinyl: s.vinyl, shape: s.odd ? "grain" : s.shape };
    ss[parent.id] = parent;
    near.push([4, parent.id]);
  }
  // розовая самоцветная пыль: гибрид наверняка — с соседом другого сорта (зрелость не нужна), а нет соседа — с базовым растением станции;
  // новая форма и новый цвет выпадают втрое чаще
  const gcross = !s.myth && !s.odd && marks.includes("gcross");
  const nearAny = gcross ? neighbors.filter((x) => !ss[x[1]].odd) : [];
  // сосед выбирается заранее: со странным (или если собираемое странное) шанс вчетверо меньше — гибриды с ним остаются редкостью
  const pick0 = !gcross && !s.myth && near.length ? ss[near[Math.floor(Math.random() * near.length)][1]] : null;
  const crossP = CROSS_CHANCE * (weatherOn(t) === "wind" ? 2 : 1) * (oddish(s) || oddish(pick0) ? ODD_CROSS : 1);
  if (gcross || (pick0 && Math.random() < crossP)) {
    const pool = gcross ? (near.filter((x) => !ss[x[1]].odd).length ? near.filter((x) => !ss[x[1]].odd) : nearAny) : near, base = Object.values(CROPS).filter((c) => !c.hidden && c.id !== s.id);
    const other = pick0 || (pool.length ? ss[pool[Math.floor(Math.random() * pool.length)][1]] : view(base[Math.floor(Math.random() * base.length)]));
    const { strain: h, genes, mutation } = await breed(s, other, gcross ? 3 : 1);
    // Строка сорта в f_inv остаётся после расхода всех семян. Проверка и выдача идут одним пакетом.
    const foundAt = now(), started = breedingStart;
    const event = started && foundAt >= started && foundAt < started + BREEDING_DURATION ? [
      DB.prepare(BREEDING_PLAYER_SQL).bind(...breedingPlayerArgs(u.id, started)),
      DB.prepare(`INSERT OR IGNORE INTO f_breeding_hybrid (user, started, strain)
        SELECT user, started, ? FROM f_breeding_player WHERE user = ? AND started = ? AND hybrids < goal RETURNING 1`).bind(h.id, u.id, started),
    ] : [];
    const [, , discovery, hybridSeed, , , breedingDiscovery] = await DB.batch([
      DB.prepare("INSERT OR IGNORE INTO f_strains (id, name, genes, created) VALUES (?, ?, ?, ?)").bind(h.id, h.name, genes, foundAt),
      DB.prepare(`INSERT INTO f_strain_origin (strain, breeder, mutation, parent_a, parent_b, parent_a_id, parent_b_id)
        SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`).bind(h.id, u.id, mutation || "none", s.name, other.name, s.id, other.id === "winter-sack" ? null : other.id),
      DB.prepare(`INSERT INTO f_evlog (user, kind, at) SELECT ?, ?, ?
                  WHERE NOT EXISTS (SELECT 1 FROM f_inv WHERE user = ? AND strain = ?) RETURNING 1`)
        .bind(u.id, SEED_DROP_KEY + h.id, foundAt, u.id, h.id),
      DB.prepare("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1 RETURNING count, listed").bind(u.id, h.id),
      DB.prepare("DELETE FROM f_evlog WHERE user = ? AND kind >= 'seed:hybrid:' AND kind < 'seed:hybrid;' AND at <= ?").bind(u.id, foundAt - SEED_DROP_SECONDS),
      ...event,
    ]);
    STRAIN_NONE.delete(h.id);
    hybrid = { ...h, mutation, parents: [s.name, other.name], fresh: (discovery.results || []).length > 0 };
    seedRows.push({ strain: h.id, ...hybridSeed.results[0] });
    if (hybrid.fresh) seedDropUntil = foundAt + SEED_DROP_SECONDS;
    breedingAdvanced = !!breedingDiscovery?.results?.length;
  }
  const luck = (s.bonus === "lucky" ? 2 : 1) * (weatherOn(t) === "fullmoon" ? 2 : 1);
  const vinyl = await dropVinyl(u.id, s.vinyl * luck);
  // тайная карта при сборе (его решение 2026-11-20): шанс — половина шанса пластинки (в среднем ~5% сборов), базовые чаще всего
  const card = CARD_DROPS_OUTSIDE_STRANGE_ROOM && !s.odd && Math.random() < s.vinyl * .5 * luck
    ? await giveCard(u.id, roll(CARD_ODDS), "сбор урожая · " + s.name) : null;
  // ледяной: может заморозить свою грядку; солнечный: луч с неба — другая растущая грядка сразу созревает
  let frost = 0, sunbeam = -1, thawed: number[] = [];
  if (s.color === "ember") {                                          // собрал огненное — лёд рядом тоже тает
    const ice = near4(idx);
    thawed = (await q(`DELETE FROM f_plotev WHERE user = ? AND kind = 'frost' AND idx IN (${ice.map(() => "?").join(",")}) RETURNING idx`, [u.id, ...ice])).map((r) => Number(r[0]));
  }
  if (s.color === "frost" && Math.random() < EV_FROST) {
    frost = t + FROST_FOR;
    await DB.batch([DB.prepare("INSERT OR REPLACE INTO f_plotev (user, idx, kind, at, until) VALUES (?, ?, 'frost', ?, ?)").bind(u.id, idx, t, frost),
                    DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'frost', ?)").bind(u.id, t)]);
  }
  if (s.color === "sun" && Math.random() < EV_SUN) {
    const grow = all.filter((x) => Number(x[0]) !== idx && ss[x[1]] && !ss[x[1]].odd && !stateOf(x, ss[x[1]], t, boost, fastAt(all, ss, Number(x[0]), win)).ripe && !stateOf(x, ss[x[1]], t, boost).dead);
    if (grow.length) {
      const x = grow[Math.floor(Math.random() * grow.length)]; sunbeam = Number(x[0]);
      await DB.batch([DB.prepare("UPDATE f_plots SET grown = ?, wet_from = ?, water_until = ? WHERE user = ? AND idx = ?").bind(ss[x[1]].minutes * 60, t, t, u.id, sunbeam),
                      DB.prepare("INSERT INTO f_evlog (user, kind, at) VALUES (?, 'sun', ?)").bind(u.id, t)]);
    }
  }
  const result = { sackFert, card, crop, dust, wet: wetGrain ? t + WET_DRY : 0, honey_lost: honeyLost, comet: cometDust, myth_dust: mythDust, star, moss2: mossX, gem2, frost, thawed, sunbeam, barn: hasBarn, points, rain, double, seeds, hybrid, vinyl };
  const vinyls = vinyl && !pick ? (await q(`SELECT item, tier, finish, count FROM g_items
    WHERE user = ? AND game = 'farm' AND kind = 'vinyl' AND item = ?`, [u.id, vinyl.id]))
    .map(([id, tier, finish, count]) => ({ id, tier, finish, count: Number(count) })) : undefined;
  if (compact && previousEvents?.length === 0 && !s.odd && !s.myth && !marks.length &&
      !mossX && !wetGrain && !frost && !thawed.length && sunbeam < 0 && !breedingAdvanced) {
    const row = payout.results[0];
    const balance = vinyl?.dust
      ? Number((await q("SELECT dust FROM f_farms WHERE user = ?", [u.id]))[0][0])
      : hasBarn ? undefined : Number(row.dust);
    const products: Record<string, any> = {};
    if (hasBarn) for (const id of cropProductKeys(s)) products[id] = productInfo(id, {});
    if (honey) delete honey[idx];
    return { ...result, vinyls, farm_patch: {
      sack_fert_product: sackFert ? PRODUCTS["p:fert"] : undefined,
      sack_fert_count: sackFert ? Number(extra[0].results[0].count) : undefined,
      kind: "harvest", plot: { idx, crop: null }, dust: balance, seeds: seedRows,
      barn: hasBarn ? { strain: s.id, count: Number(row.count) } : undefined,
      seed_drop_until: seedDropUntil, products, honey: await compactHoney(u.id, honey), now: now(),
    } };
  }
  if (pick) return result;
  const state = await farmState(u);
  return { ...result, farm: vinyls ? { ...state, vinyls } : state };
}

// амбар → звёздная пыль: s.dust за штуку. strain = "*" — продать всё.
export async function sellCrop(u: any, strain: string, n: number, items?: unknown, compact = false) {
  const quantities = new Map<string, number>();
  if (items !== undefined) {
    if (!Array.isArray(items) || !items.length) return { error: "Выбери предметы для распыления" };
    for (const item of items) {
      const id = item?.strain, count = item?.n;
      if (typeof id !== "string" || !id || id === "*" || !Number.isSafeInteger(count) || count < 1 || quantities.has(id))
        return { error: "Некорректный выбор для распыления" };
      quantities.set(id, count);
    }
  }
  await ensureFarm(u);
  const bulk = quantities.size > 0, all = !bulk && strain === "*";
  const rows = bulk
    ? await q(`SELECT b.strain, b.count FROM json_each(?) AS selection
      CROSS JOIN f_barn AS b ON b.user = ? AND b.strain = selection.value
      WHERE b.count > 0`, [JSON.stringify([...quantities.keys()]), u.id])
    : all
      ? await q("SELECT strain, count FROM f_barn WHERE user = ? AND count > 0", [u.id])
      : await q("SELECT strain, count FROM f_barn WHERE user = ? AND strain = ? AND count > 0", [u.id, strain]);
  const changed = { error: "Содержимое амбара изменилось. Попробуй ещё раз." };
  if (bulk && (rows.length !== quantities.size || rows.some(([id, have]) => Number(have) < quantities.get(String(id))!))) return changed;
  // «Весь урожай» сохраняет самоцветы, самоцветную пыль и странные глаза.
  const protectedItems = new Set([...Object.values(GEM_KINDS).flatMap((g) => [g.gem, g.dust]), "p:eye"]);
  const pick = all ? rows.filter(([id]) => !protectedItems.has(String(id))) : rows;
  if (!pick.length) return { error: "В амбаре этого нет" };
  const ids = pick.map(([id]) => String(id));
  const prices: Record<string, { dust: number }> = {
    ...await strains(ids.filter((id) => !id.startsWith("p:"))),
    ...(await productsFor(ids)).products,
  };
  let got = 0, sold = 0;
  const converted: { item: string; quantity: number; unitPrice: number }[] = [];
  for (const [id, have] of pick) {
    const item = String(id), price = prices[item];
    if (!price) { if (bulk) return changed; continue; }
    const quantity = bulk ? quantities.get(item)! : all ? Number(have) : Math.max(1, Math.min(Number(have), Math.round(n) || 1));
    converted.push({ item, quantity, unitPrice: price.dust });
    got += quantity * price.dust; sold += quantity;
  }
  if (!sold) return { error: "В амбаре этого нет" };
  const selection = JSON.stringify(converted);
  const [credit, remaining] = await DB.batch([
    DB.prepare(`UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) AS selected
        LEFT JOIN f_barn AS b ON b.user = f_farms.user AND b.strain = json_extract(selected.value, '$.item')
        WHERE COALESCE(b.count, 0) < json_extract(selected.value, '$.quantity')
      ) RETURNING dust`).bind(dustContext("barn_to_dust", { items: converted }), got, u.id, selection),
    DB.prepare(`WITH picked AS MATERIALIZED (
        SELECT b.rowid AS target, json_extract(selected.value, '$.quantity') AS quantity
        FROM json_each(?) AS selected
        CROSS JOIN f_barn AS b ON b.user = ? AND b.strain = json_extract(selected.value, '$.item')
      )
      UPDATE f_barn SET count = count - (SELECT quantity FROM picked WHERE target = f_barn.rowid)
      WHERE rowid IN (SELECT target FROM picked) AND changes() = 1 RETURNING strain, count`)
      .bind(selection, u.id),
  ]);
  if (!credit.results?.length) return changed;
  if (compact) return { sold, dust: got, farm_patch: {
    kind: "barn", dust: Number(credit.results[0].dust), counts: remaining.results, now: now(),
  } };
  return { sold, dust: got, farm: await farmState(u) };
}

// мокрые колосья: сколько каких ещё сохнут (просохшие строки удаляются)
const WET_DRY = 3600;
async function wetOf(uid: number) {
  const t = now(), rows = await q("SELECT strain, n, dry_at FROM f_wet WHERE user = ?", [uid]);
  if (rows.some((r) => Number(r[2]) <= t)) await q("DELETE FROM f_wet WHERE user = ? AND dry_at <= ?", [uid, t]);
  return rows.filter((r) => Number(r[2]) > t).map(([strain, n, dry_at]) => ({ strain: String(strain), n: Number(n), dry_at: Number(dry_at) }));
}
// ---------- кухня: мельница и печь (2026-11-14) ----------
// Строения покупаются за пыль. В каждом одно задание: загрузил — ждёшь (как рост, без полива) — забрал в амбар.
// Ингредиенты — из амбара: по форме растения (любой сорт и цвет; берутся самые дешёвые) или готовые продукты («p:flour»).
// Готовое лежит в амбаре как «p:<рецепт>»: превращается в пыль по цене рецепта; дальше — заказы ресторанов.
// up — цены прокачки (его решение 2026-11-16): каждая даёт ещё одну ячейку, всего ячеек до трёх
export const BUILDS: Record<string, { name: string; price: number; max: number; up?: number[] }> = {
  barn: { name: "Амбар",    price: 50,  max: 0 },     // без амбара урожай сразу идёт в пыль; кухня без амбара не работает
  mill: { name: "Мельница", price: 200, max: 10, up: [400, 1000] },
  oven: { name: "Печь",     price: 300, max: 5,  up: [600, 1500] },
  shop: { name: "Магазин",  price: 500, max: 0 },     // заказы жителей станции на блюда (2026-11-15)
  hive: { name: "Улей",     price: 500, max: 0 },     // пчёлы собирают мёд с созревших растений (его идея 2026-11-18)
  chicken_pen: { name: "Загон для куриц", price: 500, max: 0 },
};
const CHICKEN_FEED_PER_EGG = 3, CHICKEN_EGG_SECONDS = 17 * 60;
export const RECIPES: Record<string, { kind: string; name: string; needs: Record<string, number>; min: number; dust: number; points: number }> = {
  flour:  { kind: "mill", name: "Мука",               needs: { grain: 1 },                       min: 3,  dust: 7,   points: 0 },
  bread:  { kind: "oven", name: "Лунный хлеб",        needs: { "p:flour": 2 },                   min: 10, dust: 18,  points: 1 },
  omelet: { kind: "oven", name: "Омлет",              needs: { "p:egg": 2 },                     min: 10, dust: 12,  points: 1 },
  soup:   { kind: "oven", name: "Суп из мха",         needs: { moss: 2, berry: 1 },              min: 10, dust: 36,  points: 1 },
  bun:    { kind: "oven", name: "Ягодная булочка",    needs: { "p:flour": 1, berry: 2 },         min: 20, dust: 55,  points: 2 },
  pie:    { kind: "oven", name: "Звёздный пирог",     needs: { "p:flour": 2, berry: 1, crystal: 1 }, min: 60, dust: 140, points: 4 },
  tea:    { kind: "oven", name: "Звездоцветный чай",  needs: { flower: 2 },                      min: 15, dust: 60,  points: 2 },
  stew:   { kind: "oven", name: "Грибная похлёбка",   needs: { mushroom: 2, moss: 1 },           min: 20, dust: 70,  points: 3 },
  pumpkin:{ kind: "oven", name: "Тыквенный пирог",    needs: { "p:flour": 1, pumpkin: 1 },       min: 30, dust: 80,  points: 3 },
  jam:    { kind: "oven", name: "Кактусовый джем",    needs: { cactus: 2, berry: 1 },            min: 20, dust: 75,  points: 3 },
  // из урожая странного растения (2026-11-18), чёрная, в разделе «Похлёбка» (его правка); в заказы магазина не попадает — глаза редкость
  brew:   { kind: "oven", name: "Странная похлёбка",     needs: { "p:eye": 1, moss: 2 },            min: 40, dust: 180, points: 5 },
  // из мёда улья (2026-11-18): подходит мёд любого сорта, берётся самый дешёвый
  honeycake: { kind: "oven", name: "Медовик",          needs: { "p:flour": 2, "p:honey": 1 },     min: 20, dust: 26,  points: 2 },
  honeytea:  { kind: "oven", name: "Медовый чай",      needs: { flower: 1, "p:honey": 1 },        min: 15, dust: 40,  points: 2 },
  honeypie:  { kind: "oven", name: "Ягодный медовый пирог", needs: { "p:flour": 1, berry: 2, "p:honey": 1 }, min: 40, dust: 60, points: 3 },   // его просьба 2026-11-18; цены медовых блюд — его решение 2026-11-18 (~1,2–1,3 цены продуктов)
  honeycandy:   { kind: "oven", name: "Хрустальные леденцы", needs: { crystal: 1, "p:honey": 1 }, min: 30, dust: 110, points: 4 },
  honeypumpkin: { kind: "oven", name: "Тыква в меду",     needs: { pumpkin: 1, "p:honey": 1 },       min: 30, dust: 50,  points: 3 },
  // самоцветы странника (2026-11-16): каждый мелется в пыль своего цвета; что делает пыль — в GEMS ниже
  gemdust:         { kind: "mill", name: "Лунная самоцветная пыль",    needs: { "p:gem": 1 },       min: 5, dust: 40, points: 0 },
  "gemdust-crop":  { kind: "mill", name: "Бирюзовая самоцветная пыль", needs: { "p:gem-crop": 1 },  min: 5, dust: 40, points: 0 },
  "gemdust-seed":  { kind: "mill", name: "Травяная самоцветная пыль",  needs: { "p:gem-seed": 1 },  min: 5, dust: 60, points: 0 },
  "gemdust-dew":   { kind: "mill", name: "Золотая самоцветная пыль",   needs: { "p:gem-dew": 1 },   min: 5, dust: 40, points: 0 },
  "gemdust-cross": { kind: "mill", name: "Розовая самоцветная пыль",   needs: { "p:gem-cross": 1 }, min: 5, dust: 40, points: 0 },
};
const PRODUCTS: Record<string, { name: string; dust: number }> = Object.fromEntries(Object.entries(RECIPES).map(([k, r]) => ["p:" + k, { name: r.name, dust: r.dust }]));
PRODUCTS["p:egg"] = { name: "Яйцо", dust: 5 };
PRODUCTS["p:coal"] = { name: "Звёздный уголь", dust: 120 };
PRODUCTS["p:eye"] = { name: "Странный глаз", dust: 60 };          // урожай странного растения (2026-11-18): в амбаре отдельно от его семени
PRODUCTS["p:gem"] = { name: "Лунный самоцвет", dust: 30 };
PRODUCTS["p:gem-crop"] = { name: "Бирюзовый самоцвет", dust: 30 }; PRODUCTS["p:gem-seed"] = { name: "Травяной самоцвет", dust: 50 };
PRODUCTS["p:gem-dew"] = { name: "Золотой самоцвет", dust: 30 }; PRODUCTS["p:gem-cross"] = { name: "Розовый самоцвет", dust: 30 };              // продаёт странник в полнолуние; мельница мелет его в самоцветную пыль              // остаётся, когда сгорает огненное растение — редкий и ценный
// Мука помнит сорт колосьев («p:flour@<сорт>»), а выпечка — сорт муки («p:bread@<сорт>», его просьба 2026-11-14):
// из разной пшеницы — разная мука и разная выпечка. Помол повышает цену колосьев на 20%, минимум на 2 пыли. Выпечка учитывает цену муки.
const BASE_FLOUR = 7;
export function sortOf(id: string) { const i = id.indexOf("@"); return i < 0 ? "" : id.slice(i + 1); }
function recipeOf(id: string) { const r = id.startsWith("p:") ? id.slice(2) : id, i = r.indexOf("@"); return i < 0 ? r : r.slice(0, i); }
// Сорт муки (его правка 2026-11-15: «повторы с одинаковым названием, но разной ценой»): мука помнит расцветку колосьев
// и получает сорт по их цене — второй (колосья до ✦7), первый (до ✦10), высший (дороже). Одинаковая мука — одна ячейка.
// Ключ сорта: «g:<расцветка>:<сорт>[:m][:v<цена>]». Точная цена нужна, когда помол дороже базовой цены сорта.
const FLOUR_PRICE = [15, 11, 7], GRADE_NAME = ["высший сорт", "первый сорт", "второй сорт"];
function gradeOf(dust: number) { return dust <= 7 ? 2 : dust <= 10 ? 1 : 0; }
function flourGradeKey(g: Strain) {
  return "g:" + g.color + ":" + gradeOf(g.myth ? g.dust / 3 : g.dust) + (g.myth ? ":m" : "");
}
export function flourKey(g: Strain) {
  const grainDust = g.myth ? g.dust / 3 : g.dust, grade = gradeOf(grainDust);
  const dust = Math.round(grainDust + Math.max(2, grainDust * .2));
  return pricedSort(flourGradeKey(g), Math.max(dust, FLOUR_PRICE[grade]) * (g.myth ? 3 : 1), FLOUR_PRICE);
}
// Блюда без муки (его правка 2026-11-15: «нужно, чтобы всё различалось по сырью») помнят главное сырьё рецепта:
// суп — мох, похлёбка — грибы, чай — звездоцвет, джем — кактус. Ключ «r:<расцветка>:<сорт>[:m]»; сорт — по цене сырья
// относительно обычного (до ×1,4 — второй, до ×2 — первый, дороже — высший). Цена блюда растёт с сортом, как у выпечки.
export const RAW_MAIN: Record<string, string> = { soup: "moss", stew: "mushroom", tea: "flower", jam: "cactus" };
const RAW_REF: Record<string, number> = { moss: 4, mushroom: 8, flower: 8, cactus: 8 };   // цена «обычного» сырья
const GRADE_X = [15 / 7, 11 / 7, 1];                                   // наценка за сорт — та же, что у муки
export function rawKey(g: Strain) {
  const d = (g.myth ? g.dust / 3 : g.dust) / (RAW_REF[g.shape] || 8);
  return "r:" + g.color + ":" + (d <= 1.4 ? 2 : d <= 2 ? 1 : 0) + (g.myth ? ":m" : "");
}
function parseFlour(k: string) {
  const [, color, gr, modifier, mythPrice] = k.split(":");
  const myth = modifier === "m", price = myth ? mythPrice : modifier;
  return { color, grade: Math.max(0, Math.min(2, Number(gr) || 0)), myth, price: price?.startsWith("v") ? Number(price.slice(1)) : 0 };
}
function baseSort(sort: string) { return sort.replace(/:v\d+$/, ""); }
function gradedDust(sort: string, prices: number[]) {
  const { grade, myth, price } = parseFlour(sort);
  return price || prices[grade] * (myth ? 3 : 1);
}
function pricedSort(sort: string, dust: number, prices: number[]) {
  const base = baseSort(sort);
  return dust === gradedDust(base, prices) ? base : base + ":v" + dust;
}

function blendGroup(item: string) {
  return /^p:(flour@g|honey@h):[^:]+:[012](?::m)?(?::v\d+)?$/.test(item) ? baseSort(item) : "";
}

// A blended group uses at most two adjacent integer prices. The remainder gets
// the higher price, so even a fractional average preserves every unit of dust.
async function blendBarn(uid: number, items: string[]) {
  const groups = new Set(items.map(blendGroup).filter(Boolean));
  for (const group of groups) {
    const prices = group.startsWith("p:flour@") ? FLOUR_PRICE : HONEY_PRICE;
    const filter = "user = ? AND count > 0 AND strain >= ? AND strain < ? AND (strain = ? OR strain >= ?)";
    const args = [uid, group, group + ":w", group, group + ":v"];
    for (let attempt = 0; attempt < 3; attempt++) {
      const rows = await q("SELECT strain, count FROM f_barn WHERE " + filter, args);
      if (rows.length < 2) break;
      const count = rows.reduce((sum, [, n]) => sum + Number(n), 0);
      const total = rows.reduce((sum, [id, n]) => sum + BigInt(n) * BigInt(gradedDust(sortOf(id), prices)), 0n);
      const low = Number(total / BigInt(count)), remainder = Number(total % BigInt(count));
      const prefix = group.slice(0, group.indexOf("@") + 1);
      const blend: [string, number][] = [[prefix + pricedSort(sortOf(group), low, prices), count - remainder]];
      if (remainder) blend.push([prefix + pricedSort(sortOf(group), low + 1, prices), remainder]);
      if (rows.length === blend.length && rows.every(([id, n]) => blend.some(([key, c]) => key === id && c === Number(n)))) break;
      const [removed] = await DB.batch([
        // Check the complete group inside the transaction before replacing it.
        DB.prepare(`WITH matching AS MATERIALIZED (
          SELECT strain FROM f_barn WHERE ${filter}
          AND (SELECT COUNT(*) FROM f_barn WHERE ${filter}) = ?
          AND NOT EXISTS (SELECT 1 FROM json_each(?) AS j
            LEFT JOIN f_barn b ON b.user = ? AND b.strain = j.value ->> 0
            WHERE b.count IS NOT (j.value ->> 1))
        ) DELETE FROM f_barn WHERE user = ? AND strain IN (SELECT strain FROM matching) RETURNING 1`)
          .bind(...args, ...args, rows.length, JSON.stringify(rows), uid, uid),
        DB.prepare(`INSERT INTO f_barn (user, strain, count)
          SELECT ?, value ->> 0, value ->> 1 FROM json_each(?) WHERE changes() > 0
          ON CONFLICT(user, strain) DO UPDATE SET count = excluded.count`)
          .bind(uid, JSON.stringify(blend)),
      ]);
      if (removed.results?.length) break;
    }
  }
}
// ---------- улей и мёд (его идея 2026-11-18) ----------
// Пока улей построен, пчёлы собирают мёд с каждого созревшего растения: у грядки идёт оранжевый таймер — половина срока роста,
// от 10 минут до 2 часов, отсчёт с минуты созревания. Растение простояло до конца таймера — в улье появляется баночка мёда;
// собрали раньше — мёда нет. Мёд помнит расцветку растения и получает сорт по его цене («p:honey@h:<расцветка>:<сорт>[:m]»),
// копится в улье и забирается в амбар, как мука с мельницы. В амбаре продаётся, идёт в печь и в лавку.
const HONEY_MIN = 600, HONEY_MAX = 7200, HONEY_PRICE = [20, 8, 3];   // цены старых банок и минимумы сорта
function honeyDust(id: any) { return recipeOf(String(id)) === "honey" ? honeyInfo(sortOf(String(id))).dust : 0; }
// в лунный ливень пчёлы не летают (его решение 2026-11-19): таймер мёда стоит, пока идёт ливень, — конец сдвигается на время ливня
function honeyEnd(start: number, dur: number) {
  let t0 = start, left = dur;
  for (const [a, b] of showersIn(start, start + dur + 4 * DAY)) {
    if (b <= t0) continue;
    if (a >= t0 + left) break;
    if (a > t0) left -= a - t0;
    t0 = Math.max(t0, b);
  }
  return t0 + left;
}
function honeyFor(s: Strain) { return Math.max(HONEY_MIN, Math.min(HONEY_MAX, Math.round(s.minutes * 30))); }
function honeyKey(s: Strain) {
  const d = s.myth ? s.dust / 3 : s.dust, grade = d <= 10 ? 2 : d <= 40 ? 1 : 0;
  const sort = "h:" + s.color + ":" + grade + (s.myth ? ":m" : "");
  return pricedSort(sort, Math.max(gradedDust(sort, HONEY_PRICE), Math.round(s.dust / 2)), HONEY_PRICE);
}
function honeyInfo(k: string) {
  if (!k.startsWith("h:")) return { name: "Мёд", dust: HONEY_PRICE[2] };
  const f = parseFlour(k), adj = f.myth ? MYTH_ADJ[0] : (ADJ[f.color] || ODD_ADJ)[0];
  return { name: adj + " мёд", dust: gradedDust(k, HONEY_PRICE), sort: k, sort_name: GRADE_NAME[f.grade], color: f.color, grade: f.grade, ...(f.myth ? { myth: true } : {}) };
}
function ripeAt(p: any[], s: Strain, t: number, boost: [number, number][], fast: number) {   // когда растение созрело: рост во времени только растёт — делим пополам
  const need = s.minutes * 60 * (1 - (1 - ODD_NEAR) * fast);
  let lo = Math.max(Number(p[2]), Number(p[4])), hi = t;
  if (growth(p, lo, boost, rainSlow(s)) >= need) return lo;
  for (let i = 0; i < 26 && hi - lo > 1; i++) { const m = Math.floor((lo + hi) / 2); if (growth(p, m, boost, rainSlow(s)) >= need) hi = m; else lo = m; }
  return hi;
}
// таймеры мёда: заводятся у созревших растений, по окончании баночка — в улей (ровно один раз на посадку)
async function hiveContents(uid: number) {
  return (await q("SELECT item, count FROM f_hive WHERE user = ? AND count > 0", [uid]))
    .map(([item, count]) => ({ item: String(item), count: Number(count) }));
}

async function compactHoney(uid: number, timers: Awaited<ReturnType<typeof honeyTick>>) {
  if (!timers) return undefined;
  const hive = await hiveContents(uid);
  const plots = Object.fromEntries(Object.entries(timers).map(([idx, { planted, ...timer }]) => [idx, { planted, timer }]));
  const products = Object.fromEntries([...new Set([...hive.map((entry) => entry.item),
    ...Object.values(timers).map((timer) => timer.item)])].map((id) => [id, productInfo(id, {})]));
  return { plots, hive, products };
}

type HoneyTimer = { item: string; until: number; planted: number; from?: number; dur?: number; got?: boolean };

async function honeyTick(uid: number, EVS: Record<number, any>) {
  const [b] = await q("SELECT at FROM f_builds WHERE user = ? AND kind = 'hive'", [uid]);
  if (!b) return null;
  const t = now(), built = Number(b[0]), plots = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [uid]);
  const rows = new Map((await q("SELECT idx, planted, item, until, got FROM f_honey WHERE user = ?", [uid])).map((r) => [Number(r[0]), r]));
  const ss = await strains(plots.map((p) => String(p[1]))), boost = await boostOf(uid), win = await oddWin(uid), out: Record<number, HoneyTimer> = {};
  for (const p of plots) {
    const idx = Number(p[0]), s = ss[String(p[1])], ev = EVS[idx] && EVS[idx].kind;
    if (!s || s.odd || ev === "burning" || ev === "coal") continue;
    let r = rows.get(idx); rows.delete(idx);
    if (r && Number(r[1]) !== Number(p[2])) r = undefined;                 // таймер прошлой посадки
    let start = 0;
    if (!r || !Number(r[4])) {                                           // начало и конец сбора — заново: конец сдвигает ливень
      const fast = fastAt(plots, ss, idx, win, t), st = stateOf(p, s, t, boost, fast);
      if (!st.ripe) { if (r) out[idx] = { item: String(r[2]), until: Number(r[3]), planted: Number(r[1]) }; continue; }
      start = Math.max(built, ripeAt(p, s, t, boost, fast));
      const until2 = honeyEnd(start, honeyFor(s));
      if (r && Number(r[3]) !== until2 && (await q("UPDATE f_honey SET until = ? WHERE user = ? AND idx = ? AND planted = ? AND got = 0 RETURNING 1", [until2, uid, idx, Number(p[2])])).length) r[3] = until2;
    }
    if (!r) {
      const until = honeyEnd(start, honeyFor(s)), item = "p:honey@" + honeyKey(s);
      // два параллельных запроса не должны обнулить уже выданную баночку: строку той же посадки не перезаписываем, а перечитываем
      await q(`INSERT INTO f_honey (user, idx, planted, item, until, got) VALUES (?, ?, ?, ?, ?, 0)
               ON CONFLICT(user, idx) DO UPDATE SET planted = excluded.planted, item = excluded.item, until = excluded.until, got = 0 WHERE f_honey.planted != excluded.planted`, [uid, idx, Number(p[2]), item, until]);
      const [r2] = await q("SELECT idx, planted, item, until, got FROM f_honey WHERE user = ? AND idx = ? AND planted = ?", [uid, idx, Number(p[2])]);
      if (!r2) continue;
      r = r2;
    }
    if (!Number(r[4]) && Number(r[3]) <= t &&
        (await q(`UPDATE f_honey SET got = 1 WHERE user = ?1 AND idx = ?2 AND planted = ?3 AND got = 0
                  AND EXISTS (SELECT 1 FROM f_plots WHERE user = ?1 AND idx = ?2 AND planted = ?3) RETURNING 1`, [uid, idx, Number(p[2])])).length) {   // растение уже собрали параллельно — баночку выдал сбор
      await q("INSERT INTO f_hive (user, item, count) VALUES (?, ?, 1) ON CONFLICT(user, item) DO UPDATE SET count = count + 1", [uid, String(r[2])]);
      r[4] = 1;
    }
    out[idx] = { item: String(r[2]), until: Number(r[3]), planted: Number(r[1]), ...(start ? { from: start, dur: honeyFor(s) } : {}), ...(Number(r[4]) ? { got: true } : {}) };   // from и dur — для полоски: в ливень она стоит
  }
  for (const idx of rows.keys()) await q("DELETE FROM f_honey WHERE user = ? AND idx = ?", [uid, idx]);   // растения уже нет
  return out;
}
// забрать мёд из улья в амбар
export async function hiveCollect(u: any) {
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length) return { error: "Сначала нужен амбар: мёду негде лежать" };
  await honeyTick(u.id, await plotEvents(u.id));                       // досидевший мёд, который улей ещё не принял, — сначала в улей (жалоба 2026-11-18: «мёд готов, а там пусто»)
  const [, taken] = await DB.batch([
    DB.prepare(`INSERT INTO f_barn (user, strain, count)
      SELECT user, item, count FROM f_hive WHERE user = ? AND count > 0
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id),
    DB.prepare("DELETE FROM f_hive WHERE user = ? AND count > 0 RETURNING item, count").bind(u.id),
  ]);
  const got = taken.results as { item: string; count: number }[];
  if (!got.length) return { error: "В улье пока нет мёда" };
  await blendBarn(u.id, got.map(({ item }) => item));
  return { n: got.reduce((a, row) => a + row.count, 0), farm: await farmState(u) };
}
export function productInfo(id: string, ss: Record<string, Strain>) {
  if (recipeOf(id) === "honey") return honeyInfo(sortOf(id));
  const r = RECIPES[recipeOf(id)]; if (!r) return null;
  if (r.needs["p:honey"]) {                                              // медовые блюда — по мёду: цена растёт с сортом мёда, цвет глазури — его
    const k = sortOf(id); if (!k.startsWith("h:")) return { name: r.name, dust: r.dust };
    const f = parseFlour(k), h = honeyInfo(k), exact = Number(k.match(/:d(\d+)$/)?.[1]);
    return { name: r.name, dust: exact || (r.dust - r.needs["p:honey"] * HONEY_PRICE[2]) * (f.myth ? 3 : 1) + r.needs["p:honey"] * h.dust, sort: k,
             sort_name: h.name.toLowerCase() + ", " + GRADE_NAME[f.grade], color: f.color, grade: f.grade, ...(f.myth ? { myth: true } : {}) };
  }
  const sort = sortOf(id), nf = r.needs["p:flour"] || 0, isFlour = recipeOf(id) === "flour";
  if (isFlour || nf) {                                                   // мука и выпечка — по сорту муки
    const key = sort.startsWith("g:") ? sort : ss[sort] ? flourKey(ss[sort]) : "";
    if (!key) return { name: r.name, dust: r.dust };
    const f = parseFlour(key), fd = gradedDust(key, FLOUR_PRICE);
    const dust = isFlour ? fd : Number(key.match(/:d(\d+)$/)?.[1]) || (r.dust - nf * BASE_FLOUR) * (f.myth ? 3 : 1) + nf * fd;
    const adj = f.myth ? MYTH_ADJ[2] : (ADJ[f.color] || ODD_ADJ)[2];
    return { name: isFlour ? adj + " мука" : r.name, dust, sort: key, sort_name: isFlour ? GRADE_NAME[f.grade] : adj.toLowerCase() + " мука, " + GRADE_NAME[f.grade],
             color: f.color, grade: f.grade, ...(f.myth ? { myth: true } : {}) };
  }
  const main = RAW_MAIN[recipeOf(id)];
  if (main) {                                                            // суп, похлёбка, чай, джем — по главному сырью
    const k = sort.startsWith("r:") ? sort : ss[sort]?.shape === main ? rawKey(ss[sort]) : "";
    if (!k) return { name: r.name, dust: r.dust };
    const f = parseFlour(k), n = r.needs[main] || 1, [noun, form] = NOUN[main];
    const dust = Math.round((r.dust + n * (RAW_REF[main] || 8) * (GRADE_X[f.grade] - 1)) * (f.myth ? 3 : 1));
    const adj = f.myth ? MYTH_ADJ[form] : (ADJ[f.color] || ODD_ADJ)[form];
    return { name: r.name, dust, sort: k, sort_name: (adj + " " + noun).toLowerCase() + ", " + GRADE_NAME[f.grade], color: f.color, grade: f.grade, ...(f.myth ? { myth: true } : {}) };
  }
  const g = ss[sort];
  if (!g) return { name: r.name, dust: r.dust };
  const gd = g.myth ? g.dust / 3 : g.dust, fd = gd + 2, base = recipeOf(id) === "flour" ? fd : r.dust + nf * (fd - BASE_FLOUR);
  const dust = Math.round(base * (g.myth ? 3 : 1));                     // еда с мифическим — ×3
  return { name: r.name, dust, sort: g.id, sort_name: g.name, color: g.color, ...(g.myth ? { myth: true } : {}) };
}
type ChickenFeed = { strain: string; count: number };
type ChickenPen = { feed: ChickenFeed[]; ready: number; eggs: number };
const CHICKEN_PEN_READ = "SELECT feed, ready, eggs, rev FROM f_chicken_pen WHERE user = ?";

function consumeChickenFeed(pen: ChickenPen, n: number) {
  pen.feed = pen.feed.filter((item) => {
    const take = Math.min(n, item.count);
    item.count -= take;
    n -= take;
    return item.count > 0;
  });
}

function advanceChickenPen(pen: ChickenPen, t: number) {
  const per = CHICKEN_FEED_PER_EGG, waiting = pen.feed.reduce((sum, item) => sum + item.count, 0);
  if (pen.ready && pen.ready <= t) {
    // Первый цикл уже получил корм при запуске. Дальнейшие используют ожидающие семена.
    const elapsed = 1 + Math.floor((t - pen.ready) / CHICKEN_EGG_SECONDS);
    const fromFeed = Math.min(elapsed - 1, Math.floor(waiting / per));
    pen.eggs += 1 + fromFeed;
    consumeChickenFeed(pen, fromFeed * per);
    if (waiting - fromFeed * per >= per) {
      consumeChickenFeed(pen, per);
      pen.ready += elapsed * CHICKEN_EGG_SECONDS;
    } else pen.ready = 0;
  } else if (!pen.ready && waiting >= per) {
    consumeChickenFeed(pen, per);
    pen.ready = t + CHICKEN_EGG_SECONDS;
  }
  return pen;
}

function readChickenPen(row: any[] | undefined, t: number): ChickenPen {
  return advanceChickenPen({ feed: JSON.parse(row?.[0] || "[]"), ready: Number(row?.[1] || 0), eggs: Number(row?.[2] || 0) }, t);
}
async function chickenPenState(uid: number, t: number) {
  const [row] = await q(CHICKEN_PEN_READ, [uid]);
  const pen = readChickenPen(row, t);
  return { ...pen, started: pen.ready ? pen.ready - CHICKEN_EGG_SECONDS : 0, per_egg: CHICKEN_FEED_PER_EGG };
}

async function changeChickenPen(u: any, change: (pen: ChickenPen, t: number) =>
  { error: string } | { transfer: any; debit?: { strain: string; n: number } }) {
  await q(`INSERT OR IGNORE INTO f_chicken_pen (user)
           SELECT user FROM f_builds WHERE user = ? AND kind = 'chicken_pen'`, [u.id]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await q(CHICKEN_PEN_READ, [u.id]);
    if (!row) return { error: "Сначала построй курятник" };
    const t = now(), pen = readChickenPen(row, t), action = change(pen, t);
    if ("error" in action) return action;
    const debit = action.debit;
    const [saved] = await DB.batch([
      DB.prepare(`UPDATE f_chicken_pen SET feed = ?, ready = ?, eggs = ?, rev = rev + 1
                  WHERE user = ? AND rev = ?
                    AND (? = 0 OR EXISTS (SELECT 1 FROM f_inv WHERE user = ? AND strain = ? AND count - listed >= ?))
                  RETURNING 1`)
        .bind(JSON.stringify(pen.feed), pen.ready, pen.eggs, u.id, Number(row[3]), debit?.n || 0, u.id, debit?.strain || "", debit?.n || 0),
      action.transfer,
    ]);
    if ((saved.results || []).length) return { farm: await farmState(u) };
    const [current] = await q(CHICKEN_PEN_READ, [u.id]);
    if (current && Number(current[3]) === Number(row[3])) return { error: "Столько свободных семян нет" };
  }
  return { error: "Курятник уже обновился. Попробуй ещё раз" };
}

export async function feedChickens(u: any, strain: string, n: number) {
  if (!strain || !Number.isSafeInteger(n) || !n || Math.abs(n) > 100000)
    return { error: "Выбери семена и количество" };
  return changeChickenPen(u, (pen, t) => {
    const item = pen.feed.find((it) => it.strain === strain);
    if (n > 0) {
      if (item) item.count += n;
      else pen.feed.push({ strain, count: n });
      advanceChickenPen(pen, t);
      return { debit: { strain, n }, transfer: DB.prepare("UPDATE f_inv SET count = count - ? WHERE user = ? AND strain = ? AND changes() = 1").bind(n, u.id, strain) };
    }
    if (!item || item.count < -n) return { error: "Столько семян в кормушке уже нет" };
    item.count += n;
    pen.feed = pen.feed.filter((it) => it.count > 0);
    return { transfer: DB.prepare(`INSERT INTO f_inv (user, strain, count, listed)
                  SELECT ?, ?, ?, 0 WHERE changes() = 1
                  ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id, strain, -n) };
  });
}

export async function collectEggs(u: any) {
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length)
    return { error: "Сначала построй амбар, чтобы забрать яйца" };
  return changeChickenPen(u, (pen) => {
    if (!pen.eggs) return { error: "Яиц пока нет" };
    const n = pen.eggs;
    pen.eggs = 0;
    return { transfer: DB.prepare(`INSERT INTO f_barn (user, strain, count)
                  SELECT ?, 'p:egg', ? WHERE changes() = 1
                  ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id, n) };
  });
}

function cropProductKeys(g: Strain) {
  const keys = g.shape === "grain" ? ["p:flour@" + flourKey(g)] : [];
  for (const recipe in RAW_MAIN) if (RAW_MAIN[recipe] === g.shape) keys.push("p:" + recipe + "@" + rawKey(g));
  return keys;
}

function productIds(ids: string[]) { return ids.filter((x) => String(x).startsWith("p:")); }
async function productsFor(ids: string[]) {
  const ss = await strains(productIds(ids).map(sortOf).filter(Boolean)), out: Record<string, any> = { ...PRODUCTS };
  for (const id of productIds(ids)) { const p = productInfo(id, ss); if (p) out[id] = p; }
  return { products: out, sorts: ss };
}
// ячейки (2026-11-16): задание первой ячейки — kind «mill»/«oven» (как раньше), второй и третьей — «mill:1», «mill:2».
// Уровень строения — f_levels (нет строки — одна ячейка). Что списано из амбара — f_jobtake: по нему отмена возвращает сырьё.
const SLOTS_MAX = 3;
function slotKinds(kind: string, lvl: number) { return [kind, kind + ":1", kind + ":2"].slice(0, Math.max(1, Math.min(SLOTS_MAX, lvl))); }
async function levelOf(uid: number, kind: string) { const [r] = await q("SELECT level FROM f_levels WHERE user = ? AND kind = ?", [uid, kind]); return r ? Number(r[0]) : 1; }
async function kitchenOf(uid: number) {
  const builds = (await q("SELECT kind FROM f_builds WHERE user = ?", [uid])).map((r) => String(r[0]));
  const jobs = (await q("SELECT j.kind, j.recipe, j.n, j.started, j.ready, EXISTS(SELECT 1 FROM f_jobtake t WHERE t.user = j.user AND t.slot = j.kind) FROM f_jobs j WHERE j.user = ?", [uid]))
    .map(([kind, recipe, n, started, ready, took]) => ({ kind, recipe, n: Number(n), started: Number(started), ready: Number(ready), ...(Number(took) ? { undo: true } : {}) }));
  const levels: Record<string, number> = {};
  for (const [kind, level] of await q("SELECT kind, level FROM f_levels WHERE user = ?", [uid])) levels[String(kind)] = Number(level);
  return { builds, jobs, levels };
}
// прокачка мельницы или печи: ещё одна ячейка, всего до трёх
const UPGRADES_ON: Record<string, boolean> = { oven: true, mill: false };   // печь — включена (его решение 2026-11-20, со своими рисунками 2 и 3 уровня); мельница — пока нет
export async function upgrade(u: any, kind: string) {
  if (!UPGRADES_ON[kind]) return { error: "Прокачка пока закрыта" };
  const b = BUILDS[kind]; if (!b?.up) return { error: "Это строение не прокачивается" };
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = ?", [u.id, kind])).length) return { error: b.name + " ещё не построена" };
  const lvl = await levelOf(u.id, kind);
  if (lvl >= SLOTS_MAX) return { error: "Больше ячеек не бывает" };
  const price = b.up[lvl - 1];
  if (!(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("upgrade", { kind }), price, u.id, price])).length) return { error: "Не хватает звёздной пыли" };
  await q("INSERT INTO f_levels (user, kind, level) VALUES (?, ?, ?) ON CONFLICT(user, kind) DO UPDATE SET level = excluded.level", [u.id, kind, lvl + 1]);
  return { farm: await farmState(u) };
}
// отменить готовку или помол (его просьба 2026-11-16): сырьё — ровно то, что списали, — возвращается в амбар
export async function uncook(u: any, slot: string) {
  const kind = slot.split(":")[0];
  if (!BUILDS[kind]?.up) return { error: "Нечего отменять" };
  const [j] = await q("SELECT ready FROM f_jobs WHERE user = ? AND kind = ?", [u.id, slot]);
  if (!j) return { error: "Нечего отменять" };
  if (Number(j[0]) <= now()) return { error: "Уже готово — забери в амбар" };
  const took = await q("SELECT strain, n FROM f_jobtake WHERE user = ? AND slot = ?", [u.id, slot]);
  if (!took.length) return { error: "Это загружено до обновления — отменить нельзя, дождись" };
  if (!(await q("DELETE FROM f_jobs WHERE user = ? AND kind = ? AND ready > ? RETURNING 1", [u.id, slot, now()])).length) return { error: "Уже готово — забери в амбар" };
  await DB.batch([
    ...took.map(([id, n]) => DB.prepare("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count").bind(u.id, id, Number(n))),
    DB.prepare("DELETE FROM f_jobtake WHERE user = ? AND slot = ?").bind(u.id, slot)]);
  await blendBarn(u.id, took.map(([id]) => String(id)));
  return { farm: await farmState(u) };
}
export async function build(u: any, kind: string) {
  const b = BUILDS[kind]; if (!b) return { error: "Такого строения нет" };
  await ensureFarm(u);
  if (kind === "shop" && !(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind IN ('mill', 'oven')", [u.id])).length)
    return { error: "Сначала построй мельницу или печь: магазин заказывает блюда" };
  // В одной транзакции покупку получает первый запрос, и только он списывает пыль.
  const [placed] = await DB.batch([
    DB.prepare(`INSERT OR IGNORE INTO f_builds (user, kind, at)
                SELECT user, ?, ? FROM f_farms WHERE user = ? AND dust >= ? RETURNING 1`)
      .bind(kind, now(), u.id, b.price),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND changes() = 1").bind(dustContext("build", { kind }), b.price, u.id),
  ]);
  if (!(placed.results || []).length) {
    if ((await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = ?", [u.id, kind])).length) return { error: "Уже построено" };
    return { error: "Не хватает звёздной пыли" };
  }
  return { farm: await farmState(u) };
}
// загрузить n порций рецепта: ингредиенты списываются из амбара сразу (самые дешёвые подходящие)
export async function cook(u: any, recipe: string, n: number, sort = "") {
  const r = RECIPES[recipe]; if (!r) return { error: "Такого рецепта нет" };
  const b = BUILDS[r.kind], k = Math.max(1, Math.min(b.max, Math.round(n) || 1));
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = ?", [u.id, r.kind])).length) return { error: b.name + " ещё не построена" };
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length) return { error: "Сначала нужен амбар: блюдам негде лежать" };
  const busy = new Set((await q("SELECT kind FROM f_jobs WHERE user = ? AND (kind = ? OR kind LIKE ?)", [u.id, r.kind, r.kind + ":%"])).map((x) => String(x[0])));
  const slot = slotKinds(r.kind, await levelOf(u.id, r.kind)).find((x) => !busy.has(x));
  if (!slot) return { error: b.name + " занята" };
  let barn = await q("SELECT strain, count FROM f_barn WHERE user = ? AND count > 0", [u.id]);
  const ss = await strains(barn.map((x) => x[0]).filter((x) => !String(x).startsWith("p:")));
  if (recipe === "flour") {                                             // мокрые колосья мельница не берёт, пока не просохнут
    const wet: Record<string, number> = {}; for (const w of await wetOf(u.id)) wet[w.strain] = (wet[w.strain] || 0) + w.n;
    const before = barn.filter(([id]) => ss[id]?.shape === "grain").reduce((a, [, c]) => a + Number(c), 0);
    barn = barn.map(([id, c]) => [id, Number(c) - (wet[String(id)] || 0)]).filter(([, c]) => Number(c) > 0);
    const after = barn.filter(([id]) => ss[id]?.shape === "grain").reduce((a, [, c]) => a + Number(c), 0);
    if (after < k && before >= k) return { error: "Колосья ещё сохнут после ливня — смолоть можно, когда просохнут" };
  }
  const plan: [string, number][] = [];
  const flourDust = (id: string) => productInfo(id, ss)?.dust || BASE_FLOUR;
  // сорт: мельница мелет один сорт колосьев, печь берёт муку одного сорта; без сорта — как раньше (старая «p:flour»)
  const main = RAW_MAIN[recipe], hon = !!r.needs["p:honey"], sorted = hon || recipe === "flour" || !!r.needs["p:flour"] || !!main;
  // медовые блюда помнят мёд (его правка 2026-11-18: «глазурь такого цвета, какого мёд»): сорт блюда — мёд «h:…»; мука в них — любая, самая дешёвая
  const ingredient = hon ? "honey" : !main && recipe !== "flour" && r.needs["p:flour"] ? "flour" : "";
  const ingredientDust = hon ? honeyDust : flourDust;
  if (ingredient && !sort) {
    const groups = new Map<string, { count: number; total: number }>();
    for (const [id, n] of barn) {
      if (recipeOf(id) !== ingredient || (hon && !sortOf(id).startsWith("h:"))) continue;
      const key = baseSort(sortOf(id)), group = groups.get(key) || { count: 0, total: 0 };
      group.count += Number(n);
      group.total += Number(n) * ingredientDust(id);
      groups.set(key, group);
    }
    sort = [...groups].filter(([, v]) => v.count >= r.needs["p:" + ingredient] * k)
      .sort(([, a], [, b]) => a.total / a.count - b.total / b.count)[0]?.[0] || "";
  }
  if (ingredient) sort = baseSort(sort);
  if (main && !(sort && sort.startsWith("r:"))) {           // суп, похлёбка, чай, джем: сорт главного сырья; не выбран — самый дешёвый, которого хватает
    const by: Record<string, number> = {}, price: Record<string, number> = {};
    for (const [id, c] of barn) { const g = ss[id]; if (g?.shape !== main) continue; const key = rawKey(g); by[key] = (by[key] || 0) + Number(c); price[key] = Math.min(price[key] ?? g.dust, g.dust); }
    const opts = Object.keys(by).filter((x) => by[x] >= r.needs[main] * k).sort((a, c) => price[a] - price[c]);
    sort = opts[0] || "";
  }
  if (recipe === "flour" && !sort) {                          // не выбран — берём тот, которого хватает и который дешевле
    const opts = barn.filter(([id, c]) => Number(c) >= k && ss[id]?.shape === "grain")
      .sort((a, c) => ss[a[0]].dust - ss[c[0]].dust);
    if (opts.length) sort = String(opts[0][0]);
  }
  for (const [need, per] of Object.entries(r.needs)) {
    let left = per * k;
    const fit = barn.filter(([id]) => need === "p:flour" ? (recipeOf(id) === "flour" && (hon || baseSort(sortOf(id)) === sort)) : need === "p:honey" ? recipeOf(id) === "honey" && baseSort(sortOf(id)) === sort : need.startsWith("p:") ? id === need
      : recipe === "flour" && sort ? id === sort : need === main ? !!ss[id] && ss[id].shape === need && rawKey(ss[id]) === sort : ss[id] && ss[id].shape === need)
      .sort((a, c) => need === "p:flour" ? flourDust(a[0]) - flourDust(c[0])
        : (!sorted ? (ss[c[0]]?.myth ? 1 : 0) - (ss[a[0]]?.myth ? 1 : 0) : 0) || (ss[a[0]]?.dust || honeyDust(a[0])) - (ss[c[0]]?.dust || honeyDust(c[0])));   // мифическое — в дело первым; мёд — самый дешёвый
    for (const [id, have] of fit) { const take = Math.min(left, Number(have)); if (take > 0) { plan.push([id, take]); left -= take; } }
    if (left > 0) return { error: "Не хватает продуктов в амбаре" };
  }
  const done: [string, number][] = [];
  for (const [id, take] of plan) {                       // списываем; если что-то успели забрать параллельно — возвращаем
    if ((await q("UPDATE f_barn SET count = count - ? WHERE user = ? AND strain = ? AND count >= ? RETURNING 1", [take, u.id, id, take])).length) done.push([id, take]);
    else { for (const [id2, t2] of done) await q("UPDATE f_barn SET count = count + ? WHERE user = ? AND strain = ?", [t2, u.id, id2]); return { error: "Не хватает продуктов в амбаре" }; }
  }
  const t = now();
  let outputSort = recipe === "flour" && ss[sort] ? flourKey(ss[sort]) : sort;
  if (ingredient && sort) {
    const total = plan.reduce((sum, [id, n]) => recipeOf(id) === ingredient ? sum + ingredientDust(id) * n : sum, 0);
    const count = r.needs["p:" + ingredient], baseline = hon ? HONEY_PRICE[2] : BASE_FLOUR;
    const dust = (r.dust - count * baseline) * (parseFlour(sort).myth ? 3 : 1) + Math.round(total / k);
    if (dust !== productInfo("p:" + recipe + "@" + sort, ss)?.dust) outputSort += ":d" + dust;
  }
  if (!(await q("INSERT OR IGNORE INTO f_jobs (user, kind, recipe, n, started, ready) VALUES (?, ?, ?, ?, ?, ?) RETURNING 1", [u.id, slot, sorted && sort ? recipe + "@" + outputSort : !sorted && plan.some(([id]) => ss[id]?.myth) ? recipe + "@" + plan.find(([id]) => ss[id]?.myth)![0] : recipe, k, t, t + r.min * 60 * k])).length) {
    for (const [id2, t2] of done) await q("UPDATE f_barn SET count = count + ? WHERE user = ? AND strain = ?", [t2, u.id, id2]);
    return { error: b.name + " занята" };
  }
  await DB.batch([DB.prepare("DELETE FROM f_jobtake WHERE user = ? AND slot = ?").bind(u.id, slot),
                  ...done.map(([id, n]) => DB.prepare("INSERT INTO f_jobtake (user, slot, strain, n) VALUES (?, ?, ?, ?) ON CONFLICT(user, slot, strain) DO UPDATE SET n = n + excluded.n").bind(u.id, slot, id, n))]);
  return { farm: await farmState(u) };
}
// ---------- магазин: заказы на блюда (его решения 2026-11-15) ----------
// Магазин покупается за пыль. У каждого своя доска из трёх заказов: простой, сложный и особый. Заказ — несколько блюд
// по рецептам (сорт муки неважен); платит пылью в 1,5 / 1,7 / 2 раза больше, чем стоят эти блюда. Срок — от суток до трёх
// (простой — сутки, сложный — двое, особый — трое; его правка 2026-11-15);
// выполнил — новый заказ через полчаса, срок вышел — сразу новый. Раз в сутки можно заменить неудобный заказ.
// общий ритм (его решение 2026-11-17): простой и сложный заказы меняются раз в сутки, особый — раз в двое. Заказ висит свой срок;
// сдал — новый придёт, когда этот срок закончится; не сдал — в конце срока сменится на другой. Замена «Другой заказ» срок не сдвигает.
// простой — дважды в сутки, каждые 12 часов (его решение 2026-11-19)
const ORDER_FOR = [DAY / 2, DAY, 2 * DAY], ORDER_X = [1.5, 1.5, 2], ORDER_TIER = ["Простой", "Сложный", "Особый"];   // названия вернул по его просьбе
// сложный — ×1,5 цены блюд, особый (дорогие блюда) — ×2
// простой заказ (его правка 2026-11-15): категория — «Хлеб», «Пироги», «Похлёбка»… («~pie»); подходит любое блюдо категории любого сорта,
// какие именно отдать — выбирает игрок. Награда — ×1,5 от самого дешёвого блюда категории: дешёвое отдать выгодно, дорогое — в убыток.
export const ORDER_CATS: Record<string, { name: string; r: string[] }> = {
  bread: { name: "Хлеб", r: ["bread"] }, bun: { name: "Булочки", r: ["bun"] }, soup: { name: "Похлёбка", r: ["soup", "stew"] },
  pie: { name: "Пироги", r: ["pie", "pumpkin"] }, tea: { name: "Чай", r: ["tea"] }, jam: { name: "Джем", r: ["jam"] }, flour: { name: "Мука", r: ["flour"] },
  omelet: { name: "Омлет", r: ["omelet"] },
  honey: { name: "Медовое", r: ["honeycake", "honeytea", "honeypie", "honeycandy", "honeypumpkin"] },
};
function anyOf(r: string) { return r.startsWith("~") ? (ORDER_CATS[r.slice(1)] || { r: [] }).r : []; }
function orderFits(r: string, recipe: string) { return r.startsWith("~") ? anyOf(r).includes(recipe) : r === recipe; }
// Новый заказ не должен повторять старый (его жалоба 2026-11-16 «заказы не заменяются»: при малом выборе блюд случай
// раз за разом выдавал тот же заказ). Сначала ищем другой набор блюд, потом хотя бы другое количество.
// Заказы разные всегда (его правка 2026-11-18): новый не берёт блюд прежнего заказа этой строки и блюд из других заказов на доске,
// пока есть из чего выбирать. other — блюда остальных заказов доски.
function orderRecipes(items: any[]) { return items.flatMap((it) => String(it.r).startsWith("~") ? anyOf(String(it.r)) : [String(it.r)]); }
function genOrder(slot: number, builds: string[], old?: string, ok?: Cook, other: string[] = []) {
  const oldItems = old && old !== "[]" ? JSON.parse(old) : [], avoid = new Set([...other, ...orderRecipes(oldItems)]);
  if (!oldItems.length) return genOrder1(slot, builds, ok, avoid);
  const key = (items: any[]) => items.map((it) => it.r).sort().join(","), oldKey = key(oldItems);
  let alt = null;
  for (let i = 0; i < 16; i++) {
    const g = genOrder1(slot, builds, ok, avoid); if (!g) return null;
    if (key(g.items) !== oldKey) return g;
    if (!alt && JSON.stringify(g.items) !== old) alt = g;
  }
  return alt || genOrder1(slot, builds, ok, avoid);
}
// Заказ — только на блюда из растений, которые у игрока открыты (его правка 2026-11-16: джем без кактуса — нельзя; но и не
// «что уже готово лежит» — магазин должен оставаться трудным). Открыто — всё, что когда-либо было в мешке (строки f_inv не
// удаляются, как в справочнике), плюс то, что растёт на грядке или лежит сырьём в амбаре.
const ORDER_INGREDIENT_BUILD: Record<string, string> = { "p:honey": "hive", "p:egg": "chicken_pen" };
async function canCook(uid: number) {
  const inv = await q("SELECT strain FROM f_inv WHERE user = ? UNION SELECT crop FROM f_plots WHERE user = ? UNION SELECT strain FROM f_barn WHERE user = ? AND strain NOT LIKE 'p:%'", [uid, uid, uid]);
  // strains() отдаёт и все сорта станции — форму берём только у своих
  const ids = inv.map((r) => String(r[0])), ss = await strains(ids), mine = ids.map((i) => ss[i]).filter(Boolean);
  const shapes = new Set(mine.map((g) => g.shape));
  const has = (need: string) => !!ORDER_INGREDIENT_BUILD[need] || shapes.has(need === "p:flour" ? "grain" : need);
  // какие сорта блюда игроку открыты: у выпечки — по сорту муки из его колосьев, у супа/похлёбки/чая/джема — по главному сырью
  const grades = (k: string) => {
    const main = RAW_MAIN[k], out = new Set<number>();
    if (RECIPES[k].needs["p:honey"]) return [];                        // медовые — сорт мёда в особых заказах не просим
    for (const g of mine) {
      if (main && g.shape === main) out.add(parseFlour(rawKey(g)).grade);
      else if (!main && g.shape === "grain" && (k === "flour" || RECIPES[k].needs["p:flour"])) out.add(parseFlour(flourKey(g)).grade);
    }
    return [...out];
  };
  return { ok: (k: string) => Object.keys(RECIPES[k].needs).every(has), grades };
}
type Cook = Awaited<ReturnType<typeof canCook>>;
// Сорт в особом заказе (его решение 2026-11-16): «не ниже первого сорта» или «высшего сорта» — только из открытых игроку сортов.
// Сорт блюда — из ключа «g:/r:<расцветка>:<сорт>»; блюдо без сорта — второй сорт.
function dishGrade(id: string) { const k = sortOf(id); return k.startsWith("g:") || k.startsWith("r:") || k.startsWith("h:") ? parseFlour(k).grade : 2; }
function gradeDust(k: string, grade: number) { return productInfo("p:" + k + "@" + (RAW_MAIN[k] ? "r:" : "g:") + "sun:" + grade, {})?.dust || RECIPES[k].dust; }
const GRADE_REQ = ["высшего сорта", "не ниже первого сорта"];
const HONEY_ORDER_P = 0.65;   // медовое блюдо — в сложном и особом заказе лишь иногда (его решение 2026-11-18: «не в каждом особом»)
function genOrder1(slot: number, builds: string[], cook?: Cook, avoid: Set<string> = new Set()) {
  const ok = cook?.ok;
  const can = Object.keys(RECIPES).filter((k) => !k.startsWith("gemdust") && k !== "brew" && builds.includes(RECIPES[k].kind) && !(k === "flour" && builds.includes("oven")) && (!ok || ok(k))
    && Object.keys(RECIPES[k].needs).every((need) => !ORDER_INGREDIENT_BUILD[need] || builds.includes(ORDER_INGREDIENT_BUILD[need])));   // мука — только пока нет печи
  if (!can.length) return null;
  if (slot === 0) {
    let cats = Object.keys(ORDER_CATS).filter((c) => ORDER_CATS[c].r.some((k) => can.includes(k)));   // хоть одно блюдо категории игроку по силам
    if (!cats.length) return null;
    const fresh = cats.filter((c) => !ORDER_CATS[c].r.some((k) => avoid.has(k))); if (fresh.length) cats = fresh;   // не та категория, что была, и не блюда других заказов
    const c = cats[Math.floor(Math.random() * cats.length)], n = 2 + Math.floor(Math.random() * 3), cheap = Math.min(...ORDER_CATS[c].r.filter((k) => can.includes(k)).map((k) => RECIPES[k].dust));
    return { items: [{ r: "~" + c, n }], reward: Math.max(10, Math.round(n * cheap * ORDER_X[0] / 5) * 5) };
  }
  const r = Math.random, isHon = (k: string) => !!RECIPES[k].needs["p:honey"];
  let base = r() < HONEY_ORDER_P ? can : can.filter((k) => !isHon(k)); if (!base.length) base = can;
  const fresh = base.filter((k) => !avoid.has(k)); if (fresh.length >= 2) base = fresh;   // блюда, которых нет в других заказах и в прежнем
  const pool = slot === 2 ? base.slice().sort((a, b) => RECIPES[b].dust - RECIPES[a].dust).slice(0, Math.max(3, Math.ceil(base.length / 2))) : base;
  const types = Math.min(pool.length, slot === 0 ? 1 + Math.floor(r() * 2) : slot === 1 ? 2 + Math.floor(r() * 2) : 3);
  // не больше одного медового блюда в заказе (его решение 2026-11-18: иначе особый почти всегда просил два медовых — мёд захватывал заказы)
  const pick: string[] = [];
  for (const k of pool.slice().sort(() => r() - 0.5)) { if (pick.length >= types) break; if (isHon(k) && pick.some(isHon)) continue; pick.push(k); }
  const items = pick.map((k) => ({ r: k, n: slot === 0 ? 1 + Math.floor(r() * 3) : slot === 1 ? 2 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2) }));
  if (slot === 2 && cook) for (const it of items as any[]) {          // особый: блюдо нужного сорта, если игроку открыт сорт выше второго
    const gs = cook.grades(it.r).filter((g) => g < 2);
    if (gs.length) it.g = gs[Math.floor(r() * gs.length)];
  }
  const sum = items.reduce((a, it: any) => a + it.n * (it.g != null ? gradeDust(it.r, it.g) : RECIPES[it.r].dust), 0);
  return { items, reward: Math.max(10, Math.round(sum * ORDER_X[slot] / 5) * 5) };
}
async function ordersOf(uid: number, builds: string[]) {
  if (!builds.includes("shop")) return null;
  const t = now(), rows = new Map((await q("SELECT slot, items, reward, until, ready FROM f_orders WHERE user = ?", [uid])).map((r) => [Number(r[0]), r]));
  const out = []; let ok: Cook | undefined;
  for (let slot = 0; slot < 3; slot++) {
    let row = rows.get(slot), items = row ? JSON.parse(String(row[1])) : [];
    const oldSimple = slot === 0 && items.length && !(String(items[0].r).startsWith("~") && ORDER_CATS[String(items[0].r).slice(1)]);   // простой заказ прежнего вида — сразу на новый
    const stale = !row || oldSimple || (items.length && Number(row[3]) <= t) || (!items.length && Number(row[4]) <= t);
    if (stale) {
      ok ??= await canCook(uid);
      const other = [...rows.entries()].filter(([k]) => k !== slot).flatMap(([, rr]) => orderRecipes(JSON.parse(String(rr[1]))));
      const g = genOrder(slot, builds, row && items.length ? String(row[1]) : undefined, ok, other); if (!g) continue;
      await q("INSERT OR REPLACE INTO f_orders (user, slot, items, reward, until, ready) VALUES (?, ?, ?, ?, ?, ?)", [uid, slot, JSON.stringify(g.items), g.reward, t + ORDER_FOR[slot], t]);
      row = [slot, JSON.stringify(g.items), g.reward, t + ORDER_FOR[slot], t]; items = g.items; rows.set(slot, row);
    }
    out.push({ slot, tier: ORDER_TIER[slot], items: items.map((it: any) => ({ recipe: it.r, n: it.n, ...(it.g != null ? { grade: it.g } : {}),
                                                             name: String(it.r).startsWith("~") ? (ORDER_CATS[String(it.r).slice(1)]?.name || it.r) : (RECIPES[it.r]?.name || it.r) + (it.g != null ? ", " + GRADE_REQ[it.g] : ""),
                                                             ...(String(it.r).startsWith("~") ? { pick: true, fits: anyOf(it.r) } : {}) })),
               reward: Number(row![2]), until: Number(row![3]), ready: Number(row![4]) });
  }
  const day = Math.floor((t + TZ) / DAY);
  return { list: out, skip_left: (await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?", [uid, "ordskip:" + day])).length ? 0 : 1 };
}
export async function fulfil(u: any, slot: number, pick?: Record<string, number>) {   // pick — что именно отдать в простой заказ (выбирает игрок)
  await ensureFarm(u);
  const t = now(), [row] = await q("SELECT items, reward, until FROM f_orders WHERE user = ? AND slot = ?", [u.id, slot]);
  const items = row ? JSON.parse(String(row[0])) : [];
  if (!row || !items.length) return { error: "Заказа пока нет" };
  if (Number(row[2]) <= t) return { error: "Срок заказа вышел" };
  const barn = await q("SELECT strain, count FROM f_barn WHERE user = ? AND count > 0 AND strain LIKE 'p:%'", [u.id]);
  const prices = (await productsFor(barn.map((x) => String(x[0])))).products;
  const plan: [string, number][] = [];
  const fits = (it: any, id: string) => orderFits(it.r, recipeOf(id)) && (it.g == null || dishGrade(id) <= it.g);
  // игрок сам выбирает, какие блюда отдать — в простом (его решение 2026-11-15), а с 2026-11-16 и в сложном и особом
  if (pick && typeof pick === "object") {
    const have = new Map(barn.map((x) => [String(x[0]), Number(x[1])])), sum = items.map(() => 0);
    for (const [id, k0] of Object.entries(pick)) {
      const k = Math.max(0, Math.floor(Number(k0) || 0)); if (!k) continue;
      const i = items.findIndex((it: any) => fits(it, id));
      if (i < 0) return { error: items.some((it: any) => orderFits(it.r, recipeOf(id))) ? "Это блюдо не подходит по сорту" : "Это блюдо в заказе не нужно" };
      if ((have.get(id) || 0) < k) return { error: "Таких блюд в амбаре нет" };
      plan.push([id, k]); sum[i] += k;
    }
    const bad = items.findIndex((it: any, i: number) => sum[i] !== Number(it.n));
    if (bad >= 0) return { error: "Нужно выбрать ровно " + items[bad].n + (items.length > 1 ? ": " + (RECIPES[items[bad].r]?.name || "").toLowerCase() : "") };
  } else if (items.length === 1 && String(items[0].r).startsWith("~")) return { error: "Выбери, какие блюда отдать" };
  else
  for (const it of items) {                                  // берём сначала самые дешёвые блюда этого рецепта
    let left = Number(it.n);
    for (const [id, c] of barn.filter((x) => fits(it, String(x[0])) && !plan.some((p) => p[0] === String(x[0]) && p[1] >= Number(x[1]))).sort((a, b) => (prices[String(a[0])]?.dust || 0) - (prices[String(b[0])]?.dust || 0))) {
      const take = Math.min(left, Number(c)); if (take > 0) { plan.push([String(id), take]); left -= take; }
    }
    if (left > 0) return { error: "Не хватает блюд: " + (RECIPES[it.r]?.name || it.r).toLowerCase() + (it.g != null ? ", " + GRADE_REQ[it.g] : "") };
  }
  if (!(await q("DELETE FROM f_orders WHERE user = ? AND slot = ? AND items = ? RETURNING 1", [u.id, slot, String(row[0])])).length) return { error: "Заказ уже сдан" };
  const done: [string, number][] = [];
  for (const [id, k] of plan) {
    if ((await q("UPDATE f_barn SET count = count - ? WHERE user = ? AND strain = ? AND count >= ? RETURNING 1", [k, u.id, id, k])).length) { done.push([id, k]); continue; }
    for (const [id2, k2] of done) await q("UPDATE f_barn SET count = count + ? WHERE user = ? AND strain = ?", [k2, u.id, id2]);   // не вышло — всё вернуть
    await q("INSERT OR REPLACE INTO f_orders (user, slot, items, reward, until, ready) VALUES (?, ?, ?, ?, ?, ?)", [u.id, slot, String(row[0]), Number(row[1]), Number(row[2]), t]);
    return { error: "Не хватает блюд в амбаре" };
  }
  await DB.batch([DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?").bind(dustContext("station_order", { slot, items: done }), Number(row[1]), u.id),
                  DB.prepare("INSERT INTO f_orders (user, slot, items, reward, until, ready) VALUES (?, ?, '[]', 0, 0, ?)").bind(u.id, slot, Math.min(Number(row[2]), t + ORDER_FOR[slot]))]);   // новый — в конце срока сданного (старые длинные сроки — не дольше нового ритма)
  await logFeed("order", u.id, null, null, Number(row[1]));
  return { dust: Number(row[1]), farm: await farmState(u) };
}
export async function skipOrder(u: any, slot: number) {
  await ensureFarm(u);
  const t = now(), day = Math.floor((t + TZ) / DAY);
  const [cur] = await q("SELECT items, until, ready FROM f_orders WHERE user = ? AND slot = ?", [u.id, slot]);
  if (cur && String(cur[0]) === "[]" && Number(cur[2]) > t) return { error: "Заказа пока нет — новый придёт позже" };   // ждём следующий по ритму: заменой его не поторопить
  const live = cur && String(cur[0]) !== "[]" && Number(cur[1]) > t;   // заменяем живой заказ — срок остаётся прежним, ритм не сбивается
  if (!(await q("INSERT INTO f_evlog (user, kind, at) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?) RETURNING 1", [u.id, "ordskip:" + day, t, u.id, "ordskip:" + day])).length)
    return { error: "Заменить заказ можно раз в сутки" };
  const other = (await q("SELECT items FROM f_orders WHERE user = ? AND slot != ?", [u.id, slot])).flatMap((rr) => orderRecipes(JSON.parse(String(rr[0]))));
  const { builds } = await kitchenOf(u.id), g = genOrder(slot, builds, cur ? String(cur[0]) : undefined, await canCook(u.id), other);
  if (!g) return { error: "Нет блюд для заказа" };
  await q("INSERT OR REPLACE INTO f_orders (user, slot, items, reward, until, ready) VALUES (?, ?, ?, ?, ?, ?)", [u.id, slot, JSON.stringify(g.items), g.reward, live ? Math.min(Number(cur[1]), t + ORDER_FOR[slot]) : t + ORDER_FOR[slot], t]);
  return { farm: await farmState(u) };
}
// звёздный уголь в печь (его идея 2026-11-15): один уголь из амбара — всё, что сейчас печётся, готово сразу
export async function stoke(u: any, slot = "oven") {
  if (slot.split(":")[0] !== "oven") return { error: "Уголь — только в печь" };
  const [j] = await q("SELECT ready FROM f_jobs WHERE user = ? AND kind = ?", [u.id, slot]);
  if (!j) return { error: "В печи ничего не печётся" };
  if (Number(j[0]) <= now()) return { error: "Уже готово — забери в амбар" };
  if (!(await q("UPDATE f_barn SET count = count - 1 WHERE user = ? AND strain = 'p:coal' AND count >= 1 RETURNING 1", [u.id])).length) return { error: "В амбаре нет звёздного угля" };
  await q("UPDATE f_jobs SET ready = ? WHERE user = ? AND kind = ?", [now(), u.id, slot]);
  return { farm: await farmState(u) };
}
export async function collect(u: any, kind: string) {
  const [j] = await q("SELECT recipe, n, ready FROM f_jobs WHERE user = ? AND kind = ?", [u.id, kind]);
  if (!j) return { error: "Нечего забирать" };
  if (Number(j[2]) > now()) return { error: "Ещё не готово" };
  const r = RECIPES[recipeOf(String(j[0]))], n = Number(j[1]), pts = (r?.points || 0) * n;
  const writes = [
    DB.prepare("DELETE FROM f_jobs WHERE user = ? AND kind = ? AND recipe = ? AND n = ? AND ready = ? RETURNING 1").bind(u.id, kind, j[0], n, j[2]),
    DB.prepare(`INSERT INTO f_barn (user, strain, count) SELECT ?, ?, ? WHERE changes() = 1
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id, "p:" + j[0], n),
  ];
  if (pts) writes.push(DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1").bind(u.id, nameOf(u), pts, "Лунная ферма", now()));
  writes.push(DB.prepare("DELETE FROM f_jobtake WHERE user = ? AND slot = ? AND changes() = 1").bind(u.id, kind));
  const [claimed] = await DB.batch(writes);
  if (!claimed.results?.length) return { error: "Уже забрано" };
  await blendBarn(u.id, ["p:" + j[0]]);
  return { recipe: j[0], n, points: pts, farm: await farmState(u) };
}

export async function unlock(u: any, requested?: unknown) {
  if (requested !== undefined && (typeof requested !== "number" || !Number.isInteger(requested) || requested < 3 || requested >= PLOTS_MAX))
    return { error: "Грядка не найдена" };
  await ensureFarm(u);
  const [[dust, unlocked]] = await q("SELECT dust, unlocked FROM f_farms WHERE user = ?", [u.id]);
  const n = typeof requested === "number" ? requested : Number(unlocked);
  if (n < unlocked) return { already: true, farm: await farmState(u) };
  if (n >= PLOTS_MAX) return { error: "Все грядки открыты" };
  if (n > unlocked) return { error: "Сначала открой предыдущую грядку" };
  const price = PLOT_PRICE[n];
  if (Number(dust) < price) return { error: "Не хватает звёздной пыли", dust: Number(dust) };
  const [done] = await q(`UPDATE f_farms SET dust_context = ?, dust = dust - ?, unlocked = unlocked + 1
    WHERE user = ? AND unlocked = ? AND dust >= ? RETURNING unlocked`,
    [dustContext("unlock_bed", { bed: n + 1 }), price, u.id, n, price]);
  if (!done) {
    const [[balance, opened]] = await q("SELECT dust, unlocked FROM f_farms WHERE user = ?", [u.id]);
    if (Number(opened) > n) return { already: true, farm: await farmState(u) };
    return { error: "Не хватает звёздной пыли", dust: Number(balance) };
  }
  return { farm: await farmState(u) };
}

export async function openGifts(u: any) {
  const [[sum]] = await q("SELECT COALESCE(SUM(dust), 0) FROM f_gifts WHERE to_user = ? AND opened = 0", [u.id]);
  await DB.batch([
    DB.prepare("UPDATE f_gifts SET opened = 1 WHERE to_user = ? AND opened = 0").bind(u.id),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?").bind(dustContext("open_gifts"), Number(sum), u.id),
  ]);
  return { dust: Number(sum), farm: await farmState(u) };
}

// ---------- соседи ----------
// Соседи видны под тем же именем, что в «Звёздном зале» (как их показывает бот); хозяин и анонимные — скрыты.
// Наружу уходит только случайный номер участка (pub), а не номер аккаунта.
// Порядок — по звёздной пыли на руках, пыль видна у каждого (его просьба 2026-11-15).
export async function neighbors(u: any, hidden: number[]) {
  const not = hidden.length ? ` AND f.user NOT IN (${hidden.map(() => "?").join(",")})` : "";
  const rows = await q(`SELECT f.pub, p.name, p.title, p.avatar, f.dust,
                          (SELECT COUNT(*) FROM f_given g WHERE g.from_user = ? AND g.to_user = f.user AND g.day = ?)
                        FROM f_farms f JOIN g_profiles p ON p.user = f.user
                        WHERE f.user != ?${not} ORDER BY f.dust DESC LIMIT 30`, [u.id, today(), u.id, ...hidden]);
  // своя строка (его просьба 2026-11-16): видеть себя в рейтинге по пыли — место среди всех видимых соседей
  const [me] = await q(`SELECT p.name, p.title, p.avatar, f.dust, (SELECT COUNT(*) FROM f_farms f2 JOIN g_profiles p2 ON p2.user = f2.user
                          WHERE f2.user != ? AND f2.dust > f.dust${not.replaceAll("f.user", "f2.user")}) FROM f_farms f LEFT JOIN g_profiles p ON p.user = f.user WHERE f.user = ?`, [u.id, ...hidden, u.id]);
  return { me: me ? { name: me[0] || nameOf(u), title: me[1] || "", avatar: me[2] ? `/avatar/${me[2]}` : null, dust: Number(me[3]) || 0, place: Number(me[4]) + 1 } : null,
           neighbors: rows.map(([pub, name, title, avatar, dust, given]) => ({ pub, name, title, avatar: avatar ? `/avatar/${avatar}` : null, dust: Number(dust) || 0, gifted: Number(given) > 0 })),
           gifts_left: await giftsLeft(u.id), gifts_per_day: GIFTS_PER_DAY };
}

// сколько подарков игрок ещё может оставить сегодня
async function giftsLeft(uid: number) {
  const [[sent]] = await q("SELECT COUNT(*) FROM f_given WHERE from_user = ? AND day = ?", [uid, today()]);
  return Math.max(0, GIFTS_PER_DAY - Number(sent));
}

// ---------- вид фермы: цвет крыш (его решение 2026-11-15) ----------
// Каждый цвет покупается один раз за ✦300, между купленными — бесплатно; оранжевый — у всех с начала. Гости видят цвет хозяина.
export const ROOF_PRICE = 300;
export const ROOF_COLORS: Record<string, string> = { orange: "Оранжевая", amber: "Янтарная", red: "Красная", blue: "Синяя", green: "Зелёная", purple: "Фиолетовая", teal: "Бирюзовая", slate: "Графитовая" };
async function roofOf(uid: number) { const r = await q("SELECT roof FROM f_style WHERE user = ?", [uid]); const k = r.length ? String(r[0][0]) : ""; return ROOF_COLORS[k] ? k : "orange"; }
// Украшения двора (его решение 2026-11-19: «куда богатым тратить пыль» — начинаем с декораций; готовые места, не свободная расстановка).
// Забор, дорожка и площадка у печи — по одному варианту на место (первый в списке — бесплатный, как было); мелочи — каждая сама по себе,
// купленную можно спрятать. Купленное хранится навсегда (f_decor), выбор — в f_yard. Гости видят то же, что хозяин.
export const YARD: Record<string, { name: string; items: Record<string, { name: string; price: number }> }> = {
  fence: { name: "Забор", items: { wood: { name: "Деревянный", price: 0 }, vine: { name: "Дерево с плющом", price: 3000 }, white: { name: "Белый штакетник", price: 3000 },
                                   hedge: { name: "Живая изгородь", price: 3000 }, stone: { name: "Каменный", price: 3000 }, brick: { name: "Красный кирпич", price: 3000 },
                                   pillars: { name: "Столбы с фонарями", price: 3000 }, moon: { name: "Лунный забор", price: 3000 } } },
  path:  { name: "Дорожка", items: { dirt: { name: "Утоптанная", price: 0 }, stone: { name: "Каменные плиты", price: 2000 }, steps: { name: "Камни-ступеньки", price: 2000 }, brick: { name: "Кирпичная", price: 2000 },
                                     mossy: { name: "Старые камни со мхом", price: 2000 }, cobble: { name: "Мощёная", price: 2000 }, glow: { name: "Светящиеся плиты", price: 2000 },
                                     moon: { name: "Лунная дорожка", price: 2000 } } },
  ground: { name: "Двор вокруг грядок", items: { dirt: { name: "Утоптанная земля", price: 0 }, stone: { name: "Каменные плиты", price: 2500 },
                                                 brick: { name: "Кирпичный", price: 2500 }, mossy: { name: "Старые камни со мхом", price: 2500 }, cobble: { name: "Мощёный", price: 2500 },
                                                 glow: { name: "Светящиеся плиты", price: 2500 }, moon: { name: "Лунный", price: 2500 } } },   // его просьба 2026-11-19: варианты «как дорожки» вокруг грядок
  plaza: { name: "Площадка у печи", items: { none: { name: "Пусто", price: 0 }, birdbath: { name: "Чаша для птиц", price: 600 }, flowerbed: { name: "Круглая клумба", price: 800 },
                                             statue: { name: "Статуя звездочёта", price: 2000 }, fountain: { name: "Фонтан", price: 3000 },
                                             column: { name: "Фонтан-колонна", price: 2200 }, lily: { name: "Фонтан с кувшинками", price: 2600 }, tiered: { name: "Ярусный фонтан", price: 3500 },
                                             crystal: { name: "Хрустальный фонтан", price: 4000 }, starfount: { name: "Фонтан звездочёта", price: 5000 } } },
  scare: { name: "Пугало", items: { none: { name: "Без пугала", price: 0 }, classic: { name: "Пугало в белой рубахе", price: 400 }, straw: { name: "Пугало в соломенной шляпе", price: 400 },
                                    crow: { name: "Пугало с вороной", price: 500 }, witch: { name: "Пугало-ведьма", price: 600 }, pumpkin: { name: "Пугало-тыква", price: 600 } } },
  bits:  { name: "Мелочи", items: { hay: { name: "Сено", price: 300 }, birdhouse: { name: "Скворечник", price: 400 }, vane: { name: "Флюгер-петух", price: 500 },
                                    planters: { name: "Ящики с цветами", price: 600 }, fireflies: { name: "Светлячки", price: 1000 },
                                    arch: { name: "Арка из роз", price: 1500 } } },
};
// что из украшений уже открыто игрокам (его решение 2026-11-19: сначала только заборы, все платные по ✦3000); остальное — на стенде
export const YARD_ON = ["fence", "path", "ground"];   // открыто игрокам: заборы ✦3000, дорожки ✦2000, двор ✦2500 — его решения 2026-11-19
const WINTER_TREE_SLOT = "winter-tree";
const WINTER_TREE_DEFAULT = "none:0:0:0";
const validWinterTree = (item: string) => /^(none|classic|ice|color|candy|ribbon|red|gold|silver|blue|sky|mint|emerald|purple|pink|copper|aurora|cranberry|sunset|twilight):(0|1|frost|rainbow|berry):(0|1|flake|bow)(?::(0|1|frost|rainbow|berry))?$/.test(item);

async function yardOf(uid: number) {
  const set = new Map((await q("SELECT slot, item FROM f_yard WHERE user = ?", [uid])).map((r) => [String(r[0]), String(r[1])]));
  const owned = new Set((await q("SELECT item FROM f_decor WHERE user = ? AND kind = 'yard'", [uid])).map((r) => String(r[0])));
  const y: any = {};
  for (const sl of ["fence", "path", "ground", "plaza", "scare"]) { const k = set.get(sl) || "", first = Object.keys(YARD[sl].items)[0]; y[sl] = YARD_ON.includes(sl) && YARD[sl].items[k] && (k === first || owned.has(sl + ":" + k)) ? k : first; }
  y.bits = YARD_ON.includes("bits") ? Object.keys(YARD.bits.items).filter((k) => owned.has("bits:" + k) && set.get("bit:" + k) !== "off") : [];
  const winterTree = set.get(WINTER_TREE_SLOT) || WINTER_TREE_DEFAULT;
  y.winter_tree = validWinterTree(winterTree) ? winterTree : WINTER_TREE_DEFAULT;
  return { yard: y, yard_owned: [...owned] };
}
async function decorView(uid: number) {
  const owned = (await q("SELECT item FROM f_decor WHERE user = ? AND kind = 'roof'", [uid])).map((r) => String(r[0]));
  return { roof: await roofOf(uid), roofs_owned: ["orange", ...owned.filter((k) => k !== "orange" && ROOF_COLORS[k])], roof_price: ROOF_PRICE, roof_colors: ROOF_COLORS,
           ...(await yardOf(uid)), yard_list: Object.fromEntries(Object.entries(YARD).filter(([k]) => YARD_ON.includes(k))) };
}
export async function setDecor(u: any, slot: string, item: string, on: boolean) {
  if (slot === WINTER_TREE_SLOT) {
    if (!winterAt(now())) return { error: "Зимний сезон уже завершён" };
    if (!validWinterTree(item)) return { error: "Такого украшения нет" };
    await q(`INSERT INTO f_yard (user, slot, item) VALUES (?, ?, ?)
             ON CONFLICT(user, slot) DO UPDATE SET item = excluded.item WHERE f_yard.item <> excluded.item`, [u.id, slot, item]);
    return { farm_patch: { kind: WINTER_TREE_SLOT, item } };
  }
  const S = YARD_ON.includes(slot) ? YARD[slot] : undefined, it = S && S.items[item];
  if (!it) return { error: "Такого украшения нет" };
  await ensureFarm(u);
  const key = slot + ":" + item, free = it.price === 0;
  const has = free || (await q("SELECT 1 FROM f_decor WHERE user = ? AND kind = 'yard' AND item = ?", [u.id, key])).length > 0;
  if (!has) {   // сперва «занять» покупку, потом списать: два одновременных нажатия не спишут дважды; не хватило пыли — покупка снимается
    const claim = await q("INSERT OR IGNORE INTO f_decor (user, kind, item, at) VALUES (?, 'yard', ?, ?) RETURNING 1", [u.id, key, now()]);
    if (claim.length && !(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("buy_decor", { slot, item }), it.price, u.id, it.price])).length) {
      await q("DELETE FROM f_decor WHERE user = ? AND kind = 'yard' AND item = ?", [u.id, key]);
      return { error: "Не хватает звёздной пыли" };
    }
  }
  if (slot === "bits") await q("INSERT INTO f_yard (user, slot, item) VALUES (?, ?, ?) ON CONFLICT(user, slot) DO UPDATE SET item = excluded.item", [u.id, "bit:" + item, on ? "on" : "off"]);
  else await q("INSERT INTO f_yard (user, slot, item) VALUES (?, ?, ?) ON CONFLICT(user, slot) DO UPDATE SET item = excluded.item", [u.id, slot, item]);
  return { bought: !has, farm: await farmState(u) };
}
export async function setRoof(u: any, color: string) {
  if (!ROOF_COLORS[color]) return { error: "Такого цвета нет" };
  await ensureFarm(u);
  const has = color === "orange" || (await q("SELECT 1 FROM f_decor WHERE user = ? AND kind = 'roof' AND item = ?", [u.id, color])).length > 0;
  if (!has) {
    if (!(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("buy_roof", { color }), ROOF_PRICE, u.id, ROOF_PRICE])).length) return { error: "Не хватает звёздной пыли" };
    await q("INSERT OR IGNORE INTO f_decor (user, kind, item, at) VALUES (?, 'roof', ?, ?)", [u.id, color, now()]);
  }
  await q("INSERT INTO f_style (user, roof) VALUES (?, ?) ON CONFLICT(user) DO UPDATE SET roof = excluded.roof", [u.id, color]);
  return { bought: !has, farm: await farmState(u) };
}

export async function visit(u: any, pub: string) {
  const [f] = await q(`SELECT f.user, f.unlocked, p.name, p.title, s.started, s.harvest
    FROM f_farms f LEFT JOIN g_profiles p ON p.user = f.user
    LEFT JOIN f_sacks s ON s.user = f.user AND s.claimed IS NULL WHERE f.pub = ?`, [pub]);
  if (!f || Number(f[0]) === u.id) return { error: "Участок не найден" };
  const plots = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [f[0]]);
  const by = new Map(plots.map((p) => [Number(p[0]), p]));
  const vin = Number((await q("SELECT COUNT(DISTINCT item) FROM g_items WHERE user = ? AND game = 'farm' ", [f[0]]))[0][0]);
  const given = (await q("SELECT 1 FROM f_given WHERE from_user = ? AND to_user = ? AND day = ?", [u.id, f[0], today()])).length > 0;
  const shop = await q("SELECT strain, listed FROM f_inv WHERE user = ? AND listed > 0", [f[0]]);
  const stall = (await q("SELECT item, listed FROM f_stall WHERE user = ? AND listed > 0", [f[0]])).filter((r) => dgOpen() || String(r[0]) !== "p:fert");   // удобрение на прилавке гостям не видно, пока подземелье закрыто
  const ii = await itemInfo(stall.map((r) => String(r[0]))), own = await ownPrices(Number(f[0]));
  const res: any = { pub, name: f[2] || "Сосед", title: f[3] || "Ученик звёзд", unlocked: Number(f[1]), vinyls: vin, gifted: given, roof: await roofOf(Number(f[0])), ...(await yardOf(Number(f[0]))),
           plots: await (async () => { const ev = await plotEvents(Number(f[0])); return Array.from({ length: PLOTS_MAX }, (_, i) => plotView(by.get(i), i, Number(f[1]), ev[i])); })(), now: now(),
           rain_until: await rainUntil(), weather: weatherView(now()), showers: showersIn(now() - 3 * DAY, now() + DAY), dry_limit: DRY_LIMIT, gifts_left: await giftsLeft(u.id), gifts_per_day: GIFTS_PER_DAY,
           ...(await kitchenOf(Number(f[0]))),
           stall: stall.map(([item, n]) => ({ item: String(item), count: Number(n), price: ii.info[String(item)] ? sellerPrice(stallPrice(ii.info[String(item)].dust), own[String(item)]) : 0 })).filter((x) => x.price),
           ...(await monoView(Number(f[0]))), products: ii.products, ...(await (async () => {
             const ss = { ...ii.strains, ...(await strains([...plots.map((p) => p[1]), ...shop.map((x) => x[0])])) };
             return { strains: ss, shop: shop.map(([strain, n]) => ({ strain, count: Number(n), price: ss[strain] ? sellerPrice(ss[strain].price!, own["s:" + strain]) : 0 })) };
           })()), bonuses: BONUSES };
  const center = res.plots[4];
  if (f[4] != null && Number(f[4]) <= res.now && res.now < Number(f[4]) + SACK_TIME &&
      !by.has(4) && !center.crater && !center.coal && !center.burning)
    res.sack = { harvest: !!Number(f[5]), until: Number(f[4]) + SACK_TIME };
  // Только ферма хозяина канала (g_meta «owner»): его первое странное растение гости видят ростком, пока он его не соберёт
  // (его решение 2026-11-19: «не хочу, чтобы заранее видели, во что оно вырастает; только на этот первый раз; остальных не касается»).
  // После первого сбора (f_evlog «odd:reaped») — как есть.
  const ownerId = String((await q("SELECT value FROM g_meta WHERE key = 'owner'"))[0]?.[0] || "");
  if (ownerId && String(f[0]) === ownerId && !(await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = 'odd:reaped' LIMIT 1", [f[0]])).length)
    res.plots = res.plots.map((v: any) => v.crop && res.strains[v.crop]?.odd ? { ...v, veil: 1 } : v);
  return res;
}

// ---------- лавка ----------
// delta > 0 — выставить столько семян, < 0 — снять с продажи. Выставить можно не больше, чем есть.
export async function list(u: any, strain: string, delta: number) {
  if (CROPS[strain] && !CROPS[strain].odd) return { error: "Семена станции не продаются — только выведенные сорта" };   // странное — можно
  const d = Math.max(-1000, Math.min(1000, Math.round(delta) || 0));
  const ch = await q("UPDATE f_inv SET listed = MAX(0, MIN(count, listed + ?)) WHERE user = ? AND strain = ? AND listed != MAX(0, MIN(count, listed + ?)) RETURNING 1", [d, u.id, strain, d]);
  if (ch.length && d > 0) await logFeed("list", u.id, null, strain, d);
  return { farm: await farmState(u) };
}

// ---------- сундук: лишние семена (2026-11-14) ----------
// delta > 0 — убрать в сундук из инвентаря (выставленные на продажу не трогаем), < 0 — достать обратно.
export async function chestMove(u: any, strain: string, delta: number) {
  await ensureFarm(u);
  const d = Math.max(-100000, Math.min(100000, Math.round(delta) || 0));
  if (!strain || !d) return { farm: await farmState(u) };
  if (d > 0) {
    if (!(await q("UPDATE f_inv SET count = count - ? WHERE user = ? AND strain = ? AND count - listed >= ? RETURNING 1", [d, u.id, strain, d])).length)
      return { error: "В инвентаре столько нет" };
    await q("INSERT INTO f_chest (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count", [u.id, strain, d]);
  } else {
    const k = -d;
    if (!(await q("UPDATE f_chest SET count = count - ? WHERE user = ? AND strain = ? AND count >= ? RETURNING 1", [k, u.id, strain, k])).length)
      return { error: "В сундуке столько нет" };
    await q("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, ?, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count", [u.id, strain, k]);
  }
  return { farm: await farmState(u) };
}

// семена → звёздная пыль (его просьба 2026-11-14): 40% цены семени — базовые дешевле, чем у станции (купить и распылить невыгодно)
export const SEED_DUST = 0.4;
// поколение в распыл не идёт (его решение 2026-11-18): оно растёт без предела, и семена быстрых гибридов стоили в пыли вдвое дороже урожая.
// В лавках между игроками цена семени прежняя, с поколением.
export const seedDust = (st: Strain) => Math.max(1, Math.floor((st.base ? st.cost || 1 : (st.price || 1) - (st.gen || 0) * 2) * SEED_DUST));
export async function seedsToDust(u: any, strain: string, n: number, from = "inv") {
  await ensureFarm(u);
  const st = (await strains([strain]))[strain];
  if (!st) return { error: "Таких семян нет" };
  const k = Math.max(1, Math.min(100000, Math.round(n) || 1)), got = k * seedDust(st);
  const ok = from === "chest"
    ? await q("UPDATE f_chest SET count = count - ? WHERE user = ? AND strain = ? AND count >= ? RETURNING 1", [k, u.id, strain, k])
    : await q("UPDATE f_inv SET count = count - ? WHERE user = ? AND strain = ? AND count - listed >= ? RETURNING 1", [k, u.id, strain, k]);
  if (!ok.length) return { error: from === "chest" ? "В сундуке столько нет" : "Столько свободных семян нет" };
  await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("seeds_to_dust", { item: strain, from, quantity: k, unitPrice: seedDust(st) }), got, u.id]);
  return { dust: got, farm: await farmState(u) };
}

// ---------- прилавок: урожай и продукты игрокам (2026-11-14) ----------
// Цена — в полтора раза больше, чем дать пыль в амбаре: распылить — самое невыгодное, продать — выгоднее, еда — ещё выгоднее.
const STALL_MARKUP = 1.5;
export const stallPrice = (dust: number) => Math.max(1, Math.ceil(dust * STALL_MARKUP));
// продавец может сам двигать цену в небольших пределах (его просьба 2026-11-14): 70–130% от цены игры
const PRICE_LO = 0.7, PRICE_HI = 1.3;
export const priceRange = (base: number) => [Math.max(1, Math.floor(base * PRICE_LO)), Math.max(1, Math.ceil(base * PRICE_HI))];
const sellerPrice = (base: number, own: any) => { const [lo, hi] = priceRange(base), p = Number(own); return own == null || !p ? base : Math.max(lo, Math.min(hi, Math.round(p))); };
async function ownPrices(uid: number) { const m: Record<string, number> = {}; for (const [i, p] of await q("SELECT item, price FROM f_prices WHERE user = ?", [uid])) m[String(i)] = Number(p); return m; }
// ключ цены: семена — «s:<сорт>», товар прилавка — его код (у сорта семена и урожай — разные товары с разной ценой)
export async function setPrice(u: any, item: string, price: number, kind = "item") {
  await ensureFarm(u);
  let b = 0;
  if (kind === "seed") { const st = (await strains([item]))[item]; if (st && !st.base) b = st.price!; }
  else { const ii = (await itemInfo([item])).info[item]; if (ii) b = stallPrice(ii.dust); }
  if (!b) return { error: "Такого товара нет" };
  const p = sellerPrice(b, price), key = (kind === "seed" ? "s:" : "") + item;
  if (p === b) await q("DELETE FROM f_prices WHERE user = ? AND item = ?", [u.id, key]);
  else await q("INSERT INTO f_prices (user, item, price) VALUES (?, ?, ?) ON CONFLICT(user, item) DO UPDATE SET price = excluded.price", [u.id, key, p]);
  return { farm: await farmState(u) };
}
async function itemInfo(ids: string[]) {         // сорт или продукт → { name, dust }
  const ss = await strains(ids.filter((x) => !x.startsWith("p:"))), pr = await productsFor(ids), out: Record<string, any> = {};
  for (const id of ids) out[id] = id.startsWith("p:") ? pr.products[id] : ss[id];
  return { info: out, strains: { ...ss, ...pr.sorts }, products: pr.products };
}
export async function listItem(u: any, item: string, delta: number, selected?: unknown) {
  const d = Math.max(-1000, Math.min(1000, Math.round(delta) || 0));
  await ensureFarm(u);
  if (selected !== undefined || (item && d > 0)) {
    const list = selected === undefined ? [{ strain: item, n: d }] : selected;
    if (!Array.isArray(list) || !list.length ||
      list.some((x) => typeof x?.strain !== "string" || !x.strain || x.strain.length > 80 ||
        !Number.isSafeInteger(x.n) || x.n < 1) ||
      new Set(list.map((x) => x.strain)).size !== list.length) return { error: "Некорректный выбор для лавки" };
    const selection = JSON.stringify(list);
    const [moved] = await DB.batch([
      DB.prepare(`WITH wanted AS MATERIALIZED (
        SELECT value ->> 'strain' AS item, value ->> 'n' AS n FROM json_each(?)
      ), available AS MATERIALIZED (
        SELECT COUNT(*) AS n FROM wanted JOIN f_barn b
        ON b.user = ? AND b.strain = wanted.item AND b.count >= wanted.n
      ) UPDATE f_barn SET count = count - wanted.n FROM wanted
      WHERE user = ? AND strain = wanted.item AND (SELECT n FROM available) = ? RETURNING strain`)
        .bind(selection, u.id, u.id, list.length),
      DB.prepare(`INSERT INTO f_stall (user, item, listed)
        SELECT ?, value ->> 'strain', value ->> 'n' FROM json_each(?) WHERE changes() = ?
        ON CONFLICT(user, item) DO UPDATE SET listed = listed + excluded.listed`)
        .bind(u.id, selection, list.length),
    ]);
    if (!moved.results?.length) return { error: "В амбаре столько нет" };
    for (const entry of list) await logFeed("list", u.id, null, entry.strain, entry.n);
  } else if (item && d < 0) {                                               // с прилавка обратно в амбар
    const k = -d;
    if (!(await q("UPDATE f_stall SET listed = listed - ? WHERE user = ? AND item = ? AND listed >= ? RETURNING 1", [k, u.id, item, k])).length)
      return { error: "На прилавке столько нет" };
    await q("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count", [u.id, item, k]);
    await blendBarn(u.id, [item]);
  }
  return { farm: await farmState(u) };
}
async function buyItem(u: any, seller: number, pub: string, item: string, myName: string, n: number, expectedPrice?: number) {
  if (item === "p:fert" && !dgOpen()) return { error: "Такого товара нет" };
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length) return { error: "Урожай и продукты кладут в амбар — сначала построй его" };
  const it = (await itemInfo([item])).info[item];
  if (!it) return { error: "Такого товара нет" };
  const [override] = await q("SELECT price FROM f_prices WHERE user = ? AND item = ?", [seller, item]);
  const priceOverride = override ? Number(override[0]) : null;
  const unitPrice = sellerPrice(stallPrice(it.dust), priceOverride);
  if (expectedPrice != null && unitPrice !== expectedPrice) return { error: "Цена изменилась. Проверь новую цену.", market_changed: true };
  const price = n * unitPrice;
  if (!Number.isSafeInteger(price) || price < 1) return { error: "Слишком большая сумма покупки" };
  // Резервируем весь лот и проводим расчёт в одной транзакции, как при покупке семян.
  const [stock] = await DB.batch([
    DB.prepare(`UPDATE f_stall SET listed = listed - ?1
      WHERE user = ?2 AND item = ?3 AND listed >= ?1
        AND EXISTS (SELECT 1 FROM f_farms WHERE user = ?4 AND dust >= ?5)
        AND (SELECT price FROM f_prices WHERE user = ?2 AND item = ?3) IS ?6
      RETURNING listed`).bind(n, seller, item, u.id, price, priceOverride),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND changes() = 1")
      .bind(dustContext("market_buy_item", { item, seller, n, unitPrice }), price, u.id),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ? AND changes() = 1")
      .bind(dustContext("market_sell_item", { item, buyer: u.id, n, unitPrice }), price, seller),
    DB.prepare(`INSERT INTO f_barn (user, strain, count) SELECT ?, ?, ? WHERE changes() = 1
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id, item, n),
    DB.prepare(`INSERT INTO f_sales (seller, buyer_name, strain, price, at)
      SELECT ?, ?, ?, ?, ? WHERE changes() = 1`).bind(seller, myName, item, price, now()),
  ]);
  const sale = stock.results[0];
  if (!sale) {
    const [wallet] = await q("SELECT dust FROM f_farms WHERE user = ?", [u.id]);
    if (Number(wallet?.[0]) < price) return { error: "Не хватает звёздной пыли" };
    return { error: "Цена или остаток изменились. Проверь предложение.", market_changed: true };
  }
  await blendBarn(u.id, [item]);
  await logFeed("buy", u.id, seller, item, n).catch((e) => console.error("item purchase feed", e));
  if (item.includes("@") && !/@[grh]:/.test(item)) NORM_MEM.delete(u.id);
  return { ok: true, price, remaining: Number(sale.listed), ...(await visit(u, pub)), farm: await farmState(u) };
}

async function buyListedSeeds(u: any, seller: number, pub: string, strain: string, myName: string, n: number, unitPrice: number, override: number | null) {
  const price = n * unitPrice;
  if (!Number.isSafeInteger(price) || price < 1) return { error: "Слишком большая сумма покупки" };
  const t = now();
  // D1 выполняет пакет в одной транзакции. Если первая команда не забрала товар,
  // changes() оставляет баланс, инвентарь и продажи без изменений.
  const [stock] = await DB.batch([
    DB.prepare(`UPDATE f_inv SET count = count - ?1, listed = listed - ?1
      WHERE user = ?2 AND strain = ?3 AND listed >= ?1 AND count >= ?1
        AND EXISTS (SELECT 1 FROM f_farms WHERE user = ?4 AND dust >= ?5)
        AND (SELECT price FROM f_prices WHERE user = ?2 AND item = 's:' || ?3) IS ?6
      RETURNING listed`).bind(n, seller, strain, u.id, price, override),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND changes() = 1")
      .bind(dustContext("market_buy_seed", { item: strain, seller, n, unitPrice }), price, u.id),
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ? AND changes() = 1")
      .bind(dustContext("market_sell_seed", { item: strain, buyer: u.id, n, unitPrice }), price, seller),
    DB.prepare(`INSERT INTO f_inv (user, strain, count, listed) SELECT ?, ?, ?, 0 WHERE changes() = 1
      ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count`).bind(u.id, strain, n),
    DB.prepare(`INSERT INTO f_sales (seller, buyer_name, strain, price, at)
      SELECT ?, ?, ?, ?, ? WHERE changes() = 1`).bind(seller, myName, strain, price, t),
    DB.prepare(`DELETE FROM f_evlog WHERE user = ?1 AND kind = ?2 AND changes() = 1
      AND EXISTS (SELECT 1 FROM f_inv WHERE user = ?1 AND strain = ?3 AND count = ?4)`)
      .bind(u.id, SEED_DROP_KEY + strain, strain, n),
  ]);
  const sale = stock.results[0];
  if (!sale) {
    const [wallet] = await q("SELECT dust FROM f_farms WHERE user = ?", [u.id]);
    if (Number(wallet?.[0]) < price) return { error: "Не хватает звёздной пыли" };
    return { error: "Цена или остаток изменились. Проверь предложение.", market_changed: true };
  }
  await logFeed("buy", u.id, seller, strain, n).catch((e) => console.error("seed purchase feed", e));
  return { ok: true, price, remaining: Number(sale.listed), ...(await visit(u, pub)), farm: await farmState(u) };
}

export async function buy(u: any, pub: string, strain: string, myName: string, kind = "seed", expectedPrice?: number, n = 1) {
  if (!Number.isSafeInteger(n) || n < 1) return { error: "Укажи количество товара" };
  if (n !== 1 && (pub === ANOM_PUB || strain === "anomaly")) return { error: "Этот товар покупается по одному" };
  if (pub === ANOM_PUB) return strain === "anomaly" ? buyAnomaly(u, expectedPrice) : { error: "Такого товара нет" };
  const [f] = await q("SELECT user FROM f_farms WHERE pub = ?", [pub]);
  if (!f || Number(f[0]) === u.id) return { error: "Лавка не найдена" };
  if (kind === "item") { await ensureFarm(u); return buyItem(u, Number(f[0]), pub, strain, myName, n, expectedPrice); }
  if (CROPS[strain] && !CROPS[strain].odd) return { error: "Такого товара нет" };
  const s = (await strains([strain]))[strain];
  if (!s) return { error: "Такого товара нет" };
  await ensureFarm(u);
  const full = strain === "anomaly" && (await oddHeld(u.id)) >= ODD_PER_USER;
  if (full && !(await oddEvictable(u.id))) return { error: ODD_FULL };
  const seller = Number(f[0]);
  const [override] = await q("SELECT price FROM f_prices WHERE user = ? AND item = ?", [seller, "s:" + strain]);
  const priceOverride = override ? Number(override[0]) : null;
  const price = sellerPrice(s.price!, priceOverride);
  if (expectedPrice != null && price !== expectedPrice) return { error: "Цена изменилась. Проверь новую цену.", market_changed: true };
  if (strain !== "anomaly") return buyListedSeeds(u, seller, pub, strain, myName, n, price, priceOverride);
  if (!(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("market_buy_seed", { item: strain, seller: Number(f[0]) }), price, u.id, price])).length)
    return { error: "Не хватает звёздной пыли" };
  // товар забирает ровно один покупатель; не вышло — пыль возвращаем
  const [sale] = await q("UPDATE f_inv SET count = count - 1, listed = listed - 1 WHERE user = ? AND strain = ? AND listed > 0 RETURNING listed", [f[0], strain]);
  if (!sale) {
    await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("market_refund", { item: strain, seller: Number(f[0]) }), price, u.id]);
    return { error: "Уже раскупили", market_changed: true };
  }
  const evicted = full && (await oddEvict(u.id));                          // третье — сначала пропадает одно старое, потом приходит новое
  await DB.batch([
    DB.prepare("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?").bind(dustContext("market_sell_seed", { item: strain, buyer: u.id }), price, f[0]),
    clearDropBeforePurchase(u.id, strain),
    DB.prepare(`INSERT INTO f_inv (user, strain, count, listed) VALUES (?, ?, 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1`).bind(u.id, strain),
    DB.prepare("INSERT INTO f_sales (seller, buyer_name, strain, price, at) VALUES (?, ?, ?, ?, ?)").bind(f[0], myName, strain, price, now()),
  ]);
  await logFeed("buy", u.id, Number(f[0]), strain);
  if (strain === "anomaly") await oddFresh(u.id);                          // купленное у игрока — тоже «свежее»
  return { ok: true, price, remaining: Number(sale[0]), odd_evicted: evicted, ...(await visit(u, pub)), farm: await farmState(u) };
}

// справочник: все сорта, которые у игрока когда-либо были (строки инвентаря не удаляются — в т.ч. посаженные и проданные)
export async function book(u: any) {
  await ensureFarm(u);
  const rows = await q("SELECT strain FROM f_inv WHERE user = ?", [u.id]);
  const ss = await strains(rows.map((r) => r[0]));
  return { strains: Object.values(ss), bonuses: BONUSES };
}

const HERBARIUM_COLUMNS = "s.id, s.name, s.genes, s.created, o.breeder, p.name AS breeder_name, o.mutation, o.parent_a, o.parent_b";
function herbariumEntry([id, title, genes, created, uid, breeder, mutation, a, b]: any[], hidden: number[]) {
  return {
    ...view({ id, name: title, ...JSON.parse(genes) }),
    harvest_cards_enabled: CARD_DROPS_OUTSIDE_STRANGE_ROOM,
    created, breeder: !hidden.includes(Number(uid)) ? breeder || null : null,
    mutation: mutation || null, parents: a && b ? [a, b] : null,
  };
}

// Гербарий: все выведенные сорта, включая те, которых у игрока никогда не было.
const HERBARIUM_SEARCH_COUNTS = new Map<string, { revision: number; total: number }>();
export async function herbarium(options: { search?: unknown; mode?: unknown; page?: unknown; shape?: unknown }, hidden: number[]) {
  const { search, mode, page, shape } = options;
  const size = 20;
  const query = String(search ?? "").trim().slice(0, 80).toLocaleLowerCase("ru").replace(/ё/g, "е");
  const text = query.replace(/[!%_]/g, "!$&"), firstCapital = text.charAt(0).toLocaleUpperCase("ru") + text.slice(1);
  const name = "REPLACE(REPLACE(s.name, 'ё', 'е'), 'Ё', 'Е')";
  let where = "COALESCE(json_extract(s.genes, '$.myth'), 0) = 0";
  const args: any[] = [];
  if (text) {
    where += ` AND (${name} LIKE ? ESCAPE '!' OR ${name} LIKE ? ESCAPE '!' OR s.id LIKE ? ESCAPE '!')`;
    args.push(`%${text}%`, `%${firstCapital}%`, `${text.startsWith("h") ? "" : "h"}${text}%`);
  }
  const species = typeof shape === "string" && SHAPES.includes(shape) ? shape : "";
  if (species) {
    where += " AND json_extract(s.genes, '$.shape') = ?";
    args.push(species);
  }
  const selected = typeof mode === "string" && mode.startsWith("color:") ? mode.slice(6) : "";
  const color = COLORS.includes(selected) || selected === "anomaly" ? selected : "";
  if (color) {
    where += " AND json_extract(s.genes, '$.color') = ?";
    args.push(color);
  }
  let order = mode === "oldest" ? "s.created ASC, s.id ASC" : "s.created DESC, s.id DESC";
  if (mode === "price_asc" || mode === "price_desc") {
    const p = SEED_PRICE;
    const price = `MAX(${p.minimum}, ROUND(json_extract(s.genes, '$.dust') * ${p.dust}
      + json_extract(s.genes, '$.vinyl') * ${p.vinyl}
      + CASE WHEN COALESCE(json_extract(s.genes, '$.bonus'), '') <> '' THEN ${p.bonus} ELSE 0 END
      + json_extract(s.genes, '$.gen') * ${p.generation}))`;
    order = `${price} ${mode === "price_asc" ? "ASC" : "DESC"}, ${order}`;
  }
  const from = "FROM f_strains s LEFT JOIN f_strain_origin o ON o.strain = s.id";
  let total: number;
  if (!query) {
    const filters = ["shape <> '*'"];
    const values = [];
    if (species) { filters.push("shape = ?"); values.push(species); }
    if (color) { filters.push("color = ?"); values.push(color); }
    const [[count]] = await q(`SELECT COALESCE(SUM(n), 0) FROM f_herbarium_counts WHERE ${filters.join(" AND ")}`, values);
    total = Number(count);
  } else {
    const [[revision]] = await q("SELECT n FROM f_herbarium_counts WHERE shape = '*' AND color = '*'");
    const key = JSON.stringify([query, species, color]);
    const cached = HERBARIUM_SEARCH_COUNTS.get(key);
    if (cached?.revision === revision) total = cached.total;
    else {
      const [[count]] = await q(`SELECT COUNT(*) FROM f_strains s WHERE ${where}`, args);
      total = Number(count);
      if (HERBARIUM_SEARCH_COUNTS.size >= 128) HERBARIUM_SEARCH_COUNTS.clear();
      HERBARIUM_SEARCH_COUNTS.set(key, { revision, total });
    }
  }
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(pages, Math.max(1, Math.trunc(Number(page)) || 1));
  const rows = await q(`SELECT ${HERBARIUM_COLUMNS}
    ${from} LEFT JOIN g_profiles p ON p.user = o.breeder WHERE ${where}
    ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, size, (current - 1) * size]);
  return { total, pages, page: current, entries: rows.map((row) => herbariumEntry(row, hidden)) };
}

export async function herbariumStrain(id: unknown, hidden: number[]) {
  if (typeof id !== "string") return null;
  if (Object.hasOwn(CROPS, id)) return { ...view(CROPS[id]), harvest_cards_enabled: CARD_DROPS_OUTSIDE_STRANGE_ROOM,
    created: null, breeder: null, mutation: null, parents: null };
  if (!/^h[0-9a-f]{10}$/.test(id)) return null;
  const [row] = await q(`SELECT ${HERBARIUM_COLUMNS}
    FROM f_strains s LEFT JOIN f_strain_origin o ON o.strain = s.id LEFT JOIN g_profiles p ON p.user = o.breeder
    WHERE s.id = ? AND COALESCE(json_extract(s.genes, '$.myth'), 0) = 0`, [id]);
  return row ? herbariumEntry(row, hidden) : null;
}

export async function herbariumLineage(id: unknown) {
  if (typeof id !== "string" || !/^h[0-9a-f]{10}$/.test(id)) return null;
  const rows = await q(`WITH RECURSIVE lineage(id) AS (
    SELECT id FROM f_strains WHERE id = ? AND COALESCE(json_extract(genes, '$.myth'), 0) = 0
    UNION
    SELECT o.parent_a_id FROM lineage l JOIN f_strain_origin o ON o.strain = l.id WHERE o.parent_a_id IS NOT NULL
    UNION
    SELECT o.parent_b_id FROM lineage l JOIN f_strain_origin o ON o.strain = l.id WHERE o.parent_b_id IS NOT NULL
  )
  SELECT l.id, s.name, json_extract(s.genes, '$.gen'), o.mutation, o.parent_a, o.parent_a_id, o.parent_b, o.parent_b_id
  FROM lineage l LEFT JOIN f_strains s ON s.id = l.id LEFT JOIN f_strain_origin o ON o.strain = l.id`, [id]);
  if (!rows.length) return null;
  return { root: id, nodes: rows.flatMap(([key, name, gen, mutation, parentA, parentAId, parentB, parentBId]) => {
    const base = CROPS[key];
    if (base) return [{ id: base.id, name: base.name, gen: base.gen, base: true, mutation: null, parents: [] }];
    if (!name) return [];
    return [{ id: key, name, gen, base: false, mutation, parents: [
      { id: parentAId, name: parentA }, { id: parentBId, name: parentB },
    ].filter((parent) => parent.name) }];
  }) };
}

// рынок: все семена, выставленные игроками (кроме своих). Наружу — публичное имя продавца и номер участка (pub), не аккаунт.
export async function market(u: any, hidden: number[], exact?: unknown, seedPage?: unknown, category?: unknown) {
  if (category != null && category !== "seed" && category !== "crop" && category !== "food" && category !== "fert")
    return { error: "Раздел лавки не найден" };
  const strain = typeof exact === "string" && /^h[0-9a-f]{10}$/.test(exact) ? exact : "";
  if (exact != null && !strain) return { offers: [], items: [], strains: {}, products: {}, bonuses: BONUSES };
  if (!strain && (category === "crop" || category === "food" || category === "fert")) {
    return { offers: [], ...await marketItems(u.id, hidden, category), bonuses: BONUSES };
  }
  const filter = typeof seedPage === "string" ? /^(\d+):(\d+)$/.exec(seedPage) : null;
  const cursor = filter ? [Number(filter[1]), Number(filter[2])] : [];
  if (typeof seedPage === "string" && (!filter || cursor.some((value) => !Number.isSafeInteger(value) || value <= 0)))
    return { error: "Обнови предложения лавки" };
  const paged = !strain && (category === "seed" || seedPage === true || cursor.length > 0);
  const size = 30;
  const rows = paged
    ? await q(`SELECT i.user, f.pub, i.strain, i.listed, p.name, pr.price, i.offer_id FROM (
        SELECT user, strain, listed, rowid AS offer_id FROM f_inv
        WHERE listed > 0 AND user != ? ${cursor.length ? "AND listed >= ? AND (listed, rowid) > (?, ?)" : ""}
        ORDER BY listed, rowid LIMIT ?
      ) i JOIN f_farms f ON f.user = i.user
      LEFT JOIN g_profiles p ON p.user = i.user LEFT JOIN f_prices pr ON pr.user = i.user AND pr.item = 's:' || i.strain
      ORDER BY i.listed, i.offer_id`, [u.id, ...(cursor.length ? [cursor[0], ...cursor] : []), size + 1])
    : await q(`SELECT i.user, f.pub, i.strain, i.listed, p.name, pr.price FROM f_inv i JOIN f_farms f ON f.user = i.user
      LEFT JOIN g_profiles p ON p.user = i.user LEFT JOIN f_prices pr ON pr.user = i.user AND pr.item = 's:' || i.strain
      WHERE i.listed > 0 AND i.user != ? ${strain ? "AND i.strain = ?" : ""} LIMIT 200`, strain ? [u.id, strain] : [u.id]);
  let next_seed_page: string | null = null;
  if (paged && rows.length > size) {
    rows.pop();
    const last = rows[rows.length - 1];
    next_seed_page = last[3] + ":" + last[6];
  }
  const ss = await strains(rows.map((r) => r[2]));
  const offers = rows.map(([uid, pub, strain, n, name, own]) => ({ pub, strain, count: Number(n), price: ss[strain] ? sellerPrice(ss[strain].price!, own) : 0,
                                                               seller: hidden.includes(Number(uid)) ? "Сосед" : name || "Сосед" }))
    .filter((o) => ss[o.strain]).sort((a, b) => b.price - a.price);
  if (strain) return { offers, items: [], strains: ss, products: {}, bonuses: BONUSES };
  if (cursor.length) return { offers, items: [], strains: ss, products: {}, bonuses: BONUSES, next_seed_page };
  const an = await anomalyLive();                                // ночная аномалия — среди семян игроков, на случайном месте
  if (an) { ss.anomaly = view(CROPS.anomaly); offers.splice(fnv(an.key) % (offers.length + 1), 0, { pub: ANOM_PUB, strain: "anomaly", count: 1, price: an.price, seller: an.seller }); }
  if (category === "seed") return { offers, items: [], strains: ss, products: {}, bonuses: BONUSES, next_seed_page };
  const goods = await marketItems(u.id, hidden);
  return { offers, ...goods, strains: { ...ss, ...goods.strains }, bonuses: BONUSES, next_seed_page };
}

async function marketItems(user: number, hidden: number[], category?: "crop" | "food" | "fert") {
  const filter = category === "crop" ? "AND (s.item NOT LIKE 'p:%' OR s.item = 'p:eye')"
    : category === "food" ? "AND s.item LIKE 'p:%' AND s.item NOT IN ('p:eye','p:fert')"
      : category === "fert" ? "AND s.item = 'p:fert'" : "";
  const st = await q(`SELECT s.user, f.pub, s.item, s.listed, p.name, pr.price FROM f_stall s JOIN f_farms f ON f.user = s.user
                      LEFT JOIN g_profiles p ON p.user = s.user LEFT JOIN f_prices pr ON pr.user = s.user AND pr.item = s.item
                      WHERE s.listed > 0 AND s.user != ? AND (? OR s.item != 'p:fert') ${filter} LIMIT 300`, [user, dgOpen() ? 1 : 0]);   // удобрение на рынке пока не показываем (2026-11-19)
  const ii = await itemInfo(st.map((r) => String(r[2])));
  const items = st.map(([uid, pub, item, n, name, own]) => ({ pub, item: String(item), count: Number(n), price: ii.info[String(item)] ? sellerPrice(stallPrice(ii.info[String(item)].dust), own) : 0,
                                                          seller: hidden.includes(Number(uid)) ? "Сосед" : name || "Сосед" })).filter((o) => o.price);
  return { items, strains: ii.strains, products: ii.products };
}

export async function salesSeen(u: any) {
  await q("UPDATE f_sales SET seen = 1 WHERE seller = ? AND seen = 0", [u.id]);
  return { farm: await farmState(u) };
}

export async function gift(u: any, pub: string, myName: string) {
  const [f] = await q("SELECT user FROM f_farms WHERE pub = ?", [pub]);
  if (!f || Number(f[0]) === u.id) return { error: "Участок не найден" };
  const [[sent]] = await q("SELECT COUNT(*) FROM f_given WHERE from_user = ? AND day = ?", [u.id, today()]);
  if (Number(sent) >= GIFTS_PER_DAY) return { error: `Сегодня уже ${GIFTS_PER_DAY} подарков — приходи завтра` };
  const ins = await q("INSERT OR IGNORE INTO f_given (from_user, to_user, day) VALUES (?, ?, ?) RETURNING 1", [u.id, f[0], today()]);
  if (!ins.length) return { error: "Сегодня ты уже дарил этому соседу" };
  await q("INSERT INTO f_gifts (to_user, from_name, dust, at) VALUES (?, ?, ?, ?)", [f[0], myName, GIFT_DUST, now()]);
  await logFeed("gift", u.id, Number(f[0]), null);
  return { ok: true, dust: GIFT_DUST, gifts_left: await giftsLeft(u.id) };
}

export async function setRain(_hours: number) {           // посты канала больше не включают дождь (решение 2026-11-13) — погода случайная
  return { weather: weatherView(now()) };
}

// ---------- «Новости фермы» (2026-11-15) ----------
// Лента для всех: кто что выставил в лавку, кто у кого купил, кто кому подарил, у кого началось большое событие.
// Подряд одинаковые действия за 10 минут складываются в одну строку (выставил 5 раз по одному — «×5»).
const MONO_NAMES: Record<string, [string, string]> = {
  solstice: ["Солнцестояние", "сутки все растения растут вдвое быстрее"],
  constellation: ["Созвездие", "следующий сбор с отмеченных грядок — урожай ×2"],
  myth: ["Мифическое семя", "в инвентаре мифическое семя — посади его"],
  moss: ["Мох захватил ферму", "сутки вырастает только мох, зато урожай мха ×2"],
  fire: ["Огненная ночь", "ферма горит 6 часов, потом на каждой грядке останется звёздный уголь; потуши грядку лейкой — и уголь сразу твой"],
  comet: ["Кометный дождь", "на ферме большой кратер и осколки со звёздной пылью — собери их, кратер убери лопатой"],
};
export async function logFeed(kind: string, actor: number, target: number | null, item: string | null, n = 1) {
  if (item && (dgOpen() ? /^(anomaly|p:eye|p:brew)/ : /^(anomaly|p:eye|p:brew|p:fert)/).test(item)) return;   // о странном в новостях — ни слова (его правка 2026-11-18); об удобрении — тоже, подземелье ещё скрыто (2026-11-19)
  const t = now();
  const upd = await q("UPDATE f_feed SET n = n + ?, at = ? WHERE id = (SELECT id FROM f_feed WHERE kind = ? AND actor = ? AND target IS ? AND item IS ? AND at > ? ORDER BY id DESC LIMIT 1) RETURNING 1",
                      [n, t, kind, actor, target, item, t - 600]);
  if (!upd.length) await q("INSERT INTO f_feed (at, kind, actor, target, item, n) VALUES (?, ?, ?, ?, ?, ?)", [t, kind, actor, target, item, n]);
}
export async function feed(u: any, hidden: number[]) {
  await ensureFarm(u);
  const rows = await q("SELECT id, at, kind, actor, target, item, n FROM f_feed WHERE at > ? ORDER BY id DESC LIMIT 60", [now() - 3 * DAY]);
  const users = [...new Set(rows.flatMap((r) => [Number(r[3]), Number(r[4])]).filter((x) => x && !hidden.includes(x)))];
  const prof: Record<number, [string, string]> = {};
  if (users.length) for (const [id, name, pub] of await q(`SELECT f.user, p.name, f.pub FROM f_farms f LEFT JOIN g_profiles p ON p.user = f.user WHERE f.user IN (${users.map(() => "?").join(",")})`, users))
    prof[Number(id)] = [String(name || "Сосед"), String(pub || "")];
  const items = rows.map((r) => String(r[5] || "")).filter((x) => x && !MONO_NAMES[x]);
  const ii = await itemInfo(items), ss = await strains(items.filter((x) => !x.startsWith("p:")));
  const nameOfItem = (id: string) => (ii.info[id] && ii.info[id].name) || (ss[id] && ss[id].name) || "товар";
  const who = (id: number) => (id && prof[id] ? { name: prof[id][0], pub: prof[id][1], me: id === u.id } : id === u.id ? { name: "ты", pub: "", me: true } : null);
  const out = [];
  for (const [id, at, kind, actor, target, item, n] of rows) {
    if (hidden.includes(Number(actor)) && Number(actor) !== u.id) continue;          // скрытых игроков в ленте нет
    const k = String(kind), it = String(item || "");
    if (it === "p:fert" && !dgOpen()) continue;                                                   // удобрение из подземелья — пока тайна для всех, кроме хозяина (утечка 2026-11-19)
    out.push({ id: Number(id), at: Number(at), kind: k, n: Number(n), actor: who(Number(actor)), target: target ? who(Number(target)) || { name: "соседу", pub: "", me: false } : null,
               item: k === "event" ? { id: it, name: (MONO_NAMES[it] || [it])[0] } : it ? { id: it, name: nameOfItem(it) } : null });
  }
  const [nt] = await q("SELECT on_ FROM f_notify WHERE user = ?", [u.id]);
  return { items: out.slice(0, 40), notify: !!(nt && Number(nt[0])) };
}
export async function setNotify(u: any, on: boolean) {
  await q("INSERT INTO f_notify (user, on_, at) VALUES (?, ?, ?) ON CONFLICT(user) DO UPDATE SET on_ = excluded.on_, at = excluded.at", [u.id, on ? 1 : 0, now()]);
  return { notify: on };
}
async function feedTop(uid: number) {                          // самая свежая новость не от тебя — для точки «есть новое» на кнопке «Соседи»
  const [r] = await q("SELECT MAX(id) FROM f_feed WHERE actor != ? AND at > ?", [uid, now() - 3 * DAY]);
  return r && r[0] ? Number(r[0]) : 0;
}
export async function monoFeed(after: number) {                 // для бота: новые большие события; dm — игрок разрешил писать ему в личку
  return (await q("SELECT e.rowid, e.user, e.kind, e.at, n.on_ FROM f_evlog e LEFT JOIN f_notify n ON n.user = e.user WHERE substr(e.kind, 1, 5) = 'mono_' AND e.rowid > ? ORDER BY e.rowid LIMIT 50", [after]))   // не LIKE 'mono_%': «_» там — любой символ, и туда попадал служебный «monoroll:…»
    .map(([id, user, kind, at, on]) => { const k = String(kind).slice(5); return { id: Number(id), user: Number(user), kind: k, at: Number(at), dm: !!Number(on || 0) && !!MONO_NAMES[k],
      name: (MONO_NAMES[k] || [k])[0], text: (MONO_NAMES[k] || ["", ""])[1] }; });
}
export async function forgetFarm(uid: number) {
  await q("UPDATE f_strain_origin SET breeder = NULL WHERE breeder = ?", [uid]);
  for (const sql of ["DELETE FROM f_moon_outbox WHERE user = ?", "DELETE FROM f_moon2047 WHERE user = ?", "DELETE FROM f_farms WHERE user = ?", "DELETE FROM f_plots WHERE user = ?", "DELETE FROM g_items WHERE user = ? AND game = 'farm'",
                     "DELETE FROM f_gifts WHERE to_user = ?", "DELETE FROM f_daily WHERE user = ?", "DELETE FROM f_inv WHERE user = ?", "DELETE FROM f_stall WHERE user = ?", "DELETE FROM f_plotev WHERE user = ?", "DELETE FROM f_evlog WHERE user = ?", "DELETE FROM f_stars WHERE user = ?", "DELETE FROM f_cratercrop WHERE user = ?", "DELETE FROM f_mono WHERE user = ?", "DELETE FROM f_monomark WHERE user = ?", "DELETE FROM f_clumps WHERE user = ?", "DELETE FROM f_notify WHERE user = ?", "DELETE FROM f_orders WHERE user = ?", "DELETE FROM f_chest WHERE user = ?", "DELETE FROM f_prices WHERE user = ?",
                     "DELETE FROM f_sales WHERE seller = ?", "DELETE FROM f_barn WHERE user = ?", "DELETE FROM f_builds WHERE user = ?", "DELETE FROM f_jobs WHERE user = ?",
                     "DELETE FROM f_levels WHERE user = ?", "DELETE FROM f_jobtake WHERE user = ?",
                     "DELETE FROM f_santa_letters WHERE user = ?", "DELETE FROM f_sacks WHERE user = ?", "DELETE FROM f_breeding_hybrid WHERE user = ?", "DELETE FROM f_breeding_player WHERE user = ?"]) await q(sql, [uid]);
  await q("DELETE FROM f_given WHERE from_user = ? OR to_user = ?", [uid, uid]);
  await q("DELETE FROM f_feed WHERE actor = ? OR target = ?", [uid, uid]);              // из ленты новостей — тоже
  // всё, что добавилось после (его решение 2026-11-20: удалил данные — теряешь всё наигранное): украшения, улей, подземелье…
  for (const t of ["f_chest", "f_stars", "f_cratercrop", "f_prices", "f_mono", "f_monomark", "f_clumps", "f_notify", "f_orders", "f_decor", "f_style",
                   "f_yard", "f_shell", "f_honey", "f_hive", "f_chicken_pen", "f_wet", "f_fert", "d_hero", "d_pack", "d_bite", "d_myth", "d_brew", "d_secret", "d_armor", "d_altar", "d_chest", "d_cipher", "f_tea_prank"])
    await q(`DELETE FROM ${t} WHERE user = ?`, [uid]);
  // карты отвязываются: становятся ничьими (user = 0), в журнал — запись «владелец удалил данные». Сами карты и журнал не стираются
  for (const [id] of await q("SELECT id FROM d_cards WHERE user = ?", [uid])) {
    await q("UPDATE d_cards SET user = 0 WHERE id = ?", [Number(id)]);
    await cardLog(Number(id), "forgotten", uid, null, "владелец удалил свои данные");
  }
}

// ---------- Лунный странник (его идея 2026-11-16) ----------
// В полнолуние у калитки стоит странник и продаёт лунные самоцветы. Самоцвет мелют на мельнице в самоцветную пыль;
// щепотка пыли на растущую грядку — растение сразу созревает. Купить можно не больше GEM_MAX за одно полнолуние.
// С 2026-12-12 цены фиксированы для всех игроков: обычный самоцвет — 60, травяной — 100.
export const GEM_PRICES = [60, 100], GEM_MAX = 3;
// Пять самоцветов (его решения 2026-11-16): в меню странника выбираешь, какой купить; цена у всех одна,
// кроме травяного (семена втрое — самый выгодный): он дороже.
//   moon  — сиреневый: растение созревает сразу          crop  — бирюзовый: урожай с грядки ×2 (складывается с другими множителями)
//   seed  — травяной: семян с грядки втрое больше        dew   — золотой: растение не просит полива до сбора
//   cross — розовый: при сборе наверняка гибрид, мутации втрое чаще
// Лунную и золотую пыль сыплют на растущую грядку, остальные — и на созревшую (срабатывают при сборе); одна и та же пыль на одно растение — один раз.
export const GEM_KINDS: Record<string, { gem: string; dust: string; mark?: string; step: number }> = {
  moon:  { gem: "p:gem",       dust: "p:gemdust",       step: 0 },
  crop:  { gem: "p:gem-crop",  dust: "p:gemdust-crop",  mark: "g2", step: 0 },
  seed:  { gem: "p:gem-seed",  dust: "p:gemdust-seed",  mark: "gseed", step: 1 },
  dew:   { gem: "p:gem-dew",   dust: "p:gemdust-dew",   step: 0 },
  cross: { gem: "p:gem-cross", dust: "p:gemdust-cross", mark: "gcross", step: 0 },
};
const GEM_DEW_FOR = 10 * DAY;                                 // «не просит полива до сбора»: окно полива с запасом (дольше 8 часов растения не растут)
// В чемодане три случайных камня из пяти (его решение 2026-11-16) — одни и те же для всех игроков, на каждое полнолуние свои.
// Каждый камень можно купить один раз.
function gemStock(t: number) {
  const kinds = Object.keys(GEM_KINDS); let x = (Math.floor((t + TZ) / DAY) * 2654435761) >>> 0;
  for (let i = kinds.length - 1; i > 0; i--) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; const k = x % (i + 1); [kinds[i], kinds[k]] = [kinds[k], kinds[i]]; }
  return kinds.slice(0, GEM_MAX);
}
async function gemsBought(uid: number, t: number) {            // какие камни игрок уже купил в это полнолуние
  return (await q("SELECT kind FROM f_evlog WHERE user = ? AND kind LIKE 'gem:%' AND at >= ?", [uid, dayStart(t)])).map((r) => String(r[0]).slice(4));
}
export async function wandererView(uid: number) {
  const t = now(); if (weatherOn(t) !== "fullmoon") return null;
  const got = await gemsBought(uid, t), stock = gemStock(t), left = stock.filter((k) => !got.includes(k)).length;
  return { left, max: GEM_MAX, had: got.length, until: dayStart(t) + DAY,
           goods: stock.map((kind) => ({ kind, item: GEM_KINDS[kind].gem, step: GEM_KINDS[kind].step, price: GEM_PRICES[GEM_KINDS[kind].step], sold: got.includes(kind) })) };
}
export async function buyGem(u: any, kind: string) {
  await ensureFarm(u);
  const g = GEM_KINDS[kind]; if (!g) return { error: "Такого самоцвета у странника нет" };
  const t = now(); if (weatherOn(t) !== "fullmoon") return { error: "Странник ушёл" };
  if (!gemStock(t).includes(kind)) return { error: "Такого самоцвета у странника сегодня нет" };
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length) return { error: "Самоцветы кладут в амбар — сначала построй его" };
  const got = await gemsBought(u.id, t);
  if (got.includes(kind)) return { error: "Этот самоцвет ты уже купил" };
  if (got.length >= GEM_MAX) return { error: "Больше самоцветов странник сегодня не продаст" };
  const price = GEM_PRICES[g.step];
  if (!(await q("UPDATE f_farms SET dust_context = ?, dust = dust - ? WHERE user = ? AND dust >= ? RETURNING 1", [dustContext("buy_gem", { kind }), price, u.id, price])).length) return { error: "Не хватает звёздной пыли" };
  // камень достаётся одному запросу: двойное нажатие не купит его дважды
  if (!(await q("INSERT INTO f_evlog (user, kind, at) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ? AND kind = ? AND at >= ?) RETURNING 1", [u.id, "gem:" + kind, t, u.id, "gem:" + kind, dayStart(t)])).length) {
    await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("gem_refund", { kind }), price, u.id]); return { error: "Этот самоцвет ты уже купил" };
  }
  await q("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, 1) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [u.id, g.gem]);
  return { ok: true, kind, price, farm: await farmState(u) };
}
// игрок встретил странника — запоминаем (открывает страницу «Самоцветы» в справочнике; его решение 2026-11-16)
async function metWanderer(uid: number, w: any) {
  if (w) await q("INSERT INTO f_evlog (user, kind, at) SELECT ?, 'wanderer', ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ? AND kind = 'wanderer')", [uid, now(), uid]);
  return w;
}
// щепотка самоцветной пыли на растущее растение
export async function gemDust(u: any, idx: number, kind = "moon") {
  const g = GEM_KINDS[kind]; if (!g) return { error: "Такой пыли нет" };
  const [p] = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ? AND idx = ?`, [u.id, idx]);
  if (!p) return { error: "Грядка пустая" };
  const allg = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [u.id]), ssg = await strains(allg.map((x) => String(x[1])));
  const t = now(), boost = await boostOf(u.id), s = ssg[String(p[1])], st = stateOf(p, s, t, boost, fastAt(allg, ssg, idx, await oddWin(u.id)));
  if (st.ripe && !g.mark) return { error: "Уже созрело — эта пыль не нужна, собирай" };   // лунная и золотая — для растущих; бирюзовая, травяная, розовая срабатывают при сборе — их можно и на созревшее (его решение 2026-11-17)
  if (st.dead) return { error: "Растение засохло" };
  if (kind === "moon" && s.odd) return { error: "Странное растение не торопится — эта пыль на него не действует" };
  if (g.mark && (await q("SELECT 1 FROM f_monomark WHERE user = ? AND idx = ? AND kind = ?", [u.id, idx, g.mark])).length) return { error: "Эта пыль тут уже посыпана" };
  if (kind === "dew" && Number(p[5]) - t > DAY) return { error: "Эта пыль тут уже посыпана" };
  if (!(await q("UPDATE f_barn SET count = count - 1 WHERE user = ? AND strain = ? AND count >= 1 RETURNING 1", [u.id, g.dust])).length) return { error: "В амбаре нет такой пыли" };
  if (kind === "moon") await q("UPDATE f_plots SET grown = ?, wet_from = ?, water_until = ? WHERE user = ? AND idx = ?", [s.minutes * 60, t, t, u.id, idx]);
  else if (kind === "dew") await q("UPDATE f_plots SET grown = ?, wet_from = ?, water_until = ? WHERE user = ? AND idx = ?", [growth(p, t, boost, rainSlow(s)), t, t + GEM_DEW_FOR, u.id, idx]);
  else await q("INSERT OR REPLACE INTO f_monomark (user, idx, kind, at) VALUES (?, ?, ?, ?)", [u.id, idx, g.mark, t]);
  return { ok: true, kind, farm: await farmState(u) };
}

// ---------- личные объявления (разовые): показываются, пока игрок не закроет (его решение 2026-11-16) ----------
const NOTICES: Record<number, { id: string; title: string; text: string; points?: number; gift?: { item: string; n: number }; until: number }> = {
  5116432995: { id: "bug-moss", title: "Спасибо, что нашёл баг!", points: 223,
    text: "Ты нашёл дыру с диким мхом и лопатой и честно о ней рассказал. Мы её уже закрыли. В благодарность очки, которые ты успел набрать через этот баг, остаются у тебя.",
    until: Date.UTC(2026, 10, 23) / 1000 },
  // Денис рассказал, что пыль на созревшей грядке не срабатывала (2026-11-17) — в подарок розовая пыль (его решение)
  1990127853: { id: "gift-cross-dust", title: "Спасибо, что рассказал!", gift: { item: "p:gemdust-cross", n: 1 },
    text: "Ты заметил, что самоцветная пыль не срабатывала на созревшей грядке. Мы это исправили: розовую, бирюзовую и травяную пыль теперь можно сыпать и на созревшее — она сработает при сборе. В благодарность — щепотка розовой пыли в амбар.",
    until: Date.UTC(2026, 10, 24) / 1000 },
  // Yehor нашёл сундук, перекрывший проход в подземелье (2026-11-24) — два сухпайка по 8 сытости
  7198897150: { id: "bug-dungeon-chest", title: "Спасибо, что нашёл баг!", gift: { item: "p:ration", n: 2 },
    text: "Ты нашёл сундук, который перекрыл проход в подземелье. Мы исправили генерацию. В благодарность — два бонусных сухпайка, каждый с сытостью 8.",
    until: Date.UTC(2027, 0, 1) / 1000 },
};
async function noticeFor(uid: number) {
  const n = NOTICES[uid]; if (!n || now() > n.until) return null;
  if ((await q("SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?", [uid, "notice:" + n.id])).length) return null;
  return { id: n.id, title: n.title, text: n.text, points: n.points || 0, gift: n.gift || null };
}
export async function noticeSeen(u: any, id: string) {
  const n = NOTICES[u.id]; if (!n || n.id !== id) return { ok: true };
  const first = (await q("INSERT INTO f_evlog (user, kind, at) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM f_evlog WHERE user = ? AND kind = ?) RETURNING 1", [u.id, "notice:" + id, now(), u.id, "notice:" + id])).length;
  if (!first || !n.gift || now() > n.until) return { ok: true };            // подарок — один раз: вторая отметка его не даёт
  await q("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + ?", [u.id, n.gift.item, n.gift.n, n.gift.n]);
  return { ok: true, farm: await farmState(u) };
}

// ---------- Подземелье (его решения 2026-11-19) ----------
// Кости — у героя (d_hero), рюкзак — 6 ячеек по одному блюду (d_pack), котёл — очередь удобрений (d_brew).
// Спуск бесплатный. Странная похлёбка открывает тайную комнату в большом подземелье.
PRODUCTS["p:fert"] = { name: "Удобрение", dust: 30 };   // было 20; поднял по его решению 2026-11-20 — чтобы походы окупались (на рынке ×1,5 = 45)
export const DG_NEED: Record<string, number> = { s: 0, m: 0, l: 0 };
const DG_MAXB: Record<string, number> = { s: 150, m: 400, l: 700 };    // больше костей с уровня не набрать (замер 150 уровней: не больше 88 / 258 / 400)
const DG_CHESTS: Record<string, number> = { s: 1, m: 2, l: 4 };
const CIPHER_ALPHA = Array.from("абвгдеёжзийклмнопрстуфхцчшщъыьэюя");
export const FERT_BONES = 70, FERT_SEC = 10 * 60,   // было 40 костей и 20 минут; 70 (а не 80) — рыцарям чуть выгоднее (его решение 2026-11-20)
    // котёл — 20 минут на удобрение (его решение 2026-11-19, было 30)
  DG_SLOTS = 6, BREW_MAX = 20;
// здоровье героя в убежище (его решение 2026-11-19): гибель в походе отнимает 20, лечат чаи из амбара; при нуле в поход нельзя
export const HP_MAX = 100, HP_DEATH = 20, HP_TEA: Record<string, number> = { tea: 30, honeytea: 50 };
// Сохраняем прежние сухпайки и остатки блюд в рюкзаках.
PRODUCTS["p:ration"] = { name: "Сухпайки", dust: 5 };
// Сытость остаётся свойством блюд и используется для отбора еды на рынке.
export const DG_SAT: Record<string, number> = { bread: 2, omelet: 8, soup: 2, bun: 4, pie: 8, tea: 4, stew: 6, pumpkin: 6, jam: 6, brew: 4,
  honeycake: 4, honeytea: 4, honeypie: 6, honeycandy: 8, honeypumpkin: 6 };
export const RATION_SAT = 8;
function recSat(k: string) { const r = RECIPES[k]; return r && r.kind === "oven" && r.points > 0 ? (DG_SAT[k] ?? r.points * 2) : 0; }
function satOf(id: string) { if (id === "p:ration") return RATION_SAT; return id.startsWith("p:") ? recSat(recipeOf(id)) : 0; }
export function satMap() { return { ...Object.fromEntries(Object.keys(RECIPES).filter((k) => recSat(k) > 0).map((k) => [k, recSat(k)])), ration: RATION_SAT }; }
// открытие подземелья всем (его решение 2026-11-20: подготовить к релизу, но пока не открывать) — один переключатель: подземелье,
// удобрение в лавке, на рынке и в новостях, вкладка «Удобрение». false — всё это видит только хозяин
// открывается само в 00:00 21 ноября 2026 по UTC+3 (его решение 2026-11-20) — до этого только хозяину
export const DG_OPEN_AT = 1795208400;
export function dgOpen() { return Math.floor(Date.now() / 1000) >= DG_OPEN_AT; }
async function dgOwner(u: any) { if (dgOpen()) return true; return String(u.id) === String((await q("SELECT value FROM g_meta WHERE key = 'owner'"))[0]?.[0] || "-"); }
async function dgHero(uid: number) {
  await q("INSERT OR IGNORE INTO d_hero (user, bones) VALUES (?, 0)", [uid]);
  const [h] = await q("SELECT bones, run, size, hp FROM d_hero WHERE user = ?", [uid]);
  return { bones: Number(h[0]), run: h[1] ? String(h[1]) : "", size: h[2] ? String(h[2]) : "", hp: Number(h[3]) };
}
// очки в звание за подземелье (его решение 2026-11-20): за пройденное до конца (не погиб, не вышел раньше) и за каждое сваренное удобрение
// до открытия — «Лунная ферма»: иначе в карточке /gametime хозяина всем было бы видно «Подземелье» (без спойлеров)
const dgReason = () => dgOpen() ? "Подземелье" : "Лунная ферма";
export const DG_POINTS: Record<string, number> = { s: 1, m: 2, l: 4 }   /* было 2/4/8 — спусков вдвое больше на ту же еду (2026-11-20) */, POINTS_FERT = 1;
async function brewTick(uid: number, name = "") {                          // готовые удобрения — в амбар; очередь идёт дальше
  const [b] = await q("SELECT n, started FROM d_brew WHERE user = ?", [uid]); if (!b) return { n: 0, started: 0, got: 0 };
  let n = Number(b[0]), st = Number(b[1]); const ready = Math.min(n, Math.floor((now() - st) / FERT_SEC));
  if (ready > 0) {
    n -= ready; st += ready * FERT_SEC;
    await DB.batch([
      DB.prepare("UPDATE d_brew SET n = ?, started = ? WHERE user = ?").bind(n, st, uid),
      DB.prepare("INSERT INTO f_barn (user, strain, count) VALUES (?, 'p:fert', ?) ON CONFLICT(user, strain) DO UPDATE SET count = count + excluded.count").bind(uid, ready),
      DB.prepare("INSERT INTO g_events (user, name, delta, reason, at) VALUES (?, ?, ?, ?, ?)").bind(uid, name || "Игрок", ready * POINTS_FERT, dgReason(), now()),
    ]);
  }
  return { n, started: st, got: ready };
}
// рюкзак с остатками (его решение 2026-11-20): у надкусанного блюда сытость — остаток; мифическое блюдо сытостью не платит —
// оно лежит на возрождение и тратится, только если герой поднялся
async function packOf(uid: number) {
  const rows = await q("SELECT p.slot, p.item, b.left FROM d_pack p LEFT JOIN d_bite b ON b.user = p.user AND b.slot = p.slot WHERE p.user = ? ORDER BY p.slot", [uid]);
  const pr = await productsFor(rows.map((r) => String(r[1])));
  return rows.map(([slot, item, left]) => { const it = String(item), full = satOf(it), myth = !!pr.products[it]?.myth && recipeOf(it) !== "brew", bite = left != null;   // мифическая Странная похлёбка — всё равно похлёбка (ключ к странной комнате), а не возрождение
    return { slot: Number(slot), item: it, full, sat: myth ? 0 : bite ? Number(left) : full, bite, myth, brew: recipeOf(it) === "brew" }; });
}
export async function dgState(u: any, got = 0) {
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  await ensureFarm(u);
  const h = await dgHero(u.id), br = await brewTick(u.id, nameOf(u));
  const pack = (await packOf(u.id)).map(({ brew, ...p }) => p);
  const barn = (await q("SELECT strain, count FROM f_barn WHERE user = ? AND count > 0", [u.id])).map(([id, n]) => ({ item: String(id), count: Number(n) }));
  const food = barn.filter((b) => satOf(b.item) > 0).map((b) => ({ ...b, sat: satOf(b.item), heal: HP_TEA[recipeOf(b.item)] || 0 }));
  const pr = await productsFor([...food.map((f) => f.item), ...pack.map((p) => p.item), "p:fert"]);
  const [d] = await q("SELECT dust FROM f_farms WHERE user = ?", [u.id]);
  const hasBarn = (await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length > 0;
  const [fs] = await q("SELECT listed FROM f_stall WHERE user = ? AND item = 'p:fert'", [u.id]), own = (await ownPrices(u.id))["p:fert"];
  const satmap = satMap();
  const cards = (await q("SELECT id, kind FROM d_cards WHERE user = ? ORDER BY id", [u.id])).map(([id, kind]) => ({ id: Number(id), kind: cardKind(String(kind)) }));
  const pages = (await q("SELECT letter, found FROM d_cipher WHERE user = ? ORDER BY found", [u.id])).map(([letter, found]) => ({ letter: String(letter), found: Number(found) }));
  const chests = h.run ? (await q("SELECT slot FROM d_chest WHERE user = ? AND run = ? AND opened = 1 ORDER BY slot", [u.id, h.run])).map(([slot]) => Number(slot)) : [];
  const chest_loot = h.run ? await chestPreviews(u.id, h.run) : [];
  const secret = !!h.run && (await q("SELECT 1 FROM d_secret WHERE user = ? AND run = ?", [u.id, h.run])).length > 0;   // начатый поход — можно продолжить (страница не загрузилась, связь пропала)
  const [ar] = h.run ? await q("SELECT armor FROM d_armor WHERE user = ? AND run = ?", [u.id, h.run]) : [];
  return { revive: ar ? Number(ar[0]) : 0, secret, cards, pages, chests, hp: h.hp, hp_max: HP_MAX, hp_death: HP_DEATH, bones: h.bones, run: h.run, size: h.size, dust: Number(d?.[0] || 0), barn: hasBarn, fert: (barn.find((b) => b.item === "p:fert") || { count: 0 }).count,
           fert_stall: Number(fs?.[0] || 0), fert_price: sellerPrice(stallPrice(PRODUCTS["p:fert"].dust), own), fert_base: stallPrice(PRODUCTS["p:fert"].dust), fert_dust: PRODUCTS["p:fert"].dust, price_range: [PRICE_LO, PRICE_HI], satmap,
           pack, slots: DG_SLOTS, food, sat: pack.reduce((a, p) => a + p.sat, 0), need: DG_NEED, products: pr.products, chest_loot,
           brew: { n: br.n, started: br.started, per: FERT_SEC, bones: FERT_BONES, max: BREW_MAX }, got: got + br.got, now: now() };
}
export async function dgPack(u: any, item: string, slot: number) {        // item — из амбара в свободную ячейку; slot ≥ 0 — из ячейки обратно в амбар
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  if (slot >= 0) {
    if ((await q("SELECT 1 FROM d_bite WHERE user = ? AND slot = ?", [u.id, slot])).length) return { error: "Надкусанное блюдо в амбар не вернуть" };
    if ((await q("SELECT 1 FROM d_pack WHERE user = ? AND slot = ? AND item = 'p:ration'", [u.id, slot])).length) return { error: "Сухпайки — только в рюкзаке, в амбар их не убрать" };
    const h = await dgHero(u.id);
    if (h.run && (await q("SELECT 1 FROM d_myth WHERE user = ? AND run = ? AND slot = ?", [u.id, h.run, slot])).length) return { error: "Мифическое блюдо сейчас в походе" };
    const [p] = await q("DELETE FROM d_pack WHERE user = ? AND slot = ? RETURNING item", [u.id, slot]);
    if (p) await q("INSERT INTO f_barn (user, strain, count) VALUES (?, ?, 1) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [u.id, String(p[0])]);
    return dgState(u);
  }
  if (!satOf(item)) return { error: "В рюкзак кладут только еду" };
  // сначала занять ячейку (INSERT OR IGNORE: два быстрых нажатия не упадут на одной ячейке — второе займёт следующую), потом списать из амбара;
  // в амбаре не оказалось — ячейку освободить. Так блюдо не пропадёт (баг 2026-11-19: при гонке блюдо списывалось, а в рюкзак не ложилось)
  let free = -1;
  for (let i = 0; i < DG_SLOTS && free < 0; i++)
    if ((await q("INSERT OR IGNORE INTO d_pack (user, slot, item) VALUES (?, ?, ?) RETURNING 1", [u.id, i, item])).length) free = i;
  if (free < 0) return { error: "Рюкзак полон" };
  if (!(await q("UPDATE f_barn SET count = count - 1 WHERE user = ? AND strain = ? AND count > 0 RETURNING 1", [u.id, item])).length) {
    await q("DELETE FROM d_pack WHERE user = ? AND slot = ? AND item = ?", [u.id, free, item]);
    return { error: "В амбаре этого нет" };
  }
  return dgState(u);
}
export async function dgStart(u: any, size: string) {
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  if (!Object.hasOwn(DG_NEED, size)) return { error: "Нет такого подземелья" };
  if ((await dgHero(u.id)).hp <= 0) return { error: "Герою нужно подлечиться — выпей чаю" };
  const pack = await packOf(u.id);
  const brew = pack.find(p => p.brew);
  if (brew && size !== "l") return { error: "Со Странной похлёбкой в рюкзаке — только в большое подземелье" };
  // возрождение (его решение 2026-11-20): мифическое блюдо в рюкзаке — одно возрождение на поход; тратится, только если герой поднялся
  const mi = pack.find((p) => p.myth), revive = mi ? 1 : 0;
  const run = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const started = await DB.batch([
    DB.prepare("DELETE FROM d_myth WHERE user = ?").bind(u.id),
    ...(mi ? [DB.prepare("INSERT INTO d_myth (user, run, slot, item) VALUES (?, ?, ?, ?)").bind(u.id, run, mi.slot, mi.item)] : []),
    DB.prepare("UPDATE d_hero SET run = ?, size = ?, started = ? WHERE user = ?").bind(run, size, now(), u.id),
    DB.prepare("DELETE FROM d_secret WHERE user = ?").bind(u.id),
    DB.prepare("DELETE FROM d_altar WHERE user = ?").bind(u.id),            // находка брошенного похода пропала
    DB.prepare("DELETE FROM d_chest WHERE user = ?").bind(u.id),            // находки брошенного похода пропали
    DB.prepare("INSERT INTO d_armor (user, run, armor) VALUES (?, ?, ?) ON CONFLICT(user) DO UPDATE SET run = excluded.run, armor = excluded.armor").bind(u.id, run, revive),
    // Дверь появляется только при фактическом расходе одной порции в этой же транзакции.
    ...(brew ? [
      DB.prepare("DELETE FROM d_pack WHERE user = ? AND slot = ? AND item = ?").bind(u.id, brew.slot, brew.item),
      DB.prepare("INSERT INTO d_secret (user, run) SELECT ?, ? WHERE changes() = 1 RETURNING run").bind(u.id, run),
    ] : []),
  ]);
  const secret = !!brew && !!started[started.length - 1].results?.length;
  await prepareChests(u.id, run, size);
  return { run, size, ate: 0, secret, revive, chest_loot: await chestPreviews(u.id, run) };
}
// странная комната (его решения 2026-11-19): поход со Странной похлёбкой — за дверью с глазом красный зал, в центре алтарь, обвитый щупальцем.
// Удар по алтарю — одна находка за поход, бросок на сервере: карта — чаще всего (иначе семя не будет редкостью), и карты бывают
// редкие и легендарные (его правка 2026-11-19); ещё звёздный уголь или странное семя.
// Находку выдаём целиком при завершении похода, в том числе при гибели героя.
// его правка 2026-11-20: в бустере всегда карта (редкая или легендарная), а уголь или странное семя — с шансом добавкой к ней
export const ALTAR_CARD: [string, number][] = [["rare", 73], ["super", 20], ["mythic", 6], ["secret", 1]], ALTAR_EXTRA: [string, number][] = [["coal", .30], ["seed", .15]];
function altarRoll(t: [string, number][]) { let r = Math.random(); for (const [k, p] of t) { if (r < p) return k; r -= p; } return null; }
export async function dgAltar(u: any, run: string) {
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  const h = await dgHero(u.id);
  if (!run || h.run !== run) return { error: "Поход уже закончен" };
  if (!(await q("SELECT 1 FROM d_secret WHERE user = ? AND run = ?", [u.id, run])).length) return { error: "Алтаря в этом походе нет" };
  const [had] = await q("SELECT loot FROM d_altar WHERE user = ? AND run = ?", [u.id, run]);
  const split = (v: string) => { const [card, extra] = v.split("+"); return { loot: card, extra: extra || null }; };
  if (had) return split(String(had[0]));                                     // уже ударил (повтор запроса) — та же находка
  const card = roll(ALTAR_CARD), extra = altarRoll(ALTAR_EXTRA), loot = card + (extra ? "+" + extra : "");
  await q("INSERT INTO d_altar (user, run, loot) VALUES (?, ?, ?) ON CONFLICT(user) DO UPDATE SET run = excluded.run, loot = excluded.loot", [u.id, run, loot]);
  return split(loot);
}

// Содержимое всех сундуков бросается при начале похода: бой получает его заранее и показывает дроп сразу после анимации.
// Флаг opened не даёт считать заранее брошенный сундук уже открытым при перезагрузке.
function chestReply(row: any[], found: number) {
  const loot = String(row[0]), detail = String(row[1] || "");
  if (loot === "bones") return { loot, count: Number(detail) || 10 };
  if (loot === "booster") return { loot, card: { kind: cardKind(detail || "common") } };
  return { loot: "page", page: { letter: detail, found, total: CIPHER_ALPHA.length } };
}
function rollChestLoot(hasPages: boolean) {
  if (!CARD_DROPS_OUTSIDE_STRANGE_ROOM)
    return hasPages && Math.random() < .2 ? "page" : "bones";
  return hasPages ? roll([["bones", 55], ["booster", 25], ["page", 20]]) : roll([["bones", 68.75], ["booster", 31.25]]);
}
async function ensureChestRoll(uid: number, run: string, slot: number) {
  const [old] = await q("SELECT loot, detail FROM d_chest WHERE user = ? AND run = ? AND slot = ?", [uid, run, slot]);
  if (old) return old;
  const found = (await q("SELECT letter FROM d_cipher WHERE user = ?", [uid])).map(([x]) => String(x));
  const pending = (await q("SELECT detail FROM d_chest WHERE user = ? AND run = ? AND loot = 'page'", [uid, run])).map(([x]) => String(x));
  const left = CIPHER_ALPHA.filter((x) => !found.includes(x) && !pending.includes(x));
  const loot = rollChestLoot(left.length > 0);
  const detail = loot === "bones" ? String(10 + Math.floor(Math.random() * 6))
    : loot === "booster" ? roll(CHEST_CARD_ODDS)
    : left[Math.floor(Math.random() * left.length)];
  await q("INSERT OR IGNORE INTO d_chest (user, run, slot, loot, detail, at, opened) VALUES (?, ?, ?, ?, ?, ?, 0)", [uid, run, slot, loot, detail, now()]);
  return (await q("SELECT loot, detail FROM d_chest WHERE user = ? AND run = ? AND slot = ?", [uid, run, slot]))[0];
}
async function prepareChests(uid: number, run: string, size: string) {
  const rows = await q("SELECT slot, loot, detail FROM d_chest WHERE user = ? AND run = ?", [uid, run]), occupied = new Set(rows.map(([slot]) => Number(slot)));
  const found = (await q("SELECT letter FROM d_cipher WHERE user = ?", [uid])).map(([x]) => String(x));
  const pending = rows.filter(([, loot]) => String(loot) === "page").map(([, , detail]) => String(detail));
  const left = CIPHER_ALPHA.filter((x) => !found.includes(x) && !pending.includes(x)), add = [];
  for (let slot = 0; slot < (DG_CHESTS[size] || 0); slot++) { if (occupied.has(slot)) continue;
    const loot = rollChestLoot(left.length > 0);
    const detail = loot === "bones" ? String(10 + Math.floor(Math.random() * 6)) : loot === "booster" ? roll(CHEST_CARD_ODDS) : left.splice(Math.floor(Math.random() * left.length), 1)[0];
    add.push(DB.prepare("INSERT OR IGNORE INTO d_chest (user, run, slot, loot, detail, at, opened) VALUES (?, ?, ?, ?, ?, ?, 0)").bind(uid, run, slot, loot, detail, now()));
  }
  if (add.length) await DB.batch(add);
}
async function chestPreviews(uid: number, run: string) {
  let found = Number((await q("SELECT COUNT(*) FROM d_cipher WHERE user = ?", [uid]))[0]?.[0] || 0);
  return (await q("SELECT loot, detail, slot, opened FROM d_chest WHERE user = ? AND run = ? ORDER BY slot", [uid, run]))
    .map(([loot, detail, slot, opened]) => {
      const replace = !CARD_DROPS_OUTSIDE_STRANGE_ROOM && loot === "booster" && !Number(opened);
      return { slot: Number(slot), ...chestReply(replace ? ["bones", 10 + Number(slot) % 6] : [loot, detail], loot === "page" ? ++found : found) };
    });
}
export async function dgChest(u: any, run: string, slot: number) {
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  const h = await dgHero(u.id), s = Math.round(slot);
  if (!run || h.run !== run) return { error: "Поход уже закончен" };
  if (s < 0 || s >= (DG_CHESTS[h.size] || 0)) return { error: "Такого сундука в этом походе нет" };
  await ensureChestRoll(u.id, run, s);                        // старый поход, начатый до этой правки
  const [saved] = await q(`UPDATE d_chest SET
    detail = CASE WHEN ?1 AND opened = 0 AND loot = 'booster' THEN CAST(10 + slot % 6 AS TEXT) ELSE detail END,
    loot = CASE WHEN ?1 AND opened = 0 AND loot = 'booster' THEN 'bones' ELSE loot END, opened = 1
    WHERE user = ?2 AND run = ?3 AND slot = ?4 RETURNING loot, detail`, [Number(!CARD_DROPS_OUTSIDE_STRANGE_ROOM), u.id, run, s]);
  if (!saved) return { error: "Поход уже закончен" };
  const [[base]] = await q("SELECT COUNT(*) FROM d_cipher WHERE user = ?", [u.id]);
  const [[pages]] = await q("SELECT COUNT(*) FROM d_chest WHERE user = ? AND run = ? AND loot = 'page' AND opened = 1", [u.id, run]);
  return chestReply(saved, Number(base) + Number(pages));
}

async function altarGive(uid: number, loot: string) {                     // находка алтаря — на ферму; что выдано на самом деле
  const hasBarn = async () => (await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [uid])).length > 0;
  const coal = async () => { if (await hasBarn()) await q("INSERT INTO f_barn (user, strain, count) VALUES (?, 'p:coal', 1) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [uid]);
    else await q("UPDATE f_farms SET dust_context = ?, dust = dust + ? WHERE user = ?", [dustContext("altar_coal_to_dust"), COAL_DUST, uid]); return "coal"; };
  if (["common", "uncommon", "rare", "super", "mythic", "secret", "epic", "legend", "card"].includes(loot)) { const k = loot === "card" ? "mythic" : cardKind(loot);
    await giveCard(uid, k, "странная комната подземелья"); return k; }
  if (loot === "seed") {                                                   // правило «не больше двух странных у игрока»: третье вытесняет одно из мешка;
    if ((await oddHeld(uid)) >= ODD_PER_USER && !(await oddEvict(uid))) return coal();   // оба растут — вместо семени уголь
    await q("INSERT INTO f_inv (user, strain, count, listed) VALUES (?, 'anomaly', 1, 0) ON CONFLICT(user, strain) DO UPDATE SET count = count + 1", [uid]);
    await oddFresh(uid); return "seed";
  }
  return coal();
}
// ---------- журнал карт: единственные экземпляры и неподделываемая история (его просьба 2026-11-20) ----------
// Номер карты — d_cards.id, сквозной по всей игре. События — в d_card_log: «found» (нашёл), потом «transfer» (передал, когда будет обмен).
// Цепочка общая на все карты: hash = SHA-256 от [prev, card, ev, from, to, at, info]; проверка пересчитывает её целиком
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function sha(s: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }
const GENESIS = "0".repeat(64);
export async function cardLog(card: number, ev: string, from: number | null, to: number | null, info = "", at = now()) {
  const [last] = await q("SELECT hash FROM d_card_log ORDER BY seq DESC LIMIT 1"); const prev = last ? String(last[0]) : GENESIS;
  const hash = await sha(JSON.stringify([prev, card, ev, from, to, at, info]));
  await q("INSERT INTO d_card_log (card, ev, from_user, to_user, at, info, prev, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [card, ev, from, to, at, info, prev, hash]);
}
// сверка старых карт (до журнала) — разовая, уже сделана; из коллекции не вызываем: читала всю таблицу карт на каждое открытие (2026-11-20)
export async function cardLedgerSync() {                                          // карты, найденные до журнала, — первая запись «нашёл» с их датой
  for (const [id, user, at] of await q("SELECT c.id, c.user, c.at FROM d_cards c WHERE NOT EXISTS (SELECT 1 FROM d_card_log l WHERE l.card = c.id) ORDER BY c.id"))
    await cardLog(Number(id), "found", null, Number(user), "странная комната подземелья", Number(at));
}
// выдать карту: запись, фольга с шансом, первая запись журнала. Старые epic/legend читаются как SR/M.
export const CARD_FOIL = 0.10;
function cardKind(kind: string) { return kind === "epic" ? "super" : kind === "legend" ? "mythic" : kind; }
export async function giveCard(uid: number, kind: string, info: string) {
  kind = cardKind(kind);
  const [[cid]] = await q("INSERT INTO d_cards (user, kind, at) VALUES (?, ?, ?) RETURNING id", [uid, kind, now()]);
  const foil = Math.random() < CARD_FOIL; if (foil) await q("INSERT INTO d_card_fx (card, finish) VALUES (?, 'foil')", [Number(cid)]);
  await cardLog(Number(cid), "found", null, uid, info + (foil ? " · фольга" : ""));
  return { id: Number(cid), serial: String(cid).padStart(6, "0"), kind, foil };
}
export async function cardsOf(uid: number) {
  return (await q("SELECT c.id, c.kind, c.at, f.finish FROM d_cards c LEFT JOIN d_card_fx f ON f.card = c.id WHERE c.user = ? ORDER BY c.at DESC", [uid]))
    .map(([id, kind, at, fin]) => ({ id: Number(id), serial: String(id).padStart(6, "0"), kind: cardKind(String(kind)), at: Number(at), foil: fin === "foil" }));
}
export async function cardHistory(u: any, id: number) {
  const [c] = await q("SELECT c.user, c.kind, c.at, f.finish FROM d_cards c LEFT JOIN d_card_fx f ON f.card = c.id WHERE c.id = ?", [id]); if (!c) return { error: "Такой карты нет" };
  if (String(c[0]) !== String(u.id)) return { error: "Это не твоя карта" };
  const all = await q("SELECT seq, card, ev, from_user, to_user, at, info, prev, hash FROM d_card_log ORDER BY seq");
  let prev = GENESIS, ok = true;
  for (const [, card, ev, from, to, at, info, p, h] of all) {              // цепочка целиком: каждая запись ссылается на предыдущую и совпадает со своим отпечатком
    if (String(p) !== prev || (await sha(JSON.stringify([prev, Number(card), String(ev), from == null ? null : Number(from), to == null ? null : Number(to), Number(at), String(info)]))) !== String(h)) { ok = false; break; }
    prev = String(h);
  }
  const events = all.filter((r) => Number(r[1]) === id).map(([seq, , ev, from, to, at, info, , h]) => ({ seq: Number(seq), ev: String(ev), at: Number(at), info: String(info),
    mine_from: from != null && String(from) === String(u.id), mine_to: to != null && String(to) === String(u.id), hash: String(h).slice(0, 12) }));
  return { id, serial: String(id).padStart(6, "0"), kind: cardKind(String(c[1])), at: Number(c[2]), foil: c[3] === "foil", ok, chain: all.length, events };
}
export async function dgFinish(u: any, run: string, bones: number, dead = false, left = false, revived = false) {      // итог похода: погиб — кости 0; закрыл игру посреди похода — итог не пришёл, всё пропало
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  const h = await dgHero(u.id);
  if (!run || h.run !== run) return { error: "Поход уже закончен" };
  let b = dead ? 0 : Math.max(0, Math.min(DG_MAXB[h.size] || 0, Math.round(Number(bones) || 0)));
  if (left && !dead) b = Math.floor(b / 2);                                 // вышел, не дойдя до конца, — половина костей (его решение 2026-11-19)
  const done = await q("UPDATE d_hero SET bones = bones + ?, hp = MAX(0, hp - ?), run = NULL, size = NULL WHERE user = ? AND run = ? RETURNING 1", [b, dead ? HP_DEATH : 0, u.id, run]);
  const pts = !dead && !left && done.length ? DG_POINTS[h.size] || 0 : 0;   // прошёл до конца — очки в звание
  if (pts) await q("INSERT INTO g_events (user, name, delta, reason, at) VALUES (?, ?, ?, ?, ?)", [u.id, nameOf(u), pts, dgReason(), now()]);
  await q("DELETE FROM d_secret WHERE user = ? AND run = ?", [u.id, run]);
  const [my] = await q("DELETE FROM d_myth WHERE user = ? AND run = ? RETURNING slot, item", [u.id, run]);   // герой поднялся — мифическое блюдо съедено
  if (my && revived) { await q("DELETE FROM d_pack WHERE user = ? AND slot = ? AND item = ?", [u.id, Number(my[0]), String(my[1])]); await q("DELETE FROM d_bite WHERE user = ? AND slot = ?", [u.id, Number(my[0])]); }
  const [al] = await q("DELETE FROM d_altar WHERE user = ? AND run = ? RETURNING loot", [u.id, run]);
  let loot: string | null = null;                                            // «карта+добавка» — выдаётся всё
  if (al) {
    const rewards = [];
    for (const item of String(al[0]).split("+")) rewards.push(await altarGive(u.id, item));
    loot = rewards.join("+");
  }
  const chestRows = await q("SELECT loot, detail, slot FROM d_chest WHERE user = ? AND run = ? AND opened = 1", [u.id, run]);
  await q("DELETE FROM d_chest WHERE user = ? AND run = ?", [u.id, run]);
  const chest: any[] = [];
  for (const [ck, detail, slot] of chestRows.sort((a, z) => Number(a[2]) - Number(z[2]))) {
    const kind = String(ck), value = String(detail || "");
    if (kind === "booster") chest.push({ slot: Number(slot), loot: kind, card: await giveCard(u.id, value, "сундук подземелья") });
    else if (kind === "page") { const [[n]] = await q("SELECT COUNT(*) FROM d_cipher WHERE user = ?", [u.id]);
      await q("INSERT OR IGNORE INTO d_cipher (user, letter, found) VALUES (?, ?, ?)", [u.id, value, Number(n) + 1]); chest.push({ slot: Number(slot), loot: kind, letter: value }); }
  }
  return { ok: true, bones: b, total: h.bones + b, hp: dead ? Math.max(0, h.hp - HP_DEATH) : h.hp, loot, chest, points: pts };
}
export async function dgDrink(u: any, item: string) {                      // выпить чай из амбара — здоровье героя
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  const heal = HP_TEA[recipeOf(item)]; if (!heal || !item.startsWith("p:")) return { error: "Лечит только чай" };
  const h = await dgHero(u.id); if (h.hp >= HP_MAX) return { error: "Герой и так здоров" };
  if (!(await q("UPDATE f_barn SET count = count - 1 WHERE user = ? AND strain = ? AND count > 0 RETURNING 1", [u.id, item])).length) return { error: "В амбаре этого нет" };
  await q("UPDATE d_hero SET hp = MIN(?, hp + ?) WHERE user = ?", [HP_MAX, heal, u.id]);
  return dgState(u);
}
export async function dgBrew(u: any, n: number) {                          // в котёл: по 40 костей на удобрение, варятся по очереди
  if (!(await dgOwner(u))) return { error: "Подземелье пока закрыто" };
  if (!(await q("SELECT 1 FROM f_builds WHERE user = ? AND kind = 'barn'", [u.id])).length) return { error: "Удобрение ложится в амбар — сначала построй его на ферме" };
  const k = Math.max(1, Math.min(BREW_MAX, Math.round(n) || 1)), br = await brewTick(u.id, nameOf(u));
  if (br.n + k > BREW_MAX) return { error: "В котле не больше " + BREW_MAX };
  if (!(await q("UPDATE d_hero SET bones = bones - ? WHERE user = ? AND bones >= ? RETURNING 1", [k * FERT_BONES, u.id, k * FERT_BONES])).length) return { error: "Не хватает костей" };
  await q("INSERT INTO d_brew (user, n, started) VALUES (?, ?, ?) ON CONFLICT(user) DO UPDATE SET n = d_brew.n + excluded.n, started = CASE WHEN d_brew.n = 0 THEN excluded.started ELSE d_brew.started END",
    [u.id, k, now()]);
  return dgState(u, br.got);
}

// ---------- удобрение на грядку (его решения 2026-11-19) ----------
// Пакетик ускоряет рост вдвое, второй — втрое (скорость ×2, ×3; было ×4/3, ×5/3 — его решение 2026-11-20), больше двух нельзя.
// Сделано как прибавка к росту: оставшееся время сразу сокращается (R → R·старая/новая скорость). Странное растение не ускоряется.
// Очки за сбор потом урезаются на ту же долю (credit) — очки в час остаются честными. Пакетик берётся из амбара («p:fert»).
export const FERT_MAX = 2;
export async function fertilize(u: any, idx: number, starter = false) {
  const started = breedingStart;
  if (starter && !started) return { error: "Стартовых удобрений нет" };
  await ensureFarm(u);
  const EV = await plotEvents(u.id);
  if (EV[idx] && (EV[idx].kind === "burning" || EV[idx].kind === "coal")) return { error: "Грядка горит" };
  const [p] = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ? AND idx = ?`, [u.id, idx]);
  if (!p) return { error: "Грядка пустая — удобрение сыплют на растущее" };
  const t = now(), all = await q(`SELECT ${PLOT_COLS} FROM f_plots WHERE user = ?`, [u.id]), boost = await boostOf(u.id);
  const ss = await strains(all.map((x) => x[1])), s = ss[p[1]]; if (!s) return { error: "Грядка пустая" };
  if (s.odd) return { error: "Странное растение не торопится — удобрение на него не действует" };
  const fast = fastAt(all, ss, idx, await oddWin(u.id), t), st = stateOf(p, s, t, boost, fast);
  if (st.ripe) return { error: "Уже созрело — собери урожай" };
  if (st.dead) return { error: "Засохло" };
  const [f] = await q("SELECT n, planted, credit FROM f_fert WHERE user = ? AND idx = ?", [u.id, idx]);
  const n = f && Number(f[1]) === Number(p[2]) ? Number(f[0]) : 0, had = f && Number(f[1]) === Number(p[2]) ? Number(f[2]) : 0;
  if (n >= FERT_MAX) return { error: "Больше двух удобрений на одну посадку нельзя" };
  const total = s.minutes * 60 * (1 - (1 - ODD_NEAR) * Number(fast)), rem = Math.max(0, total - growth(p, t, boost, rainSlow(s)));
  const credit = Math.round(rem * (1 - (1 + n) / (2 + n)));   // скорость ×2, второй пакетик ×3 (его решение 2026-11-20; было +⅓ за пакетик)
  // Списание и применение идут в одном пакете. Если грядка изменилась, пакетик остаётся у игрока.
  const unchanged = `AND EXISTS (SELECT 1 FROM f_plots WHERE user = ? AND idx = ? AND crop = ?
      AND planted = ? AND grown = ? AND wet_from = ? AND water_until = ?)
    AND COALESCE((SELECT n FROM f_fert WHERE user = ? AND idx = ? AND planted = ?), 0) = ?`;
  const expected = [u.id, idx, p[1], p[2], p[3], p[4], p[5], u.id, idx, p[2], n];
  const debit = starter
    ? DB.prepare(`UPDATE f_breeding_player SET starter = starter - 1
        WHERE user = ? AND started = ? AND starter > 0 ${unchanged} RETURNING 1`).bind(u.id, started, ...expected)
    : DB.prepare(`UPDATE f_barn SET count = count - 1
        WHERE user = ? AND strain = 'p:fert' AND count > 0 ${unchanged} RETURNING 1`).bind(u.id, ...expected);
  const [spent] = await DB.batch([
    debit,
    DB.prepare("UPDATE f_plots SET grown = grown + ? WHERE user = ? AND idx = ? AND changes() = 1").bind(credit, u.id, idx),
    DB.prepare(`INSERT INTO f_fert (user, idx, planted, n, credit) SELECT ?, ?, ?, ?, ? WHERE changes() = 1
      ON CONFLICT(user, idx) DO UPDATE SET planted = excluded.planted, n = excluded.n, credit = excluded.credit`)
      .bind(u.id, idx, p[2], n + 1, had + credit),
  ]);
  if (!spent.results?.length) return { error: "Грядка изменилась или удобрение закончилось" };
  return { ok: true, n: n + 1, credit, farm: await farmState(u) };
}

// «2047» — одна активная партия на игрока. Сорта фиксированы для всех партий v1.
import { replayRun } from "../../../games/moon2047.mjs";

// Уже выведенные гибриды Гербария по возрастанию цены плода. Порядок сохраняется до конца партии.
const moonOriginal = [
  "h987cd9ad50", // Солнечный мох
  "hfa0c5ce25e", // Лунный кактус
  "h003c12c7e8", // Туманные колосья
  "hc86f19c4c9", // Звёздные грибы
  "hcce107ad23", // Щедрые ледяные ягоды
  "hcf950ae087", // Счастливая солнечная тыква
  "h21cd6e3e0c", // Кометный звездоцвет
  "h850be10327", // Кометный хрусталь
  "h055eb40c57", // Счастливый кометный кактус
  "he470a5f416", // Огненные колосья
  "h82cd56219e", // Огненный звездоцвет
];

// До расширения погрешность меньше 0,5%, до 19-го уровня — меньше 1%.
// Дальше рост цен ограничен фактическими сортами Гербария.
const moonDouble = [
  "h987cd9ad50", // 5 · Солнечный мох
  "h6136abde1a", // 10 · Лунный хрусталь
  "h2b4e3c96c4", // 20 · Кометные ягоды
  "hb65538f333", // 40 · Кометные грибы
  "h7bfde63465", // 80 · Щедрые туманные колосья
  "hdfa3dc76ea", // 160 · Счастливая кометная тыква
  "h6c61c3101c", // 320 · Щедрые сияющие грибы
  "h79fc62caa7", // 637 · Сияющий звездоцвет
  "h7d8b5f056c", // 1274 · Огненный кактус
  "h1adbf21e8d", // 2552 · Щедрый солнечный кактус
  "h755f83c795", // 5104 · Щедрый огненный хрусталь
  "h4a714ffca9", // 10194 · Счастливый солнечный хрусталь
  "h46823490bc", // 20376 · Щедрая кометная тыква
  "h2d465e12d6", // 40449 · Щедрый огненный хрусталь
  "h1cd1aea8ef", // 80716 · Звёздные колосья
  "hca8f662908", // 162010 · Дождевой огненный звездоцвет
  "h10b91be32c", // 322196 · Огненный кактус
  "h5a903cd849", // 640179 · Щедрые солнечные колосья
  "h22cfa46668", // 1270906 · Щедрый кометный хрусталь
  "hbb618f1d4d", // 2240798 · Щедрые полуночные ягоды
  "ha45b51c00a", // 3909823 · Стойкий полуночный мох
  "hb5e9dab5ea", // 6815406 · Щедрые полуночные ягоды
  "h7d4bc5feee", // 11876084 · Полуночные грибы
  "h310b8c3ace", // 20665044 · Стойкий кометный звездоцвет
  "h9bbe5c0436", // 35648485 · Щедрые туманные колосья
  "h14b65c04fd", // 60953133 · Щедрый туманный мох
  "h2837729c95", // 104038685 · Щедрый сияющий звездоцвет
  "h84cbeaab96", // 178108007 · Полуночные ягоды
  "hb19efa3939", // 306806072 · Ледяной хрусталь
  "h9d622e31d5", // 527400739 · Щедрый солнечный кактус
  "h3024149fe2", // 910792587 · Плодовитый солнечный хрусталь
  "h50f99a1624", // 1566439905 · Кометный мох
  "h29960ee6f1", // 2694899170 · Полуночный звездоцвет
  "h259ba3c3de", // 4666558311 · Щедрая звёздная тыква
  "hfadc0e0a36", // 8064364837 · Звёздные грибы
  "hb851021be2", // 14088006813 · Звёздный хрусталь
  "h3746763458", // 23505573661 · Щедрые звёздные ягоды
  "hf9becb2bd0", // 41838570847 · Щедрый звёздный хрусталь
  "h1eb7fbf232", // 74323143471 · Щедрый туманный кактус
];

// Проверяем цепочку с конца, чтобы случайный выбор не завёл в тупик на редких ступенях.
type MoonOption = { id: string; dust: number; icon: string; rare: boolean };
async function drawMoonPlants(previous: string[]) {
  const prices = [5,10,20,40,80,160,320,637,1274,2552,5104,10194,20376,40449,80716,
    162010,322196,640179,1270906,2240798,3909823,6815406,11876084,20665044,35648485,
    60953133,104038685,178108007,306806072,527400739,910792587,1566439905,2694899170,
    4666558311,8064364837,14088006813,23505573661,41838570847,74323143471];
  const bounds = prices.map((price,i) => {
    const delta = i < 5 ? 0 : Math.floor(price * .02);
    return [price - delta, price + delta];
  });
  // 39 диапазонов по индексу, без обхода всего Гербария.
  const rows = await q(`SELECT b.key,s.id,json_extract(s.genes,'$.dust'),json_extract(s.genes,'$.shape'),
      json_extract(s.genes,'$.color'),json_extract(s.genes,'$.bonus'),
      json_extract(s.genes,'$.vinyl'),json_extract(s.genes,'$.gen')
    FROM json_each(?) b CROSS JOIN f_strains s
    WHERE json_extract(s.genes,'$.dust') BETWEEN json_extract(b.value,'$[0]') AND json_extract(b.value,'$[1]')
      AND COALESCE(json_extract(s.genes,'$.myth'),0)=0
      AND COALESCE(json_extract(s.genes,'$.hidden'),0)=0
      AND COALESCE(json_extract(s.genes,'$.odd'),0)=0`, [JSON.stringify(bounds)]);
  const pools: MoonOption[][] = prices.map(() => []);
  for (const [level,id,dust,shape,color,bonus,vinyl,gen] of rows) {
    const tier = tierOf(priceOf({dust,vinyl,bonus,gen}));
    pools[level].push({id,dust,icon:shape+":"+color,rare:tier==="epic" || tier==="legendary"});
  }
  // В верхней части Гербария промежутки между реальными ценами больше.
  const fits = (a: MoonOption,b: MoonOption,i: number) =>
    Math.abs(b.dust-2*a.dust) <= 2*a.dust*(i < 19 ? .02 : .17);
  for (let i=pools.length-2;i>=0;i--) {
    pools[i] = pools[i].filter(a=>pools[i+1].some(b=>fits(a,b,i+1)));
  }
  if (!pools[0].length) return null;
  const picked: MoonOption[] = [];
  const prefer = (items: MoonOption[], test: (p: MoonOption)=>boolean) => {
    const subset = items.filter(test);
    return subset.length ? subset : items;
  };
  for (const [i,pool] of pools.entries()) {
    let options = i ? pool.filter(b=>fits(picked[i-1],b,i)) : pool;
    options = prefer(options,p=>p.id!==previous[i]);
    options = prefer(options,p=>!picked.some(other=>other.icon===p.icon));
    if (Math.random()<.15) options = prefer(options,p=>p.rare);
    picked.push(options[Math.floor(Math.random()*options.length)]);
  }
  return picked.map(p=>p.id);
}

// До миграции список определялся только версией партии.
const moonLineup = (run: string, saved?: string): string[] => saved ? JSON.parse(saved) : /^v[2345]:/.test(run) ? moonDouble : moonOriginal;

const moonRunPattern = /^(?:v[2345]:)?[a-f0-9-]{36}$/;

export async function moonStart(u: any, version = 5, restart?: unknown) {
  if(version<4)return { error: "Обнови игру, чтобы открыть новую партию." };
  if(restart!=null && (typeof restart!=="string" || !moonRunPattern.test(restart))){
    return { error: "Неизвестная партия" };
  }
  const readRound = async () => (await q("SELECT run,seed,lineup,reward FROM f_moon2047 WHERE user=?", [u.id]))[0];
  let round = await readRound();
  if (version < 5 && round?.[0]?.startsWith("v5:")) return { error: "Обнови игру, чтобы продолжить партию." };
  if (!round || round[3] || round[0]===restart) {
    const ids = await drawMoonPlants(round ? moonLineup(round[0],round[2]) : []);
    if (!ids) return { error: "Не удалось подобрать сорта Гербария" };
    const run = (version === 5 ? "v5:" : "v4:") + crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    await q(`INSERT INTO f_moon2047 (user,run,seed,lineup) VALUES (?,?,?,?)
      ON CONFLICT(user) DO UPDATE SET run=excluded.run, seed=excluded.seed, lineup=excluded.lineup, reward=NULL
      WHERE reward IS NOT NULL OR (reward IS NULL AND f_moon2047.run = ?)`, [u.id, run, seed, JSON.stringify(ids), restart ?? null]);
    round = await readRound();
  }
  const [active, initial, saved] = round;
  const moonIds = moonLineup(active,saved);
  const catalog = await strains(moonIds);
  if (moonIds.some(id => !catalog[id])) return { error: "Не удалось загрузить сорта Гербария" };
  const plants = moonIds.map(id => {
    const { name, shape, color, dust } = catalog[id];
    return { id, name, shape, color, dust };
  });
  return { run: active, seed: initial, plants };
}

export async function moonFinish(u: any, run: unknown, moves: unknown, claim = false) {
  if (typeof run !== "string" || !moonRunPattern.test(run)) return { error: "Неизвестная партия" };
  const receipt = "SELECT seed,reward,lineup FROM f_moon2047 WHERE user=? AND run=?";
  const args = [u.id, run];
  const [row] = await q(receipt, args);
  if (!row) return { error: "Партия уже сменилась. Начни новую игру.", stale: true };
  if (row[1]) return { reward: row[1] };
  const game = replayRun(row[0],moves,run);
  if (!game || (!game.done && !claim)) return { error: "Партия не завершена или запись ходов повреждена" };
  const moonIds = moonLineup(run,row[2]);
  const catalog = await strains(moonIds);
  const levels = [...new Set<number>(game.cells.filter(Boolean))];
  const plant = levels.map(n => catalog[moonIds[n-1]]).sort((a,b) => (b?.dust || 0) - (a?.dust || 0))[0];
  if (!plant) return { error: "Сорт не найден в Гербарии" };
  const { name, id } = plant;
  const awardedAt = now();
  await ensureFarm(u);
  // Условное закрытие и выдача — в одной транзакции. Повтор после обрыва вернёт квитанцию.
  await DB.batch([
    DB.prepare("UPDATE f_moon2047 SET reward=? WHERE user=? AND run=? AND reward IS NULL").bind(name, u.id, run),
    DB.prepare(`INSERT INTO f_inv (user,strain,count,listed) SELECT ?,?,1,0 WHERE changes()=1
      ON CONFLICT(user,strain) DO UPDATE SET count=count+1`).bind(u.id,id),
    DB.prepare("INSERT INTO f_evlog (user,kind,at) SELECT ?,?,? WHERE changes()=1")
      .bind(u.id, SEED_DROP_KEY + id, awardedAt),
    DB.prepare(`INSERT INTO f_moon_outbox(run,user,peak,moves,strain,reward,dust,done,at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE changes()=1`)
      .bind(run,u.id,game.peak,game.moves.length,id,name,plant.dust,Number(game.done),awardedAt),
    DB.prepare("DELETE FROM f_evlog WHERE user=? AND kind=? AND at<? AND changes()=1")
      .bind(u.id, SEED_DROP_KEY + id, awardedAt),
  ]);
  const [saved] = await q(receipt, args);
  return saved ? { reward: saved[1] } : { error: "Партия уже сменилась. Начни новую игру.", stale: true };
}
