import { createRoot, type Root } from "react-dom/client";
import { ItemView, WorkspaceLeaf, getLanguage } from "obsidian";
import type CineVaultHubPlugin from "../main";
import { CineHubApp } from "./CineHubApp";

export const CINE_HUB_VIEW_TYPE = "cine-vault-hub-view";

export class CineHubView extends ItemView {
	private root: Root | null = null;
	private plugin: CineVaultHubPlugin;
	private pendingOpenAddModal = false;
	private pendingOpenImportModal = false;
	private pendingOpenTriageModal = false;
	private pendingOpenWrappedModal = false;

	constructor(leaf: WorkspaceLeaf, plugin: CineVaultHubPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return CINE_HUB_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Cine Vault Hub";
	}

	getIcon(): string {
		return "clapperboard";
	}

	async onOpen(): Promise<void> {
		const container = this.contentEl;
		container.empty();
		container.addClass("cvh-view-container");
		this.root = createRoot(container);
		this.renderApp();
	}

	openAddMediaModal(): void {
		this.pendingOpenAddModal = true;
		this.renderApp();
	}

	openImportLetterboxdModal(): void {
		this.pendingOpenImportModal = true;
		this.renderApp();
	}

	openTriageModal(): void {
		this.pendingOpenTriageModal = true;
		this.renderApp();
	}

	openWrappedModal(): void {
		this.pendingOpenWrappedModal = true;
		this.renderApp();
	}

	private openPluginSettings = (): void => {
		const settingApi = (
			this.app as unknown as {
				setting?: {
					open?: () => void;
					openTabById?: (id: string) => void;
				};
			}
		).setting;
		settingApi?.open?.();
		settingApi?.openTabById?.(this.plugin.manifest.id);
	};

	renderApp(): void {
		if (!this.root) return;
		this.root.render(
			<CineHubApp
				app={this.app}
				settings={this.plugin.settings}
				systemLanguage={getLanguage()}
				initialOpenAddModal={this.pendingOpenAddModal}
				onConsumeOpenAddModal={() => {
					this.pendingOpenAddModal = false;
				}}
				initialOpenImportModal={this.pendingOpenImportModal}
				onConsumeOpenImportModal={() => {
					this.pendingOpenImportModal = false;
				}}
				initialOpenTriageModal={this.pendingOpenTriageModal}
				onConsumeOpenTriageModal={() => {
					this.pendingOpenTriageModal = false;
				}}
				initialOpenWrappedModal={this.pendingOpenWrappedModal}
				onConsumeOpenWrappedModal={() => {
					this.pendingOpenWrappedModal = false;
				}}
				onOpenSettings={this.openPluginSettings}
			/>
		);
	}

	async onClose(): Promise<void> {
		if (this.root) {
			this.root.unmount();
			this.root = null;
		}
	}
}
