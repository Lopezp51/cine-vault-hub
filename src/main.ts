import { Notice, Plugin, WorkspaceLeaf, getLanguage } from "obsidian";
import { configureI18n, resolveLocale, t } from "./i18n";
import { DEFAULT_SETTINGS, type CineVaultSettings } from "./types/media";
import { mergeWithDefaultSettings } from "./data/settingsHelpers";
import { indexVaultMedia } from "./data/vaultIndex";
import { syncObsidianGraphHubs } from "./data/mediaWriter";
import { CINE_HUB_VIEW_TYPE, CineHubView } from "./ui/CineHubView";
import { CineVaultSettingsTab } from "./settings/SettingsTab";

export default class CineVaultHubPlugin extends Plugin {
	settings: CineVaultSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();
		configureI18n(this.settings.language, this.settings.currency, getLanguage());

		this.registerView(CINE_HUB_VIEW_TYPE, (leaf) => new CineHubView(leaf, this));

		this.addRibbonIcon("clapperboard", t("app.openCommand"), () => {
			void this.activateView();
		});

		this.addCommand({
			id: "open-cine-vault-hub",
			name: t("app.openCommand"),
			callback: () => {
				void this.activateView();
			},
		});

		this.addCommand({
			id: "add-media-cine-vault",
			name: t("app.addCommand"),
			callback: () => {
				void this.activateView("add");
			},
		});

		this.addCommand({
			id: "import-letterboxd-cine-vault",
			name: t("app.importLetterboxdCommand"),
			callback: () => {
				void this.activateView("import-letterboxd");
			},
		});

		this.addCommand({
			id: "open-triage-cine-vault",
			name: t("app.triageCommand"),
			callback: () => {
				void this.activateView("triage");
			},
		});

		this.addCommand({
			id: "open-wrapped-cine-vault",
			name: t("app.wrappedCommand"),
			callback: () => {
				void this.activateView("wrapped");
			},
		});

		this.addCommand({
			id: "sync-obsidian-graph-cine-vault",
			name: t("app.syncGraphCommand"),
			callback: async () => {
				const items = indexVaultMedia(this.app, this.settings);
				const res = await syncObsidianGraphHubs(
					this.app,
					items,
					this.settings,
					resolveLocale(this.settings.language, getLanguage()),
					true
				);
				new Notice(
					t("graph.syncedNotice", {
						genres: res.genres,
						franchises: res.franchises,
						directors: res.directors,
						created: res.created,
						updated: res.updated,
					})
				);
			},
		});

		this.addSettingTab(new CineVaultSettingsTab(this.app, this));
	}

	onunload(): void {
		// Preserve open leaves across reloads per Obsidian guidelines.
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<CineVaultSettings> | null;
		this.settings = mergeWithDefaultSettings(loaded);
	}

	async saveSettings(): Promise<void> {
		configureI18n(this.settings.language, this.settings.currency, getLanguage());
		await this.saveData(this.settings);
	}

	refreshOpenViews(): void {
		const leaves = this.app.workspace.getLeavesOfType(CINE_HUB_VIEW_TYPE);
		for (const leaf of leaves) {
			const view = leaf.view;
			if (view instanceof CineHubView) {
				view.renderApp();
			}
		}
	}

	async activateView(
		action?: "add" | "import-letterboxd" | "triage" | "wrapped"
	): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(CINE_HUB_VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getLeaf(true);
			await leaf.setViewState({ type: CINE_HUB_VIEW_TYPE, active: true });
		}
		workspace.revealLeaf(leaf);
		if (leaf.view instanceof CineHubView) {
			if (action === "add") leaf.view.openAddMediaModal();
			else if (action === "import-letterboxd") leaf.view.openImportLetterboxdModal();
			else if (action === "triage") leaf.view.openTriageModal();
			else if (action === "wrapped") leaf.view.openWrappedModal();
		}
	}
}
