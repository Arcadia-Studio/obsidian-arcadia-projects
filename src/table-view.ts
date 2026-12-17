import { App, debounce } from "obsidian";
import { ProjectDataManager } from "./data";
import { ProjectNote, ProjectsHost, SharedViewState } from "./types";
import { emptyMessage, formatPropertyName, formatValue, openNote } from "./utils";
import { FilterBar } from "./filter-bar";
import { exportTableToCsv } from "./csv-export";

export class TableView {
	private app: App;
	private containerEl: HTMLElement;
	private dataManager: ProjectDataManager;
	private host: ProjectsHost;
	private state: SharedViewState;
	private filterBar: FilterBar | null = null;

	/** Debounced so the table is not rebuilt on every keystroke */
	private scheduleRenderTable = debounce(() => this.renderTable(), 150, true);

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

	render(): void {
		// Keep the filter bar across data refreshes so typing is not
		// interrupted (focus and caret are lost if the input is rebuilt).
		if (this.filterBar?.isAttached(this.containerEl)) {
			this.renderTable();
			return;
		}

		this.containerEl.empty();
		this.containerEl.addClass("arcadia-projects-table-container");

		this.filterBar = new FilterBar(this.app, this.containerEl, this.host, this.state, {
			onChange: () => this.scheduleRenderTable(),
			onPresetApplied: () => this.renderTable(),
			onExport: () => { void this.exportCsv(); },
		});

		// Table wrapper (for horizontal scroll)
		this.containerEl.createDiv({ cls: "arcadia-projects-table-wrapper" });

		this.renderTable();
	}

	/** Rows and columns exactly as the table shows them right now. */
	getVisibleData(): { columns: string[]; notes: ProjectNote[] } {
		let notes = this.dataManager.getFilteredNotes(this.state.filterQuery);
		notes = this.dataManager.getSortedNotes(notes, this.state.sort);
		const columns = ["title", ...this.dataManager.getAllPropertyKeys()];
		return { columns, notes };
	}

	private async exportCsv(): Promise<void> {
		if (!this.host.requirePremium("CSV export")) return;
		const { columns, notes } = this.getVisibleData();
		await exportTableToCsv(this.app, this.host.settings.exportFolder, columns, notes);
	}

	private renderTable(): void {
		const wrapper = this.containerEl.querySelector(".arcadia-projects-table-wrapper");
		if (!(wrapper instanceof HTMLElement)) return;
		wrapper.empty();

		const { columns, notes } = this.getVisibleData();

		if (notes.length === 0) {
			const empty = wrapper.createDiv({ cls: "arcadia-projects-empty" });
			empty.setText(emptyMessage(
				this.host.settings.projectFolder,
				this.dataManager.getNotes().length,
				true
			));
			return;
		}

		const table = wrapper.createEl("table", { cls: "arcadia-projects-table" });

		// Header
		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		for (const col of columns) {
			const th = headerRow.createEl("th", { cls: "arcadia-projects-th" });
			const headerContent = th.createDiv({ cls: "arcadia-projects-th-content" });
			headerContent.createSpan({ text: formatPropertyName(col) });

			const sort = this.state.sort;
			if (sort && sort.column === col) {
				const sortIcon = headerContent.createSpan({ cls: "arcadia-projects-sort-icon" });
				sortIcon.setText(sort.direction === "asc" ? " \u25B2" : " \u25BC");
			}

			th.addEventListener("click", () => {
				this.toggleSort(col);
			});
		}

		// Body
		const statusProperty = this.host.settings.statusProperty;
		const tbody = table.createEl("tbody");
		for (const note of notes) {
			const row = tbody.createEl("tr", { cls: "arcadia-projects-row" });

			for (const col of columns) {
				const td = row.createEl("td", { cls: "arcadia-projects-td" });

				if (col === "title") {
					const link = td.createEl("a", {
						cls: "arcadia-projects-note-link",
						text: note.title,
					});
					link.addEventListener("click", (e) => {
						e.preventDefault();
						openNote(this.app, note.file, e);
					});
				} else {
					const val = note.properties[col];
					td.setText(formatValue(val));

					// Add status class for styling
					if (col === statusProperty && val != null) {
						const statusStr = formatValue(val);
						td.addClass(`arcadia-projects-status-${statusStr.toLowerCase().replace(/\s+/g, "-")}`);
					}
				}
			}
		}
	}

	private toggleSort(column: string): void {
		const sort = this.state.sort;
		if (sort && sort.column === column) {
			if (sort.direction === "asc") {
				this.state.sort = { column, direction: "desc" };
			} else {
				this.state.sort = null; // Third click clears sort
			}
		} else {
			this.state.sort = { column, direction: "asc" };
		}
		this.renderTable();
	}

	destroy(): void {
		this.scheduleRenderTable.cancel();
		this.filterBar = null;
		this.containerEl.empty();
		this.containerEl.removeClass("arcadia-projects-table-container");
	}
}
