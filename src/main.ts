import { Notice, Plugin } from "obsidian";
import {
	ArcadiaProjectsSettings,
	DEFAULT_SETTINGS,
	PREMIUM_VIEW_NAMES,
	ProjectsHost,
	VIEW_TYPE_ARCADIA_PROJECTS,
	ViewMode,
} from "./types";
import { ArcadiaProjectsSettingTab } from "./settings";
import { ProjectDataManager } from "./data";
import { ProjectView } from "./project-view";
import { PremiumModal } from "./premium-modal";
import {
	LICENSE_RECHECK_INTERVAL_MS,
	LicenseStatus,
	graceExpiryDate,
	isCacheValid,
	isPastExpiry,
	isPremiumActive,
	validateLicense,
} from "./license";

export default class ArcadiaProjectsPlugin extends Plugin implements ProjectsHost {
	settings: ArcadiaProjectsSettings = DEFAULT_SETTINGS;
	dataManager: ProjectDataManager | null = null;
	private offlineNoticeShown = false;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.dataManager = new ProjectDataManager(this.app, this.settings);

		// Register the project view
		this.registerView(VIEW_TYPE_ARCADIA_PROJECTS, (leaf) => {
			return new ProjectView(leaf, this, this.dataManager!);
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

		const switchCommands: { mode: ViewMode; name: string }[] = [
			{ mode: "table", name: "Switch to table view" },
			{ mode: "kanban", name: "Switch to kanban view" },
			{ mode: "calendar", name: "Switch to calendar view (premium)" },
			{ mode: "gallery", name: "Switch to gallery view (premium)" },
			{ mode: "timeline", name: "Switch to timeline view (premium)" },
		];
		for (const { mode, name } of switchCommands) {
			this.addCommand({
				id: `switch-to-${mode}`,
				name,
				callback: () => { void this.switchView(mode); },
			});
		}

		// Settings tab
		this.addSettingTab(new ArcadiaProjectsSettingTab(this.app, this));

		// Start data listening after layout is ready
		this.app.workspace.onLayoutReady(() => {
			this.dataManager?.startListening();
			// Views restored before the layout was ready may have scanned the
			// vault before the metadata cache was available; rescan once now.
			this.dataManager?.refresh();
			void this.refreshLicenseIfStale();
		});

		// Revalidate while Obsidian stays open; the network is only used
		// when the cached status is older than the cache window.
		this.registerInterval(
			window.setInterval(() => { void this.refreshLicenseIfStale(); }, LICENSE_RECHECK_INTERVAL_MS)
		);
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
		this.settings.filterPresets = Array.isArray(this.settings.filterPresets)
			? this.settings.filterPresets.map((p) => ({ ...p, sort: p.sort ? { ...p.sort } : null }))
			: [];
	}

	/** Saves settings and rebuilds open views so they pick up the change. */
	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		// Propagate settings changes to existing views
		if (this.dataManager) {
			this.dataManager.updateSettings(this.settings);
		}
		this.forEachProjectView((view) => view.updateSettings());
		// Rescan once for all open views instead of once per view
		this.dataManager?.refresh();
	}

	/** Saves settings without rebuilding views (presets, view-local choices, license). */
	async persistSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	isPremium(): boolean {
		return isPremiumActive(this.settings);
	}

	requirePremium(featureName: string): boolean {
		if (this.isPremium()) return true;
		new PremiumModal(this.app, this, featureName).open();
		return false;
	}

	/**
	 * Revalidates the stored key when the cached status is stale (older than
	 * 24 hours) or past its expiry date. Never runs without a key.
	 */
	private async refreshLicenseIfStale(): Promise<void> {
		const key = this.settings.licenseKey.trim();
		if (!key) return;
		const status = this.settings.licenseStatus;
		if (status && isCacheValid(status) && !isPastExpiry(status)) return;
		await this.refreshLicense();
	}

	/**
	 * Validates the stored key and saves the result. A network failure keeps
	 * the last successful validation, so premium stays active for the 14-day
	 * offline grace period; only an explicit verdict from the server (invalid,
	 * expired, or a key for another product) turns premium off.
	 */
	async refreshLicense(): Promise<LicenseStatus | null> {
		const wasPremium = this.isPremium();
		const key = this.settings.licenseKey.trim();
		if (!key) {
			if (this.settings.isPro || this.settings.licenseStatus) {
				this.settings.isPro = false;
				this.settings.licenseStatus = null;
				await this.persistSettings();
				this.notifyLicenseChanged();
			}
			return null;
		}

		const previous = this.settings.licenseStatus;
		const status = await validateLicense(key);

		if (status.offline && previous) {
			// Carry over details from the last successful validation so the
			// grace period and settings display keep working offline.
			// Statuses saved by 1.0.x have no lastValidated; use lastChecked.
			status.lastValidated = previous.lastValidated ?? (previous.valid ? previous.lastChecked : undefined);
			status.customerEmail = previous.customerEmail;
			status.expiresAt = previous.expiresAt;
			status.instanceId = previous.instanceId;
		}

		this.settings.licenseStatus = status;
		this.settings.isPro = status.valid;
		await this.persistSettings();

		const isPremiumNow = this.isPremium();
		if (status.offline && !this.offlineNoticeShown && previous) {
			this.offlineNoticeShown = true;
			const expiry = graceExpiryDate(status);
			if (isPremiumNow && expiry) {
				new Notice(`Arcadia Projects: license server unreachable. Premium features stay active until ${expiry.toLocaleDateString()}.`);
			} else if (status.lastValidated) {
				new Notice("Arcadia Projects: license server unreachable and the offline grace period has ended. Premium features are paused until the license can be revalidated.");
			}
		}
		if (!status.offline) this.offlineNoticeShown = false;

		if (wasPremium && !isPremiumNow && !status.offline) {
			new Notice(`Arcadia Projects: your license is no longer active (${status.message ?? "invalid or expired"}). Premium features are disabled.`);
		}
		if (wasPremium !== isPremiumNow) {
			this.notifyLicenseChanged();
		}
		return status;
	}

	/**
	 * Stores an edited license key. The old verdict belonged to the old key,
	 * so it is dropped until the new key is validated.
	 */
	async setLicenseKey(key: string): Promise<void> {
		if (key === this.settings.licenseKey) return;
		const wasPremium = this.isPremium();
		this.settings.licenseKey = key;
		this.settings.licenseStatus = null;
		this.settings.isPro = false;
		await this.persistSettings();
		if (wasPremium) this.notifyLicenseChanged();
	}

	/** Unlocks or locks premium tabs and buttons in open views. */
	private notifyLicenseChanged(): void {
		this.forEachProjectView((view) => view.refreshLicenseState());
	}

	private forEachProjectView(fn: (view: ProjectView) => void): void {
		this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS).forEach((leaf) => {
			if (leaf.view instanceof ProjectView) fn(leaf.view);
		});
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

	private async switchView(mode: ViewMode): Promise<void> {
		// Check premium before opening anything so the modal names the feature
		const featureName = PREMIUM_VIEW_NAMES[mode];
		if (featureName && !this.requirePremium(featureName)) return;

		let leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS);
		if (leaves.length === 0) {
			await this.activateView();
			leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ARCADIA_PROJECTS);
		}
		const leaf = leaves[0];
		if (!leaf) return;
		await leaf.loadIfDeferred();
		if (leaf.view instanceof ProjectView) {
			leaf.view.switchView(mode);
			void this.app.workspace.revealLeaf(leaf);
		}
	}
}
