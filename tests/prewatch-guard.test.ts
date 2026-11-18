/**
 * Pre-watch link guard tests (defect D1, found by the independent acceptance verifier
 * 2026-11-18). Pure text in, text out — no server, no provider, no network.
 *
 * The assertions read the REAL ladder note so the test cannot drift from what the
 * night writes: if the note names no canonical URL the guard must DELETE a bad link,
 * and the test checks exactly that branch.
 */
import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";

import { repairPrewatchMessages, repairPrewatchText } from "../src/core/prewatch-guard.ts";
import type { LhMessage } from "../src/core/native-messages.ts";

const NOTE = path.resolve(process.cwd(), "src/agent/prompts/shared/62-ladder.md");
const noteText = fs.existsSync(NOTE) ? fs.readFileSync(NOTE, "utf8") : "";
const CANON = (noteText.match(/```[a-zA-Z]*\s*\n?\s*(https?:\/\/\S+)\s*\n?\s*```/) ?? [])[1] ?? null;
const FOREIGN = "https://youtu.be/ZZZZZZZZZZZ";   // well-formed shape, an id no ladder note names

function msg(role: "assistant" | "user", content: unknown): LhMessage {
	return { role, content, id: `${role}-1` } as unknown as LhMessage;
}

test("a dot-instead-of-slash address never reaches the record", () => {
	const bad = "Watch first:\n```\nhttps://www.youtube.com.watch?v=p7I3HJ0N9RI\n```";
	const r = repairPrewatchText(bad);
	assert.equal(r.repairs.length, 1, "the malformed link must be detected");
	assert.ok(!r.text.includes("youtube.com.watch"), "the malformed link must not survive");
	if (CANON) assert.ok(r.text.includes(CANON), `repaired to the ladder note's URL (${CANON})`);
	else assert.ok(!/youtu/i.test(r.text), "with no note, the bad link is deleted, never guessed");
});

test("a duplicated host never reaches the record", () => {
	const r = repairPrewatchText("see https://www.youtube.com.youtube.com/watch for the video");
	assert.equal(r.repairs.length, 1);
	assert.ok(!r.text.includes("youtube.com.youtube.com"));
});

test("the URL the ladder note itself names is left completely alone", (t) => {
	if (!CANON) return t.skip("no canonical URL in the ladder note");
	const r = repairPrewatchText(`Watch first:\n\`\`\`\n${CANON}\n\`\`\`\nThen tell me what covariance does.`);
	assert.equal(r.repairs.length, 0);
	assert.equal(r.text, `Watch first:\n\`\`\`\n${CANON}\n\`\`\`\nThen tell me what covariance does.`);
});

test("a well-formed link the note does not name is left alone — his history is not ours to rewrite", () => {
	const r = repairPrewatchText(`Yesterday you sent me ${FOREIGN}`);
	assert.equal(r.repairs.length, 0, "a clickable URL must survive, even from an older ladder rung");
	assert.ok(r.text.includes(FOREIGN), "byte-identical");
});

test("prose without a video link is untouched, identity included", () => {
	const text = "Covariance moves together; correlation is that same idea divided by scale.";
	const r = repairPrewatchText(text);
	assert.equal(r.repairs.length, 0);
	assert.equal(r.text, text);
});

test("the message path repairs the assistant tail and never a user line", () => {
	const bad = "https://www.youtube.com.watch?v=p7I3HJ0N9RI";
	const list = [msg("user", `here is my link ${bad}`), msg("assistant", `Watch first: ${bad}`)];
	const out = repairPrewatchMessages(list);
	assert.notEqual(out, list, "a dirty list returns a new array");
	assert.equal(out[0]!.content, list[0]!.content, "user text is his, never rewritten");
	assert.ok(!String(out[1]!.content).includes("youtube.com.watch"));
	assert.ok(String(out[0]!.content).includes("youtube.com.watch"), "his own pasted link is left as he typed it");
});

test("a clean conversation returns the SAME array instance (no churn, no rewrite)", () => {
	const list = [msg("assistant", "No links here, just the exercise table.")];
	assert.equal(repairPrewatchMessages(list), list);
});

test("content stored as text parts is repaired part by part", (t) => {
	if (!CANON) return t.skip("no canonical URL in the ladder note");
	const list = [msg("assistant", [{ type: "text", text: `Watch: https://www.youtube.com.watch?v=abcdefghijk` },
		{ type: "text", text: CANON }])];
	const out = repairPrewatchMessages(list);
	const parts = out[0]!.content as { text: string }[];
	assert.ok(parts[0]!.text.includes(CANON), "garbled part replaced by the note's URL");
	assert.ok(!parts[0]!.text.includes("youtube.com.watch"), "the garbled part cannot survive");
	assert.equal(parts[1]!.text, CANON, "the good part is byte-identical");
});
