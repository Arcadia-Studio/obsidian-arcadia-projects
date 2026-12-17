import { App, Keymap, TFile } from "obsidian";
import { ProjectNote } from "./types";

/** Display string for a frontmatter value. */
export function formatValue(val: unknown): string {
	if (val == null) return "";
	if (Array.isArray(val)) return val.map((v) => formatValue(v)).join(", ");
	if (typeof val === "object") return JSON.stringify(val);
	return String(val as string | number | boolean);
}

/** "in-progress" -> "In Progress" */
export function formatPropertyName(key: string): string {
	if (key === "title") return "Title";
	return key
		.replace(/[-_]/g, " ")
		.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Reads a calendar date (no time zone shift) from a frontmatter value such as
 * 2026-07-01, 2026-07-01T09:30, "[[2026-07-01]]" or a list whose first entry
 * is a date. Returns a local Date at midnight, or null.
 */
export function parseNoteDate(val: unknown): Date | null {
	if (val == null) return null;
	if (Array.isArray(val)) return val.length > 0 ? parseNoteDate(val[0]) : null;
	if (val instanceof Date) {
		return Number.isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
	}
	if (typeof val !== "string" && typeof val !== "number") return null;
	const match = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(val));
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]) - 1;
	const day = Number(match[3]);
	const date = new Date(year, month, day);
	// Reject impossible dates such as 2026-02-31
	if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
	return date;
}

/** Local yyyy-mm-dd key for a date. */
export function dayKey(date: Date): string {
	const m = String(date.getMonth() + 1).padStart(2, "0");
	const d = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${m}-${d}`;
}

/** Whole days from a to b (both local midnights), safe across DST changes. */
export function daysBetween(a: Date, b: Date): number {
	const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
	const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
	return Math.round((utcB - utcA) / 86400000);
}

export function addDays(date: Date, days: number): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Opens a note; Ctrl/Cmd-click opens it in a new tab. */
export function openNote(app: App, file: TFile, evt?: MouseEvent): void {
	void app.workspace.openLinkText(file.path, "", evt ? Keymap.isModEvent(evt) : false);
}

/** Message for an empty view: no folder set, no notes, or nothing matches. */
export function emptyMessage(projectFolder: string, totalNotes: number, filtered: boolean): string {
	if (totalNotes === 0) {
		return projectFolder.trim()
			? `No notes found in "${projectFolder}". Add notes to that folder or update the project folder setting.`
			: "Set a project folder in the Arcadia Projects settings to get started.";
	}
	return filtered ? "No notes match the current filter." : "No notes to show.";
}

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

/**
 * Resolves an image reference from a frontmatter value or embed link:
 * http(s) URLs, ![[embed]], [[link]], ![alt](path) and plain vault paths.
 */
export function resolveImageSource(app: App, raw: unknown, note: ProjectNote): string | null {
	const value = Array.isArray(raw) ? raw[0] : raw;
	if (typeof value !== "string") return null;
	let ref = value.trim();
	if (!ref) return null;

	const mdImage = /^!?\[[^\]]*\]\(([^)]+)\)$/.exec(ref);
	if (mdImage) ref = mdImage[1].trim();
	const wiki = /^!?\[\[([^\]]+)\]\]$/.exec(ref);
	if (wiki) ref = wiki[1];
	// Drop a display alias or size ("img.png|300") and a heading or block reference
	ref = ref.split("|")[0].split("#")[0].trim();
	if (!ref) return null;

	if (/^https?:\/\//i.test(ref)) return ref;

	let linkpath = ref;
	try {
		linkpath = decodeURI(ref);
	} catch {
		// Malformed percent-encoding: use the reference as written
	}
	const file = app.metadataCache.getFirstLinkpathDest(linkpath, note.file.path);
	if (file && IMAGE_EXTENSIONS.includes(file.extension.toLowerCase())) {
		return app.vault.getResourcePath(file);
	}
	return null;
}

/** Cover property first, then the first internal image embed in the note. */
export function findCoverImage(app: App, note: ProjectNote, coverProperty: string): string | null {
	if (coverProperty) {
		const fromProperty = resolveImageSource(app, note.properties[coverProperty], note);
		if (fromProperty) return fromProperty;
	}
	const embeds = app.metadataCache.getFileCache(note.file)?.embeds ?? [];
	for (const embed of embeds) {
		const target = app.metadataCache.getFirstLinkpathDest(embed.link.split("#")[0], note.file.path);
		if (target && IMAGE_EXTENSIONS.includes(target.extension.toLowerCase())) {
			return app.vault.getResourcePath(target);
		}
	}
	return null;
}
