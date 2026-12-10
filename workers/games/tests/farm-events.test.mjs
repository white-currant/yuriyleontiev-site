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
    const genes = { shape: "wheat", color, minutes: 20, dust: 4, vinyl: 0, thirst: 20, points: 1 };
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
