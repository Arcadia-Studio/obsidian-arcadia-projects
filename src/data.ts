import { App, TFile, TFolder, Events, EventRef, debounce, normalizePath } from "obsidian";
import { ArcadiaProjectsSettings, ProjectNote, SortState } from "./types";

export class ProjectDataManager extends Events {
	private app: App;
	private settings: ArcadiaProjectsSettings;
	private notes: ProjectNote[] = [];
	private eventRefs: { emitter: Events; ref: EventRef }[] = [];

	/** Debounced so bursts of vault events trigger a single rebuild */
	private scheduleRefresh = debounce(() => this.refresh(), 150, true);

	constructor(app: App, settings: ArcadiaProjectsSettings) {
		super();
		this.app = app;
		this.settings = settings;
	}

	/** Start listening for vault changes */
	startListening(): void {
		const cache = this.app.metadataCache;
		const vault = this.app.vault;

		this.eventRefs.push({
			emitter: cache,
			ref: cache.on("changed", (file) => {
				if (this.isProjectFile(file)) {
					this.scheduleRefresh();
				}
			}),
		});

		this.eventRefs.push({
			emitter: vault,
			ref: vault.on("create", (file) => {
				if (file instanceof TFile && this.isProjectFile(file)) {
					this.scheduleRefresh();
				}
			}),
		});

		this.eventRefs.push({
			emitter: vault,
			ref: vault.on("delete", (file) => {
				if (file instanceof TFile && this.isProjectFile(file)) {
					this.scheduleRefresh();
				}
			}),
		});

		this.eventRefs.push({
			emitter: vault,
			ref: vault.on("rename", (file, oldPath) => {
				if (file instanceof TFile && (this.isProjectFile(file) || this.isProjectPath(oldPath))) {
					this.scheduleRefresh();
				}
			}),
		});
	}

	/** Stop listening for vault changes */
	stopListening(): void {
		this.scheduleRefresh.cancel();
		for (const { emitter, ref } of this.eventRefs) {
			emitter.offref(ref);
		}
		this.eventRefs = [];
	}

	updateSettings(settings: ArcadiaProjectsSettings): void {
		this.settings = settings;
	}

	/** Check if a file belongs to the configured project folder */
	private isProjectFile(file: TFile): boolean {
		return file.extension === "md" && this.isProjectPath(file.path);
	}

	/** Check if a vault path lies inside the configured project folder */
	private isProjectPath(path: string): boolean {
		const prefix = this.getFolderPrefix();
		if (!prefix) return false;
		return path.startsWith(prefix) && path.endsWith(".md");
	}

	/** Cleaned project folder path with a trailing slash, or "" when unset */
	private getFolderPrefix(): string {
		const folder = this.getFolderPath();
		return folder ? folder + "/" : "";
	}

	/** Cleaned project folder path without a trailing slash, or "" when unset */
	private getFolderPath(): string {
		const raw = this.settings.projectFolder.trim();
		if (!raw) return "";
		const cleaned = normalizePath(raw);
		return cleaned === "/" ? "" : cleaned;
	}

	/** Refresh the notes array from vault */
	refresh(): void {
		this.notes = this.loadNotes();
		this.trigger("data-changed");
	}

	/** Load all project notes from the configured folder */
	private loadNotes(): ProjectNote[] {
		const folderPath = this.getFolderPath();
		if (!folderPath) return [];

		const folder = this.app.vault.getAbstractFileByPath(folderPath);
		if (!folder || !(folder instanceof TFolder)) return [];

		const notes: ProjectNote[] = [];
		this.collectMarkdownFiles(folder, notes);
		return notes;
	}

	/** Recursively collect .md files from a folder */
	private collectMarkdownFiles(folder: TFolder, notes: ProjectNote[]): void {
		for (const child of folder.children) {
			if (child instanceof TFile && child.extension === "md") {
				const note = this.buildProjectNote(child);
				notes.push(note);
			} else if (child instanceof TFolder) {
				this.collectMarkdownFiles(child, notes);
			}
		}
	}

	/** Build a ProjectNote from a TFile using MetadataCache */
	private buildProjectNote(file: TFile): ProjectNote {
		const cache = this.app.metadataCache.getFileCache(file);
		const frontmatter = cache?.frontmatter ?? {};

		// Build a clean properties object (exclude position metadata)
		const properties: Record<string, unknown> = {};
		for (const key of Object.keys(frontmatter)) {
			if (key === "position") continue;
			properties[key] = frontmatter[key];
		}

		return {
			file,
			title: file.basename,
			properties,
		};
	}

	/** Get all notes */
	getNotes(): ProjectNote[] {
		return this.notes;
	}

	/** Get notes filtered by a text query across all property values */
	getFilteredNotes(query: string): ProjectNote[] {
		if (!query.trim()) return this.notes;
		const lower = query.toLowerCase();
		return this.notes.filter((note) => {
			if (note.title.toLowerCase().includes(lower)) return true;
			for (const val of Object.values(note.properties)) {
				if (String(val).toLowerCase().includes(lower)) return true;
			}
			return false;
		});
	}

	/** Get notes sorted by a column */
	getSortedNotes(notes: ProjectNote[], sort: SortState | null): ProjectNote[] {
		if (!sort) return notes;
		const sorted = [...notes];
		sorted.sort((a, b) => {
			let aVal = sort.column === "title" ? a.title : a.properties[sort.column];
			let bVal = sort.column === "title" ? b.title : b.properties[sort.column];

			// Handle undefined
			if (aVal == null) aVal = "";
			if (bVal == null) bVal = "";

			const aStr = String(aVal).toLowerCase();
			const bStr = String(bVal).toLowerCase();

			// numeric: true sorts "2" before "10" instead of lexicographically
			const cmp = aStr.localeCompare(bStr, undefined, { numeric: true });
			return sort.direction === "asc" ? cmp : -cmp;
		});
		return sorted;
	}

	/** Get notes grouped by a property value (for Kanban) */
	getGroupedNotes(property: string, orderedValues: string[]): Map<string, ProjectNote[]> {
		const groups = new Map<string, ProjectNote[]>();

		// Initialize all configured columns
		for (const val of orderedValues) {
			groups.set(val, []);
		}
		// Add an "Uncategorized" group for notes without the property
		groups.set("__uncategorized__", []);

		for (const note of this.notes) {
			const rawVal = note.properties[property];
			let val = "";
			if (rawVal != null) {
				if (typeof rawVal === "object") {
					val = JSON.stringify(rawVal).trim();
				} else {
					val = `${rawVal as string | number | boolean}`.trim();
				}
			}

			if (val && groups.has(val)) {
				groups.get(val)!.push(note);
			} else if (val) {
				// Value exists but isn't in the configured list
				if (!groups.has(val)) {
					groups.set(val, []);
				}
				groups.get(val)!.push(note);
			} else {
				groups.get("__uncategorized__")!.push(note);
			}
		}

		return groups;
	}

	/** Collect all unique frontmatter property keys across all notes */
	getAllPropertyKeys(): string[] {
		const keys = new Set<string>();
		for (const note of this.notes) {
			for (const key of Object.keys(note.properties)) {
				keys.add(key);
			}
		}
		return Array.from(keys).sort();
	}

	/** Update a note's frontmatter property */
	async updateNoteProperty(file: TFile, property: string, value: string): Promise<void> {
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm[property] = value;
		});
	}

	/** Create a new note in the project folder with given properties */
	async createNote(title: string, properties: Record<string, string>): Promise<TFile> {
		// Strip characters that are invalid in file names or break links
		const safeTitle = title.replace(/[\\/:*?"<>|#^[\]]/g, "").trim();
		if (!safeTitle) {
			throw new Error("The note title contains no usable characters.");
		}

		const folderPath = this.getFolderPath();
		if (!folderPath) {
			throw new Error("Set a project folder in the plugin settings first.");
		}

		const folder = this.app.vault.getAbstractFileByPath(folderPath);
		if (!(folder instanceof TFolder)) {
			throw new Error(`The folder "${folderPath}" does not exist. Create it or update the project folder setting.`);
		}

		const filePath = normalizePath(`${folderPath}/${safeTitle}.md`);
		if (this.app.vault.getAbstractFileByPath(filePath)) {
			throw new Error(`A note named "${safeTitle}" already exists in "${folderPath}".`);
		}

		// Create the note empty, then let Obsidian write the frontmatter so the
		// YAML is always valid regardless of the property values.
		const file = await this.app.vault.create(filePath, "");
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			for (const [key, val] of Object.entries(properties)) {
				fm[key] = val;
			}
		});
		return file;
	}
}
