# Poker Camp — Gate v3 selftest (2026-11-19, education-audit close-out)

Features under test: scenario-keyed gate, error-type feedback + repetition, worked-example
fading (completion items), real-hand journal (`grade-journal` op + `journalLevels`), boss hand,
alt-scenario gate-check button. All additive curriculum fields (`table.source`,
`options[].misconception`, `drills[].err`, `rungs[].alt`, root `boss`) may be absent while the
content agent works — every harness below proves the degrade path.

Nothing here touched the live service (:3220) or `/home/antares/PokerCamp` state: backend tests
run with `POKERCAMP_HOME` scratch homes (JSONL fixtures — one JSON object per line), DOM tests
run under linkedom with a fake `ctx.call`.

## 0. Parse

```
$ cd ~/AI-Agents/learnharness/plugins/poker && node --check main.js && node --check backend.cjs
PARSE_OK
```

## 1. Backend harness — scenario gate, XP/boss bonus, journal (fake model, no real calls)

```
$ node scripts/gatev3-harness.cjs
ok   gateMet true only with 2 distinct scenario keys (legacy row + alt, same rung) -> true
ok   duplicate main rows = 1 key -> false -> false
ok   a boss stage attempt counts as a distinct key -> true
ok   legacy no-scenario rows still count -> true
ok   say-back rule unchanged (missing -> false) -> false
ok   journal row never satisfies the drill bar -> false
ok   status xp: hand dedupe + boss bonus + no journal XP -> 90
ok   status journalLevels (level 3+) -> [{"level":3,"count":1}]
ok   an A-grade journal row alone does not open the gate (no drills, sayback present) -> false
ok   record-attempt alt accepted, row carries scenario -> {"ok":true,"scenario":"alt"}
ok   scenario 'main' stored as legacy (no field) -> false
ok   boss key shape accepted -> "boss-L2-stage0"
ok   41-char scenario rejected -> true
ok   non-printable scenario rejected -> true
ok   free-form scenario rejected (shape gate) -> true
ok   grade-journal appends attempt row -> {"ok":true,"grade":"A","rungId":"3.1","mode":"journal","score":100,"correct":true}
ok   grade-journal used the fixed rubric brief -> true
ok   status journalLevels counts the journal A -> [{"level":3,"count":1}]
ok   grade C -> score 30, correct false, note capped at 200 -> ["C",30,false,200]
ok   unparseable model reply records nothing -> {"threw":true,"rows":2}

20 passed, 0 failed
```

Notes: xp 90 = 5 distinct paid hand keys ×10 (main dup on same rung/day pays once) + 30 boss
clear (all 3 stages, same day) + 5 drill session; the passed sayback row keeps its pre-existing
+5 quirk. `grade-journal` ran entirely on a canned `ctx.inference.complete` — no host model call.
Journal rows never feed the drill bar; unparseable grades record nothing.

## 2. DOM harness (linkedom) — boss flow, alt gate-check, err labels, example fading, degrade

```
$ node scripts/gatev3-dom-harness.mjs
ok   Boss hand button present when root boss exists -> true
ok   source line rendered under scenario -> true
ok   My hands journal box renders -> true
ok   journal textarea capped at 800 -> 800
ok   misconception shown on wrong pick -> true
ok   wrong table pick recorded (scenario omitted = main) -> [["table",false,true]]
ok   alt gate-check preferred over older-rung jump -> true
ok   older-rung jump suppressed when alt exists -> false
ok   alt scenario rendered -> true
ok   alt correct recorded with scenario 'alt' -> [["table",true,"alt"]]
ok   grade-journal op called with rung + text -> [1,"1.1",true]
ok   journal grade shown -> true
ok   ladder shows journalLevels chip -> ["journal 2"]
ok   boss header shows title + chipsBB + stage -> true
ok   stage 1 scenario text from stage -> true
ok   wrong boss decision records correct:false with boss key -> [[false,"boss-L1-stage0"]]
ok   wrong boss allows retry, no Advance -> true
ok   correct boss stage records the boss scenario key -> [["table",true,"boss-L1-stage0"]]
ok   advance renders stage 2 -> true
ok   stage 2 records boss-L1-stage1 -> ["boss-L1-stage1"]
ok   stage 3 records boss-L1-stage2 -> ["boss-L1-stage2"]
ok   BOSS CLEARED flash fires on the note line -> true
ok   bonus once/day stored via set-prefs patch.lastBoss -> [1,true]
ok   back to main line after boss -> null
ok   first item is independent (no blank) -> false
ok   named error line above worked lines -> "Your error: You divided by the pot BEFORE your call — add your own bet to it."
ok   worked explain shown after first miss -> 2
ok   next same-kind question is a completion item -> true
ok   completion shows the worked lines with the result blanked -> 2
ok   blank replaces the answer on the last calc line -> "Equity needed = 20 / 100 = %."
ok   correct fill graded right -> true
ok   back to independent after a filled blank -> false
ok   plain wrong answer has no err label -> false
ok   scaffold returns after a fresh miss -> true
ok   no boss -> no Boss button -> false
ok   rung with no table -> empty state, no crash -> true
ok   no err object -> no error label -> false
ok   empty explain -> no scaffold (degrades to independent) -> false
ok   degrade path threw nothing -> null

39 passed, 0 failed
```

The toy 3-stage boss above is exactly the fixture both harnesses use; the real live curriculum
currently has `boss: false` and no `alt`/`err` fields, which is why block 4 ("degrade path
threw nothing") is the state the shipped app renders today.

## 3. Real live files, read-only through the new code

```
$ POKERCAMP_HOME=/home/antares/PokerCamp node -e "
const b=require('./backend.cjs');const H={};b.activate({handle:(n,f)=>H[n]=f});
const st=H['get-status']({});
console.log('ok:',st.curriculumAvailable,'rungs:',st.rungs.length,'journalLevels:',JSON.stringify(st.journalLevels),'xp:',st.xp)"
ok: true rungs: 38 journalLevels: [] xp: 0
```

xp 0 is honest: the live ledger today has 4 attempts, all failing (`score:0`) — hand dedupe and
the new modes changed nothing that was previously earned.

## Known limits (see `shortcut:` comments in code)

- Journal gates nothing below level 3; wire level-unlock gating when the owner reaches L3.
- Scenario values accepted are exactly `main|alt|boss-L<n>-stage<k>` — a future fourth shape
  needs the backend regex widened (UI + gate only).
- Completion items key off the LAST `=` in the LAST calc-looking explain line; if a drill's
  answer appears elsewhere only, the learner simply gets an independent question (no scaffold).
- Boss XP: backend pays the +30 clear bonus per (level, day) derived from attempts; the UI
  "BOSS CLEARED" flash + `prefs.lastBoss` is once per (level, day). Replaying an already-cleared
  boss the same day records the hand again (gate still sees one key, XP already paid once).
