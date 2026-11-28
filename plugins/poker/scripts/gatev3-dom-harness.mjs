// Gate v3 DOM harness — linkedom + fake ctx.call; nothing touches ~/PokerCamp or :3220.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire("/home/antares/AI-Agents/learnharness/package.json");
const { parseHTML } = require("linkedom");
const PLUGIN = "/home/antares/AI-Agents/learnharness/plugins/poker/main.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passN = 0, failed = [];
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passN++; console.log(`ok   ${name} -> ${JSON.stringify(got)}`); }
  else { failed.push(name); console.log(`FAIL ${name} -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`); }
};

const drill = {
  id: "1.1-d1", kind: "potodds", q: "You must call 20 into an 80 pot. Equity needed?",
  pot: 80, bet: 20, answer: 20, unit: "%",
  explain: ["Pot after your call = 80 + 20 = 100.", "Equity needed = 20 / 100 = 20%."],
  err: { "25": "You divided by the pot BEFORE your call — add your own bet to it." },
};
const rungs = [
  {
    id: "1.1", level: 1, title: "R1 pot odds",
    table: {
      scenario: "UTG open, BB defends, flop K-7-2; villain checks, you have AK.",
      source: "Solver: K72r two-button 25% c-bet",
      hero: ["A♠", "K♠"], board: ["K♥", "7♠", "2♦"], pot: 1.5, bet: 0,
      options: [
        { label: "Check back", correct: false, misconception: "Checking keeps me hidden.", why: ["You lose value."] },
        { label: "Bet 0.5", correct: true, why: ["Value bet thin."] },
        { label: "Jam", correct: false, why: ["Overbaps."] },
      ],
    },
    alt: { scenario: "ALT: same flop, but the raiser is the button and you are BB with air.", hero: ["5♠", "4♠"], board: ["K♥", "7♠", "2♦"], pot: 1.5, bet: 1, options: [{ label: "Fold", correct: true, why: ["No equity to continue."] }, { label: "Raise", correct: false, why: ["Too thin."] }] },
    drills: [drill],
  },
  { id: "1.2", level: 1, title: "R2", table: { hero: ["Q♠"], board: ["K♥"], options: [{ label: "Fold", correct: true, why: ["x"] }] }, drills: [] },
  { id: "3.1", level: 3, title: "R3 value bets", table: { options: [{ label: "Bet", correct: true, why: ["x"] }] }, drills: [] },
];
const plainRungs = [{ id: "9.1", level: 9, title: "Plain", drills: [{ id: "p1", kind: "ev", q: "Simple 2+2?", answer: 4, explain: [] }] }];
const BOSS = [{
  level: 1, title: "Big Stack Bully", chipsBB: 100,
  stages: [
    { scenario: "Stage one: he limps UTG.", hero: ["A♠", "K♠"], board: [], pot: 1.5, options: [{ label: "Iso-raise", correct: true, why: ["Isolate."] }, { label: "Fold", correct: false, why: ["No."] }] },
    { scenario: "Stage two: flop check-raise bluff.", hero: ["A♦", "K♦"], board: ["7♣", "8♣", "2♠"], pot: 9, options: [{ label: "Shove", correct: true, why: ["Fold equity."] }] },
    { scenario: "Stage three: river value.", hero: ["9♠", "9♥"], board: ["9♦", "7♣", "2♠", "4♠", "4♦"], pot: 47, options: [{ label: "Bet small", correct: true, why: ["Sniff."] }] },
  ],
}];

function makeCtx({ boss = true, rungList = rungs, prefs = null } = {}) {
  const log = { recorded: [], journal: [], prefs: [] };
  const st = {
    gate: 80, xp: 0, streak: 0, journalLevels: [{ level: 3, count: 2 }],
    rungs: rungList.map((r) => ({ id: r.id, level: r.level, status: " ", unlocked: true, attempts: [] })),
  };
  const cur = { available: true, rungs: rungList, ...(boss ? { boss: BOSS } : {}) };
  const ctx = {
    log,
    manifest: { id: "poker", version: "test", description: "test" },
    app: { openView() {} },
    registerView: (v) => { (ctx._views ||= {})[v.id] = v; return () => {}; },
    registerAction: () => () => {},
    placeAction: () => () => {},
    onNotification: () => () => {},
    onResync: () => () => {},
    cleanup: () => {},
    async call(op, input) {
      if (op === "get-curriculum") return cur;
      if (op === "get-ledger") return { available: true, rows: [], error: null };
      if (op === "get-status") return st;
      if (op === "get-prefs") return { prefs: prefs || {} };
      if (op === "set-prefs") { log.prefs.push(input); return { ok: true }; }
      if (op === "record-attempt") { log.recorded.push(input); return { ok: true, promoted: false, status: st }; }
      if (op === "grade-journal") { log.journal.push(input); return { ok: true, grade: "B", note: "Right idea, loose math.", status: st }; }
      if (op === "coach") return { ok: true, answer: "Sure.", model: "Fake" };
      return { ok: true };
    },
  };
  return ctx;
}

async function boot(ctx) {
  const { window, document } = parseHTML("<html><body><div id='m'></div></body></html>");
  global.window = window;
  global.document = window.document;
  if (typeof window.HTMLElement.prototype.focus !== "function") window.HTMLElement.prototype.focus = function () {};
  const mod = await import(pathToFileURL(PLUGIN).href + "?bust=" + Math.random());
  mod.activate(ctx);
  await ctx._views.trainer.mount(window.document.getElementById("m"), new AbortController().signal);
  for (let i = 0; i < 200 && !window.document.querySelector(".pk-root"); i++) await sleep(20);
  return { window, document: window.document };
}
const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.Event("click", { bubbles: true }));
const byText = (doc, sel, text) => [...doc.querySelectorAll(sel)].find((b) => b.textContent.includes(text));

// ---------- 1) Table: boss button, source, misconception, alt gate-check, journal ----------
{
  const ctx = makeCtx({});
  const { document } = await boot(ctx);
  check("Boss hand button present when root boss exists", !!document.querySelector(".pk-btn--boss"), true);
  check("source line rendered under scenario", !!document.querySelector(".pk-source"), true);
  check("My hands journal box renders", !!document.querySelector(".pk-journal"), true);
  check("journal textarea capped at 800", document.querySelector(".pk-journal-ta")?.maxLength, 800);

  click(document.querySelector('.pk-actions button[data-index="0"]')); // wrong pick
  await sleep(20);
  check("misconception shown on wrong pick", !!document.querySelector(".pk-misconception"), true);
  check("wrong table pick recorded (scenario omitted = main)", ctx.log.recorded.slice(-1).map((r) => [r.mode, r.correct, r.scenario === undefined]), [["table", false, true]]);
  click(byText(document, ".pk-verdict button", "Try again"));
  await sleep(20);
  click(document.querySelector('.pk-actions button[data-index="1"]')); // correct on main
  await sleep(20);
  check("alt gate-check preferred over older-rung jump", !!byText(document, ".pk-verdict-actions button", "same rung, new spot"), true);
  check("older-rung jump suppressed when alt exists", !!byText(document, ".pk-verdict-actions button", "call one older hand"), false);
  click(byText(document, ".pk-verdict-actions button", "same rung, new spot"));
  await sleep(20);
  check("alt scenario rendered", document.querySelector(".pk-scenario-text")?.textContent.startsWith("ALT:"), true);
  click(document.querySelector('.pk-actions button[data-index="0"]')); // correct on alt
  await sleep(20);
  check("alt correct recorded with scenario 'alt'", ctx.log.recorded.slice(-1).map((r) => [r.mode, r.correct, r.scenario]), [["table", true, "alt"]]);

  const ta = document.querySelector(".pk-journal-ta");
  ta.value = "I jammed KK facing a 3-bet and he had AA. I ran the pot-odds wrong.";
  click(byText(document, ".pk-journal button", "Send to coach"));
  await sleep(30);
  check("grade-journal op called with rung + text", [ctx.log.journal.length, ctx.log.journal[0]?.rungId, ctx.log.journal[0]?.text.length > 20], [1, "1.1", true]);
  check("journal grade shown", /Grade B — Right idea/.test(document.querySelector(".pk-journal-out")?.textContent || ""), true);

  click(byText(document, ".pk-tab", "Ladder"));
  await sleep(20);
  check("ladder shows journalLevels chip", [...document.querySelectorAll(".pk-chip--journal")].map((c) => c.textContent), ["journal 2"]);
}

// ---------- 2) Boss flow: stages, keys, Advance, clear flash, back ----------
{
  const ctx = makeCtx({});
  const { document } = await boot(ctx);
  click(document.querySelector(".pk-btn--boss"));
  await sleep(20);
  check("boss header shows title + chipsBB + stage", /Big Stack Bully.*100 BB chips.*stage 1 of 3/.test(document.querySelector(".pk-boss-head")?.textContent || ""), true);
  check("stage 1 scenario text from stage", document.querySelector(".pk-scenario-text")?.textContent.startsWith("Stage one"), true);
  click(document.querySelector('.pk-actions button[data-index="1"]')); // wrong (Fold)
  await sleep(20);
  check("wrong boss decision records correct:false with boss key", ctx.log.recorded.slice(-1).map((r) => [r.correct, r.scenario]), [[false, "boss-L1-stage0"]]);
  check("wrong boss allows retry, no Advance", !!byText(document, ".pk-verdict button", "Try again"), true);
  click(byText(document, ".pk-verdict button", "Try again"));
  await sleep(20);
  click(document.querySelector('.pk-actions button[data-index="0"]')); // right (Iso-raise)
  await sleep(20);
  check("correct boss stage records the boss scenario key", ctx.log.recorded.slice(-1).map((r) => [r.mode, r.correct, r.scenario]), [["table", true, "boss-L1-stage0"]]);
  click(byText(document, ".pk-verdict-actions button", "Advance"));
  await sleep(20);
  check("advance renders stage 2", /stage 2 of 3/.test(document.querySelector(".pk-boss-head")?.textContent || ""), true);
  click(document.querySelector('.pk-actions button[data-index="0"]'));
  await sleep(20);
  check("stage 2 records boss-L1-stage1", ctx.log.recorded.slice(-1).map((r) => r.scenario), ["boss-L1-stage1"]);
  click(byText(document, ".pk-verdict-actions button", "Advance"));
  await sleep(20);
  click(document.querySelector('.pk-actions button[data-index="0"]'));
  await sleep(20);
  check("stage 3 records boss-L1-stage2", ctx.log.recorded.slice(-1).map((r) => r.scenario), ["boss-L1-stage2"]);
  await sleep(500); // set-prefs is debounced 400ms
  check("BOSS CLEARED flash fires on the note line", /BOSS CLEARED/.test(document.querySelector(".pk-note")?.textContent || ""), true);
  check("bonus once/day stored via set-prefs patch.lastBoss", [ctx.log.prefs.at(-1)?.patch?.lastBoss?.level, String(ctx.log.prefs.at(-1)?.patch?.lastBoss?.day).length === 10], [1, true]);
  click(byText(document, ".pk-view-head button", "Back to your hand"));
  await sleep(20);
  check("back to main line after boss", document.querySelector(".pk-boss-head"), null);
}

// ---------- 3) Math: err label + example fading ----------
{
  const ctx = makeCtx({});
  const { document } = await boot(ctx);
  click(byText(document, ".pk-tab", "Math"));
  for (let i = 0; i < 200 && !document.querySelector(".pk-drillcard"); i++) await sleep(20);
  const input = () => document.querySelector(".pk-blank") || document.querySelector(".pk-answerrow .pk-input");
  const answerBtn = () => byText(document, ".pk-drillcard button", "Answer") || byText(document, ".pk-drillcard button", "Fill it");
  check("first item is independent (no blank)", !!document.querySelector(".pk-blank"), false);
  input().value = "25"; // the classic pre-call divisor error
  click(answerBtn());
  await sleep(20);
  check("named error line above worked lines", document.querySelector(".pk-err-label")?.textContent, "Your error: You divided by the pot BEFORE your call — add your own bet to it.");
  check("worked explain shown after first miss", [...document.querySelectorAll(".pk-feedback .pk-why-line")].length, 2);
  click(byText(document, ".pk-feedback button", "Next drill"));
  await sleep(20);
  check("next same-kind question is a completion item", !!document.querySelector(".pk-blank"), true);
  check("completion shows the worked lines with the result blanked", [...document.querySelectorAll(".pk-complete .pk-why-line")].length, 2);
  check("blank replaces the answer on the last calc line", [...document.querySelectorAll(".pk-complete .pk-why-line--calc")].pop()?.textContent.replace(/\s+/g, " ").trim(), "Equity needed = 20 / 100 = %.");
  document.querySelector(".pk-blank").value = "20";
  click(byText(document, ".pk-drillcard button", "Fill it"));
  await sleep(20);
  check("correct fill graded right", /correct/.test(document.querySelector(".pk-feedback strong")?.textContent || ""), true);
  click(byText(document, ".pk-feedback button", "Next drill"));
  await sleep(20);
  check("back to independent after a filled blank", !!document.querySelector(".pk-blank"), false);
  input().value = "3"; // wrong with no err key nearby -> no label, but re-cues the scaffold
  click(answerBtn());
  await sleep(20);
  check("plain wrong answer has no err label", !!document.querySelector(".pk-err-label"), false);
  click(byText(document, ".pk-feedback button", "Next drill"));
  await sleep(20);
  check("scaffold returns after a fresh miss", !!document.querySelector(".pk-blank"), true);
}

// ---------- 4) Degrade: no boss, no err object, empty explain ----------
{
  const ctx = makeCtx({ boss: false, rungList: plainRungs });
  const { document } = await boot(ctx);
  let threw = null;
  try {
    check("no boss -> no Boss button", !!document.querySelector(".pk-btn--boss"), false);
    check("rung with no table -> empty state, no crash", !!document.querySelector(".pk-empty"), true);
    click(byText(document, ".pk-tab", "Math"));
    for (let i = 0; i < 200 && !document.querySelector(".pk-drillcard"); i++) await sleep(20);
    document.querySelector(".pk-answerrow .pk-input").value = "3";
    click(byText(document, ".pk-drillcard button", "Answer"));
    await sleep(20);
    check("no err object -> no error label", !!document.querySelector(".pk-err-label"), false);
    click(byText(document, ".pk-feedback button", "Next drill"));
    await sleep(20);
    check("empty explain -> no scaffold (degrades to independent)", !!document.querySelector(".pk-blank"), false);
  } catch (e) { threw = String(e); }
  check("degrade path threw nothing", threw, null);
}

console.log(`\n${passN} passed, ${failed.length} failed${failed.length ? ` (${failed.join("; ")})` : ""}`);
process.exit(failed.length ? 1 : 0);
