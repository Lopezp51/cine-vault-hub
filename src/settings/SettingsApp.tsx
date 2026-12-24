import React, { useMemo, useState } from "react";
import type { App } from "obsidian";
import type {
	CineVaultSettings,
	MediaItem,
	SettingsLayoutMode,
} from "../types/media";
import { I18nProvider, useI18n } from "../i18n/react";
import { GeneralTab } from "./tabs/GeneralTab";
import { CardsTab } from "./tabs/CardsTab";
import { LibraryTab } from "./tabs/LibraryTab";
import { IntegrationsTab } from "./tabs/IntegrationsTab";
import { DataTab } from "./tabs/DataTab";
import { AboutTab } from "./tabs/AboutTab";

type SettingsTabId = "general" | "cards" | "library" | "integrations" | "data" | "about";

export interface SettingsAppProps {
	app: App;
	initialSettings: CineVaultSettings;
	indexedItems: MediaItem[];
	pluginVersion: string;
	systemLanguage?: string;
	onChange: (next: CineVaultSettings) => Promise<void>;
}

const SETTINGS_TABS: SettingsTabId[] = [
	"general",
	"cards",
	"library",
	"integrations",
	"data",
	"about",
];

const SettingsInner: React.FC<{
	app: App;
	settings: CineVaultSettings;
	indexedItems: MediaItem[];
	pluginVersion: string;
	update: <K extends keyof CineVaultSettings>(key: K, value: CineVaultSettings[K]) => void;
	replaceAll: (next: CineVaultSettings) => void;
}> = ({ app, settings, indexedItems, pluginVersion, update, replaceAll }) => {
	const { t } = useI18n();
	const [activeTab, setActiveTab] = useState<SettingsTabId>("general");

	const sampleItem = useMemo(() => {
		const withPoster = indexedItems.find((i) => Boolean(i.posterUrl));
		return withPoster ?? indexedItems[0];
	}, [indexedItems]);

	const layoutMode: SettingsLayoutMode = settings.settingsLayoutMode;

	const renderTabContent = (tabId: SettingsTabId): React.ReactNode => {
		switch (tabId) {
			case "general":
				return <GeneralTab settings={settings} update={update} />;
			case "cards":
				return (
					<CardsTab
						settings={settings}
						sampleItem={sampleItem}
						update={update}
					/>
				);
			case "library":
				return <LibraryTab settings={settings} update={update} />;
			case "integrations":
				return <IntegrationsTab settings={settings} update={update} />;
			case "data":
				return (
					<DataTab
						app={app}
						settings={settings}
						items={indexedItems}
						update={update}
						onReplaceSettings={replaceAll}
					/>
				);
			case "about":
				return (
					<AboutTab
						version={pluginVersion}
						indexedCount={indexedItems.length}
					/>
				);
		}
	};

	return (
		<div className="cvh-settings">
			<div className="cvh-settings-header">
				<h2 className="cvh-settings-title">{t("settings.title")}</h2>
				<div className="cvh-segmented-sm" role="group">
					<button
						type="button"
						className={`cvh-seg-btn ${layoutMode === "tabs" ? "is-active" : ""}`}
						onClick={() => update("settingsLayoutMode", "tabs")}
					>
						{t("settings.layout.tabs")}
					</button>
					<button
						type="button"
						className={`cvh-seg-btn ${layoutMode === "list" ? "is-active" : ""}`}
						onClick={() => update("settingsLayoutMode", "list")}
					>
						{t("settings.layout.list")}
					</button>
				</div>
			</div>

			{layoutMode === "tabs" ? (
				<>
					<div className="cvh-settings-tabs" role="tablist">
						{SETTINGS_TABS.map((tabId) => (
							<button
								key={tabId}
								type="button"
								role="tab"
								aria-selected={activeTab === tabId}
								className={`cvh-settings-tab-btn ${activeTab === tabId ? "is-active" : ""}`}
								onClick={() => setActiveTab(tabId)}
							>
								{t(`settings.tab.${tabId}`)}
							</button>
						))}
					</div>
					<div className="cvh-settings-panel">{renderTabContent(activeTab)}</div>
				</>
			) : (
				<div className="cvh-settings-stack">
					{SETTINGS_TABS.map((tabId) => (
						<div key={tabId}>{renderTabContent(tabId)}</div>
					))}
				</div>
			)}
		</div>
	);
};

export const SettingsApp: React.FC<SettingsAppProps> = ({
	app,
	initialSettings,
	indexedItems,
	pluginVersion,
	systemLanguage,
	onChange,
}) => {
	const [settings, setSettings] = useState<CineVaultSettings>(initialSettings);

	const replaceAll = (next: CineVaultSettings): void => {
		setSettings(next);
		void onChange(next);
	};

	const update = <K extends keyof CineVaultSettings>(
		key: K,
		value: CineVaultSettings[K]
	): void => {
		const next: CineVaultSettings = { ...settings, [key]: value };
		replaceAll(next);
	};

	return (
		<I18nProvider
			language={settings.language}
			currency={settings.currency}
			systemLanguage={systemLanguage}
		>
			<SettingsInner
				app={app}
				settings={settings}
				indexedItems={indexedItems}
				pluginVersion={pluginVersion}
				update={update}
				replaceAll={replaceAll}
			/>
		</I18nProvider>
	);
};
