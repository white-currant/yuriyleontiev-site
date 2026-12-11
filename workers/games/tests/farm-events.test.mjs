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
