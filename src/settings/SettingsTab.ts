import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, PluginSettingTab, getLanguage } from "obsidian";
import type CineVaultHubPlugin from "../main";
import { indexVaultMedia } from "../data/vaultIndex";
import { SettingsApp } from "./SettingsApp";

export class CineVaultSettingsTab extends PluginSettingTab {
	private plugin: CineVaultHubPlugin;
	private root: Root | null = null;

	constructor(app: App, plugin: CineVaultHubPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		this.cleanup();
		containerEl.empty();
		const indexedItems = indexVaultMedia(this.app, this.plugin.settings);
		this.root = createRoot(containerEl);
		this.root.render(
			React.createElement(SettingsApp, {
				app: this.app,
				initialSettings: this.plugin.settings,
				indexedItems,
				pluginVersion: this.plugin.manifest.version,
				systemLanguage: getLanguage(),
				onChange: async (next) => {
					this.plugin.settings = next;
					await this.plugin.saveSettings();
					this.plugin.refreshOpenViews();
				},
			})
		);
	}

	hide(): void {
		this.cleanup();
	}

	private cleanup(): void {
		if (this.root) {
			this.root.unmount();
			this.root = null;
		}
	}
}
