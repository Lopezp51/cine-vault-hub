import React from "react";
import type { SettingsTabSectionProps } from "./GeneralTab";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export const LibraryTab: React.FC<SettingsTabSectionProps> = ({ settings, update }) => {
	const { t } = useI18n();

	const folderFields = [
		["moviesFolder", "settings.moviesFolder"],
		["seriesFolder", "settings.seriesFolder"],
		["animeFolder", "settings.animeFolder"],
		["listsFolder", "settings.listsFolder"],
		["assetsFolder", "settings.assetsFolder"],
	] as const;

	return (
		<SettingCard title={t("settings.section.folders")}>
			<SettingRow
				name={t("hierarchy.hideSettingName")}
				desc={t("hierarchy.hideSettingDesc")}
				control={
					<input
						type="checkbox"
						checked={settings.hideChildrenFromLibrary}
						onChange={(e) => update("hideChildrenFromLibrary", e.target.checked)}
					/>
				}
			/>

			<SettingRow
				name={t("settings.organizeByDecade")}
				desc={t("settings.organizeByDecade.desc")}
				control={
					<input
						type="checkbox"
						checked={settings.organizeByDecade}
						onChange={(e) => update("organizeByDecade", e.target.checked)}
					/>
				}
			/>

			{folderFields.map(([field, labelKey]) => (
				<SettingRow
					key={field}
					name={t(labelKey)}
					control={
						<input
							type="text"
							value={settings[field]}
							onChange={(e) => update(field, e.target.value)}
							className="cvh-input"
						/>
					}
				/>
			))}
		</SettingCard>
	);
};
