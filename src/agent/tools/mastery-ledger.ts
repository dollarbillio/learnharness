/**
 * THE MASTERY LEDGER TOOL (night queue item 2, owner 2026-11-18: "materials
 * skip me"): the teacher reads the learner's ticked rungs LIVE from
 * MASTERY_LEDGER.md through a tool, not through a nightly text file. One
 * inputless tool returning (a) the next rung and (b) the ticked terms.
 * Read-only by construction — the file itself stays the owner's.
 */

import { Type } from "typebox";
import { existsSync, readFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { serverExecute } from "../tool-execute.ts";

export const LEDGER_PATH = path.join(os.homedir(), "(Human)MachineLearning", "Education", "MASTERY_LEDGER.md");

export interface LedgerRung {
	node: string;
	idea: string;
	terms: string[];
	ticked: boolean;
	evidence: string;
}

/** Parse the ladder table (the pipe rows: | node | idea | terms | status | evidence |).
 * Ticked = the status cell carries [x]. shortcut: table-format-only, upgrade when
 * the ledger's row shape changes. */
export function parseLedger(text: string): LedgerRung[] {
	const rungs: LedgerRung[] = [];
	for (const line of text.split("\n")) {
		const t = line.trim();
		if (!t.startsWith("|")) continue;
		const cells = t.slice(1).split("|").map((c) => c.trim());
		if (cells.length < 5) continue;
		if (!/^\d/.test(cells[0]!) && !/^[1-9]x?$/.test(cells[0]!)) continue; // header/separator rows
		rungs.push({
			node: cells[0]!,
			idea: cells[1]!,
			terms: cells[2]!.split(",").map((s) => s.trim()).filter(Boolean),
			ticked: /\[x\]/i.test(cells[3]!),
			evidence: cells[4]!,
		});
	}
	return rungs;
}

/** The ledger summary the tool returns — pure over (text, path) for the test. */
export function ledgerReport(text: string, ledgerPath: string): string {
	const rungs = parseLedger(text);
	if (rungs.length === 0) return `MASTERY LEDGER UNREADABLE — no ladder table rows in ${ledgerPath}. Treat every term as LOCKED.`;
	const ticked = rungs.filter((r) => r.ticked);
	const locked = rungs.filter((r) => !r.ticked);
	// The file's own "Current position" line wins; else the first locked row.
	const position = text.match(/Current position:\s*\*\*(.+?)\*\*/)?.[1];
	const next = position ? { node: position } : locked[0];
	const lines = [
		`MASTERY LEDGER (live from ${ledgerPath}) — ${ticked.length}/${rungs.length} rungs ticked`,
		ticked.length
			? `TICKED (safe to use): ${ticked.flatMap((r) => [r.node, ...r.terms]).join("; ")}`
			: "TICKED: nothing yet — every term is LOCKED until he says it back.",
	];
	if (locked.length) {
		lines.push(`NEXT RUNG: ${next!.node}`, `  still locked (do NOT teach these yet): ${locked.map((r) => `${r.node} (${r.terms.join(", ")})`).join("; ")}`);
	} else {
		lines.push("NEXT RUNG: none — every rung is ticked.");
	}
	return lines.join("\n");
}

export const masteryLedgerInputObject = Type.Object({});

export const masteryLedgerTool: AgentTool<typeof masteryLedgerInputObject> = {
	name: "mastery_ledger",
	label: "mastery_ledger",
	description:
		"Read the learner's mastery ledger live: how many rungs are ticked, the exact terms already confirmed " +
		"(safe to use) and the NEXT rung he has not proven yet (everything above it stays locked). No arguments. " +
		"Call it before choosing material or using any jargon — the ledger, not a chat log or the knowledge graph, " +
		"decides what he knows.",
	parameters: masteryLedgerInputObject,
	executionMode: "sequential",
	execute: serverExecute("mastery_ledger", masteryLedgerInputObject, () => {
		if (!existsSync(LEDGER_PATH)) return `MASTERY LEDGER NOT FOUND at ${LEDGER_PATH}. Treat every term as LOCKED.`;
		return ledgerReport(readFileSync(LEDGER_PATH, "utf8"), LEDGER_PATH);
	}),
};
