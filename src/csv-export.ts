import { App, Notice, TFolder, normalizePath } from "obsidian";
import { ProjectNote } from "./types";
import { formatPropertyName, formatValue } from "./utils";

/** Quotes a CSV field and defuses spreadsheet formulas. */
export function csvField(value: string): string {
	let text = value;
	// A leading =, +, -, @, tab or carriage return makes spreadsheet apps run
	// the cell as a formula. Plain negative numbers are left alone.
	if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-\d+(\.\d+)?$/.test(text))) {
		text = `'${text}`;
	}
	if (/[",\r\n]/.test(text) || text !== value) {
		return `"${text.replace(/"/g, '""')}"`;
	}
	return text;
}

export function buildCsv(columns: string[], notes: ProjectNote[]): string {
	const lines: string[] = [];
	lines.push(columns.map((col) => csvField(formatPropertyName(col))).join(","));
	for (const note of notes) {
		const cells = columns.map((col) =>
			csvField(col === "title" ? note.title : formatValue(note.properties[col]))
		);
		lines.push(cells.join(","));
	}
	// CRLF line endings and a byte order mark so spreadsheet apps read UTF-8 correctly
	return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function timestamp(): string {
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/**
 * Writes the given rows and columns to a CSV file in the vault, so export
 * works the same on desktop and mobile.
 */
export async function exportTableToCsv(
	app: App,
	exportFolder: string,
	columns: string[],
	notes: ProjectNote[]
): Promise<void> {
	if (notes.length === 0) {
		new Notice("There are no rows to export. Clear the filter or add notes first.");
		return;
	}

	try {
		const folderPath = exportFolder.trim() ? normalizePath(exportFolder.trim()) : "";
		if (folderPath && folderPath !== "/") {
			const existing = app.vault.getAbstractFileByPath(folderPath);
			if (!existing) {
				await app.vault.createFolder(folderPath);
			} else if (!(existing instanceof TFolder)) {
				throw new Error(`"${folderPath}" is a file, not a folder. Change the export folder setting.`);
			}
		}
		const prefix = folderPath && folderPath !== "/" ? `${folderPath}/` : "";

		let path = normalizePath(`${prefix}Arcadia Projects export ${timestamp()}.csv`);
		let counter = 2;
		while (app.vault.getAbstractFileByPath(path)) {
			path = normalizePath(`${prefix}Arcadia Projects export ${timestamp()} (${counter}).csv`);
			counter++;
		}

		await app.vault.create(path, buildCsv(columns, notes));
		new Notice(`Exported ${notes.length} ${notes.length === 1 ? "row" : "rows"} and ${columns.length} columns to "${path}".`);
	} catch (err) {
		new Notice(`Could not export the CSV: ${err instanceof Error ? err.message : String(err)}`);
	}
}
