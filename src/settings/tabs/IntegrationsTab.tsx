import React from "react";
import type { SettingsTabSectionProps } from "./GeneralTab";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export const IntegrationsTab: React.FC<SettingsTabSectionProps> = ({ settings, update }) => {
	const { t } = useI18n();

	return (
		<SettingCard title={t("settings.section.integrations")}>
			<SettingRow
				name={t("settings.tmdbApiKey")}
				desc={t("settings.tmdbApiKey.desc")}
				control={
					<input
						type="password"
						value={settings.tmdbApiKey}
						placeholder={t("settings.tmdbApiKey.placeholder")}
						onChange={(e) => update("tmdbApiKey", e.target.value)}
						className="cvh-input"
					/>
				}
			/>

			<SettingRow
				name={t("settings.tmdbLanguage")}
				desc={t("settings.tmdbLanguage.desc")}
				control={
					<input
						type="text"
						value={settings.tmdbLanguage}
						onChange={(e) => update("tmdbLanguage", e.target.value)}
						className="cvh-input"
					/>
				}
			/>

			<SettingRow
				name={t("settings.tmdbRegion")}
				desc={t("settings.tmdbRegion.desc")}
				control={
					<input
						type="text"
						value={settings.tmdbRegion}
						onChange={(e) => update("tmdbRegion", e.target.value)}
						className="cvh-input"
					/>
				}
			/>

			<p className="cvh-info-banner">{t("settings.tmdbPhaseNote")}</p>
		</SettingCard>
	);
};
