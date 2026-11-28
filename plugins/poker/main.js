// Poker Trainer — LearnHarness core plugin. Vanilla JS, no deps, nothing external.
// One host view with inner tabs (TABLE / MATH / RANGE / LADDER) plus a coach rail:
// ctx.registerView mounts a view body only, so tabs are ours, not host chrome.

const SVG_NS = "http://www.w3.org/2000/svg";
const RANK_LABEL = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "T" };
const RANK_NAME = { 14: "Ace", 13: "King", 12: "Queen", 11: "Jack", 10: "Ten" };
const SUITS = [
  { glyph: "♠", name: "spades", red: false },
  { glyph: "♥", name: "hearts", red: true },
  { glyph: "♦", name: "diamonds", red: true },
  { glyph: "♣", name: "clubs", red: false },
];
const SUIT_VALUE = { s: 0, "♠": 0, h: 1, "♥": 1, d: 2, "♦": 2, c: 3, "♣": 3 };
const RANK_VALUE = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, T: 10, J: 11, Q: 12, K: 13, A: 14 };
const RANK_ORDER = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const CATEGORIES = ["High card", "One pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
const CATEGORY_BASE = Math.pow(15, 4);
const TABLE_XP = 10; // mirrors backend CONFIG.xp.table
const BOSS_XP = 30; // mirrors backend CONFIG.xp.boss

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const list = (v) => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : typeof v === "string" && v.trim() ? [v.trim()] : []);
const message = (error) => (error instanceof Error ? error.message : String(error));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function svg(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = String(text);
  return node;
}
function svgWrap(className, viewBox, children) {
  const node = svg("svg", { viewBox, class: className, "aria-hidden": "true", focusable: "false" });
  node.append(...(Array.isArray(children) ? children : [children]));
  return node;
}

// ---------------------------------------------------------------- cards

function parseCards(input) {
  const tokens = Array.isArray(input)
    ? input.map((x) => str(x).trim()).filter(Boolean)
    : str(input).match(/(?:10|[2-9TJQKA])\s*[shdc♠♥♦♣]?/gi) || [];
  const codes = [];
  let cursor = 0;
  for (const token of tokens) {
    const m = /^(10|[2-9TJQKA])\s*([shdc♠♥♦♣]?)$/i.exec(token.replace(/\s+/g, ""));
    if (!m) continue;
    const rank = RANK_VALUE[m[1].toUpperCase()];
    if (!rank) continue;
    let suit = m[2] ? SUIT_VALUE[m[2].toLowerCase()] : undefined;
    if (suit === undefined) {
      let tries = 4;
      do { suit = cursor++ % 4; } while (codes.includes(rank * 4 + suit) && --tries > 0);
      if (codes.includes(rank * 4 + suit)) continue; // all four copies already used
    }
    const code = rank * 4 + suit;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}
const rankOf = (code) => code >> 2;
const suitOf = (code) => code & 3;
const rankLabel = (rank) => RANK_LABEL[rank] || String(rank);
const cardLabel = (code) => (code == null || code < 0 ? "?" : `${rankLabel(rankOf(code))}${SUITS[suitOf(code)].glyph}`);

// 7-card best-hand score. Comparable integers: category * 15^4 + rank digits (base 15).
function scoreOf(codes) {
  if (!Array.isArray(codes) || codes.length < 5) return 0;
  const counts = new Array(15).fill(0);
  const bySuit = [[], [], [], []];
  for (const code of codes) {
    const r = rankOf(code);
    counts[r] += 1;
    bySuit[suitOf(code)].push(r);
  }
  const ranks = codes.map(rankOf).sort((a, b) => b - a);
  const encode = (category, digits) => category * CATEGORY_BASE + digits.reduce((sum, d, i) => sum + d * Math.pow(15, 3 - i), 0);
  const straightMask = (values) => {
    const mask = new Array(15).fill(false);
    for (const r of values) mask[r] = true;
    if (mask[14]) mask[1] = true;
    return mask;
  };
  const straightHigh = (mask) => {
    for (let high = 14; high >= 6; high--) if (mask[high] && mask[high - 1] && mask[high - 2] && mask[high - 3] && mask[high - 4]) return high;
    return mask[5] && mask[4] && mask[3] && mask[2] && mask[1] ? 5 : 0;
  };
  let flush = null;
  for (const suit of bySuit) if (suit.length >= 5) flush = suit.sort((a, b) => b - a);
  if (flush) {
    const high = straightHigh(straightMask(flush));
    if (high) return encode(8, [high]);
  }
  const groups = [];
  for (let r = 14; r >= 2; r--) if (counts[r]) groups.push({ r, n: counts[r] });
  groups.sort((a, b) => b.n - a.n || b.r - a.r);
  const [first, second] = groups;
  if (first.n >= 4) return encode(7, [first.r, ranks.find((r) => r !== first.r) || 0]);
  if (first.n === 3 && second && second.n >= 2) return encode(6, [first.r, second.r]);
  if (flush) return encode(5, flush.slice(0, 5));
  const straight = straightHigh(straightMask(ranks));
  if (straight) return encode(4, [straight]);
  if (first.n === 3) return encode(3, [first.r, ...ranks.filter((r) => r !== first.r).slice(0, 3)]);
  if (first.n === 2 && second && second.n === 2) {
    const kick = ranks.find((r) => r !== first.r && r !== second.r) || 0;
    return encode(2, [first.r, second.r, kick]);
  }
  if (first.n === 2) return encode(1, [first.r, ...ranks.filter((r) => r !== first.r).slice(0, 3)]);
  return encode(0, ranks.slice(0, 5));
}
function eval7(input) {
  return scoreOf(Array.isArray(input) && typeof input[0] === "number" ? input : parseCards(input));
}
const categoryOf = (score) => CATEGORIES[Math.floor(score / CATEGORY_BASE)] || "—";
function handSummary(codes) {
  const score = scoreOf(codes);
  const high = Math.floor((score % CATEGORY_BASE) / Math.pow(15, 3));
  return `${categoryOf(score)}${high ? `, ${RANK_NAME[high] || rankLabel(high)}-high` : ""}`;
}

// Monte Carlo. equity = share of iterations the hero wins plus split pots.
function fullDeck(exclude) {
  const skip = new Set(exclude || []);
  const deck = [];
  for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) if (!skip.has(r * 4 + s)) deck.push(r * 4 + s);
  return deck;
}

function equitySync({ hero, board = [], villains = null, iters = 1200, rng = Math.random }) {
  const known = [...hero, ...board, ...(villains ? villains.flat() : [])];
  const deck = fullDeck(known);
  const opponents = villains ? villains.length : Math.max(1, 0);
  if (hero.length !== 2 || board.length > 5 || deck.length < 5 - board.length + opponents * 2) return { equity: 0, iters: 0, error: "invalid hand" };
  const need = 5 - board.length;
  const hands = villains ? villains.map((v) => v.slice(0, 2)) : Array.from({ length: opponents }, () => []);
  let total = 0;
  let done = 0;
  for (let i = 0; i < iters; i++) {
    for (let k = deck.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      const tmp = deck[k];
      deck[k] = deck[j];
      deck[j] = tmp;
    }
    let at = 0;
    const live = [];
    for (let o = 0; o < opponents; o++) live.push(hands[o].length === 2 ? hands[o] : [deck[at++], deck[at++]]);
    const finalBoard = board.slice();
    for (let k = 0; k < need; k++) finalBoard.push(deck[at++]);
    const scores = [scoreOf(hero.concat(finalBoard)), ...live.map((h) => scoreOf(h.concat(finalBoard)))];
    const best = Math.max(...scores);
    if (scores[0] === best) total += 1 / scores.filter((s) => s === best).length;
    done++;
  }
  return { equity: done ? total / done : 0, iters: done, known };
}

/** Chunked so the panel never freezes: ~budgetMs of work per timer slice. */
function equityAsync(options) {
  const { hero, board = [], villains = null, iters = 1500, budgetMs = 50, signal = null, onProgress = null } = options || {};
  return new Promise((resolve) => {
    const opponents = villains ? villains.length : 1;
    const deck = fullDeck([...hero, ...board, ...(villains ? villains.flat() : [])]);
    const need = 5 - board.length;
    if (hero.length !== 2 || board.length > 5 || deck.length < need + opponents * 2) {
      resolve({ equity: 0, iters: 0, error: "invalid hand" });
      return;
    }
    const hands = villains ? villains.map((v) => v.slice(0, 2)) : [];
    let i = 0;
    let total = 0;
    const step = () => {
      if (signal?.aborted) {
        resolve({ equity: i ? total / i : 0, iters: i, aborted: true });
        return;
      }
      const until = Date.now() + budgetMs;
      while (i < iters && Date.now() < until) {
        for (let k = deck.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          const tmp = deck[k];
          deck[k] = deck[j];
          deck[j] = tmp;
        }
        let at = 0;
        const live = [];
        for (let o = 0; o < opponents; o++) live.push(hands[o]?.length === 2 ? hands[o] : [deck[at++], deck[at++]]);
        const finalBoard = board.slice();
        for (let k = 0; k < need; k++) finalBoard.push(deck[at++]);
        const scores = [scoreOf(hero.concat(finalBoard)), ...live.map((h) => scoreOf(h.concat(finalBoard)))];
        const best = Math.max(...scores);
        if (scores[0] === best) total += 1 / scores.filter((s) => s === best).length;
        i++;
      }
      onProgress?.(i / iters);
      if (i >= iters) resolve({ equity: i ? total / i : 0, iters: i });
      else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  });
}

const percent = (value, digits = 0) => `${(Number(value || 0) * 100).toFixed(digits)}%`;

// ---------------------------------------------------------------- engine selftest

async function engineSelftest() {
  const checks = [];
  const push = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });
  push("eval AA KK QQ 2 = two pair (three pairs is not a full house)", categoryOf(eval7("A A K K Q Q 2")) === "Two pair", categoryOf(eval7("A A K K Q Q 2")));
  push("eval AAA KK Q 2 = full house", categoryOf(eval7("A A A K K Q 2")) === "Full house", categoryOf(eval7("A A A K K Q 2")));
  push("eval flush beats straight", scoreOf(parseCards(["2♠", "5♠", "7♠", "9♠", "K♠", "2♥", "3♦"])) > scoreOf(parseCards(["4♠", "5♥", "6♠", "7♦", "8♣", "K♥", "A♦"])), "flush > straight");
  push("eval wheel straight is 5-high", categoryOf(eval7("A 2 3 4 5 9 K")) === "Straight", categoryOf(eval7("A 2 3 4 5 9 K")));
  const grid = rangeGrid();
  push("range grid totals 1326 combos", grid.totalCombos === 1326, String(grid.totalCombos));
  const aa = equitySync({ hero: parseCards(["A♠", "A♥"]), board: [], villains: [parseCards(["K♠", "K♦"])], iters: 1200 });
  push("AA vs KK preflop equity 76–88%", aa.equity >= 0.76 && aa.equity <= 0.88, percent(aa.equity, 1));
  const flush = equitySync({ hero: parseCards(["A♠", "K♠"]), board: parseCards(["Q♠", "7♠", "2♥", "T♣"]), villains: [parseCards(["A♥", "Q♦"])], iters: 1200 });
  push("flush draw + 2 overcards vs top pair 28–48%", flush.equity >= 0.28 && flush.equity <= 0.48, percent(flush.equity, 1));
  const async1 = await equityAsync({ hero: parseCards(["A♠", "K♠"]), board: parseCards(["Q♠", "7♠", "2♥", "T♣"]), villains: [parseCards(["A♥", "Q♦"])], iters: 600 });
  push("async runner agrees with sync (within 8 pts)", Math.abs(async1.equity - flush.equity) < 0.08, percent(async1.equity, 1));
  return { ok: checks.every((c) => c.pass), checks };
}

// ---------------------------------------------------------------- range grid

/** 13x13 rank grid — 13 ranks exist, so a literal 16x16 would be 3 blank rows. Cells: pair / suited / offsuit. */
function rangeGrid() {
  const cells = [];
  for (const hi of RANK_ORDER) for (const lo of RANK_ORDER) {
    if (hi === lo) cells.push({ key: rankLabel(hi) + rankLabel(lo), kind: "pair", combos: 6, hi, lo });
    else if (hi < lo) cells.push({ key: `${rankLabel(lo)}${rankLabel(hi)}s`, kind: "suited", combos: 4, hi: lo, lo: hi });
    else cells.push({ key: `${rankLabel(hi)}${rankLabel(lo)}o`, kind: "offsuit", combos: 12, hi, lo });
  }
  return { cells, totalCombos: cells.reduce((sum, c) => sum + c.combos, 0) };
}
function rangeCombos(keys) {
  const wanted = keys instanceof Set ? keys : new Set(keys || []);
  return rangeGrid().cells.filter((c) => wanted.has(c.key)).reduce((sum, c) => sum + c.combos, 0);
}
function handClass(cell) {
  const { hi, lo, kind } = cell;
  if (kind === "pair") return hi >= 10 ? "premium" : hi >= 7 ? "medium" : "speculative";
  const gap = hi - lo;
  const broadway = hi === 14 && lo >= 11;
  if (broadway && lo >= 12) return "premium";
  if (broadway) return "strong";
  if (kind === "suited" && gap === 1 && hi <= 11) return "speculative";
  if (kind === "suited" && gap === 1) return "medium";
  if (hi >= 12 || (kind === "suited" && gap <= 2 && hi >= 9)) return "medium";
  return "trash";
}
const RANGE_SAMPLES = (cell) => {
  const out = [];
  const suitsFor = (count) => {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      if (cell.kind === "suited" && a !== b) continue;
      if (cell.kind === "offsuit" && a === b) continue;
      out.push([cell.hi * 4 + a, cell.lo * 4 + b]);
      if (out.length >= count) return;
    }
  };
  suitsFor(cell.combos);
  return out;
};

// ---------------------------------------------------------------- glossary (true beginner)

const GLOSSARY = {
  "blind": "A forced bet posted before cards are dealt, so there is always something to win. The two smallest bets are the small blind and big blind.",
  "big blind": "The larger forced bet. In this app every number is measured in big blinds (BB), so stack sizes stay readable at any game price.",
  "small blind": "The smaller forced bet, posted by the player left of the button. You have already put money in, which changes the math of defending.",
  "blinds": "Forced bets posted before cards are dealt so there is always a pot to fight for.",
  "button": "The dealer marker. It moves one seat left each hand. Acting last is the biggest advantage in poker, so the button seat plays the most hands.",
  "pot": "All the chips currently in the middle. You win it by having the best hand at the end or by making everyone else fold.",
  "flop": "The first three community cards, dealt face up in the middle after the first betting round.",
  "turn": "The fourth community card. One more betting round, then the river.",
  "river": "The fifth and last community card, followed by the final betting round and a showdown.",
  "street": "One betting round with its own cards: pre-flop, flop, turn, river.",
  "call": "Match the current bet to stay in the hand. It costs the same as everyone else's last bet.",
  "fold": "Throw your cards away and give up the pot. It costs nothing more, and folding well is a real skill.",
  "raise": "Increase the bet on top of what is already there. Others must put in more to stay.",
  "check": "Bet nothing extra and pass the action. Only possible when nobody has bet yet on this street.",
  "all-in": "Push every chip you have into the pot. No more decisions for you — only for callers.",
  "outs": "The unseen cards that would improve your hand to a likely winner. Count them, then turn them into a percentage.",
  "equity": "Your share of the pot right now, on average, if the hand runs to the end. Measured as a percentage.",
  "pot odds": "What you must pay compared to what you can win. Call 25 to win 125 total, and you need 25/(125+25) = 20% equity.",
  "range": "The list of hands an opponent could reasonably hold, not one exact hand. You decide against a range.",
  "suited": "Two hole cards of the same suit, which can make a flush. Written with an s, like A♠K♠ or AKs.",
  "offsuit": "Two hole cards of different suits, written with an o, like AKo. Slightly weaker than suited.",
  "bb": "Big blind. Every stack and bet in this app is written in BB so the numbers work at any price.",
  "stack": "How many chips you have in front of you, written here in big blinds (BB).",
  "hero": "You. The hand shown at the bottom of the table.",
  "villain": "An opponent. Never their exact cards — only the range of hands they could hold.",
  "position": "Where you sit relative to the button. Acting after your opponents lets you see their choice first.",
  "ev": "Expected value: average chips you win or lose on a play if you repeated it forever. Positive is good.",
  "bet": "Putting chips in because it is your turn. Anyone still in the hand must match it or raise to stay.",
  "aggro": "A player who bets and raises very often, pushing hard almost every hand. Can be called down with good cards.",
  "station": "A player who almost never folds and happily just calls bets all night. Strong hands win big against them.",
};
// folds/calling/raises -> fold/call/raise: one stem helper, used by every term lookup.
function glossKey(word) {
  let k = str(word).toLowerCase();
  if (GLOSSARY[k]) return k;
  for (const suf of ["es", "ed", "ing", "s"]) {
    if (k.length > suf.length + 2 && k.endsWith(suf) && GLOSSARY[k.slice(0, -suf.length)]) return k.slice(0, -suf.length);
  }
  return k;
}
const TERM_RE = new RegExp(`\\b(${Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).join("|")})(?:s|es|ed|ing)?\\b`, "gi");

// ---------------------------------------------------------------- cards on screen

function cardNode(code, faceUp = true) {
  const box = el("div", `pk-cardwrap${faceUp ? "" : " pk-cardwrap--back"}`);
  const frame = svg("svg", { viewBox: "0 0 63 88", class: "pk-card", role: "img" });
  const title = svg("title", {}, faceUp && code != null && code >= 0 ? cardLabel(code) : faceUp ? "card" : "face-down card");
  frame.append(title);
  if (faceUp && code != null && code >= 0) {
    const suit = SUITS[suitOf(code)];
    const fill = suit.red ? "#c8102e" : "#14262e";
    frame.append(svg("rect", { x: 0.75, y: 0.75, width: 61.5, height: 86.5, rx: 8, fill: "#fbfaf4", stroke: "rgba(8,26,20,.45)", "stroke-width": 1.5 }));
    frame.append(svg("text", { x: 6, y: 20, class: "pk-card-rank", fill }, rankLabel(rankOf(code))));
    frame.append(svg("text", { x: 6, y: 34, class: "pk-card-glyph", fill }, suit.glyph));
    frame.append(svg("text", { x: 32, y: 66, class: "pk-card-big", fill, "text-anchor": "middle" }, suit.glyph));
  } else {
    frame.append(svg("rect", { x: 0.75, y: 0.75, width: 61.5, height: 86.5, rx: 8, fill: "#fbfaf4", stroke: "rgba(8,26,20,.45)", "stroke-width": 1.5 }));
    frame.append(svg("rect", { x: 5, y: 5, width: 53, height: 78, rx: 5, fill: "#153a5e" }));
    const hatch = svg("g", { stroke: "rgba(255,255,255,.16)", "stroke-width": 2 });
    for (let k = -78; k < 58; k += 9) hatch.append(svg("line", { x1: 5 + Math.max(0, k), y1: 5 + Math.max(0, -k), x2: 5 + Math.max(0, k + 78), y2: 5 + Math.max(0, -k - 78) + 78 }));
    frame.append(hatch);
    frame.append(svg("path", { d: "M6 6 L28 6 L6 30 Z", fill: "rgba(255,255,255,.14)" }));
  }
  box.append(frame);
  return box;
}
function cardRow(codes, { faceUp = true, count = 0, deal = true, label = "" } = {}) {
  const row = el("div", "pk-cards");
  if (label) row.append(el("span", "pk-cards-label", label));
  const total = Math.max(codes.length, count || 0);
  for (let i = 0; i < total; i++) {
    const slot = el("div", "pk-slot");
    const code = codes[i];
    slot.append(code == null ? el("div", "pk-cardwrap pk-cardwrap--empty") : cardNode(code, faceUp));
    if (deal && code != null) {
      slot.firstChild.classList.add("pk-cardwrap--deal");
      slot.firstChild.style.setProperty("--pk-i", String(i));
    }
    row.append(slot);
  }
  return row;
}
function chipPile(amountBB) {
  const pile = el("div", "pk-chips");
  const value = Math.max(0, Math.round(Number(amountBB) || 0));
  const colors = value >= 100 ? "#d8c26a" : value >= 50 ? "#c46b4a" : value >= 20 ? "#5b8fc9" : "#e6e6e6";
  const count = Math.min(9, Math.max(1, Math.round(value / 8)));
  for (let i = 0; i < count; i++) {
    const chip = el("span", "pk-chip");
    chip.style.setProperty("--pk-chip", colors);
    chip.style.setProperty("--pk-i", String(i));
    pile.append(chip);
  }
  return pile;
}

// ---------------------------------------------------------------- built-in fallback rungs (schema-shaped)

const FALLBACK_RUNGS = [
  {
    id: "F0-preflop-open",
    level: 0,
    title: "Your first decision: A♠K♠ on the button",
    demo: true,
    teach: [
      { type: "text", text: "You get two cards face down (your hole cards). Everyone also shares five cards dealt in the middle — the board. Your best five-card hand wins." },
      { type: "calc", lines: ["You hold A♠ K♠ — the second-best starting hand.", "Roughly 63% of the time you beat a random hand heads-up.", "So raise, do not limp and do not fold."] },
      { type: "cards", hero: ["A♠", "K♠"], board: [] },
    ],
    drills: [
      { id: "F0-d1", kind: "convert", q: "The big blind is 2 BB. Your opponent has a stack of 40 BB. How many big blinds do they have?", answer: 40, unit: "BB", tolerance: 0, explain: ["Stacks are already counted in BB, so 40 BB is just 40.", "Real money: at a $1/$2 game, 40 BB = 40 x $2 = $80."] },
      { id: "F0-d2", kind: "outs", q: "You have four hearts. How many hearts are left in the deck to complete your flush?", answer: 9, unit: "outs", tolerance: 0, explain: ["A deck holds 13 hearts.", "You see 4 of them: 13 - 4 = 9 outs."] },
    ],
    table: {
      scenario: "Six players. Everyone before you folded. You are on the button with A♠K♠. Blinds are 0.5/1 BB and every stack is 100 BB. Nobody has bet yet — the pot holds 1.5 BB.",
      street: "preflop",
      hero: ["A♠", "K♠"],
      board: [],
      pot: 1.5,
      stacks: { hero: 100, villain: 100 },
      position: "BTN",
      villains: [{ name: "Small blind", position: "SB", hand: ["9♦", "7♣"] }, { name: "Big blind", position: "BB", hand: ["J♠", "4♦"] }],
      options: [
        { label: "Fold", correct: false, why: ["You fold a hand that beats a random hand about 63% of the time.", "Folding costs you the 1.5 BB you could have tried to win, for free."] },
        { label: "Limp (call 1 BB)", correct: false, why: ["Calling 1 BB gives the blinds a price: 1 to win 2.5, so they need 1/(2.5+1) = 28.6% equity.", "Almost any two cards clear 28.6%, so you let them see a flop cheap and your advantage shrinks."] },
        { label: "Raise to 2.5 BB", correct: true, why: ["You already beat a random hand about 63% of the time.", "Raise to 2.5: a caller must pay 1.5 more to win 6.5 total, needing 1.5/(6.5+1.5) = 18.75%.", "Weak hands miss that bar and fold; strong hands pay, and you get money in ahead."] },
        { label: "All-in 100 BB", correct: false, why: ["You are ahead of weak hands and behind the few hands that call for 100 BB: QQ+ and AK.", "You win 1.5 BB when they fold, and risk 100 BB when they wake up strong."] },
      ],
    },
  },
  {
    id: "F1-pot-odds",
    level: 0,
    title: "Pot odds with a flush draw",
    demo: true,
    teach: [
      { type: "text", text: "Pot odds compare what you must pay with everything you can win. If the price is cheap enough, calling is correct even when you usually miss." },
      { type: "calc", lines: ["Pot 100 BB, villain bets 25 BB.", "Total you can win: 100 + 25 = 125 BB.", "You must pay: 25 BB.", "Needed equity = 25 / (125 + 25) = 25/150 = 16.7%."] },
      { type: "cards", hero: ["A♠", "J♠"], board: ["7♠", "4♠", "2♥"] },
    ],
    drills: [
      { id: "F1-d1", kind: "potodds", q: "The pot is 60 BB and your opponent bets 20 BB. What percent equity do you need to call?", answer: 20, unit: "%", tolerance: 1, explain: ["Win 60 + 20 = 80, pay 20.", "20 / (80 + 20) = 20/100 = 20%."] },
      { id: "F1-d2", kind: "outs", q: "You hold A♥ 9♥ and the board is K♥ 6♥ 2♠ 4♣. How many outs do you have to a flush?", answer: 9, unit: "outs", tolerance: 0, explain: ["13 hearts in the deck, 4 are accounted for (2 yours, 2 on the board).", "13 - 4 = 9 outs."] },
      { id: "F1-d3", kind: "convert", q: "Use the rule of 2: you have 9 outs on the flop. About what percent do you hit on the very next card?", answer: 18, unit: "%", tolerance: 2, explain: ["Rule of 2: outs x 2 = percent to hit on the next card.", "9 x 2 = 18%. (For two cards to come you would use outs x 4.)"] },
    ],
    table: {
      scenario: "You hold A♠ J♠. The flop came 7♠ 4♠ 2♥. The pot is 12 BB and your opponent bets 6 BB. You need a spade (or an ace/jack) to get there.",
      street: "flop",
      hero: ["A♠", "J♠"],
      board: ["7♠", "4♠", "2♥"],
      pot: 12,
      stacks: { hero: 90, villain: 90 },
      position: "BTN",
      villains: [{ name: "Big blind", position: "BB", hand: ["K♥", "K♦"] }],
      options: [
        { label: "Fold", correct: false, why: ["You must pay 6 to win 18, so you need 6/(18+6) = 25% equity.", "Nine flush outs alone give about 9 x 2 = 18% on the next card, plus two more cards and 6 more outs — comfortably past 25%."] },
        { label: "Call 6 BB", correct: true, why: ["Price: pay 6, win 12 + 6 = 18, so 6/(18+6) = 25% needed.", "You have 9 flush outs plus 6 overcard outs (A, J) = 15 outs ≈ 15 x 2 = 30% on the turn, more by the river.", "30% > 25%, so a call is profitable."] },
        { label: "Raise to 20 BB", correct: false, why: ["A raise costs you 20 instead of 6 and only works against hands you already beat.", "Versus a stronger hand you pay 20 to win 32, needing 38% equity, which a draw does not have."] },
      ],
    },
  },
  {
    id: "F2-ev",
    level: 0,
    title: "Expected value of a bluff",
    demo: true,
    teach: [
      { type: "text", text: "Expected value (EV) weights each outcome by how often it happens. A bluff does not need to work often — it needs to work more often than its price." },
      { type: "calc", lines: ["Pot 30 BB. You bluff 15 BB.", "If they fold (probability f) you win 30.", "If they call you lose 15 (assume you always lose).", "Break even: 30f - 15(1 - f) = 0  →  45f = 15  →  f = 33%."] },
      { type: "cards", hero: ["T♠", "9♠"], board: ["A♦", "8♠", "3♣"] },
    ],
    drills: [
      { id: "F2-d1", kind: "ev", q: "You bluff 10 BB into a 20 BB pot. What percent of the time must your opponent fold for the bluff to break even?", answer: 33.3, unit: "%", tolerance: 0.5, explain: ["Risk = 10 BB (your bet), reward when they fold = 20 BB (the pot).", "Fold frequency needed = risk / (risk + reward) = 10 / (10 + 20) = 10/30 = 33.3%."] },
      { id: "F2-d2", kind: "potodds", q: "Facing an all-in 40 BB bet into a 60 BB pot, what equity do you need to call?", answer: 28.6, unit: "%", tolerance: 0.5, explain: ["You can win 60 + 40 = 100, and you must pay 40.", "40 / (100 + 40) = 40/140 = 28.6%."] },
    ],
    table: {
      scenario: "The pot is 30 BB with the board A♦ 8♠ 3♣. Your opponent checked. You hold T♠ 9♠ — two overcards to the 8 and 3, and a 9 or a T gives you two pair or trips. You have 90 BB behind.",
      street: "flop",
      hero: ["T♠", "9♠"],
      board: ["A♦", "8♠", "3♣"],
      pot: 30,
      stacks: { hero: 90, villain: 90 },
      position: "BTN",
      villains: [{ name: "Big blind", position: "BB", hand: ["8♣", "7♣"] }],
      options: [
        { label: "Check behind", correct: false, why: ["Checking is free but wins 30 BB only at showdown.", "You give up every pot where a bet would have made a worse hand fold."] },
        { label: "Bet 15 BB", correct: true, why: ["Break even: 15 risk to win 30 → 15/(30+15) = 33% of the time they must fold.", "You also have 6 outs (a 9 or a T makes two pair or trips), roughly 6 x 4 = 24% by the river.", "So the bet pays on folds and on runs, which is why bluffing with any live draw is a beginner's best aggression."] },
        { label: "Bet 60 BB", correct: false, why: ["Break even: 60/(30+60) = 67% folds needed.", "Only hands that beat you keep playing, so the big size does the opposite of what you want."] },
      ],
    },
  },
];

// ---------------------------------------------------------------- rung accessors (tolerant of missing keys)

const rungsOf = (curriculum) => (Array.isArray(curriculum?.rungs) && curriculum.rungs.length ? curriculum.rungs : FALLBACK_RUNGS);
const rungKey = (rung, index) => str(rung?.id) || `rung-${index + 1}`;
const rungTitle = (rung, index) => str(rung?.title) || str(rung?.name) || rungKey(rung, index);
const tableOf = (rung) => {
  const t = rung?.table && typeof rung.table === "object" ? rung.table : {};
  // rungs store the deal under table.scenario while options/why stay outside — readers below
  // (hero/board/pot/villains) looked at the outer shell only and saw nothing (2026-11-20 audit).
  const sc = t.scenario && typeof t.scenario === "object" && !Array.isArray(t.scenario) ? t.scenario : null;
  return sc ? { ...t, ...sc } : t;
};
const heroOf = (rung) => parseCards(tableOf(rung).hero ?? rung?.hero);
const boardOf = (rung) => parseCards(tableOf(rung).board ?? rung?.board);
const optionsOf = (rung) => {
  const raw = Array.isArray(tableOf(rung).options) ? tableOf(rung).options : Array.isArray(tableOf(rung).choices) ? tableOf(rung).choices : [];
  return raw
    .map((o) => (typeof o === "string" ? { label: o, correct: false, why: [] } : o || {}))
    .map((o, i) => ({
      label: str(o.label) || str(o.text) || str(o.action) || `Option ${i + 1}`,
      correct: o.correct === true,
      why: list(o.why || o.explain || o.reason || o.reasoning || o.solution),
      misconception: str(o.misconception),
    }));
};
const villainsOf = (rung) => (Array.isArray(tableOf(rung).villains) ? tableOf(rung).villains : []).filter(Boolean);
const drillsOf = (rung) => (Array.isArray(rung?.drills) ? rung.drills : []).filter((d) => d && typeof d === "object");
const teachOf = (rung) => (Array.isArray(rung?.lesson?.teach) ? rung.lesson.teach : Array.isArray(rung?.teach) ? rung.teach : Array.isArray(rung?.lessons) ? rung.lessons : []).filter(Boolean);
const drillKind = (d) => (["potodds", "ev", "convert", "outs", "mc"].includes(str(d?.kind)) ? str(d.kind) : "potodds");
const drillQuestion = (d) => str(d?.q) || str(d?.question) || str(d?.prompt) || "No question text in this drill.";
const drillAnswer = (d) => num(d?.answer ?? d?.expected ?? d?.a ?? d?.value);
const drillUnit = (d) => str(d?.unit);
const drillTolerance = (d) => {
  const t = num(d?.tolerance);
  return t == null ? 1 : Math.max(0, Math.min(100, t));
};
const drillExplain = (d) => list(d?.explain || d?.why || d?.solution || d?.steps || d?.work);
const videoUrlOf = (rung, index) => str(rung?.videoUrl) || (rung?.video && typeof rung.video === "object" ? str(rung.video.url) : /^https?:/i.test(str(rung?.video)) ? str(rung.video) : "") || `https://www.youtube.com/results?search_query=${encodeURIComponent((typeof rung?.video === "object" ? str(rung.video.query) : str(rung?.video)) || str(rung?.videoPhrase) || `${rungTitle(rung, index)} poker for beginners`)}`;

const STATUS_LABEL = { x: "mastered", "~": "ongoing", " ": "open" };
const bb = (v) => {
  const n = num(v);
  return n == null ? "—" : `${Number(n.toFixed(2))} BB`;
};

// Named error type when a wrong answer lands on one of the drill's err keys (within tolerance).
function errLabelFor(drill, given, tolerance) {
  const err = drill && drill.err && typeof drill.err === "object" ? drill.err : null;
  if (!err || given == null) return "";
  const tol = Math.max(num(tolerance) || 0, 0.01);
  for (const [key, label] of Object.entries(err)) {
    const n = Number(key);
    if (Number.isFinite(n) && str(label) && Math.abs(given - n) <= tol) return str(label);
  }
  return "";
}

// Example-fading scaffold: find the answer value in the LAST calc-looking explain line so it can
// be blanked into a fill-in. Null when there is nothing blankable (degrade to a normal question).
function blankInfo(explain, answer) {
  const a = num(answer);
  if (a == null || !Array.isArray(explain) || !explain.length) return null;
  const esc = String(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\d.])${esc}(?![\\d])`);
  for (let i = explain.length - 1; i >= 0; i--) {
    const line = explain[i];
    if (!/\d\s*[=+\-*/%]/.test(line)) continue;
    const from = line.lastIndexOf("=") + 1;
    const m = re.exec(line.slice(from));
    if (m) return { index: i, before: line.slice(0, from + m.index), after: line.slice(from + m.index + m[0].length) };
  }
  return null;
}

// ---------------------------------------------------------------- plugin

export function activate(ctx) {
  const registrations = [];
  const data = { curriculum: null, status: null, prefs: {}, rungs: FALLBACK_RUNGS, progress: null, source: "demo" };
  const view = { tab: "ladder", rungIndex: 0, revealed: false, decided: null, range: new Set(), coachCollapsed: false, scenario: "main", boss: null, seenTerms: new Set(data.prefs?.seenTerms || []) }; // ladder first: a beginner needs the road, not a felt
  let root = null;
  let mountScope = null;

  const progressOf = (id) => (data.status?.rungs || []).find((r) => str(r.id) === str(id)) || null;
  const statusMarkOf = (rung, index) => progressOf(rungKey(rung, index))?.status || (rung?.demo ? " " : " ");
  const unlockedOf = (rung, index) => (progressOf(rungKey(rung, index)) ? progressOf(rungKey(rung, index)).unlocked !== false : index === 0);
  const currentRung = () => data.rungs[Math.min(view.rungIndex, data.rungs.length - 1)] || data.rungs[0] || FALLBACK_RUNGS[0];
  const currentKey = () => rungKey(currentRung(), view.rungIndex);

  // Scenario helpers (additive curriculum fields — all degrade to the main line when absent).
  const altTableOf = (rung) => (rung?.alt && typeof rung.alt === "object" ? rung.alt : null);
  const rungLevel = (rung, index) => num(rung?.level) ?? num(progressOf(rungKey(rung, index))?.level) ?? 1;
  const bossList = () => (Array.isArray(data.curriculum?.boss) ? data.curriculum.boss : []).filter((b) => b && num(b.level) != null && Array.isArray(b.stages) && b.stages.length);
  const bossKeyOf = (entry, stage) => `boss-L${num(entry.level) ?? 0}-stage${stage}`;
  function pickBoss() {
    // Boss for the current rung's level; fallback: the highest level at or below it.
    const lvl = rungLevel(currentRung(), view.rungIndex);
    let best = null;
    for (const b of bossList()) {
      if (num(b.level) === lvl) return b;
      if (num(b.level) <= lvl && (!best || num(b.level) > num(best.level))) best = b;
    }
    return best;
  }
  // The table the learner is actually looking at: boss stage > alt scenario > main line.
  function activeView() {
    if (view.boss && view.boss.entry) {
      const stages = view.boss.entry.stages;
      const stage = stages[Math.min(view.boss.stage, stages.length - 1)];
      if (stage && typeof stage === "object") {
        // v3 stages wrap their deal in stage.scenario — merge it, or the table renders empty
        const merged = stage.scenario && typeof stage.scenario === "object"
          ? { ...stage, ...stage.scenario, scenario: str(stage.scenario.title) || "" }
          : stage;
        return { rung: { ...currentRung(), table: merged }, table: merged, scenario: bossKeyOf(view.boss.entry, Math.min(view.boss.stage, stages.length - 1)) };
      }
      view.boss = null;
    }
    if (view.scenario === "alt") {
      const alt = altTableOf(currentRung());
      if (alt) return { rung: { ...currentRung(), table: alt }, scenario: "alt", table: alt };
      view.scenario = "main";
    }
    return { rung: currentRung(), scenario: "main", table: tableOf(currentRung()) };
  }

  // ---- prefs (no localStorage: plugin state lives behind the backend)
  let prefsTimer = null;
  const savePrefs = (patch) => {
    Object.assign(data.prefs, patch);
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => {
      ctx.call("set-prefs", { patch }).catch(() => {});
    }, 400);
  };

  const onboarding = () => data.prefs.onboarded !== false && !data.prefs.onboarded;

  // ---- coach rail
  const coach = {
    host: null,
    list: null,
    input: null,
    note: null,
    busy: false,
    render(parent, signal) {
      this.host = el("aside", "pk-rail");
      this.host.setAttribute("aria-label", "Coach");
      const head = el("div", "pk-rail-head");
      const title = el("strong", "pk-rail-title", "Coach");
      const toggle = el("button", "pk-rail-toggle", "collapse");
      toggle.type = "button";
      head.append(title, toggle);
      const body = el("div", "pk-rail-body");
      this.list = el("div", "pk-rail-log");
      this.input = el("textarea", "pk-rail-input");
      this.input.setAttribute("aria-label", "Ask the coach anything");
      this.input.placeholder = "Ask anything — e.g. why is my flush draw bad here?";
      this.input.rows = 2;
      const ask = el("button", "pk-btn pk-btn--coach", "Ask coach");
      ask.type = "button";
      this.note = el("p", "pk-rail-note");
      const askRow = el("div", "pk-rail-actions");
      askRow.append(ask);
      body.append(this.list, this.input, askRow, this.note);
      this.host.append(head, body);
      parent.append(this.host);
      const collapse = (value) => {
        view.coachCollapsed = value;
        this.host.classList.toggle("pk-rail--collapsed", value);
        toggle.textContent = value ? "coach" : "collapse";
        savePrefs({ coachCollapsed: value });
      };
      toggle.addEventListener("click", () => collapse(!view.coachCollapsed), { signal });
      ask.addEventListener("click", () => this.ask(this.input.value, "ask"), { signal });
      this.input.addEventListener(
        "keydown",
        (event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            this.ask(this.input.value, "ask");
          }
        },
        { signal },
      );
      collapse(!!data.prefs.coachCollapsed);
      this.say("coach", "Ask me anything, even mid-hand. Make your choice at the table first — then a button called Coach this decision appears under it, and I will show the arithmetic step by step.");
    },
    say(role, text) {
      if (!this.list) return;
      const line = el("div", `pk-msg pk-msg--${role}`);
      line.append(el("span", "pk-msg-who", role === "coach" ? "Coach" : "You"));
      for (const part of String(text || "").split(/\n+/)) if (part.trim()) { const p = el("p", "pk-msg-line"); p.append(rich(part.trim())); line.append(p); }
      this.list.append(line);
      this.list.scrollTop = this.list.scrollHeight;
      while (this.list.children.length > 40) this.list.firstChild.remove();
    },
    prefill(text) {
      if (!this.input) return;
      this.input.value = text;
      if (view.coachCollapsed) this.host.classList.remove("pk-rail--collapsed"), (view.coachCollapsed = false);
      this.input.focus();
    },
    async ask(question, mode, extra = {}) {
      const text = String(question || "").trim();
      if (!text || this.busy) return;
      this.busy = true;
      this.say("you", text);
      this.input.value = "";
      this.note.textContent = "thinking…";
      const rung = currentRung();
      const payload = {
        question: text,
        mode,
        rungId: currentKey(),
        oneIdea: str(currentRung().oneIdea),
        scenario: mode === "decision" ? { title: rungTitle(rung, view.rungIndex), ...tableOf(rung), chosen: extra.chosen } : null,
        chosen: str(extra.chosen),
      };
      try {
        const result = await ctx.call("coach", payload);
        this.say("coach", str(result?.answer) || "(empty)");
        this.note.textContent = str(result?.model) ? `model: ${result.model}` : "";
      } catch (error) {
        this.note.textContent = message(error);
      } finally {
        this.busy = false;
      }
    },
  };

  // ---- term tooltips, first use
  function termSpan(word) {
    const key = glossKey(word);
    const def = GLOSSARY[key];
    if (!def) return document.createTextNode(word);
    const span = el("span", "pk-term", word);
    span.tabIndex = 0;
    span.dataset.term = key;
    span.title = def;
    if (!view.seenTerms.has(key)) {
      span.classList.add("pk-term--new");
      span.dataset.pkFirst = def;
    }
    const mark = () => {
      view.seenTerms.add(key);
      span.classList.remove("pk-term--new");
      for (const twin of root?.querySelectorAll(`.pk-term[data-term="${key}"]`) || []) twin.classList.remove("pk-term--new");
      savePrefs({ seenTerms: [...view.seenTerms].slice(0, 60) });
    };
    span.addEventListener("mouseenter", mark, { once: true });
    span.addEventListener("focus", mark, { once: true });
    span.addEventListener("click", () => {
      mark();
      coach.prefill(`What does “${word}” mean, in plain English?`);
    });
    return span;
  }
  function rich(text) {
    const value = str(text);
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const m of value.matchAll(TERM_RE)) {
      if (m.index > at) frag.append(document.createTextNode(value.slice(at, m.index)));
      frag.append(termSpan(m[0]));
      at = m.index + m[0].length;
    }
    if (at < value.length) frag.append(document.createTextNode(value.slice(at)));
    return frag;
  }
  const para = (className, text) => {
    const node = el("p", className);
    node.append(rich(text));
    return node;
  };
  // Visible words-line under questions: a true beginner will not hunt for hover tooltips.
  function glossNote(text) {
    const hits = [];
    for (const m of str(text).matchAll(TERM_RE)) {
      const k = glossKey(m[0]);
      if (GLOSSARY[k] && !hits.includes(k)) hits.push(k);
    }
    if (!hits.length) return null;
    const box = el("div", "pk-gloss");
    box.append(el("span", "pk-gloss-label", "Words: "));
    for (const k of hits.slice(0, 3)) {
      box.append(el("span", "pk-gloss-item", `${k} = ${str(GLOSSARY[k]).split(/(?<=[.?!])\s/)[0]}`));
    }
    return box;
  }

  // ---- header + tabs
  function buildShell(container, signal) {
    root = el("div", "pk-root");
    root.setAttribute("data-plugin-initial-focus", "");
    root.tabIndex = -1;
    const head = el("div", "pk-head");
    head.append(el("h2", "pk-name", "Poker Trainer"));
    const stats = el("div", "pk-stats");
    const xp = el("span", "pk-xp", "+0 XP");
    xp.title = "10 XP for each correct table decision, 5 XP for each drill session you pass.";
    const streak = el("span", "pk-streak", "0 streak");
    const badge = el("span", "pk-badge");
    badge.hidden = true;
    stats.append(xp, streak, badge);
    head.append(stats);
    const tabs = el("nav", "pk-tabs");
    tabs.setAttribute("role", "tablist");
    for (const [key, label] of [
      ["table", "Table"],
      ["math", "Math"],
      ["range", "Range"],
      ["ladder", "Ladder"],
    ]) {
      const button = el("button", `pk-tab${view.tab === key ? " pk-tab--on" : ""}`, label);
      button.type = "button";
      button.setAttribute("role", "tab");
      button.dataset.tab = key;
      button.addEventListener("click", () => go(key), { signal });
      tabs.append(button);
    }
    const body = el("div", "pk-body");
    const stage = el("div", "pk-stage");
    const railSlot = el("div", "pk-rail-slot");
    body.append(stage, railSlot);
    const onboard = el("div", "pk-onboard");
    onboard.hidden = true;
    const note = el("p", "pk-note");
    note.setAttribute("role", "status");
    root.append(head, tabs, note, onboard, body);
    container.append(root);
    coach.render(railSlot, signal);
    return { xp, streak, badge, stage, onboard, tabs, note };
  }

  function onboardingStrip(chrome, signal) {
    if (!onboarding()) return;
    chrome.onboard.hidden = false;
    const steps = [
      { title: "1 · Cards", body: "Each player gets two private cards. Five shared cards land in the middle. Best five-card hand wins the pot.", extra: (row) => row.append(cardRow(parseCards(["A♠", "K♠"]), { deal: false })) },
      { title: "2 · Chips & blinds", body: "Chips are your stack, written in BB (big blinds). Two players post forced blinds each hand, and a button marker says who acts last.", extra: (row) => {
          row.append(chipPile(24), el("span", "pk-btn-mark", "D"));
        } },
      { title: "3 · One click away", body: "Your first hand is on the Table tab. Nothing is real money and no one sees your mistakes.", extra: (row) => {
          const start = el("button", "pk-btn pk-btn--gold", "Deal me in");
          start.type = "button";
          start.addEventListener("click", () => {
            savePrefs({ onboarded: true });
            chrome.onboard.hidden = true;
            go("table");
          }, { signal });
          row.append(start);
        } },
    ];
    for (const step of steps) {
      const card = el("div", "pk-onboard-card");
      card.append(el("strong", null, step.title), para("pk-onboard-body", step.body));
      const extra = el("div", "pk-onboard-extra");
      step.extra(extra);
      card.append(extra);
      chrome.onboard.append(card);
    }
    const skip = el("button", "pk-onboard-skip", "skip");
    skip.type = "button";
    skip.addEventListener("click", () => {
      savePrefs({ onboarded: true });
      chrome.onboard.hidden = true;
    }, { signal });
    chrome.onboard.append(skip);
  }

  // ---- TABLE ----------------------------------------------------------
  function renderTable(chrome, signal) {
    const active = activeView();
    const rung = active.rung;
    const index = view.rungIndex;
    const table = active.table;
    const stage = chrome.stage;
    stage.replaceChildren();
    const wrap = el("section", "pk-view pk-view--table");
    const headline = el("div", "pk-view-head");
    headline.append(el("h3", "pk-view-title", `${str(rung?.demo ? "Practice hand" : "Rung")} ${rungKey(rung, index)} · ${rungTitle(rung, index)}`));
    const pick = el("select", "pk-select");
    pick.setAttribute("aria-label", "Choose an unlocked rung");
    data.rungs.forEach((r, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = `${rungKey(r, i)} · ${rungTitle(r, i)}${unlockedOf(r, i) ? "" : " (locked)"}`;
      if (i === index) option.selected = true;
      pick.append(option);
    });
    pick.addEventListener("change", () => {
      view.rungIndex = clampIndex(Number(pick.value));
      view.decided = null;
      view.revealed = false;
      view.scenario = "main";
      view.boss = null;
      paint();
    }, { signal });
    headline.append(pick);
    if (view.boss) {
      const back = el("button", "pk-btn pk-btn--ghost", "Back to your hand");
      back.type = "button";
      back.addEventListener("click", () => {
        view.boss = null;
        view.decided = null;
        paint();
      }, { signal });
      headline.append(back);
    } else {
      const boss = pickBoss();
      if (boss) {
        const fight = el("button", "pk-btn pk-btn--boss", `Boss hand · ${str(boss.title) || `L${num(boss.level)}`}`);
        fight.type = "button";
        fight.addEventListener("click", () => {
          view.boss = { entry: boss, stage: 0 };
          view.scenario = "main";
          view.decided = null;
          view.revealed = false;
          paint();
        }, { signal });
        headline.append(fight);
      }
    }
    wrap.append(headline);
    if (view.boss) {
      const total = view.boss.entry.stages.length;
      const at = Math.min(view.boss.stage, total - 1);
      wrap.append(el("p", "pk-boss-head", `BOSS · ${str(view.boss.entry.title)} · ${bb(view.boss.entry.chipsBB)} chips · stage ${at + 1} of ${total}`));
    }

    const options = optionsOf(rung);
    const hero = heroOf(rung);
    const board = boardOf(rung);
    const villains = villainsOf(rung).length ? villainsOf(rung) : (table.villainAct || num(table.villainStackBB) != null
      ? [{ name: str(table.villain) ? `${str(table.villain)} player (villain)` : "Villain", position: "across", hand: [], stack: num(table.villainStackBB) }]
      : []); // single-opponent tables speak through table.villain* keys, not a villains array
    const street = str(table.street) || (board.length >= 5 ? "river" : board.length === 4 ? "turn" : board.length ? "flop" : "preflop");
    const pot = num(table.pot ?? table.potBB);
    const stacks = table.stacks && typeof table.stacks === "object" ? table.stacks : {};

    if (!hero.length && !options.length) {
      const empty = el("div", "pk-empty");
      empty.append(el("h4", null, "How one hand of no-limit hold'em works"));
      empty.append(thisDiagram(signal));
      wrap.append(empty);
      stage.append(wrap);
      return;
    }

    const felt = el("div", "pk-felt");
    felt.append(el("div", "pk-felt-logo", "Poker Trainer"));
    const center = el("div", "pk-center");
    const potLine = el("div", "pk-pot");
    potLine.append(el("span", "pk-pot-label", "pot"), chipPile(pot), el("span", "pk-pot-value", pot == null ? "—" : bb(pot)));
    const boardBox = cardRow(board, { deal: true, count: street === "preflop" ? 0 : 5, label: street === "preflop" ? "" : "board" });
    if (street === "preflop") boardBox.classList.add("pk-cards--hidden-preflop");
    center.append(el("div", "pk-street", street), boardBox, potLine);
    const tableGloss = glossNote(`${street}, pot in the middle, ${str(table.villainAct)} ${str(table.villain)}`);
    if (tableGloss) center.append(tableGloss);
    felt.append(center);

    const seatName = { 0: "Villain", 1: "Villain", 2: "Villain", 3: "Villain", 4: "You (hero)", 5: "Villain" };
    const villainSeats = [3, 5, 0, 1, 2]; // seats around the oval, hero sits at 4 (bottom)
    const heroOnButton = /btn/i.test(str(table.position));
    for (let at = 0; at < 6; at++) {
      const isHero = at === 4;
      const vi = villainSeats.indexOf(at);
      const villain = !isHero && vi >= 0 && vi < villains.length ? villains[vi] : null;
      if (!isHero && !villain) continue; // ghost "empty seat" boxes teach nothing — a real table has real people only
      const node = el("div", `pk-seat pk-seat--${at}${isHero ? " pk-seat--hero" : ""}${!isHero && !villain ? " pk-seat--empty" : ""}`);
      const cards = isHero ? hero : villain ? parseCards(villain.hand) : [];
      const stackBB = isHero ? num(stacks.hero ?? table.heroStack ?? table.heroStackBB) : villain ? num(stacks.villain ?? villain.stack ?? table.villainStack ?? table.villainStackBB) : null;
      node.append(el("span", "pk-seat-label", isHero ? `you · ${str(table.position) || "hero"}` : str(villain?.position) || seatName[at]));
      node.append(el("span", "pk-seat-name", isHero ? "You (hero)" : str(villain?.name) || (villain ? "Villain" : "empty seat")));
      node.append(villain || isHero ? cardRow(cards, { deal: true, faceUp: isHero || view.revealed, count: 2 }) : el("div", "pk-cards"));
      node.append(el("span", "pk-seat-stack", stackBB == null ? "—" : bb(stackBB)));
      if ((isHero && heroOnButton) || (!isHero && villain && /btn/i.test(str(villain.position)))) node.append(el("span", "pk-btn-mark", "D"));
      felt.append(node);
    }
    wrap.append(felt);

    const scenario = el("div", "pk-scenario");
    // scenario is a DEAL OBJECT in v3 ({hero, board, potBB, villain, villainAct}) — a beginner
    // must get a sentence, never a coercion artifact. Strings pass through untouched.
    const narrative = typeof table.scenario === "string" && table.scenario ? table.scenario : (() => {
      const sc = table.scenario && typeof table.scenario === "object" ? table.scenario : table;
      const h = Array.isArray(sc.hero) ? sc.hero : [];
      const b = Array.isArray(sc.board) ? sc.board : [];
      if (!h.length && !b.length && num(sc.potBB ?? sc.pot) == null) return str(rung?.summary) || "";
      const bits = [];
      if (Array.isArray(sc.hero) && sc.hero.length) bits.push(`You hold ${sc.hero.join(" and ")}.`);
      const p = num(sc.potBB ?? sc.pot);
      if (p != null) bits.push(`In the middle of the table is a pile of ${p} chips that players already put in.`);
      if (Array.isArray(sc.board) && sc.board.length) bits.push(`The shared cards on the table are ${sc.board.join(" ")}.`);
      else bits.push("No shared cards are on the table yet — only your two cards matter right now.");
      if (sc.villainAct) bits.push(`The ${str(sc.villain) || "opponent"} across from you chooses to ${str(sc.villainAct)}. Your move.`);
      else bits.push("Nobody has bet in front of you. Your move.");
      return bits.join(" ");
    })();
    scenario.append(el("h4", null, "What is happening"));
    scenario.append(para("pk-scenario-text", narrative || "Read the board, the pot and the bet, then choose."));
    if (str(table.source)) scenario.append(el("p", "pk-source", `Source: ${str(table.source)}`));
    wrap.append(scenario);

    const actions = el("div", "pk-actions");
    actions.append(el("h4", null, "Your choice"));
    const rows = el("div", "pk-optionrow");
    options.forEach((option, i) => {
      const button = el("button", "pk-btn pk-btn--option", option.label);
      button.type = "button";
      button.dataset.index = String(i);
      button.addEventListener("click", () => showVerdict(option, i, true), { signal });
      rows.append(button);
    });
    if (!options.length) rows.append(el("p", "pk-muted", "This rung has no table decision yet — use the Math tab."));
    actions.append(rows);
    const verdict = el("div", "pk-verdict");
    verdict.setAttribute("role", "status");
    actions.append(verdict);
    wrap.append(actions);

    function showVerdict(option, i, shouldRecord) {
      const correct = option.correct === true;
      view.decided = { index: i, correct };
      for (const button of rows.querySelectorAll("button")) {
        const picked = Number(button.dataset.index) === i;
        button.classList.toggle("pk-btn--picked", picked);
        button.classList.toggle("pk-btn--right", picked && correct);
        button.classList.toggle("pk-btn--wrong", picked && !correct);
      }
      verdict.replaceChildren();
      verdict.classList.remove("pk-verdict--right", "pk-verdict--wrong");
      verdict.classList.add(correct ? "pk-verdict--right" : "pk-verdict--wrong");
      verdict.append(el("strong", null, correct ? "Right — that is the play." : "Not this time — here is the arithmetic."));
      if (correct) verdict.append(el("span", "pk-xpflash", `+${TABLE_XP} XP`));
      const why = el("div", "pk-why");
      for (const line of option.why) why.append(el("p", /\d\s*[=+\-*/%]|\d+\s*(BB|%)/.test(line) ? "pk-why-line pk-why-line--calc" : "pk-why-line", line));
      if (!option.why.length) why.append(el("p", "pk-why-line", "No explanation was supplied for this option."));
      if (!correct && option.misconception) why.append(el("p", "pk-why-line pk-misconception", `The belief that leads here: ${option.misconception}`));
      verdict.append(why);
      const actionsRow = el("div", "pk-verdict-actions");
      if (villains.length) {
        const reveal = el("button", "pk-btn", view.revealed ? "Hide villain cards" : "Reveal villain cards");
        reveal.type = "button";
        reveal.addEventListener("click", () => {
          view.revealed = !view.revealed;
          paint();
        }, { signal });
        actionsRow.append(reveal);
      }
      if (!correct) {
        const again = el("button", "pk-btn pk-btn--ghost", "Try again");
        again.type = "button";
        again.addEventListener("click", () => {
          view.decided = null;
          paint();
        }, { signal });
        actionsRow.append(again);
      }
      const askCoach = el("button", "pk-btn pk-btn--coach", "Coach this decision");
      askCoach.type = "button";
      askCoach.addEventListener("click", () => coach.ask(`I chose “${option.label}” on ${rungKey(rung, index)}. Was that right, and why?`, "decision", { chosen: option.label }), { signal });
      actionsRow.append(askCoach);
      if (correct && view.scenario === "alt") {
        const back = el("button", "pk-btn pk-btn--ghost", "Back to the main line");
        back.type = "button";
        back.addEventListener("click", () => {
          view.scenario = "main";
          view.decided = null;
          paint();
        }, { signal });
        actionsRow.append(back);
      }
      if (correct && view.boss) {
        const total = view.boss.entry.stages.length;
        if (view.boss.stage < total - 1) {
          const advance = el("button", "pk-btn pk-btn--gold", "Advance");
          advance.type = "button";
          advance.addEventListener("click", () => {
            view.boss.stage += 1;
            view.decided = null;
            view.revealed = false;
            paint();
          }, { signal });
          actionsRow.append(advance);
        } else {
          const today = new Date().toLocaleDateString("en-CA");
          const last = data.prefs.lastBoss;
          if (!last || last.day !== today || Number(last.level) !== Number(view.boss.entry.level)) {
            savePrefs({ lastBoss: { day: today, level: view.boss.entry.level } });
            flash(`BOSS CLEARED — ${str(view.boss.entry.title)} (+${BOSS_XP} XP once per day)`);
          }
        }
      }
      verdict.append(actionsRow);
      if (correct && !view.boss && view.scenario === "main") {
        // Gate-check hand #2: prefer the rung's own alt scenario; jump to an older rung only if there is none.
        const alt = altTableOf(currentRung());
        if (alt && optionsOf({ table: alt }).length) {
          const toAlt = el("button", "pk-btn", "Gate check: same rung, new spot");
          toAlt.type = "button";
          toAlt.addEventListener("click", () => {
            view.scenario = "alt";
            view.decided = null;
            view.revealed = false;
            paint();
          }, { signal });
          actionsRow.append(toAlt);
        } else if (index > 0 && !view.reviewSeen) {
          const older = data.rungs.slice(0, index).map((r, j) => ({ r, j })).filter(({ r: r2 }) => optionsOf(r2).length);
          if (older.length) {
            const review = el("button", "pk-btn", "Gate check: call one older hand");
            review.type = "button";
            review.addEventListener("click", () => {
              view.reviewSeen = true;
              const old = older[Math.floor(Math.random() * older.length)];
              view.rungIndex = old.j;
              view.decided = null;
              view.revealed = false;
              go("table");
            }, { signal });
            actionsRow.append(review);
          }
        }
      }
      verdict.append(el("p", "pk-muted", correct ? "Recorded. The claim wants the right calls on two different hands today (another scenario on this rung, an older rung, or boss stages count), every drill at 80%, and the say-back." : "Recorded, no XP. Try again, then move to the Math tab."));
      if (shouldRecord) void record({ mode: "table", score: correct ? 100 : 0, correct, ...(active.scenario !== "main" ? { scenario: active.scenario } : {}) });
    }

    if (view.decided && options[view.decided.index]) showVerdict(options[view.decided.index], view.decided.index, false);
    renderJournal(wrap, signal);
    stage.append(wrap);
  }

  // ---- real-hand journal (Table tab) ----------------------------------
  // shortcut: journal entries gate nothing below level 3; wire level-unlock gating when the owner reaches L3.
  function renderJournal(wrap, signal) {
    const box = el("div", "pk-journal");
    box.append(el("h4", null, "My hands"));
    box.append(el("p", "pk-muted", "Played a real hand away from here? Write what happened and pick the concept it was about — the coach grades it A/B/C."));
    const ta = el("textarea", "pk-input pk-journal-ta");
    ta.rows = 3;
    ta.maxLength = 800;
    ta.placeholder = "Hero was on the BTN with KQo, facing a 3-bet all-in… what I did and why.";
    ta.setAttribute("aria-label", "Describe a real hand you played");
    const pick = el("select", "pk-select pk-journal-concept");
    pick.setAttribute("aria-label", "Concept this hand was about");
    data.rungs.forEach((r, j) => {
      if (!unlockedOf(r, j)) return;
      const option = document.createElement("option");
      option.value = rungKey(r, j);
      option.textContent = `${rungKey(r, j)} · ${rungTitle(r, j)}`;
      if (rungKey(r, j) === currentKey()) option.selected = true;
      pick.append(option);
    });
    const send = el("button", "pk-btn pk-btn--gold", "Send to coach");
    send.type = "button";
    const out = el("p", "pk-muted pk-journal-out");
    out.setAttribute("role", "status");
    send.addEventListener("click", async () => {
      const text = str(ta.value).trim();
      if (!text || send.disabled) return;
      send.disabled = true;
      out.className = "pk-muted pk-journal-out";
      out.textContent = "the coach is reading your hand…";
      try {
        const res = await ctx.call("grade-journal", { rungId: pick.value || currentKey(), text });
        if (res?.ok) {
          out.textContent = `Grade ${res.grade} — ${res.note}`;
          out.classList.add(`pk-journal--${res.grade}`);
          ta.value = "";
          if (res.status) applyStatus(res.status);
        } else out.textContent = "Could not grade that — try again.";
      } catch (error) {
        out.textContent = `Could not grade that: ${message(error)}`;
      }
      send.disabled = false;
    }, { signal });
    const row = el("div", "pk-journal-row");
    row.append(pick, ta);
    box.append(row, send, out);
    wrap.append(box);
  }

  function thisDiagram(signal) {
    // labelled NLHE anatomy: seats, blinds, button, streets — the table's empty state
    void signal;
    const box = el("div", "pk-anatomy");
    const oval = el("div", "pk-anatomy-felt");
    const labels = [
      { at: 0, text: "UTG — acts first" },
      { at: 1, text: "MP" },
      { at: 2, text: "CO" },
      { at: 3, text: "BTN — button: acts last, plays most hands" },
      { at: 4, text: "SB — small blind: forced 0.5 BB" },
      { at: 5, text: "BB — big blind: forced 1 BB" },
      { at: 6, text: "Hero — you, two private cards" },
    ];
    for (const label of labels) {
      const node = el("div", `pk-anatomy-seat pk-anatomy-seat--${label.at}`);
      node.append(el("span", "pk-anatomy-dot"), el("span", "pk-anatomy-text", label.text));
      oval.append(node);
    }
    const middle = el("div", "pk-anatomy-middle");
    middle.append(el("span", "pk-anatomy-pot", "pot — every chip bet so far"));
    oval.append(middle);
    box.append(oval);
    const streets = el("div", "pk-anatomy-streets");
    for (const [name, note] of [
      ["Pre-flop", "two cards each, first betting round"],
      ["Flop", "3 shared cards, bet again"],
      ["Turn", "4th shared card, bet again"],
      ["River", "5th shared card, last bet, showdown"],
    ]) {
      const step = el("div", "pk-anatomy-step");
      step.append(el("strong", null, name), el("span", null, note));
      streets.append(step);
    }
    box.append(streets);
    box.append(para("pk-muted", "Action runs clockwise from the left of the button. Every hand in this app shows these same four streets."));
    return box;
  }

  // ---- MATH -----------------------------------------------------------
  function renderMath(chrome, signal) {
    const stage = chrome.stage;
    stage.replaceChildren();
    const wrap = el("section", "pk-view pk-view--math");
    const rung = currentRung();
    const pool = drillPool();
    const head = el("div", "pk-view-head");
    head.append(el("h3", "pk-view-title", "Math drills — 60 seconds"));
    const harder = el("button", "pk-btn pk-btn--coach", "Drill me harder");
    harder.type = "button";
    harder.title = "Ask the model for three new numbers for this rung.";
    head.append(harder);
    wrap.append(head);

    const hud = el("div", "pk-hud");
    const ring = svgWrap("pk-ring", "0 0 60 60", [
      svg("circle", { class: "pk-ring-bg", cx: 30, cy: 30, r: 26 }),
      svg("circle", { class: "pk-ring-fg", cx: 30, cy: 30, r: 26 }),
    ]);
    const ringFg = ring.querySelector(".pk-ring-fg");
    const ringText = el("span", "pk-ring-text", "60");
    const counters = el("div", "pk-counters");
    const streakNode = el("span", "pk-chip", "streak 0");
    const scoreNode = el("span", "pk-chip", "0 / 0 correct");
    const accNode = el("span", "pk-chip", "accuracy —");
    counters.append(el("span", "pk-chip pk-chip--rung", `${rungKey(rung, view.rungIndex)} · ${rungTitle(rung, view.rungIndex)}`), streakNode, scoreNode, accNode);
    const ringWrap = el("div", "pk-ringwrap");
    ringWrap.append(ring, ringText);
    hud.append(ringWrap, counters);
    wrap.append(hud);

    const cardSlot = el("div", "pk-drill");
    const feedback = el("div", "pk-feedback");
    feedback.setAttribute("role", "status");
    wrap.append(cardSlot, feedback);

    if (!pool.length) {
      cardSlot.append(el("p", "pk-muted", "No drills for this rung yet. Open the Ladder and load another rung, or press Drill me harder."));
      stage.append(wrap);
      wireHarder(harder);
      return;
    }

    const session = { left: 60, asked: 0, correct: 0, streak: 0, best: 0, answers: [], running: true, order: shuffle(pool), at: 0, last: null, repeat: { kind: "", n: 0 }, faded: new Map() };
    const CIRC = 2 * Math.PI * 26;
    ringFg.style.strokeDasharray = String(CIRC);
    const paintRing = () => {
      ringFg.style.strokeDashoffset = String(CIRC * (1 - session.left / 60));
      ringText.textContent = String(Math.max(0, Math.ceil(session.left)));
    };
    paintRing();
    const tick = setInterval(() => {
      session.left -= 0.25;
      paintRing();
      if (session.left <= 0) {
        clearInterval(tick);
        finish();
      }
    }, 250);
    signal.addEventListener("abort", () => clearInterval(tick), { once: true });

    function shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    }
    function next() {
      if (session.at >= session.order.length) session.order = session.order.concat(shuffle(pool));
      if (session.repeat.n > 0) {
        // Named-error hit: pull the next same-kind drills forward so the fix is repeated, not admired.
        const i = session.order.findIndex((e, j) => j >= session.at && drillKind(e.drill) === session.repeat.kind);
        if (i >= 0) {
          const tmp = session.order[session.at];
          session.order[session.at] = session.order[i];
          session.order[i] = tmp;
        }
        session.repeat.n -= 1;
      }
      session.last = session.order[session.at++];
      drawDrill(session.last);
    }
    function drawDrill(entry) {
      const { drill, rung: owner } = entry;
      const kind = drillKind(drill);
      cardSlot.replaceChildren();
      feedback.replaceChildren();
      const box = el("div", "pk-drillcard");
      const kindLabel = { potodds: "Pot odds", ev: "Expected value", convert: "Conversion", outs: "Counting outs", mc: "Equity check" }[kind] || "Drill";
      box.append(el("span", "pk-drill-kind", kindLabel));
      box.append(para("pk-drill-q", drillQuestion(drill)));
      const gloss = glossNote(drillQuestion(drill));
      if (gloss) box.append(gloss);
      const hero = parseCards(drill.hero ?? tableOf(owner).hero);
      const board = parseCards(drill.board ?? tableOf(owner).board);
      if (hero.length || board.length) box.append(cardRow(hero.concat(board), { deal: false, label: "cards" }));
      // Example fading: after the first miss on this kind, the next one is a completion item —
      // the worked lines shown with the final number blanked. Nothing blankable -> stay independent.
      const explain = drillExplain(drill);
      const blank = session.faded.get(kind) ? blankInfo(explain, drillAnswer(drill)) : null;
      if (session.faded.get(kind) && !blank) session.faded.delete(kind);
      const row = el("div", "pk-answerrow");
      const input = el("input", blank ? "pk-input pk-blank" : "pk-input");
      input.type = "number";
      input.step = "any";
      input.setAttribute("aria-label", blank ? "Fill the missing number in the working" : "Your numeric answer");
      input.autocomplete = "off";
      const submit = el("button", "pk-btn pk-btn--gold", blank ? "Fill it" : "Answer");
      submit.type = "button";
      if (blank) {
        const scaffold = el("div", "pk-why pk-complete");
        scaffold.append(el("p", "pk-complete-note", "Fill the missing number in the working below."));
        explain.forEach((text, li) => {
          if (li !== blank.index) {
            scaffold.append(el("p", /\d\s*[=+\-*/%]/.test(text) ? "pk-why-line pk-why-line--calc" : "pk-why-line", text));
            return;
          }
          const line = el("p", "pk-why-line pk-why-line--calc");
          line.append(document.createTextNode(blank.before), input, document.createTextNode(blank.after));
          scaffold.append(line);
        });
        box.append(scaffold);
        row.append(submit);
      } else {
        row.append(input, el("span", "pk-unit", drillUnit(drill) || ""), submit);
      }
      box.append(row);
      let confChoice = "sure";
      const confBox = el("div", "pk-conf");
      for (const [cv, cl] of [["sure", "Sure"], ["fifty", "50-50"], ["guess", "Guessing"]]) {
        const chip = el("button", cv === "sure" ? "pk-conf-chip pk-conf-chip--on" : "pk-conf-chip", cl);
        chip.type = "button";
        chip.addEventListener("click", () => {
          confChoice = cv;
          for (const b of confBox.children) b.classList.toggle("pk-conf-chip--on", b === chip);
        }, { signal });
        confBox.append(chip);
      }
      box.append(el("span", "pk-conf-label", "How sure are you?"), confBox);
      if (drillKind(drill) === "mc") {
        const run = el("button", "pk-btn", "Run simulation");
        run.type = "button";
        const readout = el("p", "pk-muted", "Simulate the all-in deal to see hero equity.");
        run.addEventListener("click", async () => {
          run.disabled = true;
          readout.textContent = "dealing…";
          const result = await equityAsync({ hero, board, villains: null, iters: 1500, signal });
          readout.textContent = `Hero equity ≈ ${percent(result.equity, 1)} over ${result.iters} deals.`;
          run.disabled = false;
        }, { signal });
        box.append(run, readout);
      }
      const giveUp = el("button", "pk-btn pk-btn--ghost", "I do not know — show me");
      giveUp.type = "button";
      giveUp.addEventListener("click", () => grade(null), { signal });
      box.append(giveUp);
      cardSlot.append(box);
      input.addEventListener(
        "keydown",
        (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            grade(input.value);
          }
        },
        { signal },
      );
      submit.addEventListener("click", () => grade(input.value), { signal });
      input.focus();

      function grade(raw) {
        const given = num(raw);
        const want = drillAnswer(drill);
        const tolerance = drillTolerance(drill);
        const correct = given != null && want != null && Math.abs(given - want) <= Math.max(tolerance, 0.01);
        const errName = correct ? "" : errLabelFor(drill, given, tolerance);
        session.asked += 1;
        if (correct) {
          session.correct += 1;
          session.streak += 1;
          session.best = Math.max(session.best, session.streak);
          if (blank) session.faded.delete(kind); // filled the scaffold -> back to independent items
        } else {
          session.streak = 0;
          session.faded.set(kind, true);
          if (errName) session.repeat = { kind, n: 2 };
        }
        streakNode.textContent = `streak ${session.streak}`;
        scoreNode.textContent = `${session.correct} / ${session.asked} correct`;
        accNode.textContent = `accuracy ${session.asked ? Math.round((session.correct / session.asked) * 100) : 0}%`;
        session.answers.push({ drillId: str(drill?.id) || `${rungKey(owner, 0)}:${drillQuestion(drill).slice(0, 40)}`, correct, conf: confChoice });
        if (!correct && confChoice === "sure") session.overconf = (session.overconf || 0) + 1;
        feedback.replaceChildren();
        feedback.classList.remove("pk-feedback--right", "pk-feedback--wrong");
        feedback.classList.add(correct ? "pk-feedback--right" : "pk-feedback--wrong");
        const line = el("strong", null, correct ? "DO THE ARITHMETIC — correct." : want == null ? "No answer key in this drill — read the working." : `DO THE ARITHMETIC — the answer is ${want}${drillUnit(drill) ? ` ${drillUnit(drill)}` : ""}.`);
        feedback.append(line);
        if (errName) feedback.append(el("p", "pk-err-label", `Your error: ${errName}`));
        const work = el("div", "pk-why");
        for (const text of drillExplain(drill)) work.append(el("p", /\d\s*[=+\-*/%]/.test(text) ? "pk-why-line pk-why-line--calc" : "pk-why-line", text));
        if (!drillExplain(drill).length) work.append(el("p", "pk-why-line", "This drill has no explain lines in the curriculum."));
        feedback.append(work);
        const actions = el("div", "pk-verdict-actions");
        const goOn = el("button", "pk-btn pk-btn--gold", "Next drill");
        goOn.type = "button";
        goOn.addEventListener("click", next, { signal });
        const end = el("button", "pk-btn pk-btn--ghost", "End session");
        end.type = "button";
        end.addEventListener("click", finish, { signal });
        const askCoach = el("button", "pk-btn pk-btn--coach", "Coach, explain this");
        askCoach.type = "button";
        askCoach.addEventListener("click", () => coach.ask(`Explain this drill in beginner English: ${drillQuestion(drill)}`, "ask"), { signal });
        actions.append(goOn, askCoach, end);
        feedback.append(actions);
        goOn.focus();
      }
    }

    async function finish() {
      if (!session.running) return;
      session.running = false;
      clearInterval(tick);
      const accuracy = session.asked ? Math.round((session.correct / session.asked) * 100) : 0;
      cardSlot.replaceChildren();
      const box = el("div", "pk-drillcard pk-drillcard--end");
      box.append(el("h4", null, "Session over"));
      box.append(el("p", null, `${session.correct} correct of ${session.asked} · ${accuracy}% · best streak ${session.best}`));
      if (session.overconf) box.append(para("pk-conf-warn", `${session.overconf} confident-wrong answer${session.overconf > 1 ? "s" : ""} — re-read the rung lesson before drilling more; drills fix slips, re-reading fixes a wrong model.`));
      box.append(para("pk-muted", accuracy >= 80 ? "Drill bar cleared. A claim also wants the right calls on two different hands today and this rung's say-back (Ladder tab)." : "Under 80%, so this session does not count toward claiming the rung. Run it again — the numbers change."));
      const again = el("button", "pk-btn pk-btn--gold", "Run another 60 seconds");
      again.type = "button";
      again.addEventListener("click", () => paint(), { signal });
      box.append(again);
      cardSlot.append(box);
      await record({ mode: "drill", score: accuracy, correct: accuracy >= (data.status?.gate || 80), answers: session.answers });
    }

    wireHarder(harder);
    stage.append(wrap);
    next();

    function wireHarder(button) {
      button.addEventListener("click", async () => {
        button.disabled = true;
        const note = el("p", "pk-muted", "asking the coach for new numbers…");
        wrap.append(note);
        try {
          const result = await ctx.call("generate-drills", { rungId: currentKey() });
          if (result?.ok && Array.isArray(result.drills) && result.drills.length) {
            note.textContent = `${result.drills.length} new ${result.drills.length === 1 ? "drill" : "drills"} added (saved in state/generated-drills.json — your curriculum files are untouched).`;
            await reloadRungs();
            paint();
          } else {
            note.textContent = str(result?.note) || "coach is thinking, try again";
          }
        } catch (error) {
          note.textContent = message(error);
        } finally {
          if (!signal.aborted) button.disabled = false;
        }
      }, { signal });
    }
  }

  /** Drills from unlocked rungs plus already-claimed/mastered rungs (spaced practice). */
  function drillPool() {
    const out = [];
    data.rungs.forEach((rung, index) => {
      const mark = statusMarkOf(rung, index);
      if (!unlockedOf(rung, index) && mark === " ") return;
      for (const drill of drillsOf(rung)) out.push({ drill, rung, index });
    });
    return out;
  }

  // ---- RANGE ----------------------------------------------------------
  function renderRange(chrome, signal) {
    const stage = chrome.stage;
    stage.replaceChildren();
    const wrap = el("section", "pk-view pk-view--range");
    const rung = currentRung();
    const hero = heroOf(rung);
    const head = el("div", "pk-view-head");
    head.append(el("h3", "pk-view-title", "Range grid — which hands you would play"));
    const clear = el("button", "pk-btn pk-btn--ghost", "Clear");
    clear.type = "button";
    const heroOnly = el("button", "pk-btn", "Select this rung's hero hand");
    heroOnly.type = "button";
    head.append(heroOnly, clear);
    wrap.append(head);
    wrap.append(para("pk-muted", "Rows and columns are ranks. Top-left of each cell is the higher card. Diagonal = a pair. Above the diagonal is suited (both cards the same suit), below is offsuit. Tap cells to build a range."));

    const grid = rangeGrid();
    const cellByKey = new Map(grid.cells.map((c) => [c.key, c]));
    const gridNode = el("div", "pk-grid");
    const legend = el("div", "pk-legend");
    for (const [key, label] of [
      ["premium", "premium"],
      ["strong", "strong"],
      ["medium", "medium"],
      ["speculative", "speculative"],
      ["trash", "muck"],
    ]) {
      const swatch = el("span", `pk-swatch pk-swatch--${key}`, label);
      legend.append(swatch);
    }
    gridNode.append(el("span", "pk-grid-corner", "↑ suited ↓ offsuit"));
    for (const rank of RANK_ORDER) gridNode.append(el("span", "pk-grid-head", rankLabel(rank)));
    for (let i = 0; i < RANK_ORDER.length; i++) {
      gridNode.append(el("span", "pk-grid-head", rankLabel(RANK_ORDER[i])));
      for (let j = 0; j < RANK_ORDER.length; j++) {
        const a = rankLabel(RANK_ORDER[i]);
        const b = rankLabel(RANK_ORDER[j]);
        const key = i === j ? a + b : i < j ? `${a}${b}s` : `${b}${a}o`;
        const cell = cellByKey.get(key);
        const button = el("button", `pk-cell pk-cell--${handClass(cell)}`, cell.key);
        button.type = "button";
        button.dataset.key = cell.key;
        button.setAttribute("aria-pressed", view.range.has(cell.key) ? "true" : "false");
        button.addEventListener("click", () => {
          if (view.range.has(cell.key)) view.range.delete(cell.key);
          else view.range.add(cell.key);
          button.setAttribute("aria-pressed", view.range.has(cell.key) ? "true" : "false");
          button.classList.toggle("pk-cell--on", view.range.has(cell.key));
          paintReadout();
        }, { signal });
        if (view.range.has(cell.key)) button.classList.add("pk-cell--on");
        gridNode.append(button);
      }
    }
    wrap.append(gridNode, legend);

    const readout = el("div", "pk-readout");
    const combos = el("strong", null, "");
    const equity = el("span", null, "");
    const bars = el("div", "pk-eqbar");
    const fill = el("span", "pk-eqbar-fill");
    bars.append(fill);
    readout.append(combos, bars, equity);
    wrap.append(readout);

    let equityToken = 0;
    async function paintReadout() {
      const keys = [...view.range];
      const count = rangeCombos(new Set(keys));
      combos.textContent = `${keys.length} ${keys.length === 1 ? "hand" : "hands"} · ${count} combos · ${((count / grid.totalCombos) * 100).toFixed(1)}% of all 1326`;
      const cells = grid.cells.filter((c) => view.range.has(c.key));
      if (!hero.length || hero.length !== 2 || !cells.length) {
        equity.textContent = hero.length !== 2 ? "Load a rung with a hero hand on the Table or Ladder to compare equity." : "Pick at least one hand to compare.";
        fill.style.width = "0%";
        return;
      }
      const token = ++equityToken;
      equity.textContent = "equity vs range: dealing…";
      const samples = cells.flatMap((c) => RANGE_SAMPLES(c));
      const villains = [];
      for (let i = 0; i < Math.min(3, samples.length); i++) villains.push(samples[Math.floor(Math.random() * samples.length)]);
      const result = await equityAsync({ hero, board: [], villains, iters: 900, signal });
      if (token !== equityToken || signal.aborted) return;
      equity.textContent = `hero ${cardLabel(hero[0])}${cardLabel(hero[1])} vs ${villains.length} random hand${villains.length > 1 ? "s" : ""} from your range: ${percent(result.equity, 1)} over ${result.iters} deals`;
      fill.style.width = `${Math.round(result.equity * 100)}%`;
    }
    clear.addEventListener("click", () => {
      view.range.clear();
      for (const button of gridNode.querySelectorAll(".pk-cell--on")) button.classList.remove("pk-cell--on"), button.setAttribute("aria-pressed", "false");
      paintReadout();
    }, { signal });
    heroOnly.addEventListener("click", () => {
      if (hero.length !== 2) return;
      const hi = Math.max(rankOf(hero[0]), rankOf(hero[1]));
      const lo = Math.min(rankOf(hero[0]), rankOf(hero[1]));
      const suited = suitOf(hero[0]) === suitOf(hero[1]);
      const key = hi === lo ? `${rankLabel(hi)}${rankLabel(lo)}` : `${rankLabel(hi)}${rankLabel(lo)}${suited ? "s" : "o"}`;
      view.range = new Set([key]);
      paint();
    }, { signal });
    stage.append(wrap);
    paintReadout();
  }

  // ---- LADDER ---------------------------------------------------------
  function renderLadder(chrome, signal) {
    const stage = chrome.stage;
    stage.replaceChildren();
    const wrap = el("section", "pk-view pk-view--ladder");
    const head = el("div", "pk-view-head");
    head.append(el("h3", "pk-view-title", "The ladder — your ledger, climbed bottom first"));
    if (!data.status?.ledgerAvailable) head.append(el("span", "pk-chip", "ledger file not found yet"));
    wrap.append(head);

    if (!data.prefs?.introSeen) {
      const intro = el("div", "pk-intro");
      intro.append(el("h4", null, "New here? Read this once, 30 seconds."));
      intro.append(el("p", null, "This is a road of 38 small steps, from never having seen cards to reading a whole table. One rule runs through everything: a step is yours only when you can explain it out loud in your own words — not when you click past it."));
      intro.append(el("p", null, "Every step is the same five moves: watch the short video, read the lesson, do the math drills until 80%, play the hand at the table, then say it back to the coach. The ladder below shows where you are. Words in questions are explained right under them."));
      const go = el("button", "pk-btn pk-btn--gold", "I understand — show me step 1.1");
      go.type = "button";
      go.addEventListener("click", () => {
        savePrefs({ introSeen: true });
        const first = stage.querySelector(".pk-rung-main:not([disabled])");
        if (first) first.click();
      }, { signal });
      intro.append(go);
      wrap.append(intro);
    }

    const byLevel = new Map();
    data.rungs.forEach((rung, index) => {
      const progress = progressOf(rungKey(rung, index));
      const level = Number.isFinite(Number(rung?.level)) ? Number(rung.level) : progress?.level ?? 1;
      if (!byLevel.has(level)) byLevel.set(level, []);
      byLevel.get(level).push({ rung, index, progress });
    });
    const levels = [...byLevel.entries()].sort((a, b) => a[0] - b[0]);
    if (!levels.length) {
      wrap.append(el("p", "pk-muted", "curriculum loading"));
      stage.append(wrap);
      return;
    }
    for (const [level, rows] of levels) {
      const section = el("section", "pk-level");
      const levelHead = el("h4", "pk-level-head", `Level ${level}`);
      const jl = (data.status?.journalLevels || []).find((j) => Number(j.level) === Number(level));
      if (jl) levelHead.append(el("span", "pk-chip pk-chip--journal", `journal ${jl.count}`));
      section.append(levelHead);
      for (const { rung, index, progress } of rows) {
        const mark = progress?.status || " ";
        const unlocked = unlockedOf(rung, index);
        const item = el("article", `pk-rung pk-rung--${STATUS_LABEL[mark]}${unlocked ? "" : " pk-rung--locked"}`);
        const button = el("button", "pk-rung-main");
        button.type = "button";
        button.disabled = !unlocked;
        button.title = unlocked ? "Open this rung" : "Claim the rung below first";
        button.append(statusIcon(mark, unlocked));
        const meta = el("div", "pk-rung-meta");
        meta.append(el("strong", null, `${rungKey(rung, index)} · ${rungTitle(rung, index)}`));
        const chips = el("div", "pk-rung-chips");
        chips.append(el("span", "pk-chip", STATUS_LABEL[mark] || "open"));
        chips.append(el("span", "pk-chip", `drills ${progress?.drills?.passed ?? 0}/${progress?.drills?.total ?? drillsOf(rung).length}`));
        chips.append(el("span", "pk-chip", `table ${progress?.table?.correct ?? 0}/${progress?.table?.attempts ?? 0} right`));
        if (rung?.demo) chips.append(el("span", "pk-chip pk-chip--demo", "built-in demo"));
        if (progress?.gateMet && mark === " ") chips.append(el("span", "pk-chip pk-chip--claim", "gate met"));
        meta.append(chips);
        button.append(meta);
        const watch = el("a", "pk-btn pk-btn--watch", "Watch");
        watch.href = videoUrlOf(rung, index);
        watch.target = "_blank";
        watch.rel = "noopener noreferrer";
        watch.title = `YouTube search: ${videoUrlOf(rung, index).slice("https://www.youtube.com/results?search_query=".length)}`;
        button.append(watch);
        const detail = el("div", "pk-rung-detail");
        detail.hidden = true;
        button.addEventListener("click", () => {
          const open = !detail.hidden;
          for (const other of stage.querySelectorAll(".pk-rung-detail")) other.hidden = true;
          detail.hidden = open;
          button.classList.toggle("pk-rung-main--open", !open);
          if (!open && !detail.dataset.built) {
            detail.dataset.built = "1";
            buildDetail(detail, rung, index, signal);
          }
        }, { signal });
        item.append(button, detail);
        section.append(item);
      }
      wrap.append(section);
    }
    stage.append(wrap);
  }

  function statusIcon(mark, unlocked) {
    const kind = !unlocked ? "locked" : mark === "x" ? "mastered" : mark === "~" ? "ongoing" : "open";
    const paths = {
      locked: "M7 9V7a5 5 0 0 1 10 0v2M5 9h14v11H5z",
      open: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
      ongoing: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2",
      mastered: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-4 9 3 3 5-6",
    };
    return svgWrap(`pk-status pk-status--${kind}`, "0 0 24 24", svg("path", { d: paths[kind], fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  }

  function buildDetail(detail, rung, index, signal) {
    const blocks = teachOf(rung);
    const title = el("div", "pk-detail-head");
    const watch = el("a", "pk-btn pk-btn--watch", "Watch a video first");
    watch.href = videoUrlOf(rung, index);
    watch.target = "_blank";
    watch.rel = "noopener noreferrer";
    title.append(watch);
    detail.append(title);
    if (!blocks.length) detail.append(para("pk-muted", "This rung has no teach blocks yet — the curriculum file is still being written. The practice hand below works anyway."));
    for (const block of blocks) {
      try {
        const kind = str(block?.type).toLowerCase();
        if (kind === "calc") {
          const pre = el("pre", "pk-calc");
          pre.textContent = list(block?.lines || block?.calc || block?.steps).join("\n") || str(block?.text);
          detail.append(pre);
        } else if (kind === "cards") {
          detail.append(cardRow(parseCards((block?.hero || []).concat(block?.board || [])), { deal: false, label: "the cards" }));
        } else {
          // v3 curriculum md blocks store prose under block.md — reading only text/body/html
          // rendered lesson sections as empty paragraphs (owner screenshot 2026-11-20).
          const raw = str(block?.md || block?.text || block?.body || block?.html || "");
          const txt = raw.replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").trim();
          detail.append(txt ? para("pk-teach-text", txt) : el("p", "pk-muted", "This part of the lesson is still being written — the drills below are ready."));
        }
      } catch {
        detail.append(el("p", "pk-muted", "skipped an unreadable teach block"));
      }
    }
    const actions = el("div", "pk-verdict-actions");
    const toMath = el("button", "pk-btn pk-btn--gold", `Practice its ${drillsOf(rung).length || ""} drills`);
    toMath.type = "button";
    toMath.addEventListener("click", () => {
      view.rungIndex = index;
      go("math");
    }, { signal });
    const toTable = el("button", "pk-btn", "Play its table hand");
    toTable.type = "button";
    toTable.disabled = !optionsOf(rung).length;
    toTable.addEventListener("click", () => {
      view.rungIndex = index;
      view.decided = null;
      view.revealed = false;
      view.scenario = "main";
      view.boss = null;
      go("table");
    }, { signal });
    const askCoach = el("button", "pk-btn pk-btn--coach", "Coach, teach me this rung");
    askCoach.type = "button";
    askCoach.addEventListener("click", () => coach.ask(`Teach me ${rungKey(rung, index)} (${rungTitle(rung, index)}) from the beginning. I know nothing about poker.`, "ask"), { signal });
    actions.append(toMath, toTable, askCoach);
    detail.append(actions);
    if (str(rung?.lesson?.sayback) && unlockedOf(rung, index)) {
      const say = el("div", "pk-sayback");
      const ta = el("textarea", "pk-input pk-say-ta");
      ta.rows = 2;
      ta.placeholder = "I hold ___ (name your cards). The pile in the middle is ___ chips. I looked at ___ . I chose ___ because ___ .";
      say.append(el("p", "pk-muted", "Say it like explaining to a friend at the table: name your cards, the pile in the middle, what you looked at, what you chose, why."));
      const sayBtn = el("button", "pk-btn pk-btn--gold", "Say it back");
      sayBtn.type = "button";
      const sayOut = el("p", "pk-muted", "");
      sayBtn.addEventListener("click", async () => {
        sayBtn.disabled = true;
        sayOut.textContent = "the coach is reading your answer...";
        try {
          const res = await ctx.call("check-sayback", { rungId: rungKey(rung, index), text: ta.value });
          if (res?.ok) {
            sayOut.textContent = res.pass ? `Pass — ${res.note}` : `Not yet — ${res.note}`;
            sayOut.classList.add(res.pass ? "pk-say-pass" : "pk-say-fail");
            if (res.status) applyStatus(res.status);
            if (res.promoted) flash(`Rung ${rungKey(rung, index)} claimed - the ladder now shows [~].`);
          } else sayOut.textContent = "Could not grade that — try again.";
        } catch (error) { sayOut.textContent = `Could not grade that: ${message(error)}`; }
        sayBtn.disabled = false;
      }, { signal });
      say.append(el("h4", null, "Say it back"), ta, sayBtn, sayOut);
      detail.append(say);
    }
    if (optionsOf(rung).length) detail.append(el("p", "pk-muted", "Decisions stay hidden until you press Play its table hand."));
  }

  // ---- shared: record + paint ----------------------------------------
  async function record(payload) {
    try {
      const result = await ctx.call("record-attempt", { rungId: currentKey(), ...payload });
      if (result?.status) applyStatus(result.status);
      if (result?.promoted) flash(`Rung ${currentKey()} claimed — the ladder now shows [~].`);
      return result;
    } catch (error) {
      flash(`Could not record that attempt: ${message(error)}`, true);
      return null;
    }
  }

  function applyStatus(next) {
    data.status = next;
    view.xp = num(next?.xp) ?? view.xp;
    if (chrome?.xp) {
      chrome.xp.textContent = `+${next?.xp ?? 0} XP`;
      chrome.streak.textContent = `${next?.streak ?? 0} streak`;
    }
  }

  let flashTimer = null;
  function flash(text, isError) {
    if (!chrome?.note) return;
    chrome.note.textContent = text;
    chrome.note.classList.toggle("pk-note--error", !!isError);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      if (chrome?.note) chrome.note.textContent = "";
    }, 6000);
  }

  const clampIndex = (value) => {
    const n = Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
    return Math.max(0, Math.min(data.rungs.length - 1, n));
  };

  function paint() {
    if (!chrome || !mountScope || mountScope.signal.aborted) return;
    chrome.xp.textContent = `+${data.status?.xp ?? 0} XP`;
    chrome.streak.textContent = `${data.status?.streak ?? 0} streak`;
    for (const button of chrome.tabs.querySelectorAll(".pk-tab")) button.classList.toggle("pk-tab--on", button.dataset.tab === view.tab);
    try {
      if (view.tab === "table") renderTable(chrome, mountScope.signal);
      else if (view.tab === "math") renderMath(chrome, mountScope.signal);
      else if (view.tab === "range") renderRange(chrome, mountScope.signal);
      else renderLadder(chrome, mountScope.signal);
    } catch (error) {
      chrome.stage.replaceChildren(el("p", "pk-error", `This view could not render: ${message(error)}`));
    }
  }
  function go(tab) {
    view.tab = tab;
    if (tab !== "table") {
      view.boss = null;
      view.scenario = "main";
    }
    paint();
  }

  // ---- load -----------------------------------------------------------
  async function reloadRungs() {
    try {
      const curriculum = await ctx.call("get-curriculum", {});
      data.curriculum = curriculum;
      data.rungs = Array.isArray(curriculum?.rungs) && curriculum.rungs.length ? curriculum.rungs : FALLBACK_RUNGS;
      data.source = Array.isArray(curriculum?.rungs) && curriculum.rungs.length ? "curriculum" : "demo";
    } catch {
      /* keep the last good rungs */
    }
  }

  async function refreshStatus() {
    try {
      applyStatus(await ctx.call("get-status", {}));
    } catch {
      /* keep the last good view */
    }
  }

  async function load(container, signal) {
    const results = await Promise.allSettled([ctx.call("get-curriculum", {}), ctx.call("get-status", {}), ctx.call("get-prefs", {})]);
    if (signal.aborted) return;
    const [curriculum, status, prefs] = results.map((r) => (r.status === "fulfilled" ? r.value : null));
    data.curriculum = curriculum;
    data.status = status || { rungs: [], xp: 0, streak: 0, gate: 80, ledgerAvailable: false };
    data.prefs = prefs && typeof prefs === "object" ? prefs : {};
    view.seenTerms = new Set(Array.isArray(data.prefs.seenTerms) ? data.prefs.seenTerms : []);
    data.rungs = Array.isArray(curriculum?.rungs) && curriculum.rungs.length ? curriculum.rungs : FALLBACK_RUNGS;
    data.source = data.rungs === FALLBACK_RUNGS ? "demo" : "curriculum";
    chrome = buildShell(container, signal);
    if (!data.prefs.onboarded) onboardingStrip(chrome, signal);
    paint();
    if (data.source === "demo") {
      flash(str(curriculum?.error) ? `Curriculum problem: ${curriculum.error} — running built-in practice hands.` : "curriculum loading — three built-in practice hands are ready to play now.");
    } else if (data.status.curriculumError) flash(data.status.curriculumError, true);
    const test = await engineSelftest();
    if (!signal.aborted && chrome) {
      chrome.badge.hidden = test.ok;
      chrome.badge.textContent = test.ok ? "" : "engine selftest FAILED — math may be wrong";
      chrome.badge.title = test.checks.map((c) => `${c.pass ? "ok" : "FAIL"} ${c.name} (${c.detail})`).join("\n");
      window.__pokerSelftest = test;
    }
  }

  let chrome = null;
  function mount(container, signal) {
    mountScope = { signal };
    void load(container, signal);
    return () => {
      clearTimeout(flashTimer);
      if (root) root.remove();
      root = null;
      chrome = null;
      mountScope = null;
    };
  }

  registrations.push(ctx.registerView({ id: "trainer", name: "Poker Trainer", mount }));
  registrations.push(
    ctx.registerAction({
      id: "open",
      name: "Poker Trainer",
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="11" height="15" rx="2"/><path d="M8 11.5 6.6 9 8 6.5 9.4 9ZM8 19c1.7-1.6 2.6-2.8 2.6-3.8A1.6 1.6 0 0 0 9 13.6c-.6 0-1 .3-1 .8"/><path d="M16.5 12.5c1.8-1.6 2.7-2.8 2.7-3.8A1.6 1.6 0 0 0 17.6 7.2c-.7 0-1.1.3-1.1.9"/><path d="M14 16h7v5h-7z"/></svg>',
      run: () => ctx.app.openView("trainer"),
    }),
  );
  registrations.push(ctx.placeAction({ id: "open-sidebar", actionId: "open", location: "sidebar" }));
  registrations.push(
    ctx.onNotification((event) => {
      if ((!event.pluginId || event.pluginId === ctx.manifest.id) && ["changed", "ledger-changed"].includes(event.topic)) void refreshStatus();
    }),
  );
  registrations.push(ctx.onResync(() => void refreshStatus()));
  const dispose = () => {
    for (const unregister of registrations.splice(0).reverse()) unregister();
  };
  ctx.cleanup(dispose);
  return dispose;
}


const __engine = { parseCards, scoreOf, eval7, categoryOf, handSummary, equitySync, equityAsync, rangeGrid, rangeCombos, handClass, engineSelftest, FALLBACK_RUNGS, errLabelFor, blankInfo };
export { __engine };
