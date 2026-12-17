import { App, moment, setIcon } from "obsidian";
import { ProjectDataManager } from "./data";
import { ProjectNote, ProjectsHost, SharedViewState } from "./types";
import { daysBetween, emptyMessage, formatPropertyName, openNote, parseNoteDate } from "./utils";

const PX_PER_DAY: Record<SharedViewState["timelineScale"], number> = {
	day: 32,
	week: 10,
	month: 3,
};

interface TimelineItem {
	note: ProjectNote;
	start: Date;
	end: Date;
}

/** Dates outside this range are treated as typos and left off the timeline. */
function isPlausible(date: Date | null): date is Date {
	return date !== null && date.getFullYear() >= 1900 && date.getFullYear() < 2200;
}

/** Premium timeline: one bar per note from a start property to an end property. */
export class TimelineView {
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

	private get startProperty(): string {
		return this.host.settings.timelineStartProperty.trim();
	}

	private get endProperty(): string {
		const settings = this.host.settings;
		return settings.timelineEndProperty.trim() || settings.dateProperty.trim();
	}

	/** Scale the last chart was drawn at, to keep the scroll position on data refreshes. */
	private renderedScale: SharedViewState["timelineScale"] | null = null;

	render(): void {
		const oldScroller = this.containerEl.querySelector(".arcadia-projects-timeline-scroller");
		const previousScroll = oldScroller instanceof HTMLElement && this.renderedScale === this.state.timelineScale
			? { left: oldScroller.scrollLeft, top: oldScroller.scrollTop }
			: null;

		this.containerEl.empty();
		this.containerEl.addClass("arcadia-projects-timeline-container");

		const allNotes = this.dataManager.getNotes();
		if (allNotes.length === 0) {
			this.containerEl.createDiv({
				cls: "arcadia-projects-empty",
				text: emptyMessage(this.host.settings.projectFolder, 0, false),
			});
			return;
		}

		const items: TimelineItem[] = [];
		let undated = 0;
		for (const note of allNotes) {
			const rawStart = this.startProperty ? parseNoteDate(note.properties[this.startProperty]) : null;
			const rawEnd = this.endProperty ? parseNoteDate(note.properties[this.endProperty]) : null;
			const start = isPlausible(rawStart) ? rawStart : null;
			const end = isPlausible(rawEnd) ? rawEnd : null;
			if (!start && !end) {
				undated++;
				continue;
			}
			let s = start ?? end!;
			let e = end ?? start!;
			if (e < s) [s, e] = [e, s];
			items.push({ note, start: s, end: e });
		}
		items.sort((a, b) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime());

		this.renderHeader(undated);

		if (items.length === 0) {
			this.containerEl.createDiv({
				cls: "arcadia-projects-empty",
				text: `No notes have a "${this.startProperty || this.endProperty}" or "${this.endProperty}" date. Set the timeline properties in the plugin settings.`,
			});
			return;
		}

		this.renderChart(items, previousScroll);
		this.renderedScale = this.state.timelineScale;
	}

	private renderHeader(undated: number): void {
		const header = this.containerEl.createDiv({ cls: "arcadia-projects-timeline-header" });

		const scales = header.createDiv({ cls: "arcadia-projects-timeline-scales" });
		for (const scale of ["day", "week", "month"] as const) {
			const btn = scales.createEl("button", {
				cls: "arcadia-projects-bar-button",
				text: scale.charAt(0).toUpperCase() + scale.slice(1),
			});
			if (scale === this.state.timelineScale) btn.addClass("is-active");
			btn.addEventListener("click", () => {
				this.state.timelineScale = scale;
				this.render();
			});
		}

		const todayBtn = header.createEl("button", { cls: "arcadia-projects-bar-button", attr: { "aria-label": "Scroll to today" } });
		setIcon(todayBtn, "locate");
		todayBtn.addEventListener("click", () => this.scrollToToday());

		const meta = header.createDiv({ cls: "arcadia-projects-calendar-meta" });
		meta.createSpan({
			text: `${formatPropertyName(this.startProperty || "start")} to ${formatPropertyName(this.endProperty || "end")}`,
		});
		if (undated > 0) {
			meta.createSpan({ cls: "arcadia-projects-calendar-undated", text: `${undated} without dates` });
		}
	}

	private renderChart(items: TimelineItem[], previousScroll: { left: number; top: number } | null): void {
		const px = PX_PER_DAY[this.state.timelineScale];
		let min = items[0].start;
		let max = items[0].end;
		for (const item of items) {
			if (item.start < min) min = item.start;
			if (item.end > max) max = item.end;
		}
		// Whole months either side keep the month labels aligned
		const rangeStart = new Date(min.getFullYear(), min.getMonth(), 1);
		const rangeEnd = new Date(max.getFullYear(), max.getMonth() + 1, 0);
		const totalDays = daysBetween(rangeStart, rangeEnd) + 1;
		const trackWidth = totalDays * px;

		const scroller = this.containerEl.createDiv({ cls: "arcadia-projects-timeline-scroller" });
		const inner = scroller.createDiv({ cls: "arcadia-projects-timeline-inner" });

		// Month header row
		const headRow = inner.createDiv({ cls: "arcadia-projects-timeline-row arcadia-projects-timeline-head" });
		headRow.createDiv({ cls: "arcadia-projects-timeline-label", text: "Note" });
		const headTrack = headRow.createDiv({ cls: "arcadia-projects-timeline-track" });
		headTrack.setCssStyles({ width: `${trackWidth}px` });

		let cursor = new Date(rangeStart);
		while (cursor <= rangeEnd) {
			const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
			const left = daysBetween(rangeStart, cursor) * px;
			const width = (daysBetween(cursor, monthEnd) + 1) * px;
			const label = headTrack.createDiv({ cls: "arcadia-projects-timeline-month" });
			label.setCssStyles({ left: `${left}px`, width: `${width}px` });
			label.setText(moment(cursor).format(width < 60 ? "MMM" : "MMM YYYY"));
			cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
		}

		const today = new Date();
		const todayOffset = daysBetween(rangeStart, new Date(today.getFullYear(), today.getMonth(), today.getDate()));
		const showToday = todayOffset >= 0 && todayOffset < totalDays;

		for (const item of items) {
			const row = inner.createDiv({ cls: "arcadia-projects-timeline-row" });
			const label = row.createEl("a", {
				cls: "arcadia-projects-timeline-label arcadia-projects-note-link",
				text: item.note.title,
				attr: { "aria-label": item.note.title },
			});
			label.addEventListener("click", (e) => {
				e.preventDefault();
				openNote(this.app, item.note.file, e);
			});

			const track = row.createDiv({ cls: "arcadia-projects-timeline-track" });
			track.setCssStyles({ width: `${trackWidth}px` });
			if (showToday) {
				const line = track.createDiv({ cls: "arcadia-projects-timeline-today" });
				line.setCssStyles({ left: `${todayOffset * px + px / 2}px` });
			}

			const days = daysBetween(item.start, item.end) + 1;
			const bar = track.createDiv({ cls: "arcadia-projects-timeline-bar" });
			bar.setCssStyles({
				left: `${daysBetween(rangeStart, item.start) * px}px`,
				width: `${Math.max(days * px, 6)}px`,
			});
			const range = days === 1
				? moment(item.start).format("ll")
				: `${moment(item.start).format("ll")} to ${moment(item.end).format("ll")}`;
			bar.setAttribute("aria-label", `${item.note.title}: ${range}`);
			if (days * px >= 40) bar.setText(item.note.title);
			bar.addEventListener("click", (e) => openNote(this.app, item.note.file, e));
		}

		// Remember the geometry for "scroll to today"
		scroller.dataset.todayLeft = showToday ? String(todayOffset * px) : "";
		if (previousScroll) {
			scroller.scrollLeft = previousScroll.left;
			scroller.scrollTop = previousScroll.top;
		} else if (showToday) {
			window.requestAnimationFrame(() => this.scrollToToday());
		}
	}

	private scrollToToday(): void {
		const scroller = this.containerEl.querySelector(".arcadia-projects-timeline-scroller");
		if (!(scroller instanceof HTMLElement)) return;
		const left = scroller.dataset.todayLeft;
		if (!left) return;
		scroller.scrollLeft = Math.max(0, Number(left) - scroller.clientWidth / 3);
	}

	destroy(): void {
		this.renderedScale = null;
		this.containerEl.empty();
		this.containerEl.removeClass("arcadia-projects-timeline-container");
	}
}

