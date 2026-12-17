import { App, ButtonComponent, Modal, Notice, Setting } from 'obsidian';
import { LicenseStatus } from './license';

export const STORE_URL = 'https://arcadia-studio.lemonsqueezy.com';

/** Premium features, as listed in the modal and the README. */
export const PREMIUM_FEATURES = [
	'Calendar view',
	'Gallery view',
	'Timeline view',
	'CSV export of the table',
	'Saved filter presets',
];

interface PremiumPlugin {
	settings: {
		licenseKey: string;
	};
	isPremium(): boolean;
	/** Stores a new key and drops the verdict that belonged to the old one. */
	setLicenseKey(key: string): Promise<void>;
	/** Validates settings.licenseKey and stores the result. */
	refreshLicense(): Promise<LicenseStatus | null>;
}

export class PremiumModal extends Modal {
	private plugin: PremiumPlugin;
	private featureName: string;
	private keyValue = '';
	private checking = false;

	constructor(app: App, plugin: PremiumPlugin, featureName: string) {
		super(app);
		this.plugin = plugin;
		this.featureName = featureName;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.addClass('arcadia-projects-premium-modal');
		new Setting(contentEl).setName(`${this.featureName} is a premium feature`).setHeading();
		contentEl.createEl('p', {
			text: 'Arcadia Projects Premium is a subscription. It unlocks:',
		});
		const list = contentEl.createEl('ul');
		for (const feature of PREMIUM_FEATURES) {
			list.createEl('li', { text: feature });
		}
		contentEl.createEl('p', {
			text: 'Table and Kanban views stay free. Already subscribed? Enter your license key below.',
			cls: 'setting-item-description',
		});

		this.keyValue = this.plugin.settings.licenseKey;

		let activateBtn: ButtonComponent | null = null;

		new Setting(contentEl)
			.setName('License key')
			.addText(text => {
				text
					.setPlaceholder('Xxxx-xxxx-xxxx-xxxx')
					.setValue(this.keyValue)
					.onChange((value) => {
						this.keyValue = value.trim();
					});
				text.inputEl.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' && !e.isComposing) {
						void this.activate(activateBtn);
					}
				});
			});

		new Setting(contentEl)
			.addButton(btn => {
				activateBtn = btn;
				btn
					.setButtonText('Activate')
					.setCta()
					.onClick(() => { void this.activate(btn); });
			})
			.addButton(btn => btn
				.setButtonText('Subscribe')
				.onClick(() => {
					window.open(STORE_URL, '_blank');
				})
			);
	}

	private async activate(btn: ButtonComponent | null): Promise<void> {
		if (this.checking) return;
		if (!this.keyValue) {
			new Notice('Enter a license key first.');
			return;
		}

		this.checking = true;
		btn?.setButtonText('Checking...').setDisabled(true);

		try {
			await this.plugin.setLicenseKey(this.keyValue);
			const status = await this.plugin.refreshLicense();

			if (status?.offline) {
				new Notice('Could not reach the license server. Check your connection and try again.');
				return;
			}

			if (!status?.valid || !this.plugin.isPremium()) {
				new Notice(`The license key was not accepted: ${status?.message ?? 'it is invalid or expired.'}`);
				return;
			}

			new Notice('License activated. Premium features are unlocked.');
			this.close();
		} catch (err) {
			new Notice(`Could not activate the license: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			this.checking = false;
			btn?.setButtonText('Activate').setDisabled(false);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
