import React, { useState } from "react";
import type { CineVaultSettings, RatingDisplayMode } from "../types/media";
import type { CurrencyPreference, LanguagePreference } from "../i18n/types";
import { I18nProvider, useI18n } from "../i18n/react";

export interface SettingsAppProps {
	initialSettings: CineVaultSettings;
	systemLanguage?: string;
	onChange: (next: CineVaultSettings) => Promise<void>;
}

const SettingsInner: React.FC<{
	settings: CineVaultSettings;
	update: <K extends keyof CineVaultSettings>(key: K, value: CineVaultSettings[K]) => void;
}> = ({ settings, update }) => {
	const { t } = useI18n();

	return (
		<div className="cvh-settings">
			<h2 className="cvh-settings-title">{t("settings.title")}</h2>

			<section className="cvh-settings-section">
				<h3>{t("settings.section.general")}</h3>

				<div className="cvh-setting-row">
					<div className="cvh-setting-info">
						<div className="cvh-setting-name">{t("settings.language")}</div>
						<div className="cvh-setting-desc">{t("settings.language.desc")}</div>
					</div>
					<select
						className="dropdown"
						value={settings.language}
						onChange={(e) => update("language", e.target.value as LanguagePreference)}
					>
						<option value="auto">{t("settings.language.auto")}</option>
						<option value="pt-BR">Português (BR)</option>
						<option value="en">English</option>
					</select>
				</div>

				<div className="cvh-setting-row">
					<div className="cvh-setting-info">
						<div className="cvh-setting-name">{t("settings.currency")}</div>
						<div className="cvh-setting-desc">{t("settings.currency.desc")}</div>
					</div>
					<select
						className="dropdown"
						value={settings.currency}
						onChange={(e) => update("currency", e.target.value as CurrencyPreference)}
					>
						<option value="auto">{t("settings.currency.auto")}</option>
						<option value="BRL">BRL (R$)</option>
						<option value="USD">USD ($)</option>
						<option value="EUR">EUR (€)</option>
					</select>
				</div>

				<div className="cvh-setting-row">
					<div className="cvh-setting-info">
						<div className="cvh-setting-name">{t("settings.ratingMode")}</div>
						<div className="cvh-setting-desc">{t("settings.ratingMode.desc")}</div>
					</div>
					<select
						className="dropdown"
						value={settings.ratingDisplayMode}
						onChange={(e) =>
							update("ratingDisplayMode", e.target.value as RatingDisplayMode)
						}
					>
						<option value="stars">{t("settings.ratingMode.stars")}</option>
						<option value="ten">{t("settings.ratingMode.ten")}</option>
						<option value="both">{t("settings.ratingMode.both")}</option>
					</select>
				</div>

				<div className="cvh-setting-row">
					<div className="cvh-setting-info">
						<div className="cvh-setting-name">{t("settings.dynamicTheme")}</div>
						<div className="cvh-setting-desc">{t("settings.dynamicTheme.desc")}</div>
					</div>
					<input
						type="checkbox"
						checked={settings.dynamicThemeEnabled}
						onChange={(e) => update("dynamicThemeEnabled", e.target.checked)}
					/>
				</div>
			</section>

			<section className="cvh-settings-section">
				<h3>{t("settings.section.folders")}</h3>

				{(
					[
						["moviesFolder", "settings.moviesFolder"],
						["seriesFolder", "settings.seriesFolder"],
						["animeFolder", "settings.animeFolder"],
						["listsFolder", "settings.listsFolder"],
						["assetsFolder", "settings.assetsFolder"],
					] as const
				).map(([field, labelKey]) => (
					<div key={field} className="cvh-setting-row">
						<div className="cvh-setting-info">
							<div className="cvh-setting-name">{t(labelKey)}</div>
						</div>
						<input
							type="text"
							value={settings[field]}
							onChange={(e) => update(field, e.target.value)}
						/>
					</div>
				))}
			</section>

			<section className="cvh-settings-section">
				<h3>{t("settings.section.integrations")}</h3>

				<div className="cvh-setting-row">
					<div className="cvh-setting-info">
						<div className="cvh-setting-name">{t("settings.tmdbApiKey")}</div>
						<div className="cvh-setting-desc">{t("settings.tmdbApiKey.desc")}</div>
					</div>
					<input
						type="password"
						value={settings.tmdbApiKey}
						placeholder={t("settings.tmdbApiKey.placeholder")}
						onChange={(e) => update("tmdbApiKey", e.target.value)}
					/>
				</div>
			</section>
		</div>
	);
};

export const SettingsApp: React.FC<SettingsAppProps> = ({
	initialSettings,
	systemLanguage,
	onChange,
}) => {
	const [settings, setSettings] = useState<CineVaultSettings>(initialSettings);

	const update = <K extends keyof CineVaultSettings>(
		key: K,
		value: CineVaultSettings[K]
	): void => {
		const next: CineVaultSettings = { ...settings, [key]: value };
		setSettings(next);
		void onChange(next);
	};

	return (
		<I18nProvider
			language={settings.language}
			currency={settings.currency}
			systemLanguage={systemLanguage}
		>
			<SettingsInner settings={settings} update={update} />
		</I18nProvider>
	);
};
