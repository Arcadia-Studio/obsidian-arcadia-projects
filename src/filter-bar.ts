import { App, Menu, Modal, Notice, Setting, setIcon } from "obsidian";
import { FilterPreset, ProjectsHost, SharedViewState } from "./types";
import { formatPropertyName } from "./utils";

interface FilterBarOptions {
	/** Called (debounce it) when the filter text changes. */
	onChange: () => void;
	/** Called after a preset replaced the filter and sort. */
	onPresetApplied: () => void;
	/** Shows the CSV export button when given. */
	onExport?: () => void;
}

/**
 * Text filter with the premium preset menu and, for the table, the premium
 * CSV export button. Filter and sort live in the shared view state so they
 * carry over between the Table and Gallery views.
 */
export class FilterBar {
	private app: App;
	private host: ProjectsHost;
	private state: SharedViewState;
	private options: FilterBarOptions;
	private barEl: HTMLElement;
	private inputEl: HTMLInputElement;

	constructor(
		app: App,
		parentEl: HTMLElement,
		host: ProjectsHost,
		state: SharedViewState,
		options: FilterBarOptions
	) {
		this.app = app;
		this.host = host;
		this.state = state;
		this.options = options;

		this.barEl = parentEl.createDiv({ cls: "arcadia-projects-filter-bar" });
		this.inputEl = this.barEl.createEl("input", {
			cls: "arcadia-projects-filter-input",
			attr: { type: "text", placeholder: "Filter notes...", "aria-label": "Filter notes" },
		});
		this.inputEl.value = state.filterQuery;
		this.inputEl.addEventListener("input", () => {
			this.state.filterQuery = this.inputEl.value;
			this.options.onChange();
		});

		const premium = host.isPremium();

		const presetsBtn = this.createButton("bookmark", "Presets", "Filter presets", premium);
		presetsBtn.addEventListener("click", (e) => {
			if (!this.host.requirePremium("Saved filter presets")) return;
			this.showPresetMenu(e);
		});

		if (options.onExport) {
			const onExport = options.onExport;
			const exportBtn = this.createButton("download", "CSV", "Export visible rows to CSV", premium);
			exportBtn.addEventListener("click", () => onExport());
		}
	}

	isAttached(containerEl: HTMLElement): boolean {
		return containerEl.contains(this.barEl);
	}

	private createButton(icon: string, label: string, tooltip: string, premium: boolean): HTMLElement {
		const btn = this.barEl.createEl("button", {
			cls: "arcadia-projects-bar-button",
			attr: { "aria-label": tooltip },
		});
		setIcon(btn.createSpan({ cls: "arcadia-projects-bar-button-icon" }), icon);
		btn.createSpan({ cls: "arcadia-projects-bar-button-label", text: label });
		if (!premium) {
			const lock = btn.createSpan({ cls: "arcadia-projects-lock-icon" });
			setIcon(lock, "lock");
		}
		return btn;
	}

	private showPresetMenu(e: MouseEvent): void {
		const presets = this.host.settings.filterPresets;
		const menu = new Menu();

		if (presets.length === 0) {
			menu.addItem((item) => item.setTitle("No saved presets yet").setDisabled(true));
		}
		for (const preset of presets) {
			menu.addItem((item) => {
				item.setTitle(`Load "${preset.name}"`)
					.setIcon("filter")
					.onClick(() => this.applyPreset(preset));
			});
		}

		menu.addSeparator();
		menu.addItem((item) => {
			item.setTitle("Save current filter and sort...")
				.setIcon("save")
				.onClick(() => {
					new PresetNameModal(this.app, (name) => { void this.savePreset(name); }).open();
				});
		});

		if (presets.length > 0) {
			menu.addSeparator();
			for (const preset of presets) {
				menu.addItem((item) => {
					item.setTitle(`Delete "${preset.name}"`)
						.setIcon("trash")
						.onClick(() => { void this.deletePreset(preset.name); });
				});
			}
		}

		menu.showAtMouseEvent(e);
	}

	private applyPreset(preset: FilterPreset): void {
		this.state.filterQuery = preset.query;
		this.state.sort = preset.sort ? { ...preset.sort } : null;
		this.inputEl.value = preset.query;
		this.options.onPresetApplied();
		new Notice(`Loaded preset "${preset.name}"`);
	}

	private async savePreset(name: string): Promise<void> {
		const preset: FilterPreset = {
			name,
			query: this.state.filterQuery,
			sort: this.state.sort ? { ...this.state.sort } : null,
		};
		const presets = this.host.settings.filterPresets;
		const index = presets.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
		if (index >= 0) {
			presets[index] = preset;
		} else {
			presets.push(preset);
		}
		await this.host.persistSettings();
		const sortText = preset.sort
			? `, sorted by ${formatPropertyName(preset.sort.column)} ${preset.sort.direction === "asc" ? "ascending" : "descending"}`
			: "";
		new Notice(`${index >= 0 ? "Updated" : "Saved"} preset "${name}"${sortText}`);
	}

	private async deletePreset(name: string): Promise<void> {
		const settings = this.host.settings;
		settings.filterPresets = settings.filterPresets.filter((p) => p.name !== name);
		await this.host.persistSettings();
		new Notice(`Deleted preset "${name}"`);
	}
}

/** Asks for a preset name. */
class PresetNameModal extends Modal {
	private onSubmit: (name: string) => void;
	private name = "";

	constructor(app: App, onSubmit: (name: string) => void) {
		super(app);
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;
		new Setting(contentEl).setName("Save filter preset").setHeading();
		contentEl.createEl("p", {
			text: "Saves the current filter text and sort. A preset with the same name is replaced.",
			cls: "setting-item-description",
		});

		new Setting(contentEl).setName("Name").addText((text) => {
			text.setPlaceholder("Preset name").onChange((value) => {
				this.name = value.trim();
			});
			window.setTimeout(() => text.inputEl.focus(), 50);
			text.inputEl.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing) this.submit();
			});
		});

		new Setting(contentEl).addButton((btn) => {
			btn.setButtonText("Save").setCta().onClick(() => this.submit());
		});
	}

	private submit(): void {
		if (!this.name) {
			new Notice("Enter a preset name first.");
			return;
		}
		this.close();
		this.onSubmit(this.name);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
