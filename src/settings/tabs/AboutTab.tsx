import React from "react";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export interface AboutTabProps {
	version: string;
	indexedCount: number;
}

export const AboutTab: React.FC<AboutTabProps> = ({ version, indexedCount }) => {
	const { t } = useI18n();

	return (
		<SettingCard title={t("settings.tab.about")}>
			<SettingRow
				name={t("settings.about.version")}
				control={<span className="cvh-badge">v{version}</span>}
			/>
			<SettingRow
				name={t("settings.about.indexed")}
				control={<span className="cvh-badge">{indexedCount}</span>}
			/>
			<p className="cvh-info-banner">{t("settings.about.philosophy")}</p>
		</SettingCard>
	);
};
