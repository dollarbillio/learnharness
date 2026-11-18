import { test } from "node:test";
import assert from "node:assert/strict";
import { ledgerReport, parseLedger } from "../src/agent/tools/mastery-ledger.ts";

const FIXTURE = `
Current position: **1.2 covariance/correlation**
| node | idea | term(s) it unlocks | status | evidence needed |
|---|---|---|---|---|
| 1.1 | mean, variance, std dev | variance, std dev, volatility | \`[x]\` confirmed 2026-11-18 | fulfilled |
| 1.2 | covariance, correlation | covariance, correlation | \`[ ]\` Locked | compute corr by hand |
| 4.3 | z-score | z-score, z of a day | \`[ ]\` Locked — rung declared | hand-compute |
`;

test("parseLedger reads only table rows and ticks from the status cell", () => {
	const rungs = parseLedger(FIXTURE);
	assert.equal(rungs.length, 3);
	assert.deepEqual(rungs.map((r) => r.node), ["1.1", "1.2", "4.3"]);
	assert.equal(rungs[0]!.ticked, true);
	assert.equal(rungs[1]!.ticked, false);
	assert.deepEqual(rungs[0]!.terms, ["variance", "std dev", "volatility"]);
});

test("ledgerReport: ticked terms, the file's own Current position wins, locked listed", () => {
	const out = ledgerReport(FIXTURE, "/tmp/ledger.md");
	assert.match(out, /1\/3 rungs ticked/);
	assert.match(out, /TICKED \(safe to use\): 1\.1; variance; std dev; volatility/);
	assert.match(out, /NEXT RUNG: 1\.2 covariance\/correlation/);
	assert.match(out, /4\.3 \(z-score, z of a day\)/);
});

test("fallback: no position line -> first locked row; no table -> everything locked", () => {
	assert.match(ledgerReport(FIXTURE.replace(/Current position.*/, ""), "/x"), /NEXT RUNG: 1\.2/);
	assert.match(ledgerReport("no table here", "/x"), /UNREADABLE/);
});
