// Gate v3 backend harness — scratch homes only, never ~/. PokerCamp real state.
const fs = require("fs");
const path = require("path");
const os = require("os");

function mkHome(name, rungs, boss, attemptRows) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `pk3-${name}-`));
  fs.mkdirSync(path.join(home, "curriculum"), { recursive: true });
  fs.mkdirSync(path.join(home, "state"), { recursive: true });
  fs.writeFileSync(path.join(home, "curriculum", "rungs.json"), JSON.stringify({ rungs, ...(boss ? { boss } : {}) }, null, 2));
  fs.writeFileSync(path.join(home, "POKER_LEDGER.md"), `# Ledger\n\n| Rung | Status | Level |\n|---|---|---|\n${rungs.map((r) => `| ${r.id} ${r.title} | [ ] | Level ${r.level} |`).join("\n")}\n`);
  if (attemptRows) fs.writeFileSync(path.join(home, "state", "attempts.jsonl"), attemptRows.map((r) => JSON.stringify(r)).join("\n") + "\n"); // JSONL: one object per line
  return home;
}

const R1 = { id: "1.1", level: 1, title: "R1", drills: [{ id: "1.1-d1", kind: "potodds", answer: 20, explain: ["20 / (80 + 20) = 20%."] }] };
const R2 = { id: "1.2", level: 1, title: "R2", drills: [{ id: "1.2-d1", kind: "ev", answer: 33.3, explain: ["10 / (10 + 20) = 33.3%."] }] };
const R3 = { id: "3.1", level: 3, title: "R3 value bets", drills: [] };
const D = Date.UTC(2026, 10, 19, 4, 0, 0);
const row = (o) => ({ at: D, day: "2026-11-19", ...o });
const BOSS = [{ level: 1, title: "Big Stack Bully", chipsBB: 100, stages: [{ hero: ["AS", "KS"], options: [{ label: "Raise", correct: true }] }, { hero: ["QS", "JS"], options: [{ label: "Fold", correct: true }] }, { hero: ["9S", "9H"], options: [{ label: "Shove", correct: true }] }] }];

let pass = 0, fail = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (ok) pass++; else fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name} -> ${JSON.stringify(got)}${ok ? "" : ` (want ${JSON.stringify(want)})`}`); };

// ---- 1) gateMet scenario keys (fresh require per home) ----
function loadBackend(home) {
  for (const k of Object.keys(require.cache)) if (k.includes("poker/backend.cjs")) delete require.cache[k];
  process.env.POKERCAMP_HOME = home;
  return require("/home/antares/AI-Agents/learnharness/plugins/poker/backend.cjs");
}
const jsonlRows = (home) => {
  try {
    return fs.readFileSync(path.join(home, "state", "attempts.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};

const sayR2 = row({ rungId: "1.2", mode: "sayback", score: 100, correct: true });
const drillR2 = row({ rungId: "1.2", mode: "drill", score: 90, correct: true });
const drillR1 = row({ rungId: "1.1", mode: "drill", score: 85, correct: true });
const sayR1 = row({ rungId: "1.1", mode: "sayback", score: 100, correct: true });
const gateFor = (b, home, id) => b.gateMet([R1, R2, R3].find((r) => r.id === id), jsonlRows(home).filter((a) => a.rungId === id));

// same rung, main (legacy, no scenario field) + alt -> two distinct "rungId:scenario" keys
let home1 = mkHome("alt", [R1, R2, R3], null, [
  sayR2, drillR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }), // legacy: no scenario -> counts as main
  row({ rungId: "1.2", mode: "table", score: 100, correct: true, scenario: "alt" }),
]);
check("gateMet true only with 2 distinct scenario keys (legacy row + alt, same rung)", gateFor(loadBackend(home1), home1, "1.2"), true);

// two legacy rows on the same rung (both 'main') -> still ONE key -> false
home1 = mkHome("dup", [R1, R2, R3], null, [
  sayR2, drillR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }),
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }),
]);
check("duplicate main rows = 1 key -> false", gateFor(loadBackend(home1), home1, "1.2"), false);

// boss stage row counts as a distinct key vs main
home1 = mkHome("bosskey", [R1, R2, R3], BOSS, [
  sayR2, drillR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }), // legacy main
  row({ rungId: "1.2", mode: "table", score: 100, correct: true, scenario: "boss-L1-stage0" }),
]);
check("a boss stage attempt counts as a distinct key", gateFor(loadBackend(home1), home1, "1.2"), true);

// legacy two-DIFFERENT-rungs rows still work (no scenario fields anywhere)
home1 = mkHome("legacy", [R1, R2, R3], null, [
  sayR2, drillR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }),
  row({ rungId: "1.1", mode: "table", score: 100, correct: true }),
]);
check("legacy no-scenario rows still count", gateFor(loadBackend(home1), home1, "1.2"), true);

// say-back still required
home1 = mkHome("nosay", [R1, R2, R3], null, [
  drillR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true, scenario: "alt" }),
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }),
]);
check("say-back rule unchanged (missing -> false)", gateFor(loadBackend(home1), home1, "1.2"), false);

// a 100-score journal row must NOT satisfy the drill bar (no drill rows present -> gate false)
home1 = mkHome("jno", [R1, R2, R3], null, [
  sayR2,
  row({ rungId: "1.2", mode: "table", score: 100, correct: true }),
  row({ rungId: "1.2", mode: "table", score: 100, correct: true, scenario: "alt" }),
  row({ rungId: "1.2", mode: "journal", grade: "A", score: 100, correct: true }),
]);
check("journal row never satisfies the drill bar", gateFor(loadBackend(home1), home1, "1.2"), false);

// ---- 2) XP: once per rung+scenario+day, boss clear bonus, journal excluded ----
const homeXp = mkHome("xp", [R1, R2, R3], BOSS, [
  sayR1, drillR1,
  row({ rungId: "1.1", mode: "table", score: 100, correct: true }),
  row({ rungId: "1.1", mode: "table", score: 100, correct: true }), // dup main same day -> no XP
  row({ rungId: "1.1", mode: "table", score: 100, correct: true, scenario: "alt" }),
  row({ rungId: "1.1", mode: "table", score: 100, correct: true, scenario: "boss-L1-stage0" }),
  row({ rungId: "1.1", mode: "table", score: 100, correct: true, scenario: "boss-L1-stage1" }),
  row({ rungId: "1.1", mode: "table", score: 100, correct: true, scenario: "boss-L1-stage2" }),
  row({ rungId: "3.1", mode: "journal", grade: "A", score: 100, correct: true }),
]);
const b = loadBackend(homeXp);
// 5 distinct paid hand keys (main, alt, 3 boss stages) *10 = 50, +30 boss clear, drill 85 -> +5,
// sayback 100 -> +5 (pre-existing quirk, untouched), journal 100 -> +0
check("status xp: hand dedupe + boss bonus + no journal XP", b.status().xp, 5 * 10 + 30 + 5 + 5);
check("status journalLevels (level 3+)", b.status().journalLevels, [{ level: 3, count: 1 }]);
check("an A-grade journal row alone does not open the gate (no drills, sayback present)", gateFor(b, homeXp, "3.1"), false);

// ---- 3) ops via fake ctx: record-attempt scenario validation + grade-journal ----
const home = mkHome("ops", [R1, R2, R3], BOSS, null);
const bOps = loadBackend(home);
let canned = { grade: "A", note: "Clean +EV call math." };
const modelCalls = [];
const handlers = {};
const ctx = {
  handle(name, fn) {
    handlers[name] = fn;
  },
  inference: {
    async catalog() { return { slots: { cheap: { model: { provider: "fake", id: "fake" } } }, models: [{ provider: "fake", id: "fake", name: "Fake" }] }; },
    async complete(req) { modelCalls.push(req); return { role: "assistant", stopReason: "stop", content: [{ type: "text", text: JSON.stringify(canned) }] }; },
  },
};
const api = bOps.activate(ctx);
const call = (op, input) => handlers[op](input);
const readRows = () => fs.readFileSync(path.join(home, "state", "attempts.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

(async () => {
  const r1 = await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "alt" });
  check("record-attempt alt accepted, row carries scenario", { ok: r1.ok, scenario: readRows()[0].scenario }, { ok: true, scenario: "alt" });
  await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "main" });
  check("scenario 'main' stored as legacy (no field)", Object.prototype.hasOwnProperty.call(readRows()[1], "scenario"), false);
  await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "boss-L2-stage0" });
  check("boss key shape accepted", readRows()[2].scenario, "boss-L2-stage0");
  let err = "";
  try { await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "x".repeat(41) }); } catch (e) { err = e.message; }
  check("41-char scenario rejected", /scenario must be/.test(err), true);
  err = "";
  try { await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "alt\u0007" }); } catch (e) { err = e.message; }
  check("non-printable scenario rejected", /scenario must be/.test(err), true);
  err = "";
  try { await call("record-attempt", { rungId: "1.1", mode: "table", correct: true, scenario: "cheat-sheet" }); } catch (e) { err = e.message; }
  check("free-form scenario rejected (shape gate)", /scenario must be/.test(err), true);

  fs.writeFileSync(path.join(home, "state", "attempts.jsonl"), ""); // reset, keep gate noise out of journal test
  const jr = await call("grade-journal", { rungId: "3.1", text: "I had AKo on the BTN facing a 3-bet jam and called because I ran the 44/72 EV split." });
  const jrow = readRows()[0];
  check("grade-journal appends attempt row", { ok: jr.ok, grade: jr.grade, rungId: jrow.rungId, mode: jrow.mode, score: jrow.score, correct: jrow.correct }, { ok: true, grade: "A", rungId: "3.1", mode: "journal", score: 100, correct: true });
  check("grade-journal used the fixed rubric brief", /Rubric: A = the decision is \+EV/.test(modelCalls[0].context.systemPrompt), true);
  const st = await call("get-status", {});
  check("status journalLevels counts the journal A", st.journalLevels, [{ level: 3, count: 1 }]);
  canned = { grade: "c", note: "wrong model".repeat(50) };
  const jr2 = await call("grade-journal", { rungId: "1.1", text: "I limped UTG with 72o hoping to flop two pair, is that fine?" });
  const lastRow = readRows().slice(-1)[0];
  check("grade C -> score 30, correct false, note capped at 200", [jr2.grade, lastRow.score, lastRow.correct, jr2.note.length], ["C", 30, false, 200]);
  canned = "I think that was maybe B-ish?"; // not JSON at all
  err = "";
  try { await call("grade-journal", { rungId: "1.1", text: "Another hand I want graded, here are the details." }); } catch (e) { err = e.message; }
  check("unparseable model reply records nothing", { threw: /no usable grade/.test(err), rows: readRows().length }, { threw: true, rows: 2 });

  console.log(`\n${pass} passed, ${fail} failed  (home: ${home})`);
  fs.rmSync(home, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
