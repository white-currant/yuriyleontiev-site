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

import { start, move, replay, value, spawnLevel } from "../../../games/moon2047.mjs";

test("2047 — слияние один раз, пустой ход, победа", () => {
  const g = start(37);
  g.cells = [1,1,1,1,...Array(12).fill(0)];
  assert.deepEqual(move(g,0).merged, [0,1]);
  assert.deepEqual(g.cells.slice(0,2), [2,2]);
  g.cells = [10,10,...Array(14).fill(0)];
  assert.equal(move(g,1),false);
  assert.equal(g.moves,"0");
  move(g,2);
  assert.equal(value(g.cells[3]),2047);
  assert.ok(g.done);
  assert.equal(move(g,3),false);
  assert.equal(replay(1,"x"),null);
});

test("2047 — повтор входа, рост цен, проверка ходов и ровно одно семя", async t => {
  const {db,advance} = makeFarm(t);
  const catalog = [["h987cd9ad50", "Солнечный мох", {"shape": "moss", "color": "sun", "minutes": 15, "dust": 5, "vinyl": 0.03, "thirst": 25, "bonus": null, "gen": 1, "points": 2}],
    ["hfa0c5ce25e", "Лунный кактус", {"shape": "cactus", "color": "moss", "minutes": 25, "dust": 9, "vinyl": 0.05, "thirst": 20, "bonus": null, "gen": 2, "points": 2}],
    ["h003c12c7e8", "Туманные колосья", {"shape": "grain", "color": "nebula", "minutes": 35, "dust": 12, "vinyl": 0.06, "thirst": 30, "bonus": null, "gen": 3, "points": 2}],
    ["hc86f19c4c9", "Звёздные грибы", {"shape": "mushroom", "color": "berry", "minutes": 39, "dust": 13, "vinyl": 0.06, "thirst": 30, "bonus": null, "gen": 4, "points": 2}],
    ["hcce107ad23", "Щедрые ледяные ягоды", {"shape": "berry", "color": "frost", "minutes": 60, "dust": 16, "vinyl": 0.07, "thirst": 25, "bonus": "rich", "gen": 2, "points": 2}],
    ["hcf950ae087", "Счастливая солнечная тыква", {"shape": "pumpkin", "color": "sun", "minutes": 50, "dust": 24, "vinyl": 0.15, "thirst": 30, "bonus": "lucky", "gen": 8, "points": 2}],
    ["h21cd6e3e0c", "Кометный звездоцвет", {"shape": "flower", "color": "crystal", "minutes": 135, "dust": 53, "vinyl": 0.22, "thirst": 55, "bonus": null, "gen": 8, "points": 5}],
    ["h850be10327", "Кометный хрусталь", {"shape": "crystal", "color": "crystal", "minutes": 264, "dust": 99, "vinyl": 0.28, "thirst": 95, "bonus": null, "gen": 15, "points": 9}],
    ["h055eb40c57", "Счастливый кометный кактус", {"shape": "cactus", "color": "crystal", "minutes": 187, "dust": 119, "vinyl": 0.28, "thirst": 85, "bonus": "lucky", "gen": 17, "points": 6}],
    ["he470a5f416", "Огненные колосья", {"shape": "grain", "color": "ember", "minutes": 25, "dust": 137, "vinyl": 0.13, "thirst": 55, "bonus": null, "gen": 37, "points": 2}],
    ["h82cd56219e", "Огненный звездоцвет", {"shape": "flower", "color": "ember", "minutes": 23, "dust": 192, "vinyl": 0.13, "thirst": 50, "bonus": null, "gen": 38, "points": 2}]];
  const insert = db.prepare("INSERT INTO f_strains (id,name,genes,created) VALUES (?,?,?,?)");
  for (const [id,name,genes] of catalog) insert.run(id,name,JSON.stringify(genes),START);
  const s = await farm.moonStart(player);
  assert.deepEqual(s.plants.map(p => p.id),catalog.map(r => r[0]));
  assert.deepEqual(await farm.moonStart(player),s);
  assert.equal(s.plants.length,11);
  assert.deepEqual(s.plants.map(p=>p.dust),[5,9,12,13,16,24,53,99,119,137,192]);
  const g = start(s.seed);
  assert.ok((await farm.moonFinish(player,s.run,"")).error);
  while (!g.done) {
    const dir = g.moves.length % 4;
    assert.ok([0,1,2,3].some(i => move(g,(dir+i)%4)));
  }
  assert.deepEqual(replay(s.seed,g.moves),g);
  assert.ok((await farm.moonFinish({id:102},s.run,g.moves)).error);
  assert.ok((await farm.moonFinish(player,s.run,g.moves+"0")).error);
  const finish = () => farm.moonFinish(player,s.run,g.moves);
  const answers = await Promise.all([finish(),finish()]);
  assert.equal(answers[0].reward,s.plants[g.peak-1].name);
  assert.deepEqual(answers[1],answers[0]);
  const rows = db.prepare("SELECT strain,count FROM f_inv WHERE user=? AND count=1").all(player.id);
  assert.equal(rows.length,1);
  const id = rows[0].strain;
  assert.equal(id,s.plants[g.peak-1].id);
  assert.equal(db.prepare("SELECT count(*) AS n FROM f_strains").get().n,13);
  assert.equal((await farm.strains([id]))[id].name,answers[0].reward);
  const second = await farm.moonStart(player);
  assert.notEqual(second.run,s.run);
  assert.ok((await finish()).error);
  const partial = start(second.seed);
  while (partial.peak < 3) {
    const dir = partial.moves.length % 4;
    assert.ok([0,1,2,3].some(i => move(partial,(dir+i)%4)));
  }
  const best = second.plants[Math.max(...partial.cells)-1];
  db.prepare("INSERT INTO f_inv (user,strain,count,listed) VALUES (?,?,4,1) ON CONFLICT(user,strain) DO UPDATE SET count=4,listed=1").run(player.id,best.id);
  const claim = () => farm.moonFinish(player,second.run,partial.moves,true);
  assert.ok((await farm.moonFinish(player,second.run,"bad",true)).error);
  assert.equal((await claim()).reward,best.name);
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
