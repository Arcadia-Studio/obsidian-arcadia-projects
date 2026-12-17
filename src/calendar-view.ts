import { App, Menu, moment, setIcon } from "obsidian";
import { ProjectDataManager } from "./data";
import { ProjectNote, ProjectsHost, SharedViewState } from "./types";
import { addDays, dayKey, emptyMessage, formatPropertyName, openNote, parseNoteDate } from "./utils";

/** Note chips shown per day before collapsing the rest into "+N more". */
const MAX_CHIPS_PER_DAY = 3;

/** Premium month grid placing notes by a configurable date property. */
export class CalendarView {
	private app: App;
	private containerEl: HTMLElement;
	private dataManager: ProjectDataManager;
	private host: ProjectsHost;
	private state: SharedViewState;

	constructor(
		app: App,
		containerEl: HTMLElement,
		dataManager: ProjectDataManager,
		host: ProjectsHost,
		state: SharedViewState
	) {
		this.app = app;
		this.containerEl = containerEl;
		this.dataManager = dataManager;
		this.host = host;
		this.state = state;
	}

	private get dateProperty(): string {
		const settings = this.host.settings;
		return settings.calendarDateProperty.trim() || settings.dateProperty.trim();
	}

	render(): void {
		this.containerEl.empty();
		this.containerEl.addClass("arcadia-projects-calendar-container");

		const allNotes = this.dataManager.getNotes();
		if (allNotes.length === 0) {
			this.containerEl.createDiv({
				cls: "arcadia-projects-empty",
				text: emptyMessage(this.host.settings.projectFolder, 0, false),
			});
			return;
		}

		const month = this.state.calendarMonth;
		const property = this.dateProperty;

		// Group notes by day
		const byDay = new Map<string, ProjectNote[]>();
		let undated = 0;
		for (const note of allNotes) {
			const date = property ? parseNoteDate(note.properties[property]) : null;
			if (!date) {
				undated++;
				continue;
			}
			const key = dayKey(date);
			const list = byDay.get(key);
			if (list) list.push(note);
			else byDay.set(key, [note]);
		}
		for (const list of byDay.values()) {
			list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
		}

		this.renderHeader(month, property, undated);
		this.renderGrid(month, byDay);
	}

	private renderHeader(month: Date, property: string, undated: number): void {
		const header = this.containerEl.createDiv({ cls: "arcadia-projects-calendar-header" });

		const nav = header.createDiv({ cls: "arcadia-projects-calendar-nav" });
		const prev = nav.createEl("button", { cls: "arcadia-projects-bar-button", attr: { "aria-label": "Previous month" } });
		setIcon(prev, "chevron-left");
		prev.addEventListener("click", () => this.shiftMonth(-1));

		const today = nav.createEl("button", { cls: "arcadia-projects-bar-button", text: "Today" });
		today.addEventListener("click", () => {
			const now = new Date();
			this.state.calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
			this.render();
		});

		const next = nav.createEl("button", { cls: "arcadia-projects-bar-button", attr: { "aria-label": "Next month" } });
		setIcon(next, "chevron-right");
		next.addEventListener("click", () => this.shiftMonth(1));

		header.createDiv({
			cls: "arcadia-projects-calendar-title",
			text: moment(month).format("MMMM YYYY"),
		});

		const meta = header.createDiv({ cls: "arcadia-projects-calendar-meta" });
		const select = meta.createEl("select", {
			cls: "dropdown arcadia-projects-calendar-property",
			attr: { "aria-label": "Date property" },
		});
		const keys = new Set(this.dataManager.getAllPropertyKeys());
		if (property) keys.add(property);
		for (const key of Array.from(keys).sort()) {
			select.createEl("option", { value: key, text: formatPropertyName(key) });
		}
		select.value = property;
		select.addEventListener("change", () => {
			this.host.settings.calendarDateProperty = select.value;
			void this.host.persistSettings();
			this.render();
		});

		if (undated > 0) {
			meta.createSpan({
				cls: "arcadia-projects-calendar-undated",
				text: `${undated} without a date`,
			});
		}
	}

	private shiftMonth(delta: number): void {
		const current = this.state.calendarMonth;
		this.state.calendarMonth = new Date(current.getFullYear(), current.getMonth() + delta, 1);
		this.render();
	}

	private renderGrid(month: Date, byDay: Map<string, ProjectNote[]>): void {
		const grid = this.containerEl.createDiv({ cls: "arcadia-projects-calendar-grid" });

		const firstDayOfWeek = moment.localeData().firstDayOfWeek();
		const weekdays = moment.weekdaysShort();
		for (let i = 0; i < 7; i++) {
			grid.createDiv({
				cls: "arcadia-projects-calendar-weekday",
				text: weekdays[(firstDayOfWeek + i) % 7],
			});
		}

		const offset = (month.getDay() - firstDayOfWeek + 7) % 7;
		const start = addDays(month, -offset);
		const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
		const weeks = Math.ceil((offset + daysInMonth) / 7);
		const todayKey = dayKey(new Date());

		for (let i = 0; i < weeks * 7; i++) {
			const date = addDays(start, i);
			const key = dayKey(date);
			const cell = grid.createDiv({ cls: "arcadia-projects-calendar-day" });
			if (date.getMonth() !== month.getMonth()) cell.addClass("is-outside-month");
			if (key === todayKey) cell.addClass("is-today");

			cell.createDiv({ cls: "arcadia-projects-calendar-day-number", text: String(date.getDate()) });

			const notes = byDay.get(key) ?? [];
			const shown = notes.slice(0, MAX_CHIPS_PER_DAY);
			for (const note of shown) {
				const chip = cell.createEl("a", {
					cls: "arcadia-projects-calendar-chip arcadia-projects-note-link",
					text: note.title,
					attr: { "aria-label": note.title },
				});
				chip.addEventListener("click", (e) => {
					e.preventDefault();
					openNote(this.app, note.file, e);
				});
			}

			if (notes.length > shown.length) {
				const more = cell.createEl("a", {
					cls: "arcadia-projects-calendar-more",
					text: `+${notes.length - shown.length} more`,
				});
				more.addEventListener("click", (e) => {
					e.preventDefault();
					const menu = new Menu();
					for (const note of notes) {
						menu.addItem((item) => item
							.setTitle(note.title)
							.setIcon("file-text")
							.onClick((evt) => openNote(this.app, note.file, evt instanceof MouseEvent ? evt : undefined)));
					}
					menu.showAtMouseEvent(e);
				});
			}
		}
	}

	destroy(): void {
		this.containerEl.empty();
		this.containerEl.removeClass("arcadia-projects-calendar-container");
	}
}
