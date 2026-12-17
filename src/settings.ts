import { App, ButtonComponent, Notice, PluginSettingTab, Setting } from "obsidian";
import type ArcadiaProjectsPlugin from "./main";
import { graceExpiryDate } from "./license";
import { STORE_URL } from "./premium-modal";
import { ViewMode, isPremiumView } from "./types";

export class ArcadiaProjectsSettingTab extends PluginSettingTab {
	plugin: ArcadiaProjectsPlugin;

	constructor(app: App, plugin: ArcadiaProjectsPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;
		const premium = this.plugin.isPremium();

		new Setting(containerEl)
			.setName("Project folder")
			.setDesc("Path to the folder containing your project notes (e.g. Projects/).")
			.addText((text) =>
				text
					.setPlaceholder("Projects/")
					.setValue(settings.projectFolder)
					.onChange((value) => {
						settings.projectFolder = value.trim();
						void this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Status property")
			.setDesc("Frontmatter property used for status (used as kanban columns).")
			.addText((text) =>
				text
					.setPlaceholder("Status")
					.setValue(settings.statusProperty)
					.onChange((value) => {
						settings.statusProperty = value.trim();
						void this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Status values")
			.setDesc("Comma-separated list of status values (defines kanban column order).")
			.addText((text) =>
				text
					.setPlaceholder("Todo, in-progress, done")
					.setValue(settings.statusValues.join(", "))
					.onChange((value) => {
						settings.statusValues = value
							.split(",")
							.map((s) => s.trim())
							.filter((s) => s.length > 0);
						void this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Date property")
			.setDesc("Frontmatter property used for due dates. The calendar and the end of timeline bars use it unless set below.")
			.addText((text) =>
				text
					.setPlaceholder("Due")
					.setValue(settings.dateProperty)
					.onChange((value) => {
						settings.dateProperty = value.trim();
						void this.plugin.saveSettings();
					})
			);

		const viewOptions: { mode: ViewMode; label: string }[] = [
			{ mode: "table", label: "Table" },
			{ mode: "kanban", label: "Kanban" },
			{ mode: "calendar", label: "Calendar (premium)" },
			{ mode: "gallery", label: "Gallery (premium)" },
			{ mode: "timeline", label: "Timeline (premium)" },
		];
		new Setting(containerEl)
			.setName("Default view")
			.setDesc("Which view to show when opening the project panel. Premium views fall back to Table without an active license.")
			.addDropdown((dropdown) => {
				for (const option of viewOptions) dropdown.addOption(option.mode, option.label);
				dropdown
					.setValue(settings.defaultView)
					.onChange((value) => {
						const mode = value as ViewMode;
						if (isPremiumView(mode) && !this.plugin.requirePremium(`${mode.charAt(0).toUpperCase()}${mode.slice(1)} view`)) {
							dropdown.setValue(settings.defaultView);
							return;
						}
						settings.defaultView = mode;
						void this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Card display fields")
			.setDesc("Comma-separated list of frontmatter properties to show on kanban and gallery cards.")
			.addText((text) =>
				text
					.setPlaceholder("Status, due, tags")
					.setValue(settings.cardFields.join(", "))
					.onChange((value) => {
						settings.cardFields = value
							.split(",")
							.map((s) => s.trim())
							.filter((s) => s.length > 0);
						void this.plugin.saveSettings();
					})
			);

		new Setting(containerEl).setName("Premium views").setHeading();
		if (!premium) {
			containerEl.createEl("p", {
				text: "These settings apply to premium features. Activate a license below to use them.",
				cls: "setting-item-description",
			});
		}

		this.addTextSetting(
			"Calendar date property",
			"Property that places notes on the calendar. Leave empty to use the date property.",
			"Due",
			() => settings.calendarDateProperty,
			(v) => { settings.calendarDateProperty = v; }
		);
		this.addTextSetting(
			"Gallery cover property",
			"Property holding a cover image (vault path, [[link]] or https address). Without it, the gallery uses the first image embedded in the note.",
			"Cover",
			() => settings.galleryCoverProperty,
			(v) => { settings.galleryCoverProperty = v; }
		);
		this.addTextSetting(
			"Timeline start property",
			"Property for the start of each timeline bar.",
			"Start",
			() => settings.timelineStartProperty,
			(v) => { settings.timelineStartProperty = v; }
		);
		this.addTextSetting(
			"Timeline end property",
			"Property for the end of each timeline bar. Leave empty to use the date property.",
			"Due",
			() => settings.timelineEndProperty,
			(v) => { settings.timelineEndProperty = v; }
		);
		this.addTextSetting(
			"CSV export folder",
			"Vault folder for CSV exports. Leave empty for the vault root. Created if missing.",
			"Exports",
			() => settings.exportFolder,
			(v) => { settings.exportFolder = v; }
		);

		new Setting(containerEl)
			.setName("Saved filter presets")
			.setDesc(settings.filterPresets.length > 0
				? `${settings.filterPresets.length} saved: ${settings.filterPresets.map((p) => p.name).join(", ")}. Manage them from the Presets button in the Table or Gallery view.`
				: "None saved yet. Use the Presets button in the Table or Gallery view.");

		this.displayLicense(containerEl);
	}

	private addTextSetting(
		name: string,
		desc: string,
		placeholder: string,
		get: () => string,
		set: (value: string) => void
	): void {
		new Setting(this.containerEl)
			.setName(name)
			.setDesc(desc)
			.addText((text) =>
				text
					.setPlaceholder(placeholder)
					.setValue(get())
					.onChange((value) => {
						set(value.trim());
						void this.plugin.saveSettings();
					})
			);
	}

	private displayLicense(containerEl: HTMLElement): void {
		new Setting(containerEl).setName("License").setHeading();

		const status = this.plugin.settings.licenseStatus;
		const active = this.plugin.isPremium();
		let statusDesc: string;
		if (active && status?.offline) {
			const expiry = graceExpiryDate(status);
			statusDesc = `Active (license server unreachable, grace period until ${expiry ? expiry.toLocaleDateString() : "revalidation"})`;
		} else if (active) {
			statusDesc = `Active${status?.customerEmail ? ` (${status.customerEmail})` : ""}${status?.expiresAt ? `, renews or expires ${new Date(status.expiresAt).toLocaleDateString()}` : ""}`;
		} else if (status?.offline && status.lastValidated) {
			statusDesc = "Could not reach the license server and the 14-day offline grace period has ended. Premium features are paused until the license can be revalidated.";
		} else if (status && !status.valid && !status.offline) {
			statusDesc = `Not active: ${status.message ?? "the key is invalid or expired."}`;
		} else {
			statusDesc = "No active license. Enter your license key and click Validate.";
		}

		containerEl.createEl("p", {
			text: `License status: ${statusDesc}`,
			cls: active ? "mod-success" : "mod-warning",
		});

		new Setting(containerEl)
			.setName("License key")
			.setDesc("Enter your Arcadia Projects license key, then click Validate. Only the key is sent to api.lemonsqueezy.com.")
			.addText((text) =>
				text
					.setPlaceholder("Xxxx-xxxx-xxxx-xxxx")
					.setValue(this.plugin.settings.licenseKey)
					.onChange((value) => {
						// A changed key needs a fresh check before premium unlocks
						void this.plugin.setLicenseKey(value.trim());
					})
			)
			.addButton((btn) =>
				btn
					.setButtonText("Validate")
					.setCta()
					.onClick(() => { void this.validateAndRefresh(btn); })
			);

		new Setting(containerEl)
			.setName("Premium subscription")
			.setDesc("Calendar, Gallery and Timeline views, CSV export and saved filter presets. Table and Kanban stay free.")
			.addButton((btn) =>
				btn
					.setButtonText("Subscribe")
					.onClick(() => {
						window.open(STORE_URL, "_blank");
					})
			);
	}

	private async validateAndRefresh(btn: ButtonComponent): Promise<void> {
		const key = this.plugin.settings.licenseKey.trim();
		if (!key) {
			new Notice("Enter a license key first.");
			return;
		}

		btn.setButtonText("Checking...").setDisabled(true);
		try {
			const status = await this.plugin.refreshLicense();

			if (status?.offline) {
				new Notice(this.plugin.isPremium()
					? "Could not reach the license server. Your license stays active during the offline grace period."
					: "Could not reach the license server. Check your connection and try again.");
			} else if (status?.valid) {
				new Notice("License activated. Premium features are unlocked.");
			} else {
				new Notice(`The license key was not accepted: ${status?.message ?? "it is invalid or expired."}`);
			}
			this.display();
		} catch (err) {
			new Notice(`Could not validate the license: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			btn.setButtonText("Validate").setDisabled(false);
		}
	}
}
