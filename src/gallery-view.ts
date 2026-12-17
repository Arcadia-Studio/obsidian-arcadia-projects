import { App, debounce, setIcon } from "obsidian";
import { ProjectDataManager } from "./data";
import { ProjectNote, ProjectsHost, SharedViewState } from "./types";
import { emptyMessage, findCoverImage, formatPropertyName, formatValue, openNote } from "./utils";
import { FilterBar } from "./filter-bar";

/** Premium card grid showing a cover image per note. */
export class GalleryView {
	private app: App;
	private containerEl: HTMLElement;
	private dataManager: ProjectDataManager;
	private host: ProjectsHost;
	private state: SharedViewState;
	private filterBar: FilterBar | null = null;

	private scheduleRenderCards = debounce(() => this.renderCards(), 150, true);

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
		if (this.filterBar?.isAttached(this.containerEl)) {
			this.renderCards();
			return;
		}

		this.containerEl.empty();
		this.containerEl.addClass("arcadia-projects-gallery-container");

		this.filterBar = new FilterBar(this.app, this.containerEl, this.host, this.state, {
			onChange: () => this.scheduleRenderCards(),
			onPresetApplied: () => this.renderCards(),
		});
		this.containerEl.createDiv({ cls: "arcadia-projects-gallery-wrapper" });
		this.renderCards();
	}

	private renderCards(): void {
		const wrapper = this.containerEl.querySelector(".arcadia-projects-gallery-wrapper");
		if (!(wrapper instanceof HTMLElement)) return;
		wrapper.empty();

		let notes = this.dataManager.getFilteredNotes(this.state.filterQuery);
		notes = this.dataManager.getSortedNotes(notes, this.state.sort);

		if (notes.length === 0) {
			wrapper.createDiv({
				cls: "arcadia-projects-empty",
				text: emptyMessage(this.host.settings.projectFolder, this.dataManager.getNotes().length, true),
			});
			return;
		}

		const grid = wrapper.createDiv({ cls: "arcadia-projects-gallery-grid" });
		for (const note of notes) {
			this.renderCard(grid, note);
		}
	}

	private renderCard(grid: HTMLElement, note: ProjectNote): void {
		const settings = this.host.settings;
		const card = grid.createDiv({ cls: "arcadia-projects-gallery-card" });
		card.setAttribute("role", "link");
		card.setAttribute("tabindex", "0");
		card.setAttribute("aria-label", note.title);
		card.addEventListener("click", (e) => openNote(this.app, note.file, e));
		card.addEventListener("keydown", (e) => {
			if (e.key === "Enter") openNote(this.app, note.file);
		});

		const cover = card.createDiv({ cls: "arcadia-projects-gallery-cover" });
		const src = findCoverImage(this.app, note, settings.galleryCoverProperty.trim());
		if (src) {
			const img = cover.createEl("img", { attr: { src, alt: "", loading: "lazy" } });
			img.addEventListener("error", () => {
				img.remove();
				cover.addClass("is-placeholder");
				setIcon(cover, "image-off");
			});
		} else {
			cover.addClass("is-placeholder");
			setIcon(cover, "file-text");
		}

		const body = card.createDiv({ cls: "arcadia-projects-gallery-body" });
		body.createDiv({ cls: "arcadia-projects-gallery-title", text: note.title });

		const fields = body.createDiv({ cls: "arcadia-projects-gallery-fields" });
		for (const field of settings.cardFields) {
			if (field === settings.galleryCoverProperty) continue;
			const raw = note.properties[field];
			if (raw == null || raw === "") continue;
			const row = fields.createDiv({ cls: "arcadia-projects-gallery-field" });
			row.createSpan({ cls: "arcadia-projects-gallery-field-label", text: `${formatPropertyName(field)}: ` });
			row.createSpan({ cls: "arcadia-projects-gallery-field-value", text: formatValue(raw) });
		}
	}

	destroy(): void {
		this.scheduleRenderCards.cancel();
		this.filterBar = null;
		this.containerEl.empty();
		this.containerEl.removeClass("arcadia-projects-gallery-container");
	}
}
