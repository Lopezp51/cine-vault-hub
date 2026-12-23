import React, { useState } from "react";
import type { SettingsTabSectionProps } from "./GeneralTab";
import { testTmdbConnection } from "../../providers/tmdbProvider";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export const IntegrationsTab: React.FC<SettingsTabSectionProps> = ({ settings, update }) => {
	const { t } = useI18n();
	const [showKey, setShowKey] = useState(false);
	const [testing, setTesting] = useState(false);
	const [testStatus, setTestStatus] = useState<{
		kind: "ok" | "error";
		message: string;
	} | null>(null);

	const handleTestConnection = async (): Promise<void> => {
		if (!settings.tmdbApiKey.trim()) {
			setTestStatus({ kind: "error", message: t("settings.tmdbTestMissing") });
			return;
		}
		setTesting(true);
		setTestStatus(null);
		try {
			const res = await testTmdbConnection(settings.tmdbApiKey);
			if (res.ok) {
				const modeLabel = res.authMode === "v4" ? "Token v4 Bearer" : "API Key v3";
				setTestStatus({
					kind: "ok",
					message: t("settings.tmdbTestOk", { mode: modeLabel }),
				});
			} else {
				setTestStatus({
					kind: "error",
					message: t("settings.tmdbTestFail", {
						reason: res.message ?? "Unknown error",
					}),
				});
			}
		} finally {
			setTesting(false);
		}
	};

	return (
		<SettingCard title={t("settings.section.integrations")}>
			<SettingRow
				name={t("settings.tmdbApiKey")}
				desc={t("settings.tmdbApiKey.desc")}
				control={
					<div className="cvh-tmdb-key-control">
						<input
							type={showKey ? "text" : "password"}
							value={settings.tmdbApiKey}
							placeholder={t("settings.tmdbApiKey.placeholder")}
							onChange={(e) => {
								setTestStatus(null);
								update("tmdbApiKey", e.target.value);
							}}
							className="cvh-input"
						/>
						<button
							type="button"
							className="cvh-btn-ghost cvh-btn-sm"
							onClick={() => setShowKey((v) => !v)}
						>
							{showKey ? t("settings.hideKey") : t("settings.showKey")}
						</button>
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							disabled={testing}
							onClick={() => void handleTestConnection()}
						>
							{testing ? t("settings.tmdbTesting") : t("settings.tmdbTest")}
						</button>
					</div>
				}
			/>

			{testStatus && (
				<p
					className={`cvh-test-status ${testStatus.kind === "ok" ? "is-ok" : "is-error"}`}
				>
					{testStatus.message}
				</p>
			)}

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

			<SettingRow
				name={t("settings.downloadAssetsLocally")}
				desc={t("settings.downloadAssetsLocally.desc", {
					assets: settings.assetsFolder || "assets",
				})}
				control={
					<input
						type="checkbox"
						checked={settings.downloadAssetsLocally}
						onChange={(e) => update("downloadAssetsLocally", e.target.checked)}
					/>
				}
			/>

			<p className="cvh-info-banner">{t("settings.tmdbPhaseNote")}</p>
		</SettingCard>
	);
};
