import { TFile } from "obsidian";
import type { LicenseStatus } from './license';

export const VIEW_TYPE_ARCADIA_PROJECTS = "arcadia-projects-view";

export type ViewMode = "table" | "kanban" | "calendar" | "gallery" | "timeline";

export const FREE_VIEW_MODES: ViewMode[] = ["table", "kanban"];

/** Premium views and the feature name the premium modal shows for each. */
export const PREMIUM_VIEW_NAMES: Partial<Record<ViewMode, string>> = {
	calendar: "Calendar view",
	gallery: "Gallery view",
	timeline: "Timeline view",
};

export function isPremiumView(mode: ViewMode): boolean {
	return !FREE_VIEW_MODES.includes(mode);
}

export type SortDirection = "asc" | "desc";

export interface SortState {
	column: string;
	direction: SortDirection;
}

/** A saved filter and sort combination for the Table and Gallery views. */
export interface FilterPreset {
	name: string;
	query: string;
	sort: SortState | null;
}

export interface ArcadiaProjectsSettings {
	projectFolder: string;
	statusProperty: string;
	statusValues: string[];
	dateProperty: string;
	defaultView: ViewMode;
	cardFields: string[];
	/** Property that places notes on the calendar. Empty means the date property. */
	calendarDateProperty: string;
	/** Property holding a gallery cover image. Falls back to the first image embed. */
	galleryCoverProperty: string;
	/** Property for the start of a timeline bar. */
	timelineStartProperty: string;
	/** Property for the end of a timeline bar. Empty means the date property. */
	timelineEndProperty: string;
	/** Vault folder for CSV exports. Empty means the vault root. */
	exportFolder: string;
	filterPresets: FilterPreset[];
	licenseKey: string;
	licenseStatus: LicenseStatus | null;
	isPro: boolean;
}

export const DEFAULT_SETTINGS: ArcadiaProjectsSettings = {
	projectFolder: "",
	statusProperty: "status",
	statusValues: ["todo", "in-progress", "done"],
	dateProperty: "due",
	defaultView: "table",
	cardFields: ["status", "due", "tags"],
	calendarDateProperty: "",
	galleryCoverProperty: "cover",
	timelineStartProperty: "start",
	timelineEndProperty: "",
	exportFolder: "",
	filterPresets: [],
	licenseKey: "",
	licenseStatus: null,
	isPro: false,
};

export interface ProjectNote {
	file: TFile;
	title: string;
	properties: Record<string, unknown>;
}

/** Filter and sort state shared by the views of one project panel. */
export interface SharedViewState {
	filterQuery: string;
	sort: SortState | null;
	/** First day of the month shown in the calendar. */
	calendarMonth: Date;
	timelineScale: "day" | "week" | "month";
}

/** What the views need from the plugin. */
export interface ProjectsHost {
	readonly settings: ArcadiaProjectsSettings;
	/** True when premium features are available right now. */
	isPremium(): boolean;
	/** True when premium is active; otherwise opens the premium modal naming the feature. */
	requirePremium(featureName: string): boolean;
	/** Save settings without rebuilding the open views. */
	persistSettings(): Promise<void>;
}
