import { Notice, Plugin } from "obsidian";
import { ArcadiaProjectsSettings, DEFAULT_SETTINGS, VIEW_TYPE_ARCADIA_PROJECTS } from "./types";
import { ArcadiaProjectsSettingTab } from "./settings";
import { ProjectDataManager } from "./data";
import { ProjectView } from "./project-view";
import { isCacheValid, toStoredStatus, validateLicense } from "./license";

export default class ArcadiaProjectsPlugin extends Plugin {
	settings: ArcadiaProjectsSettings = DEFAULT_SETTINGS;
	dataManager: ProjectDataManager | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.dataManager = new ProjectDataManager(this.app, this.settings);

		// Register the project view
		this.registerView(VIEW_TYPE_ARCADIA_PROJECTS, (leaf) => {
			return new ProjectView(leaf, this.settings, this.dataManager!);
		});

		// Ribbon icon
		this.addRibbonIcon("layout-dashboard", "Open Arcadia Projects", () => {
			void this.activateView();
		});

		// Commands
		this.addCommand({
			id: "open-project-view",
			name: "Open project view",
			callback: () => { void this.activateView(); },
		});

		this.addCommand({
			id: "switch-to-table",
			name: "Switch to table view",
			callback: () => { this.switchView("table"); },
		});

		this.addCommand({
			id: "switch-to-kanban",
			name: "Switch to kanban view",
			callback: () => { this.switchView("kanban"); },
		});

		// Settings tab
		this.addSettingTab(new ArcadiaProjectsSettingTab(this.app, this));

		// Start data listening after layout is ready
		this.app.workspace.onLayoutReady(() => {
			this.dataManager?.startListening();
			// Views restored before the layout was ready may have scanned the
			// vault before the metadata cache was available; rescan once now.
			this.dataManager?.refresh();
			void this.refreshLicenseInBackground();
		});
	}

	/**
	 * Revalidate the stored license once per cache window. Network failures
	 * never downgrade a cached valid license, so premium stays available
	 * offline; only an explicit "invalid" answer from the server disables it.
	 */
	private async refreshLicenseInBackground(): Promise<void> {
		const key = this.settings.licenseKey.trim();
		if (!key) return;
		const cached = this.settings.licenseStatus;
		if (cached && isCacheValid(cached)) return;

		const result = await validateLicense(key);
		if (result.offline) return; // fail soft: keep the cached status

		const wasPro = this.settings.isPro;
		this.settings.licenseStatus = toStoredStatus(result);
		this.settings.isPro = result.valid;
		await this.saveSettings();

		if (wasPro && !result.valid) {
			new Notice("Arcadia Projects: your license is no longer valid. Premium features are disabled. Check the license key in the plugin settings.");
		}
	}

	onunload(): void {
		this.dataManager?.stopListening();
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<ArcadiaProjectsSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, stored ?? {});
		// Copy the array defaults so DEFAULT_SETTINGS is never shared or mutated
		this.settings.statusValues = [...this.settings.statusValues];
		this.settings.cardFields = [...this.settings.cardFields];
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		// Propagate settings changes to existing views
		if (this.dataManager) {
			this.dataManager.updateSettings(this.settings);
		}
		this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS).forEach((leaf) => {
			if (leaf.view instanceof ProjectView) {
				leaf.view.updateSettings(this.settings);
			}
		});
		// Rescan once for all open views instead of once per view
		this.dataManager?.refresh();
	}

	async activateView(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS);
		if (existing.length > 0) {
			void this.app.workspace.revealLeaf(existing[0]);
			return;
		}

		const leaf = this.app.workspace.getRightLeaf(false);
		if (leaf) {
			await leaf.setViewState({
				type: VIEW_TYPE_ARCADIA_PROJECTS,
				active: true,
			});
			void this.app.workspace.revealLeaf(leaf);
		}
	}

	private switchView(mode: "table" | "kanban"): void {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS);
		if (leaves.length > 0 && leaves[0].view instanceof ProjectView) {
			leaves[0].view.switchView(mode);
			void this.app.workspace.revealLeaf(leaves[0]);
		} else {
			// Open the view first, then switch
			void this.activateView().then(() => {
				const newLeaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS);
				if (newLeaves.length > 0 && newLeaves[0].view instanceof ProjectView) {
					newLeaves[0].view.switchView(mode);
				}
			});
		}
	}
}
