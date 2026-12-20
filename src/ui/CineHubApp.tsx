import React, { useState } from "react";
import type { CineVaultSettings, HubTab } from "../types/media";
import { I18nProvider, useI18n } from "../i18n/react";

export interface CineHubAppProps {
	settings: CineVaultSettings;
	systemLanguage?: string;
}

const CineHubInner: React.FC<{ settings: CineVaultSettings }> = ({ settings }) => {
	const { t } = useI18n();
	const [activeTab, setActiveTab] = useState<HubTab>("showcase");

	const tabs: Array<{ id: HubTab; label: string }> = [
		{ id: "showcase", label: t("tabs.showcase") },
		{ id: "library", label: t("tabs.library") },
		{ id: "diary", label: t("tabs.diary") },
		{ id: "lists", label: t("tabs.lists") },
	];

	return (
		<div className="cvh-root">
			<header className="cvh-toolbar">
				<div className="cvh-tabs" role="tablist" aria-label={t("app.title")}>
					{tabs.map((tab) => (
						<button
							key={tab.id}
							type="button"
							role="tab"
							aria-selected={activeTab === tab.id}
							className={`cvh-tab ${activeTab === tab.id ? "is-active" : ""}`}
							onClick={() => setActiveTab(tab.id)}
						>
							{tab.label}
						</button>
					))}
				</div>
				<span className="cvh-badge">{t("empty.badge")}</span>
			</header>

			<main className="cvh-stage">
				<section className="cvh-empty-card">
					<h1 className="cvh-empty-title">{t("empty.heading")}</h1>
					<p className="cvh-empty-subtitle">{t("app.subtitle")}</p>
					<p className="cvh-empty-body">
						{t("empty.body", {
							movies: settings.moviesFolder,
							series: settings.seriesFolder,
							anime: settings.animeFolder,
						})}
					</p>
				</section>
			</main>
		</div>
	);
};

export const CineHubApp: React.FC<CineHubAppProps> = ({ settings, systemLanguage }) => {
	return (
		<I18nProvider
			language={settings.language}
			currency={settings.currency}
			systemLanguage={systemLanguage}
		>
			<CineHubInner settings={settings} />
		</I18nProvider>
	);
};
