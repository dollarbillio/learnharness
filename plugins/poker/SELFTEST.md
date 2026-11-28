# Poker Trainer — selftest record (2026-11-19)

All commands were actually run on this host. Outputs are copy-pasted, not reconstructed.

## 1. Syntax

```
$ node --check main.js && node --check backend.cjs && python3 -c "import json; json.load(open('manifest.json'))"
ALL_SYNTAX_OK
```

`styles.css`: no linter available; visually checked, two malformed rules were caught and fixed during development.

## 2. Engine selftest (`node -e` harness importing `__engine` from main.js — package type is `module`, so the ESM engine is importable directly)

`engineSelftest()` also runs once at plugin load; the header badge goes red if anything here fails.

```
ok   eval AA KK QQ 2 = two pair (three pairs is not a full house) -> Two pair
ok   eval AAA KK Q 2 = full house -> Full house
ok   eval flush beats straight -> flush > straight
ok   eval wheel straight is 5-high -> Straight
ok   range grid totals 1326 combos -> 1326
ok   AA vs KK preflop equity 76–88% -> 79.4%
ok   flush draw + 2 overcards vs top pair 28–48% -> 34.0%
ok   async runner agrees with sync (within 8 pts) -> 35.8%
ok=true
```

Real Monte-Carlo numbers at 4000 iterations (separate run): AA vs KK preflop **82.08%**,
A♠K♠ nut-flush draw + overcards vs A♥Q♦ top pair on Q♠7♠2♥T♣ turn **34.80%**.
Known limit: this is the quick-sim engine (rule-of-2/4 grade). When Derek reaches a hand
range the sim can't resolve confidently, that is a signal to upgrade, not to trust it.

## 3. Backend ops smoke — `node pk-smoke.cjs` with `POKERCAMP_HOME=$(mktemp -d)`

(Every path in `backend.cjs` derives from `CONFIG.home = process.env.POKERCAMP_HOME || "/home/antares/PokerCamp"`,
so nothing below touched the real PokerCamp. Verified: `~/PokerCamp/state` does not exist after the runs.)

```
1 empty curriculum: {"available":false,"rungs":[],...}            # missing file -> graceful, not a crash
2 empty ledger: {"available":false,"rows":[],"error":null}
3 status empty: {"curriculumAvailable":false,...,"xp":0,"streak":0,"rungs":[]}
4 parsed: R1=" " unlocked=true, R2=" " unlocked=false              # first rung always unlocked
5 partial-day (drill 85%, no table decision yet): " " gateMet=false # [ ] stays [ ]
6 after table+drills same day: "~" | R2 unlocked=true               # [ ] -> [~] via gate
7 ledger line: "| 1.1 R1 | [~] | Level 1 |"                          # real file bytes flipped
8 never wrote [x]: true                                              # grader owns [x]
9 xp: 20 streak: 3                                                   # 10/table + 5/passed-drill-session
10 prefs: {"onboarded":true,"seenTerms":["pot","flop"]}
11 prose rejected: true            # parseDrillJson("Sorry, I cannot write drills.") === null
12 fence parsed: true               # ```json array survives extraction
13 bad math rejected: true          # potodds answer that fails recompute -> null
14 good drill accepted: gen:R1:d890c05b
15 missing explain rejected: true   # no explain lines -> null
16 watch url: https://www.youtube.com/results?search_query=Rung%20one%20poker%20for%20beginners
17 coach without inference: "This LearnHarness build has no plugin model access, ..." (honest error, no crash)
18 generate-drills without inference: {ok:false, note:"coach is thinking, try again"}
19 coach ask ok: {"answer":"Pot = what is already in the middle.","model":"Fake"}     # via ctx.inference.complete
20 coach decision ok: "You paid 25 to win 125+25. 25/150 = 16.7%..."                   # decision-mode context path
21 torn jsonl line tolerated, attempts counted: true
```

Note on #6: `promoted=true` fires on the attempt that *completes* the day gate; the harness's second
drill record returned `promoted=false` only because the ledger line had already flipped in the
table-decision record (the gate was met there — score 85 ≥ 80 counts as "all drills passed").
The file content in #7 is the authoritative check.

## 4. Coach model contract

Read `docs/plugin-api/contracts-models.md`: **`ctx.inference.complete` IS supported** for plugin-initiated
completions. No degradation path needed — the coach is a real AI call, not a prefilled chat handoff.
Every call carries the exact brief: *"You are a poker coach for an absolute beginner. One idea per reply,
max 5 short sentences, always show the arithmetic as substitution lines, plain English, no jargon unless
marked *just introduced*. Never explain content from rungs the learner has not reached (his ledger status
is supplied)."* plus per-call context: rung id + rung `oneIdea`, last-5-attempts summary, ledger status
of reached vs not-reached rungs, and the scenario JSON + chosen option in decision mode. Generated-drill
JSON is validated twice before storing in `state/generated-drills.json`; `curriculum/rungs.json` is only ever
read by this plugin.

## 5. Full UI render smoke — `node pk-render.cjs` (linkedom + real backend.cjs, temp POKERCAMP_HOME)

Drives the actual `main.js` against the actual `backend.cjs` handlers, clicks every tab:

```
ok   tabs rendered 4
ok   coach rail present
ok   onboarding strip shown                      # first visit (prefs empty) -> 3-step cards
ok   felt rendered / SVG cards on table -> 6
ok   villain cards face-down
ok   option buttons
ok   selftest badge hidden (engine ok)           # red badge only when selftest fails
ok   verdict shows (green path on correct click)
ok   why lines rendered
ok   attempt recorded via real backend            # attempts.jsonl written through ctx.call
ok   drill card rendered / 60s timer ring / DO THE ARITHMETIC feedback -> "DO THE ARITHMETIC — correct."
ok   range cells = 169 / combo readout live -> "1 hand · 4 combos · 0.3% of all 1326"
ok   ladder rungs / watch link correct -> https://www.youtube.com/results?search_query=pot%20odds%20poker%20beginner
ok   teach calc block renders lines monospace
RENDER_SMOKE_OK=true
```

Demo fallback (POKERCAMP_HOME pointed at an empty temp dir — sibling curriculum not yet on disk):

```
demo: felt rendered: true | cards: 8 | options: 4
demo: badge hidden: true
demo: ladder rows: 3 | locked: 2                 # first fallback rung unlocked
demo: watch href: https://www.youtube.com/results?search_query=Your%20first%20decision%3A...
demo: statuses: open,open,open
```

## 6. Not verified (honest gaps)

- Never mounted inside the real LearnHarness host (orchestrator wires `core-plugins.json`; we did not
  edit it, build, or restart the service, per instructions). Registration calls (`registerView`,
  `placeAction`, `app.openView`) follow the flashcards plugin's working pattern.
- Card-deal animation, chip visuals and reduced-motion behavior are CSS-only paths linkedom can't exercise.
- Real model answers (coach text quality) — tested with a stub `ctx.inference`; the live model will vary.
- `videoUrl` fallback phrase when a rung carries no `video` field uses title + " poker for beginners";
  results quality depends on the sibling's curriculum wording.
