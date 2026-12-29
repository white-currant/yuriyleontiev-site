import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import * as farm from "../src/farm.ts";

const DAY = 86400;
const START = Date.UTC(2026, 11, 12, 10) / 1000;
const player = { id: 101 };
const schema = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");

function makeFarm(t) {
  let time = START;
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  t.after(() => { farm.WTEST.force = ""; farm.WTEST.moss = -1; });
  db.exec(schema);
  const query = (sql, args) => {
    const stmt = db.prepare(sql);
    const bindings = /\?\d/.test(sql) ? [Object.fromEntries(args.map((arg, i) => ["?" + (i + 1), arg]))] : args;
    return stmt.all(...bindings);
  };
  const q = async (sql, args = []) => query(sql, args).map(Object.values);
  const DB = {
    prepare(sql) {
      return { bind: (...args) => ({ sql, args, raw: () => q(sql, args) }) };
    },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const rows = statements.map(({ sql, args }) => ({ results: query(sql, args) }));
        db.exec("COMMIT");
        return rows;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  farm.setup({
    q, DB, now: () => time, today: () => "2026-12-12", nameOf: () => "Садовник",
    prefetch: (queries) => Promise.all(queries.map(([sql, args]) => q(sql, args))), preClear() {},
  });
  farm.WTEST.force = "clear";
  db.prepare("INSERT INTO f_farms (user, pub, unlocked, created) VALUES (?, 'farm', 5, ?)").run(player.id, time);
  for (const [id, color] of [["event-berry", "berry"], ["event-comet", "crystal"]]) {
    const genes = { shape: "grain", gen: 1, color, minutes: 20, dust: 4, vinyl: 0, thirst: 20, points: 1 };
    db.prepare("INSERT INTO f_strains (id, name, genes, created) VALUES (?, ?, ?, ?)").run(id, id, JSON.stringify(genes), time);
    db.prepare("INSERT INTO f_inv (user, strain, count) VALUES (?, ?, 15)").run(player.id, id);
  }
  return { db, q, advance: (seconds) => { time += seconds; } };
}

async function fillFarm(strain) {
  let result;
  for (let idx = 0; idx < 5; idx++) {
    result = await farm.plant(player, idx, strain);
    assert.equal(result.error, undefined);
  }
  return result;
}

test("Кометный дождь сохраняет звёзды Созвездия до сбора урожая", async (t) => {
  const { db, q, advance } = makeFarm(t);
  t.mock.method(Math, "random", () => 0.99);
  farm.WTEST.moss = 1;
  const constellation = await fillFarm("event-berry");
  assert.equal(constellation.mono.kind, "constellation");

  advance(1);
  for (let idx = 0; idx < 5; idx++) assert.equal((await farm.dig(player, idx)).error, undefined);
  for (let idx = 0; idx < 4; idx++) assert.equal((await farm.plant(player, idx, "event-comet")).error, undefined);
  const starredBed = constellation.mono.plots.find((idx) => idx < 4);
  db.prepare("INSERT INTO f_monomark (user, idx, kind) VALUES (?, ?, 'g2')").run(player.id, starredBed);
  const comet = await farm.plant(player, 4, "event-comet");
  assert.equal(comet.mono.kind, "comet");
  assert.deepEqual(comet.farm.monos.map((e) => e.kind), ["comet", "constellation"]);
  const stars = () => q("SELECT idx, until FROM f_monomark WHERE user = ? AND kind = 'star' ORDER BY n", [player.id]);
  assert.deepEqual(await stars(), constellation.mono.plots.map((idx) => [idx, constellation.mono.until]));
  assert.deepEqual(await q("SELECT kind FROM f_monomark WHERE user = ? AND kind = 'g2'", [player.id]), []);

  assert.equal((await farm.dig(player, starredBed)).error, "Сначала убери кратер");
  const restored = await farm.fixCrater(player, starredBed);
  assert.equal(restored.seeds, 5);
  assert.ok(restored.farm.plots.slice(0, 5).every((plot) => !plot.crater));
  assert.equal((await stars()).length, 4);
  assert.equal((await farm.plant(player, starredBed, "event-comet")).error, undefined);
  db.prepare("UPDATE f_plots SET grown = 1200 WHERE user = ? AND idx = ?").run(player.id, starredBed);
  const harvest = await farm.harvest(player, starredBed);
  assert.equal(harvest.star, true);
  assert.equal(harvest.gem2, false);
  assert.equal(harvest.crop, 2);
  assert.equal((await stars()).length, 3);
});

test("Просроченная звезда не удваивает урожай при сборе без обновления фермы", async (t) => {
  const { db, q } = makeFarm(t);
  t.mock.method(Math, "random", () => 0.99);
  db.prepare("INSERT INTO f_mono (user, kind, started, until) VALUES (?, 'constellation', ?, ?)").run(player.id, START - 3 * DAY, START);
  db.prepare("INSERT INTO f_monomark (user, idx, kind, until) VALUES (?, 0, 'star', ?)").run(player.id, START);
  db.prepare("INSERT INTO f_plots (user, idx, crop, planted, grown, wet_from, water_until) VALUES (?, 0, 'event-berry', ?, 1200, ?, ?)").run(player.id, START, START, START);
  const harvest = await farm.harvest(player, 0);
  assert.equal(harvest.star, false);
  assert.equal(harvest.crop, 1);
  assert.deepEqual(await q("SELECT kind FROM f_monomark WHERE user = ?", [player.id]), []);
});

function launch(db) {
  db.prepare("INSERT OR IGNORE INTO f_sack_event VALUES (1, ?)").run(START);
}

test("Тип фиксируется на общем старте, учитывает лавку, сундук и посадки, включая кратеры", async t => {
  const { db, q } = makeFarm(t);
  db.exec(`INSERT INTO f_strains VALUES ('gold','gold','{"dust":10000}',1),('low','low','{"dust":9999}',1);
    INSERT INTO f_farms(user,pub,created) VALUES (102,'a',1),(103,'b',1),(104,'c',1),(105,'d',1);
    INSERT INTO f_inv VALUES(101,'low',1,0),(101,'gold',0,0),(102,'gold',1,1);
    INSERT INTO f_chest VALUES(103,'gold',1);
    INSERT INTO f_plots(user,idx,crop,planted) VALUES(104,4,'gold',1);
    INSERT INTO f_cratercrop VALUES(105,0,'gold');`);
  launch(db);
  db.exec("UPDATE f_inv SET count=1 WHERE user=101; DELETE FROM f_chest");
  launch(db);
  db.prepare("INSERT INTO f_farms(user,pub,created) VALUES(106,'e',?),(107,'f',?)").run(START+30, START+7*DAY);
  assert.deepEqual(await q("SELECT user,harvest FROM f_sacks ORDER BY user"), [[101,0],[102,1],[103,1],[104,1],[105,1],[106,0]]);
  assert.deepEqual((await farm.farmState(player)).sack, {started:START, until:START+7*DAY, harvest:false, waiting:false, letterSent:false});
});

test("Селекционер скрещивается даже по диагонали, не выдаёт семя мешка и не заменяет посадку", async t => {
  const { db, q, advance } = makeFarm(t);
  t.mock.method(Math, "random", () => .3);
  launch(db);
  await farm.plant(player, 0, "event-berry");
  db.exec("UPDATE f_plots SET grown=1200");
  const result = await farm.harvest(player,0);
  assert.equal(result.hybrid.parents[1], "Мешок селекционера");
  assert.equal(result.hybrid.dust, Math.round(5002*.97));
  assert.equal(result.sackFert,3);
  assert.deepEqual(await q("SELECT count FROM f_barn WHERE strain='p:fert'"),[[3]]);
  assert.deepEqual(await q("SELECT * FROM f_inv WHERE strain='winter-sack'"),[]);
  assert.ok((await farm.plant(player,4,"event-berry")).error);
  db.exec("UPDATE f_plots SET grown=1200");
  assert.ok((await farm.dig(player,4)).error);
  advance(7*DAY);
  await farm.plant(player,0,"event-berry");
  db.exec("UPDATE f_plots SET grown=1200");
  assert.equal((await farm.harvest(player,0)).hybrid,null);
});

test("Урожай даёт три или четыре пачки только за успешный сбор, поддерживает короткий ответ", async t => {
  const { db, q, advance } = makeFarm(t);
  let roll = .249;
  t.mock.method(Math, "random", () => roll);
  db.exec("INSERT INTO f_strains VALUES ('high','high','{\"dust\":10001}',1); INSERT INTO f_inv VALUES(101,'high',1,0)");
  launch(db);
  for (const [chance, bonus, total] of [[.249,4,4],[.25,3,7],[.99,3,10]]) {
    roll = chance;
    await farm.plant(player,0,"event-berry");
    assert.ok((await farm.harvest(player,0)).error);
    db.exec("UPDATE f_plots SET grown=1200");
    const r = await farm.harvest(player,0,Date.now(),true);
    assert.equal(r.sackFert,bonus);
    assert.equal(r.farm_patch.sack_fert_count,total);
    assert.equal(r.farm_patch.sack_fert_product.name,"Удобрение");
    assert.ok((await farm.harvest(player,0)).error);
  }
  advance(7*DAY);
  await farm.plant(player,0,"event-berry");
  db.exec("UPDATE f_plots SET grown=1200");
  assert.equal((await farm.harvest(player,0)).sackFert,0);
  assert.deepEqual(await q("SELECT count FROM f_barn WHERE strain='p:fert'"),[[10]]);
});

for (const green of [false,true]) test("Один финальный приз и медаль, мешок " + (green ? "урожая" : "селекционера"), async t => {
  const { db, q, advance } = makeFarm(t);
  launch(db);
  if (green) db.exec("UPDATE f_sacks SET harvest=1");
  const medal = green ? "winter_sack_green" : "winter_sack";
  advance(7*DAY-1);
  assert.equal((await farm.achievementsOf(player.id)).some(m=>m.id===medal),false);
  assert.ok((await farm.claimSack(player)).error);
  advance(1);
  assert.equal((await farm.achievementsOf(player.id)).some(m=>m.id===medal),true);
  assert.equal((await farm.achievementsOf(player.id)).find(m=>m.id===medal).event_at, START+7*DAY);
  const replies = await Promise.all([farm.claimSack(player),farm.claimSack(player)]);
  assert.equal(replies.filter(r=>r.error).length,1);
  assert.equal(replies.find(r=>r.farm).farm.sack,null);
  assert.deepEqual(await q("SELECT dust FROM f_farms"),[[green ? 10 : 120010]]);
  assert.deepEqual(await q("SELECT count FROM f_barn WHERE strain='p:fert'"),[[50]]);
  assert.equal((await farm.achievementsOf(player.id)).filter(m=>m.id===medal).length,1);
});

test("Центр занят до подтверждённого сбора, бонус действует только после него", async t => {
  const { db, advance } = makeFarm(t);
  t.mock.method(Math,"random",()=>.3);
  await farm.plant(player,4,"event-berry");
  launch(db);
  assert.equal((await farm.farmState(player)).sack.waiting,true);
  assert.ok((await farm.harvest(player,4)).error);
  await farm.plant(player,0,"event-berry");
  db.exec("UPDATE f_plots SET grown=1200");
  const beforeLanding = await farm.harvest(player,0);
  assert.equal(beforeLanding.hybrid,null);
  assert.equal(beforeLanding.sackFert,0);
  const center = await farm.harvest(player,4);
  assert.equal(center.crop,1);
  assert.equal(center.sackFert,0);
  assert.equal(center.farm.sack.waiting,false);
  assert.ok((await farm.plant(player,4,"event-berry")).error);
  advance(7*DAY);
  assert.equal((await farm.plant(player,4,"event-berry")).error,undefined);
});

test("Пак из девяти грядок идёт по порядку, повтор не даёт второй награды", async t => {
  const { db, q } = makeFarm(t);
  t.mock.method(Math,"random",()=>.99);
  db.exec("UPDATE f_farms SET unlocked=9");
  const picks = [];
  for (let idx=8;idx>=0;idx--) {
    await farm.plant(player,idx,"event-berry");
    picks.push({idx,planted:START,crop:"event-berry"});
  }
  db.exec("UPDATE f_plots SET grown=1200");
  const pack = await farm.harvestPack(player,picks);
  assert.deepEqual(pack.loot.map(r=>r.idx),picks.map(p=>p.idx));
  assert.ok(pack.loot.every(r=>r.sackFert===0));
  assert.equal(pack.farm_patch.patches.length,9);
  assert.equal(pack.farm_patch.patches.at(-1).dust,46);
  assert.equal(pack.farm_patch.patches.at(-1).seeds[0].count,24);
  const replay = await farm.harvestPack(player,picks);
  assert.ok(replay.loot.every(r=>r.error));
  assert.equal(replay.farm.dust,46);
  assert.deepEqual(await q("SELECT count(*) FROM f_plots"),[[0]]);
});

test("Пак отклоняет дубли, сохраняет новую посадку и выдаёт остальной урожай", async t => {
  const { db } = makeFarm(t);
  t.mock.method(Math,"random",()=>.99);
  for (const i of [0,1]) await farm.plant(player,i,"event-berry");
  db.exec("UPDATE f_plots SET grown=1200");
  const pick = {idx:0,planted:START,crop:"event-berry"};
  for (const bad of [[],[pick,pick],[{...pick,idx:9}],[{...pick,planted:null}],Array(10).fill(pick)])
    assert.ok((await farm.harvestPack(player,bad)).error);
  const r = await farm.harvestPack(player,[{...pick,planted:START-1},{...pick,idx:1}]);
  assert.ok(r.loot[0].error);
  assert.equal(r.loot[1].crop,1);
  assert.equal(r.farm.plots[0].crop,"event-berry");
  assert.equal(r.farm.plots[1].crop,null);
});

test("Гость видит только приземлившийся мешок хозяина в течение события", async t => {
  const {db,advance} = makeFarm(t);
  const guest = {id:102};
  await farm.plant(player,4,"event-berry");
  launch(db);
  assert.equal((await farm.visit(guest,"farm")).sack,undefined);
  db.exec("UPDATE f_plots SET grown=1200");
  await farm.harvest(player,4);
  assert.equal((await farm.visit(guest,"farm")).sack.harvest,false);
  db.exec("UPDATE f_sacks SET harvest=1");
  assert.equal((await farm.visit(guest,"farm")).sack.harvest,true);
  advance(7*DAY);
  assert.equal((await farm.visit(guest,"farm")).sack,undefined);
});

test("Письмо принимается один раз за неделю, даже пока центр занят", async t => {
  const {db, q, advance} = makeFarm(t);
  const user = {...player, username:"garden"};
  assert.ok((await farm.sendSantaLetter(user,"До начала")).error);
  await farm.plant(player,4,"event-berry");
  launch(db);
  const migration = readFileSync(new URL("../migrations/20261211_santa_letters.sql",import.meta.url),"utf8");
  db.exec(migration);
  db.exec("INSERT INTO g_links(user,title,state) VALUES(101,'Мой канал','linked')");
  for (const wish of ["  ", "x".repeat(501), null, {}, "a\0b"])
    assert.ok((await farm.sendSantaLetter(user,wish)).error);
  const first = await farm.farmState(user);
  assert.equal(first.sack.waiting,true);
  assert.equal(first.sack.letterSent,false);
  const results = await Promise.all(["  Хочу ёлку!  ","Замена"].map(w=>farm.sendSantaLetter(user,w)));
  assert.deepEqual(results,[{sent:true},{sent:true,already:true}]);
  const state = await farm.farmState(user);
  assert.equal(state.sack.letterSent,true);
  assert.ok(!JSON.stringify(state).includes("Хочу ёлку"));
  assert.deepEqual((await farm.santaLetters(0)).rows,[[1,101,START,START,"Мой канал","garden","Хочу ёлку!"]]);
  assert.deepEqual((await farm.santaLetters(1)).rows,[]);
  db.prepare("INSERT INTO f_farms(user,pub,created) VALUES(102,'new',?)").run(START);
  advance(7*DAY);
  assert.ok((await farm.sendSantaLetter({id:102},"Поздно")).error);
  assert.deepEqual(await q("SELECT count(*) FROM f_santa_letters"),[[1]]);
  advance(301);
  assert.deepEqual(await farm.santaLetters(1),{done:true,rows:[]});
});

import { start, move, replay, replayRun, resumeRun, recordedMoves, maxLevel, spawnLevel } from "../../../games/moon2047.mjs";

test("2047 — слияние один раз, пустой ход, победа", () => {
  const g = start(37,true);
  g.cells = [1,1,1,1,...Array(12).fill(0)];
  assert.deepEqual(move(g,0).merged, [0,1]);
  assert.deepEqual(g.cells.slice(0,2), [2,2]);
  g.cells = [10,10,...Array(14).fill(0)];
  assert.equal(move(g,1),false);
  assert.equal(g.moves,"0");
  move(g,2);
  assert.equal(g.cells[3],11);
  assert.ok(g.done);
  assert.equal(move(g,3),false);
  assert.equal(replay(1,"x"),null);
});

test("2047 — повтор входа, рост цен, проверка ходов и ровно одно семя", async t => {
  const {db,advance} = makeFarm(t);
  const catalog = [
    ["h987cd9ad50", "Солнечный мох", {"shape": "moss", "color": "sun", "minutes": 15, "dust": 5, "vinyl": 0.03, "thirst": 25, "bonus": null, "gen": 1, "points": 2}],
    ["h6136abde1a", "Лунный хрусталь", {"shape": "crystal", "color": "moss", "minutes": 30, "dust": 10, "vinyl": 0.07, "thirst": 20, "bonus": null, "gen": 1, "points": 2}],
    ["h2b4e3c96c4", "Кометные ягоды", {"shape": "berry", "color": "crystal", "minutes": 110, "dust": 20, "vinyl": 0.12, "thirst": 45, "bonus": null, "gen": 3, "points": 4}],
    ["hb65538f333", "Кометные грибы", {"shape": "mushroom", "color": "crystal", "minutes": 82, "dust": 40, "vinyl": 0.15, "thirst": 45, "bonus": null, "gen": 12, "points": 3}],
    ["h7bfde63465", "Щедрые туманные колосья", {"shape": "grain", "color": "nebula", "minutes": 27, "dust": 80, "vinyl": 0.13, "thirst": 35, "bonus": "rich", "gen": 29, "points": 2}],
    ["hdfa3dc76ea", "Счастливая кометная тыква", {"shape": "pumpkin", "color": "crystal", "minutes": 260, "dust": 160, "vinyl": 0.27, "thirst": 80, "bonus": "lucky", "gen": 17, "points": 9}],
    ["h6c61c3101c", "Щедрые сияющие грибы", {"shape": "mushroom", "color": "aurora", "minutes": 42, "dust": 320, "vinyl": 0.25, "thirst": 140, "bonus": "rich", "gen": 58, "points": 2}],
    ["h79fc62caa7", "Сияющий звездоцвет", {"shape": "flower", "color": "aurora", "minutes": 25, "dust": 637, "vinyl": 0.16, "thirst": 80, "bonus": null, "gen": 63, "points": 2}],
    ["h7d8b5f056c", "Огненный кактус", {"shape": "cactus", "color": "ember", "minutes": 46, "dust": 1274, "vinyl": 0.5, "thirst": 240, "bonus": null, "gen": 70, "points": 2}],
    ["h1adbf21e8d", "Щедрый солнечный кактус", {"shape": "cactus", "color": "sun", "minutes": 26, "dust": 2552, "vinyl": 0.39, "thirst": 175, "bonus": "rich", "gen": 86, "points": 2}],
    ["h755f83c795", "Щедрый огненный хрусталь", {"shape": "crystal", "color": "ember", "minutes": 20, "dust": 5104, "vinyl": 0.27, "thirst": 155, "bonus": "rich", "gen": 78, "points": 2}],
    ["h4a714ffca9", "Счастливый солнечный хрусталь", {"shape": "crystal", "color": "sun", "minutes": 42, "dust": 10194, "vinyl": 0.12, "thirst": 35, "bonus": "lucky", "gen": 23, "points": 2}],
    ["h46823490bc", "Щедрая кометная тыква", {"shape": "pumpkin", "color": "crystal", "minutes": 37, "dust": 20376, "vinyl": 0.44, "thirst": 240, "bonus": "rich", "gen": 95, "points": 2}],
    ["h2d465e12d6", "Щедрый огненный хрусталь", {"shape": "crystal", "color": "ember", "minutes": 15, "dust": 40449, "vinyl": 0.5, "thirst": 240, "bonus": "rich", "gen": 93, "points": 2}],
    ["h1cd1aea8ef", "Звёздные колосья", {"shape": "grain", "color": "berry", "minutes": 7, "dust": 80716, "vinyl": 0.5, "thirst": 235, "bonus": null, "gen": 114, "points": 2}],
    ["hca8f662908", "Дождевой огненный звездоцвет", {"shape": "flower", "color": "ember", "minutes": 17, "dust": 162010, "vinyl": 0.5, "thirst": 195, "bonus": "rain", "gen": 118, "points": 2}],
    ["h10b91be32c", "Огненный кактус", {"shape": "cactus", "color": "ember", "minutes": 9, "dust": 322196, "vinyl": 0.45, "thirst": 240, "bonus": null, "gen": 115, "points": 2}],
    ["h5a903cd849", "Щедрые солнечные колосья", {"shape": "grain", "color": "sun", "minutes": 7, "dust": 640179, "vinyl": 0.44, "thirst": 240, "bonus": "rich", "gen": 142, "points": 2}],
    ["h22cfa46668", "Щедрый кометный хрусталь", {"shape": "crystal", "color": "crystal", "minutes": 21, "dust": 1270906, "vinyl": 0.37, "thirst": 200, "bonus": "rich", "gen": 154, "points": 2}],
    ["hbb618f1d4d", "Щедрые полуночные ягоды", {"shape": "berry", "color": "night", "minutes": 9, "dust": 2240798, "vinyl": 0.43, "thirst": 210, "bonus": "rich", "gen": 156, "points": 2}],
    ["ha45b51c00a", "Стойкий полуночный мох", {"shape": "moss", "color": "night", "minutes": 10, "dust": 3909823, "vinyl": 0.32, "thirst": 175, "bonus": "hardy", "gen": 166, "points": 2}],
    ["hb5e9dab5ea", "Щедрые полуночные ягоды", {"shape": "berry", "color": "night", "minutes": 7, "dust": 6815406, "vinyl": 0.5, "thirst": 230, "bonus": "rich", "gen": 166, "points": 2}],
    ["h7d4bc5feee", "Полуночные грибы", {"shape": "mushroom", "color": "night", "minutes": 6, "dust": 11876084, "vinyl": 0.5, "thirst": 240, "bonus": null, "gen": 174, "points": 2}],
    ["h310b8c3ace", "Стойкий кометный звездоцвет", {"shape": "flower", "color": "crystal", "minutes": 5, "dust": 20665044, "vinyl": 0.5, "thirst": 240, "bonus": "hardy", "gen": 181, "points": 2}],
    ["h9bbe5c0436", "Щедрые туманные колосья", {"shape": "grain", "color": "nebula", "minutes": 49, "dust": 35648485, "vinyl": 0.33, "thirst": 100, "bonus": "rich", "gen": 226, "points": 2}],
    ["h14b65c04fd", "Щедрый туманный мох", {"shape": "moss", "color": "nebula", "minutes": 11, "dust": 60953133, "vinyl": 0.48, "thirst": 160, "bonus": "rich", "gen": 225, "points": 2}],
    ["h2837729c95", "Щедрый сияющий звездоцвет", {"shape": "flower", "color": "aurora", "minutes": 6, "dust": 104038685, "vinyl": 0.5, "thirst": 240, "bonus": "rich", "gen": 194, "points": 2}],
    ["h84cbeaab96", "Полуночные ягоды", {"shape": "berry", "color": "night", "minutes": 8, "dust": 178108007, "vinyl": 0.5, "thirst": 240, "bonus": null, "gen": 223, "points": 2}],
    ["hb19efa3939", "Ледяной хрусталь", {"shape": "crystal", "color": "frost", "minutes": 6, "dust": 306806072, "vinyl": 0.5, "thirst": 240, "bonus": null, "gen": 208, "points": 2}],
    ["h9d622e31d5", "Щедрый солнечный кактус", {"shape": "cactus", "color": "sun", "minutes": 7, "dust": 527400739, "vinyl": 0.5, "thirst": 240, "bonus": "rich", "gen": 219, "points": 2}],
    ["h3024149fe2", "Плодовитый солнечный хрусталь", {"shape": "crystal", "color": "sun", "minutes": 7, "dust": 910792587, "vinyl": 0.5, "thirst": 240, "bonus": "seedy", "gen": 216, "points": 2}],
    ["h50f99a1624", "Кометный мох", {"shape": "moss", "color": "crystal", "minutes": 120, "dust": 1566439905, "vinyl": 0.47, "thirst": 170, "bonus": null, "gen": 230, "points": 4}],
    ["h29960ee6f1", "Полуночный звездоцвет", {"shape": "flower", "color": "night", "minutes": 7, "dust": 2694899170, "vinyl": 0.48, "thirst": 220, "bonus": null, "gen": 230, "points": 2}],
    ["h259ba3c3de", "Щедрая звёздная тыква", {"shape": "pumpkin", "color": "berry", "minutes": 7, "dust": 4666558311, "vinyl": 0.47, "thirst": 225, "bonus": "rich", "gen": 239, "points": 2}],
    ["hfadc0e0a36", "Звёздные грибы", {"shape": "mushroom", "color": "berry", "minutes": 6, "dust": 8064364837, "vinyl": 0.5, "thirst": 210, "bonus": null, "gen": 246, "points": 2}],
    ["hb851021be2", "Звёздный хрусталь", {"shape": "crystal", "color": "berry", "minutes": 8, "dust": 14088006813, "vinyl": 0.5, "thirst": 205, "bonus": null, "gen": 252, "points": 2}],
    ["h3746763458", "Щедрые звёздные ягоды", {"shape": "berry", "color": "berry", "minutes": 7, "dust": 23505573661, "vinyl": 0.46, "thirst": 210, "bonus": "rich", "gen": 253, "points": 2}],
    ["hf9becb2bd0", "Щедрый звёздный хрусталь", {"shape": "crystal", "color": "berry", "minutes": 10, "dust": 41838570847, "vinyl": 0.46, "thirst": 240, "bonus": "rich", "gen": 257, "points": 2}],
    ["h1eb7fbf232", "Щедрый туманный кактус", {"shape": "cactus", "color": "nebula", "minutes": 10, "dust": 74323143471, "vinyl": 0.5, "thirst": 240, "bonus": "rich", "gen": 262, "points": 2}],
  ];
  const insert = db.prepare("INSERT INTO f_strains (id,name,genes,created) VALUES (?,?,?,?)");
  for (const [id,name,genes] of catalog) insert.run(id,name,JSON.stringify(genes),START);
  const s = await farm.moonStart(player,4);
  assert.deepEqual(s.plants.map(p => p.id),catalog.map(r => r[0]));
  assert.deepEqual(await farm.moonStart(player),s);
  assert.ok((await farm.moonStart(player,3)).error);
  assert.equal(s.plants.length,maxLevel);
  assert.deepEqual(s.plants.slice(0,11).map(p=>p.dust),[5, 10, 20, 40, 80, 160, 320, 637, 1274, 2552, 5104]);
  for (let i=1;i<s.plants.length;i++) {
    const sum=2*s.plants[i-1].dust;
    assert.ok(Math.abs(s.plants[i].dust-sum)/sum < (i<11 ? .005 : i<19 ? .01 : .17));
  }
  const g = replayRun(s.seed,"",s.run);
  assert.ok((await farm.moonFinish(player,s.run,"")).error);
  while (!g.done) {
    const dir = g.moves.length % 4;
    assert.ok([0,1,2,3].some(i => move(g,(dir+i)%4)));
  }
  assert.deepEqual(replayRun(s.seed,g.moves,s.run),g);
  assert.ok((await farm.moonFinish({id:102},s.run,g.moves)).error);
  assert.ok((await farm.moonFinish(player,s.run,g.moves+"0")).error);
  const migrated = g.moves.slice(0,1)+"|"+g.moves.slice(1);
  const finish = () => farm.moonFinish(player,s.run,migrated);
  const answers = await Promise.all([finish(),finish()]);
  assert.equal(answers[0].reward,s.plants[g.peak-1].name);
  assert.deepEqual(answers[1],answers[0]);
  assert.match(s.run,/^v4:/);
  assert.deepEqual(db.prepare("SELECT run,peak,moves,done FROM f_moon_outbox").all().map(Object.values),
    [[s.run,g.peak,g.moves.length,1]]);
  const rows = db.prepare("SELECT strain,count FROM f_inv WHERE user=? AND count=1").all(player.id);
  assert.equal(rows.length,1);
  const id = rows[0].strain;
  assert.equal(id,s.plants[g.peak-1].id);
  assert.equal(db.prepare("SELECT count(*) AS n FROM f_strains").get().n,2+maxLevel);
  assert.equal((await farm.strains([id]))[id].name,answers[0].reward);
  // Новые гибриды на первых трёх ступенях. Мифические и скрытые исключены.
  for (let i=0;i<3;i++) {
    const [,name,genes] = catalog[i];
    insert.run("hnew"+i,name+" II",JSON.stringify({...genes,color:"aurora"}),START);
    for (const flag of ["myth","hidden","odd"])
      insert.run(flag+i,name,JSON.stringify({...genes,[flag]:true}),START);
  }
  const varied = await farm.moonStart(player);
  assert.match(varied.run,/^v5:/);
  assert.ok((await farm.moonStart(player,4,varied.run)).error);
  assert.deepEqual(varied.plants.slice(0,3).map(p=>p.id),["hnew0","hnew1","hnew2"]);
  insert.run("hlater","Ещё один сорт",JSON.stringify(catalog[0][2]),START);
  assert.deepEqual(await farm.moonStart(player),varied);
  const opening = replayRun(varied.seed,"",varied.run);
  const expected = varied.plants[opening.peak-1];
  assert.equal((await farm.moonFinish(player,varied.run,"",true)).reward,expected.name);
  assert.equal(db.prepare("SELECT count FROM f_inv WHERE user=? AND strain=?").get(player.id,expected.id).count,1);
  const abandoned = await farm.moonStart(player);
  assert.notEqual(abandoned.run,varied.run);
  assert.notEqual(abandoned.plants[0].id,varied.plants[0].id);
  assert.ok((await farm.moonStart(player,4,"invalid")).error);
  const second = await farm.moonStart(player,5,abandoned.run);
  assert.notEqual(second.run,abandoned.run);
  assert.notEqual(second.plants[0].id,abandoned.plants[0].id);
  assert.deepEqual(await farm.moonStart(player,5,abandoned.run),second);
  assert.equal((await farm.moonFinish(player,abandoned.run,"",true)).stale,true);
  assert.equal(db.prepare("SELECT sum(count) AS n FROM f_inv WHERE user=?").get(player.id).n,32);
  assert.equal(db.prepare("SELECT count(*) AS n FROM f_moon_outbox").get().n,2);
  assert.ok((await finish()).error);
  const partial = replayRun(second.seed,"",second.run);
  while (partial.peak < 3) {
    const dir = partial.moves.length % 4;
    assert.ok([0,1,2,3].some(i => move(partial,(dir+i)%4)));
  }
  const best = second.plants[Math.max(...partial.cells)-1];
  db.prepare("INSERT INTO f_inv (user,strain,count,listed) VALUES (?,?,4,1) ON CONFLICT(user,strain) DO UPDATE SET count=4,listed=1").run(player.id,best.id);
  const claim = () => farm.moonFinish(player,second.run,partial.moves,true);
  assert.ok((await farm.moonFinish(player,second.run,"bad",true)).error);
  assert.equal((await claim()).reward,best.name);
  assert.equal(db.prepare("SELECT done FROM f_moon_outbox WHERE run=?").get(second.run).done,0);
  const badge = async () => (await farm.farmStorage(player,["inv"])).seed_drops[best.id];
  assert.equal(await badge(),START+300);
  advance(120);
  await claim();
  assert.equal(await badge(),START+300);
  const bag=db.prepare("SELECT count,listed FROM f_inv WHERE user=? AND strain=?").get(player.id,best.id);
  assert.deepEqual([bag.count,bag.listed],[5,1]);
  advance(180);
  assert.equal(await badge(),undefined);
});

test("2047 — от 7 выпадают тройки, от 63 ещё и семёрки", () => {
  const counts = peak => {
    const n = [0,0,0];
    for (let i=0;i<100;i++) n[spawnLevel(peak,i/100)-1]++;
    return n;
  };
  assert.deepEqual(counts(2),[100,0,0]);
  assert.deepEqual(counts(3),[90,10,0]);
  assert.deepEqual(counts(6),[80,15,5]);
  const game=start(2047);
  game.cells=[1,0,0,0,0,0,0,0,1,0,0,0,2,0,0,0];
  const step=move(game,1);
  assert.deepEqual(step.travel,[[0,0],[8,0],[12,4]]);
  assert.equal(game.cells[0],2);
  assert.equal(game.cells[4],2);
});

test("Подземелье — все размеры доступны без еды, обычные блюда и остатки целы", async t => {
  const {db} = makeFarm(t);
  const state = await farm.dgState(player);
  assert.deepEqual(state.need,{s:0,m:0,l:0});
  assert.ok((await farm.dgStart(player,"unknown")).error);
  for (const size of ["s","m","l"]) {
    const r = await farm.dgStart(player,size);
    assert.equal(r.ate,0);
    assert.equal(r.secret,false);
    assert.equal(r.chest_loot.length,{s:1,m:2,l:4}[size]);
    assert.ok((await farm.dgFinish(player,r.run,0,false,true)).ok);
  }
  db.exec("INSERT INTO d_pack VALUES (101,0,'p:ration'),(101,1,'p:bread'),(101,2,'p:tea'); INSERT INTO d_bite VALUES (101,1,1)");
  const before=(await farm.dgState(player)).pack;
  for (const size of ["s","m","l"]) {
    const r=await farm.dgStart(player,size);
    assert.equal(r.ate,0);
    assert.deepEqual((await farm.dgState(player)).pack,before);
  }
});

test("Странная похлёбка открывает тайную комнату только в большом, продолжение не тратит вторую", async t => {
  const {db}=makeFarm(t);
  db.exec("INSERT INTO d_pack VALUES (101,1,'p:brew'),(101,2,'p:brew'),(101,3,'p:bread')");
  for (const size of ["s","m"]) assert.match((await farm.dgStart(player,size)).error,/похлёбкой/);
  const r=await farm.dgStart(player,"l");
  assert.equal(r.secret,true);
  assert.equal(r.ate,0);
  for(let i=0;i<2;i++) {
    const d=await farm.dgState(player);
    assert.equal(d.secret,true);
    assert.equal(d.run,r.run);
    assert.deepEqual(d.pack.map(p=>p.item),["p:brew","p:bread"]);
  }
});

test("В ноль здоровья нужен чай, лечение расходует по одной порции из амбара",async t=>{
  const {db}=makeFarm(t);
  db.exec("INSERT INTO d_hero(user,hp) VALUES(101,0); INSERT INTO f_barn(user,strain,count) VALUES(101,'p:tea',1),(101,'p:honeytea',1)");
  assert.match((await farm.dgStart(player,"s")).error,/чаю/);
  assert.equal((await farm.dgDrink(player,"p:tea")).hp,30);
  assert.equal((await farm.dgDrink(player,"p:honeytea")).hp,80);
  assert.equal(db.prepare("SELECT sum(count) AS n FROM f_barn WHERE user=101").get().n,0);
  assert.ok((await farm.dgStart(player,"s")).run);
});

test("Мифическое блюдо тратится только при возрождении",async t=>{
  const {db}=makeFarm(t);
  db.exec("INSERT INTO d_pack VALUES (101,1,'p:bread@g:sun:1:m')");
  for (const revived of [false,true]) {
    const r=await farm.dgStart(player,"s");
    assert.equal(r.revive,1);
    await farm.dgFinish(player,r.run,0,false,false,revived);
    assert.equal((await farm.dgState(player)).pack.length,revived?0:1);
  }
});

test("2047 — прежняя партия сохраняет цену и награду до следующего старта", async t => {
  const {db}=makeFarm(t);
  const run=crypto.randomUUID();
  db.prepare("INSERT INTO f_moon2047(user,run,seed) VALUES (?,?,2047)").run(player.id,run);
  const old = [["h003c12c7e8", "Туманные колосья", {"shape": "grain", "color": "nebula", "minutes": 35, "dust": 12, "vinyl": 0.06, "thirst": 30, "bonus": null, "gen": 3, "points": 2}],
    ["h055eb40c57", "Счастливый кометный кактус", {"shape": "cactus", "color": "crystal", "minutes": 187, "dust": 119, "vinyl": 0.28, "thirst": 85, "bonus": "lucky", "gen": 17, "points": 6}],
    ["h21cd6e3e0c", "Кометный звездоцвет", {"shape": "flower", "color": "crystal", "minutes": 135, "dust": 53, "vinyl": 0.22, "thirst": 55, "bonus": null, "gen": 8, "points": 5}],
    ["h82cd56219e", "Огненный звездоцвет", {"shape": "flower", "color": "ember", "minutes": 23, "dust": 192, "vinyl": 0.13, "thirst": 50, "bonus": null, "gen": 38, "points": 2}],
    ["h850be10327", "Кометный хрусталь", {"shape": "crystal", "color": "crystal", "minutes": 264, "dust": 99, "vinyl": 0.28, "thirst": 95, "bonus": null, "gen": 15, "points": 9}],
    ["h987cd9ad50", "Солнечный мох", {"shape": "moss", "color": "sun", "minutes": 15, "dust": 5, "vinyl": 0.03, "thirst": 25, "bonus": null, "gen": 1, "points": 2}],
    ["hc86f19c4c9", "Звёздные грибы", {"shape": "mushroom", "color": "berry", "minutes": 39, "dust": 13, "vinyl": 0.06, "thirst": 30, "bonus": null, "gen": 4, "points": 2}],
    ["hcce107ad23", "Щедрые ледяные ягоды", {"shape": "berry", "color": "frost", "minutes": 60, "dust": 16, "vinyl": 0.07, "thirst": 25, "bonus": "rich", "gen": 2, "points": 2}],
    ["hcf950ae087", "Счастливая солнечная тыква", {"shape": "pumpkin", "color": "sun", "minutes": 50, "dust": 24, "vinyl": 0.15, "thirst": 30, "bonus": "lucky", "gen": 8, "points": 2}],
    ["he470a5f416", "Огненные колосья", {"shape": "grain", "color": "ember", "minutes": 25, "dust": 137, "vinyl": 0.13, "thirst": 55, "bonus": null, "gen": 37, "points": 2}],
    ["hfa0c5ce25e", "Лунный кактус", {"shape": "cactus", "color": "moss", "minutes": 25, "dust": 9, "vinyl": 0.05, "thirst": 20, "bonus": null, "gen": 2, "points": 2}]];
  for (const [id,name,genes] of old) db.prepare("INSERT INTO f_strains VALUES (?,?,?,?)").run(id,name,JSON.stringify(genes),START);
  const original=await farm.moonStart(player);
  assert.equal(original.run,run);
  assert.deepEqual(original.plants.map(p=>p.dust),[5,9,12,13,16,24,53,99,119,137,192]);
  const g=start(original.seed);
  while(g.peak<2) assert.ok([0,1,2,3].some(i=>move(g,i)));
  const result=await farm.moonFinish(player,run,g.moves,true);
  assert.equal(result.reward,"Лунный кактус");
  assert.equal(db.prepare("SELECT count FROM f_inv WHERE user=? AND strain='hfa0c5ce25e'").get(player.id).count,1);
});

test("2047 — при первом 1274 поле расширяется, старые клетки остаются в центре",()=>{
  for (const dir of [0,1,2,3]) {
    const g=start(2047);
    g.cells=[8,8,2,0,8,0,0,0,...Array(8).fill(0)];
    const {beforeExpansion}=move(g,dir);
    assert.equal(g.size,6);
    assert.equal(g.done,false);
    assert.equal(g.cells.length,36);
    const expected=Array(36).fill(0);
    beforeExpansion.forEach((v,i)=>{expected[(1+(i>>2))*6+1+i%4]=v;});
    assert.equal(expected[g.born],0);
    expected[g.born]=g.cells[g.born];
    assert.deepEqual(g.cells,expected);
    g.cells.fill(0);
    g.cells[30]=g.cells[35]=11;
    assert.equal(move(g,2).beforeExpansion,null);
    assert.equal(g.cells[35],12);
    assert.equal(g.done,false);
  }
});

test("2047 — на 6×6 партия завершается, только когда больше нет ходов",()=>{
  const g=start(77);
  g.size=6;
  g.peak=11;
  g.cells=Array.from({length:36},(_,i)=>4+((i+Math.floor(i/6))%2));
  g.cells[0]=11;
  g.cells.splice(30,6,4,5,4,5,4,0);
  assert.ok(move(g,2));
  assert.ok(g.done);
  assert.equal(move(g,0),false);
});

test("2047 — начатая v2 расширяется только на 11-й ступени",()=>{
  const g=start(7,false,11);
  g.cells=[8,8,...Array(14).fill(0)];
  assert.equal(move(g,0).beforeExpansion,null);
  assert.equal(g.size,4);
  g.cells=[10,10,...Array(14).fill(0)];
  assert.ok(move(g,0).beforeExpansion);
  assert.equal(g.size,6);
});


test("2047 — v4 расширяется на 9-й и 11-й ступени, v3 расширяется сразу до 6×6",()=>{
  const run="v4:demo", g=replayRun(49,"",run), expansions=[];
  for(let d=0;d<3500&&!g.done&&g.size<6;d++){
    const dir=d%4,step=move(g,dir);
    if(!step?.beforeExpansion)continue;
    expansions.push([g.peak,g.size]);
    const before=step.beforeExpansion;
    const size=Math.sqrt(before.length),offset=step.expansionOffset;
    before.forEach((value,i)=>{
      const dst=(Math.floor(i/size)+offset)*g.size+i%size+offset;
      if(dst!==g.born)assert.equal(g.cells[dst],value);
    });
    assert.deepEqual(replayRun(49,g.moves,run),g);
    if(g.size===5)assert.equal(replayRun(49,g.moves,"v3:demo").size,6);
  }
  assert.deepEqual(expansions,[[9,5],[11,6]]);
});


test("2047 — v5 меняет выпадение на ходе открытия 14-й ступени, v4 сохраняет прежние правила",()=>{
  const distribution=(peak,boosted)=>{
    const counts=[0,0,0];
    for(let i=0;i<100;i++) counts[spawnLevel(peak,i/100,boosted,false)-1]++;
    return counts;
  };
  assert.deepEqual(distribution(13,true),[80,15,5]);
  assert.deepEqual(distribution(14,true),[0,70,30]);
  assert.deepEqual(distribution(38,true),[0,70,30]);
  assert.deepEqual(distribution(14,false),[80,15,5]);
  for(const version of [4,5]){
    const game=replayRun(2047,"","v"+version+":demo");
    game.size=6;
    game.cells=[13,13,...Array(34).fill(0)];
    game.peak=13;
    game.seed=12345;
    assert.ok(move(game,0));
    assert.equal(game.peak,14);
    assert.equal(game.cells[game.born],version===5?2:1);
  }
});

test("2047 — запись v5 воспроизводится после 200 выпадений с 14-й ступени",()=>{
  const run="v5:demo", game=replayRun(49,"",run);
  let count=0;
  for(let i=0;i<10000&&!game.done&&count<200;i++){
    if(!move(game,i%4)||game.peak<14)continue;
    assert.ok([2,3].includes(game.cells[game.born]));
    count++;
  }
  assert.equal(count,200);
  assert.deepEqual(replayRun(49,game.moves,run),game);
});


test("2047 — переход v4 после открытия 14-й ступени сохраняет поле и точку смены правил",()=>{
  const run="v4:demo", old=replayRun(49,"",run);
  for(let i=0;i<10000 && old.moves.length<6420 && !old.done;i++) move(old,i%4);
  assert.equal(old.peak,14);
  const boundary=old.moves.length;
  const previous=replayRun(49,old.moves+"|",run);
  for(let i=0;i<25;i++) assert.ok([0,1,2,3].some(d=>move(previous,(i+d)%4)));
  const game=resumeRun(49,recordedMoves(previous),run);
  assert.deepEqual(game.cells,previous.cells);
  assert.equal(game.seed,previous.seed);
  assert.equal(game.boostFrom,boundary);
  assert.equal(game.fourthFrom,previous.moves.length);
  for(let i=0;i<100;i++){
    assert.ok([0,1,2,3].some(d=>move(game,(i+d)%4)));
    assert.ok([2,3,4].includes(game.cells[game.born]));
  }
  const log=recordedMoves(game);
  assert.equal(log.indexOf("|"),old.moves.length);
  assert.equal(game.moves.length,previous.moves.length+100);
  assert.deepEqual(resumeRun(49,log,run),game);
  assert.deepEqual(replayRun(49,log,run),game);
  assert.equal(replayRun(49,log+"|",run),null);
  assert.equal(replayRun(49,"|","v5:demo"),null);
  assert.equal(replayRun(49,"|","demo"),null);
  assert.equal(recordedMoves(resumeRun(49,"","v5:demo")),"!");
});


test("2047 — с 14-й ступени выпадают 2/3/4 в пропорции 80/15/5",()=>{
  for (const peak of [13,14,38]) {
    const counts=[0,0,0,0];
    for(let i=0;i<10000;i++) counts[spawnLevel(peak,i/10000)-1]++;
    assert.deepEqual(counts,peak===13?[8000,1500,500,0]:[0,8000,1500,500]);
  }
  const game=resumeRun(1,"","v5:demo");
  game.size=6;
  game.cells=[13,13,...Array(34).fill(0)];
  game.peak=13;
  game.seed=1; // Следующее случайное значение меньше 0,05.
  assert.ok(move(game,0));
  assert.equal(game.cells[game.born],4);
});

test("2047 — восстановление старых выпадений и продолжение с четвёртой ступенью",()=>{
  for(const [run,prefix] of [["v4:demo",""],["v4:demo","|"],["v5:demo",""]]){
    const old=replayRun(49,prefix,run);
    for(let i=0;i<10000 && old.moves.length<6450 && !old.done;i++) move(old,i%4);
    assert.equal(old.peak,14);
    const game=resumeRun(49,recordedMoves(old),run);
    assert.deepEqual(game.cells,old.cells);
    const levels=new Set();
    for(let i=0;i<200;i++){
      assert.ok([0,1,2,3].some(d=>move(game,(i+d)%4)));
      levels.add(game.cells[game.born]);
    }
    assert.deepEqual(levels,new Set([2,3,4]));
    const log=recordedMoves(game);
    assert.deepEqual(replayRun(49,log,run),game);
    assert.deepEqual(resumeRun(49,log,run),game);
    assert.equal(replayRun(49,log+"!",run),null);
    assert.equal(replayRun(49,log+"|",run),null);
  }
});

test("покупка пачки товаров проводит одну продажу и оставляет остаток на прилавке", async (t) => {
  const { db, q } = makeFarm(t);
  db.exec(`
    UPDATE f_farms SET dust=100 WHERE user=101;
    INSERT INTO f_farms (user,pub,dust,created) VALUES (102,'seller',20,1);
    INSERT INTO f_builds (user,kind,at) VALUES (101,'barn',1),(102,'shop',1);
    INSERT INTO f_stall (user,item,listed) VALUES (102,'p:egg',7);
  `);
  const unit = farm.stallPrice(5);
  const bought = await farm.buy(player, "seller", "p:egg", "Покупатель", "item", unit, 4);
  assert.equal(bought.ok, true);
  assert.equal(bought.price, unit * 4);
  assert.equal(bought.remaining, 3);
  assert.deepEqual(await q("SELECT count FROM f_barn WHERE user=101 AND strain='p:egg'"), [[4]]);
  const balances = [[100 - unit * 4], [20 + unit * 4]];
  assert.deepEqual(await q("SELECT dust FROM f_farms ORDER BY user"), balances);
  assert.deepEqual(await q("SELECT price FROM f_sales"), [[unit * 4]]);
  assert.deepEqual(await q("SELECT n FROM f_feed WHERE kind='buy'"), [[4]]);

  const staleStock = await farm.buy(player, "seller", "p:egg", "Покупатель", "item", unit, 4);
  assert.equal(staleStock.market_changed, true);
  db.exec("INSERT INTO f_prices (user,item,price) VALUES (102,'p:egg',9)");
  const stalePrice = await farm.buy(player, "seller", "p:egg", "Покупатель", "item", unit, 2);
  assert.equal(stalePrice.market_changed, true);
  assert.deepEqual(await q("SELECT dust FROM f_farms ORDER BY user"), balances);
  assert.deepEqual(await q("SELECT listed FROM f_stall WHERE user=102 AND item='p:egg'"), [[3]]);
  assert.deepEqual(await q("SELECT count FROM f_barn WHERE user=101 AND strain='p:egg'"), [[4]]);
  assert.deepEqual(await q("SELECT count(*) FROM f_sales"), [[1]]);
  db.exec("UPDATE f_farms SET dust=10 WHERE user=101");
  const insufficient = await farm.buy(player, "seller", "p:egg", "Покупатель", "item", 9, 2);
  assert.equal(insufficient.error, "Не хватает звёздной пыли");
  assert.deepEqual(await q("SELECT listed FROM f_stall WHERE user=102 AND item='p:egg'"), [[3]]);
  assert.deepEqual(await q("SELECT count(*) FROM f_sales"), [[1]]);
});
