import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import sparks from "./sparks.js";
import { migrate, readSparks, saveSnapshot, spendSpark } from "./storage.mjs";

const player = "github:1",
  day = 86400000,
  // Noon, so no test depends on the hour.
  noon = (n) => (20000 + n) * day + day / 2;
function database(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  migrate(db);
  db.exec("INSERT INTO profiles VALUES('github:1','one'),('nickname:a','a')");
  return db;
}
const sync = (db, publicCommits, at, profile = player) =>
  saveSnapshot(db, profile, { total: 0, publicCommits }, at);
let receipts = 0;
const spend = (db, at, receipt = "receipt-" + receipts++) =>
  spendSpark(db, player, "skyrunner", receipt, at);

test("a level starts at the agreed number of Sparks, without an end", () => {
  assert.deepEqual(
    sparks.ranks.map(([, level]) => sparks.cost(level)),
    [0, 70, 233, 377, 931, 3077, 9423],
  );
  for (let level = 2; level < 3000; level++) {
    assert.equal(sparks.level(sparks.cost(level) - 1) < level, true);
    assert.equal(sparks.level(sparks.cost(level)) >= level, true);
  }
});
test("a rank starts at its level", () => {
  const rank = (level) => sparks.ranks[sparks.rankAt(level)][0];
  assert.deepEqual(
    [1, 29, 30, 54, 55, 69, 70, 109, 110, 199, 200, 349, 350, 9000].map(rank),
    [
      ...["Unranked", "Unranked", "Iron", "Iron", "Silver", "Silver"],
      ...["Gold", "Gold", "Platinum", "Platinum", "Diamond", "Diamond"],
      ...["Master", "Master"],
    ],
  );
});
test("a sync pays for new commits, up to ten a day", (t) => {
  const db = database(t);
  const balance = () => readSparks(db, player, noon(0)).balance;
  // Old commits do not count, and a full day welcomes the player.
  sync(db, 5000, noon(0));
  assert.equal(balance(), 10);
  sync(db, 5004, noon(0));
  assert.equal(balance(), 10);
  sync(db, 5007, noon(1));
  assert.equal(balance(), 13);
  // The rest of the same day has room for seven more.
  sync(db, 5100, noon(1));
  assert.equal(balance(), 20);
  // What was over the limit does not come back later.
  sync(db, 5100, noon(2));
  assert.equal(balance(), 20);
  // Three days away leave room for thirty, plus ten unused on the last day.
  sync(db, 5200, noon(5));
  assert.equal(balance(), 60);
  sync(db, 5300, noon(5));
  assert.equal(balance(), 60);
  // Nobody can save up a year.
  sync(db, 9000, noon(400));
  assert.equal(balance(), 360);
});
test("the same commits never pay twice", (t) => {
  const db = database(t);
  sync(db, 100, noon(0));
  sync(db, 90, noon(1));
  sync(db, 100, noon(2));
  assert.equal(readSparks(db, player, noon(2)).balance, 10);
  sync(db, 102, noon(3));
  assert.equal(readSparks(db, player, noon(3)).balance, 12);
  // A clock that moves back opens no new room and no new free day.
  for (let i = 0; i < 3; i++) spend(db, noon(3));
  assert.equal(readSparks(db, player, noon(1)).free, 0);
  // The two new commits filled the empty day before, so today has room for ten.
  sync(db, 120, noon(3));
  assert.equal(readSparks(db, player, noon(3)).balance, 22);
  sync(db, 150, noon(1));
  assert.equal(readSparks(db, player, noon(3)).balance, 22);
});
test("free Sparks go first and do not add up", (t) => {
  const db = database(t);
  // Even before the first sync.
  assert.deepEqual(readSparks(db, player, noon(9)), {
    balance: 0,
    free: 3,
    spent: 0,
    level: 1,
    rank: 0,
    progress: 0,
    needed: 1,
  });
  sync(db, 0, noon(9));
  for (let i = 0; i < 3; i++) spend(db, noon(9));
  assert.equal(readSparks(db, player, noon(9)).balance, 10);
  assert.equal(spend(db, noon(9)).balance, 9);
  assert.equal(readSparks(db, player, noon(20)).free, 3);
  for (let i = 0; i < 12; i++) assert.ok(spend(db, noon(20)));
  assert.equal(spend(db, noon(20)), null);
  assert.equal(readSparks(db, player, noon(20)).spent, 16);
});
test("a repeated receipt spends once and gives the same answer", (t) => {
  const db = database(t);
  const first = spend(db, noon(0), "same");
  assert.equal(first.gained, 2);
  assert.equal(first.level, 3);
  assert.deepEqual(spend(db, noon(0), "same"), first);
  spend(db, noon(0));
  spend(db, noon(0));
  // Also when no Spark is left, or on another day.
  assert.equal(spend(db, noon(0)), null);
  assert.equal(spend(db, noon(0), "same").gained, 2);
  assert.equal(spend(db, noon(5), "same").spent, 3);
});
test("the Spark that reaches a rank records it once", (t) => {
  const db = database(t);
  const ranks = () =>
    db
      .prepare("SELECT rank,earned_at FROM rank_history ORDER BY rowid")
      .all()
      .map(Object.values);
  sync(db, 0, noon(0));
  db.prepare("UPDATE sparks SET spent=?").run(sparks.cost(30) - 1);
  assert.deepEqual(ranks(), [["Unranked", noon(0)]]);
  assert.equal(spend(db, noon(1), "iron").rank, 1);
  spend(db, noon(2), "iron");
  spend(db, noon(2));
  sync(db, 9, noon(3));
  assert.deepEqual(ranks(), [
    ["Unranked", noon(0)],
    ["Iron", noon(1)],
  ]);
});
test("a failed sync gives no Sparks, and nicknames have none here", (t) => {
  const db = database(t);
  sync(db, 1, noon(0));
  assert.throws(() => sync(db, 1.5, noon(1)), /Invalid commit count/);
  assert.equal(
    JSON.parse(
      db.prepare("SELECT snapshot FROM public_snapshots").get().snapshot,
    ).publicCommits,
    1,
  );
  sync(db, 50, noon(0), "nickname:a");
  assert.equal(db.prepare("SELECT count(*) AS n FROM sparks").get().n, 1);
});
test("simulated players reach the ranks at a fair pace", () => {
  // Plays every Spark on each day they open Pingit, after that day's sync.
  function reach(level, commits, visits = () => true) {
    let state = sparks.earn(sparks.start(), 0, 0),
      total = 0;
    for (let today = 0; today < 9999; today++) {
      total += commits(today);
      if (!visits(today)) continue;
      state = sparks.earn(state, total, today);
      for (let next; (next = sparks.spend(state, today));) state = next;
      if (sparks.level(state.spent) >= level) return today + 1;
    }
  }
  const near = (days, expected) =>
    assert.ok(Math.abs(days - expected) <= expected * 0.1, `${days} days`);
  // Codes a lot every day: free Sparks make it a bit faster than ten a day.
  const busy = () => 40;
  near(reach(30, busy), 6);
  near(reach(110, busy), 72);
  near(reach(350, busy), 725);
  // A flood of commits is worth the same as ten.
  assert.equal(
    reach(110, () => 10),
    reach(110, () => 5000),
  );
  // Coding on workdays and playing on Saturdays.
  const workdays = (today) => (today % 7 < 5 ? 6 : 0);
  near(
    reach(110, workdays, (today) => today % 7 === 5),
    195,
  );
  // Without any code, the free Sparks still get there.
  near(
    reach(30, () => 0),
    20,
  );
  // A two month break pays for at most thirty days, and nothing is lost.
  const back = (today) => today < 10 || today >= 70;
  assert.ok(reach(110, busy, back) <= reach(110, busy) + 60);
});
