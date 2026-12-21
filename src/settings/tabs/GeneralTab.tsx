import React from "react";
import type { CineVaultSettings, RatingDisplayMode } from "../../types/media";
import type { CurrencyPreference, LanguagePreference } from "../../i18n/types";
import { CATEGORY_THEME_PREVIEW_ITEMS } from "../../data/categoryTheme";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export interface SettingsTabSectionProps {
	settings: CineVaultSettings;
	update: <K extends keyof CineVaultSettings>(key: K, value: CineVaultSettings[K]) => void;
}

export const GeneralTab: React.FC<SettingsTabSectionProps> = ({ settings, update }) => {
	const { t, mediaTypeLabel } = useI18n();

	return (
		<SettingCard title={t("settings.section.general")}>
			<SettingRow
				name={t("settings.language")}
				desc={t("settings.language.desc")}
				control={
					<select
						className="dropdown"
						value={settings.language}
						onChange={(e) => update("language", e.target.value as LanguagePreference)}
					>
						<option value="auto">{t("settings.language.auto")}</option>
						<option value="pt-BR">Português (BR)</option>
						<option value="en">English</option>
					</select>
				}
			/>

			<SettingRow
				name={t("settings.currency")}
				desc={t("settings.currency.desc")}
				control={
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
				}
			/>

			<SettingRow
				name={t("settings.ratingMode")}
				desc={t("settings.ratingMode.desc")}
				control={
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
				}
			/>

			<SettingRow
				name={t("settings.dynamicTheme")}
				desc={t("settings.dynamicTheme.desc")}
				control={
					<input
						type="checkbox"
						checked={settings.dynamicThemeEnabled}
						onChange={(e) => update("dynamicThemeEnabled", e.target.checked)}
					/>
				}
			/>

			<SettingRow
				name={t("settings.liveNotebook")}
				desc={t("settings.liveNotebook.desc")}
				control={
					<input
						type="checkbox"
						checked={settings.liveNotebookFeatureEnabled}
						onChange={(e) => update("liveNotebookFeatureEnabled", e.target.checked)}
					/>
				}
			/>

			<SettingRow
				name={t("settings.modalBannerHeight")}
				desc={t("settings.modalBannerHeight.desc")}
				control={
					<div className="cvh-range-control">
						<input
							type="range"
							min={100}
							max={380}
							step={10}
							value={settings.modalBannerHeightPx}
							onChange={(e) =>
								update("modalBannerHeightPx", Number(e.target.value))
							}
						/>
						<span className="cvh-range-val">{settings.modalBannerHeightPx}px</span>
					</div>
				}
			/>

			<div className="cvh-theme-swatch-block">
				<span className="cvh-setting-desc">{t("settings.themePreview")}</span>
				<div className="cvh-theme-swatches">
					{CATEGORY_THEME_PREVIEW_ITEMS.map((item) => (
						<span key={item.id} className="cvh-theme-swatch">
							<span
								className="cvh-swatch-dot"
								style={{
									background: `linear-gradient(135deg, ${item.accent}, ${item.secondary})`,
								}}
							/>
							<span>{mediaTypeLabel(item.id)}</span>
						</span>
					))}
				</div>
			</div>
		</SettingCard>
	);
};
