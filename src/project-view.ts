import { ItemView, WorkspaceLeaf, setIcon } from "obsidian";
import {
	VIEW_TYPE_ARCADIA_PROJECTS,
	ViewMode,
	PREMIUM_VIEW_NAMES,
	ProjectsHost,
	SharedViewState,
	isPremiumView,
} from "./types";
import { ProjectDataManager } from "./data";
import { TableView } from "./table-view";
import { KanbanView } from "./kanban-view";
import { CalendarView } from "./calendar-view";
import { GalleryView } from "./gallery-view";
import { TimelineView } from "./timeline-view";

interface SubView {
	render(): void;
	destroy(): void;
}

interface TabDefinition {
	mode: ViewMode;
	label: string;
	icon: string;
}

const TABS: TabDefinition[] = [
	{ mode: "table", label: "Table", icon: "table" },
	{ mode: "kanban", label: "Kanban", icon: "columns" },
	{ mode: "calendar", label: "Calendar", icon: "calendar" },
	{ mode: "gallery", label: "Gallery", icon: "layout-grid" },
	{ mode: "timeline", label: "Timeline", icon: "calendar-range" },
];

export class ProjectView extends ItemView {
	private host: ProjectsHost;
	private dataManager: ProjectDataManager;
	private currentMode: ViewMode;
	private subView: SubView | null = null;
	private subViewMode: ViewMode | null = null;
	private contentContainerEl: HTMLElement | null = null;
	private tabEls = new Map<ViewMode, HTMLElement>();
	private state: SharedViewState;

	constructor(leaf: WorkspaceLeaf, host: ProjectsHost, dataManager: ProjectDataManager) {
		super(leaf);
		this.host = host;
		this.dataManager = dataManager;
		this.currentMode = this.allowedMode(host.settings.defaultView);
		const now = new Date();
		this.state = {
			filterQuery: "",
			sort: null,
			calendarMonth: new Date(now.getFullYear(), now.getMonth(), 1),
			timelineScale: "week",
		};
	}

	getViewType(): string {
		return VIEW_TYPE_ARCADIA_PROJECTS;
	}

	getDisplayText(): string {
		return "Arcadia Projects";
	}

	getIcon(): string {
		return "layout-dashboard";
	}

	async onOpen(): Promise<void> {
		await Promise.resolve();
		const container = this.containerEl.children[1] as HTMLElement;
		container.empty();
		container.addClass("arcadia-projects-root");

		// Toolbar
		const toolbar = container.createDiv({ cls: "arcadia-projects-toolbar" });

		// View mode tabs
		const tabs = toolbar.createDiv({ cls: "arcadia-projects-tabs" });
		for (const def of TABS) {
			const tab = tabs.createDiv({
				cls: "arcadia-projects-tab",
				attr: { "aria-label": def.label, role: "button", tabindex: "0" },
			});
			setIcon(tab.createSpan({ cls: "arcadia-projects-tab-icon" }), def.icon);
			tab.createSpan({ cls: "arcadia-projects-tab-label", text: def.label });
			if (isPremiumView(def.mode)) {
				setIcon(tab.createSpan({ cls: "arcadia-projects-lock-icon" }), "lock");
			}
			this.registerDomEvent(tab, "click", () => this.switchView(def.mode));
			this.registerDomEvent(tab, "keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					this.switchView(def.mode);
				}
			});
			this.tabEls.set(def.mode, tab);
		}

		// Refresh button
		const refreshBtn = toolbar.createDiv({ cls: "arcadia-projects-refresh-btn" });
		setIcon(refreshBtn, "refresh-cw");
		refreshBtn.setAttribute("aria-label", "Refresh");
		this.registerDomEvent(refreshBtn, "click", () => {
			this.dataManager.refresh();
		});

		// Content container
		this.contentContainerEl = container.createDiv({ cls: "arcadia-projects-content" });

		// Listen for data changes (cleaned up automatically on view unload)
		this.registerEvent(this.dataManager.on("data-changed", () => this.renderCurrentView()));

		// Initial data load
		this.dataManager.refresh();

		this.updateTabStates();
	}

	async onClose(): Promise<void> {
		await Promise.resolve();
		this.destroySubView();
	}

	/** Switches views; a premium view without an active license opens the premium modal instead. */
	switchView(mode: ViewMode): void {
		const featureName = PREMIUM_VIEW_NAMES[mode];
		if (featureName && !this.host.requirePremium(featureName)) return;
		this.currentMode = mode;
		this.updateTabStates();
		this.renderCurrentView();
	}

	updateSettings(): void {
		// Recreate the sub-view so it picks up the new settings. The plugin
		// triggers a single data refresh afterwards, which re-renders.
		this.destroySubView();
	}

	/** Called when the license status changes: refresh locks and leave premium views if needed. */
	refreshLicenseState(): void {
		this.destroySubView();
		this.renderCurrentView();
	}

	/** Falls back to the free Table view when a premium view is not available. */
	private allowedMode(mode: ViewMode): ViewMode {
		if (!TABS.some((t) => t.mode === mode)) return "table";
		return isPremiumView(mode) && !this.host.isPremium() ? "table" : mode;
	}

	private updateTabStates(): void {
		const premium = this.host.isPremium();
		for (const [mode, tab] of this.tabEls) {
			tab.toggleClass("arcadia-projects-tab-active", mode === this.currentMode);
			tab.toggleClass("is-locked", isPremiumView(mode) && !premium);
		}
	}

	private createSubView(mode: ViewMode, el: HTMLElement): SubView {
		switch (mode) {
			case "kanban":
				return new KanbanView(this.app, el, this.dataManager, this.host.settings);
			case "calendar":
				return new CalendarView(this.app, el, this.dataManager, this.host, this.state);
			case "gallery":
				return new GalleryView(this.app, el, this.dataManager, this.host, this.state);
			case "timeline":
				return new TimelineView(this.app, el, this.dataManager, this.host, this.state);
			case "table":
			default:
				return new TableView(this.app, el, this.dataManager, this.host, this.state);
		}
	}

	private renderCurrentView(): void {
		if (!this.contentContainerEl) return;

		// A license that lapsed while a premium view was open
		const allowed = this.allowedMode(this.currentMode);
		if (allowed !== this.currentMode) {
			this.currentMode = allowed;
		}
		this.updateTabStates();

		// Reuse the active sub-view on data refreshes so filter, sort and
		// scroll state survive vault changes; only recreate on mode switch.
		if (this.subView && this.subViewMode !== this.currentMode) {
			this.destroySubView();
		}
		if (!this.subView) {
			this.subView = this.createSubView(this.currentMode, this.contentContainerEl);
			this.subViewMode = this.currentMode;
		}
		this.subView.render();
	}

	private destroySubView(): void {
		if (this.subView) {
			this.subView.destroy();
			this.subView = null;
			this.subViewMode = null;
		}
	}
}
