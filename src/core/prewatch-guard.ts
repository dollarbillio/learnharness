/**
 * PRE-WATCH LINK GUARD (defect D1, found by the independent acceptance verifier
 * 2026-11-18, card t_c1e8ab24): the FIRST link in a tutor reply came out malformed
 * ("https://www.youtube.com.watch?v=…", "youtube.com.youtube.com.watch") in 3 of 3
 * probes, corrected only later in the same message. Derek clicks the first one.
 *
 * WHY A GUARD AND NOT MORE PROSE: the fragment already says "copy the URL
 * character-for-character, one bare URL in the fence" (rewritten 23:09 the same night)
 * and megatron's own re-measurement after that fix still produced 1 malformed link in 6
 * fresh journeys (proof_first_link.py). A language model re-typing an 11-character id is
 * a coin that sometimes lands on its edge; a string compare is not. So the emitted text
 * is repaired at persist time against the ONE source of truth — the URL written into the
 * live ladder note by tutor_watch — and a video id that source does not name never ships.
 *
 * Scope: assistant text only, and ONLY a link that cannot possibly open (a garbled host or a
 * truncated id). A well-formed URL is never rewritten, even when tonight's note does not name it,
 * because this same path re-saves older chats when he resumes them — his history stays his.
 * It never invents a link: if the ladder note carries no canonical URL, the broken one is
 * DELETED, not guessed.
 */
import * as fs from "node:fs";
import * as path from "node:path";

import type { LhMessage } from "./native-messages.ts";

/** A real, clickable YouTube watch link: long form or youtu.be short form. */
const CANONICAL = /^https:\/\/(?:www\.youtube\.com\/watch\?v=[\w-]{11}|youtu\.be\/[\w-]{11})(?:\?[\w=&%#.-]*)?$/;
/** Everything that looks like a URL, fence or no fence. */
const URLISH = /https?:\/\/[^\s)`\]"'<]+/g;
/** A URL the model was clearly reaching for a video with, however mangled. */
const VIDEOISH = /youtu\.?be|watch\?v=|\/shorts\//i;

const LADDER_NOTE = "src/agent/prompts/shared/62-ladder.md";

let cache: { file: string; mtimeMs: number; expected: string | null; allowed: Set<string> } | null = null;

function videoId(url: string): string | null {
	const long = url.match(/[?&]v=([\w-]{11})/);
	if (long) return long[1]!;
	const short = url.match(/youtu\.be\/([\w-]{11})/);
	return short ? short[1]! : null;
}

/**
 * The ladder note is the machine's own output (tutor_watch writes it every night), so the
 * URL it fences is by construction the one Derek should be sent. Re-read only when the file
 * changes; a missing or malformed note yields null and the guard degrades to deletion.
 */
function ladderNote(): { expected: string | null; allowed: Set<string> } {
	const file = path.resolve(process.cwd(), LADDER_NOTE);
	let mtimeMs = 0;
	let text = "";
	try {
		mtimeMs = fs.statSync(file).mtimeMs;
		text = fs.readFileSync(file, "utf8");
	} catch {
		cache = null;
		return { expected: null, allowed: new Set() };
	}
	if (cache && cache.file === file && cache.mtimeMs === mtimeMs) {
		return { expected: cache.expected, allowed: cache.allowed };
	}
	const fenced = text.match(/```[a-zA-Z]*\s*\n?\s*(https?:\/\/\S+)\s*\n?\s*```/);
	const candidates = [...text.matchAll(URLISH)].map((m) => m[0]).filter((u) => CANONICAL.test(u));
	const expected = fenced && CANONICAL.test(fenced[1]!.trim()) ? fenced[1]!.trim() : (candidates[0] ?? null);
	const allowed = new Set(candidates.map((u) => videoId(u)).filter((v): v is string => !!v));
	if (expected) allowed.add(videoId(expected) ?? "");
	cache = { file, mtimeMs, expected, allowed };
	return { expected, allowed };
}

export type PrewatchRepair = { text: string; repairs: string[] };

/** Repair one block of assistant text. Returns the same string when nothing was wrong. */
export function repairPrewatchText(text: string): PrewatchRepair {
	if (!text || !/youtu/i.test(text)) return { text, repairs: [] };
	const { expected, allowed } = ladderNote();
	const repairs: string[] = [];
	const suspicious: string[] = [];
	const out = text.replace(URLISH, (url) => {
		if (!VIDEOISH.test(url)) return url;
		if (CANONICAL.test(url)) {
			// A well-formed link is left ALONE even when tonight's ladder note does not name it:
			// this path also re-saves yesterday's chat when he resumes it, and rewriting a link he
			// was legitimately sent would corrupt his history. Unknown-but-valid ids are logged.
			const id = videoId(url);
			if (id && !allowed.has(id)) suspicious.push(url);
			return url;
		}
		repairs.push(url);
		return expected ?? "";
	});
	if (suspicious.length) {
		console.warn(`prewatch-guard: left ${suspicious.length} well-formed link(s) untouched, not named by the ladder note [${suspicious.join(" ")}]`);
	}
	// A deleted link can leave a fence that is empty or holds only prose; strip the debris so
	// the message reads as "no pre-watch this round" instead of showing a broken artifact.
	const cleaned = repairs.length && expected === null
		? out.replace(/```[a-zA-Z]*\s*\n?\s*```/g, "").replace(/[ \t]+$/gm, "")
		: out;
	return { text: cleaned, repairs };
}

/**
 * Message-level entry point, called from the store's single persist path so every surface
 * that reads the record back (the chat UI, /api/chats, side chat, my probes) sees the same
 * repaired text. Idempotent: a clean list comes back as the SAME array instance.
 */
export function repairPrewatchMessages(messages: LhMessage[]): LhMessage[] {
	let touched = -1;
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i]!.role === "assistant") { touched = i; break; }
	}
	if (touched < 0) return messages;
	const message = messages[touched]!;
	const content = (message as { content?: unknown }).content;
	const fix = (s: string): string => {
		const r = repairPrewatchText(s);
		if (r.repairs.length) {
			console.warn(`prewatch-guard: replaced ${r.repairs.length} malformed link(s) [${r.repairs.join(" ")}] at persist time`);
		}
		return r.text;
	};
	let nextContent: unknown = content;
	let changed = false;
	if (typeof content === "string") {
		nextContent = fix(content);
		changed = nextContent !== content;
	} else if (Array.isArray(content)) {
		nextContent = content.map((part) => {
			if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
				const before = (part as { text: string }).text;
				const after = fix(before);
				if (after !== before) { changed = true; return { ...(part as object), text: after }; }
			}
			return part;
		});
	}
	if (!changed) return messages;
	const out = messages.slice();
	out[touched] = { ...message, content: nextContent } as LhMessage;
	return out;
}
