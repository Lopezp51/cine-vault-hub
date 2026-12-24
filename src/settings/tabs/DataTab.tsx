import React, { useRef, useState } from "react";
import { App, Notice } from "obsidian";
import { DEFAULT_SETTINGS, type CineVaultSettings, type MediaItem } from "../../types/media";
import {
	exportCollectionToCsv,
	exportCollectionToJson,
	parseSettingsBackup,
	sanitizeSettingsForBackup,
} from "../../data/settingsHelpers";
import {
	openObsidianGlobalGraph,
	syncObsidianGraphHubs,
} from "../../data/mediaWriter";
import { useI18n } from "../../i18n/react";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

export interface DataTabProps {
	app: App;
	settings: CineVaultSettings;
	items: MediaItem[];
	update: <K extends keyof CineVaultSettings>(key: K, value: CineVaultSettings[K]) => void;
	onReplaceSettings: (next: CineVaultSettings) => void;
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

export const DataTab: React.FC<DataTabProps> = ({
	app,
	settings,
	items,
	update,
	onReplaceSettings,
}) => {
	const { t, locale } = useI18n();
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const [confirmingReset, setConfirmingReset] = useState(false);
	const [syncingGraph, setSyncingGraph] = useState(false);

	const handleSyncGraph = async (): Promise<void> => {
		if (syncingGraph) return;
		setSyncingGraph(true);
		try {
			const res = await syncObsidianGraphHubs(app, items, settings, locale, true);
			new Notice(
				t("graph.syncedNotice", {
					genres: res.genres,
					franchises: res.franchises,
					directors: res.directors,
					created: res.created,
					updated: res.updated,
				})
			);
		} finally {
			setSyncingGraph(false);
		}
	};

	const handleExportJson = (): void => {
		const date = new Date().toISOString().slice(0, 10);
		triggerDownload(
			`cine-vault-collection-${date}.json`,
			exportCollectionToJson(items),
			"application/json;charset=utf-8"
		);
	};

	const handleExportCsv = (): void => {
		const date = new Date().toISOString().slice(0, 10);
		triggerDownload(
			`cine-vault-collection-${date}.csv`,
			exportCollectionToCsv(items),
			"text/csv;charset=utf-8"
		);
	};

	const handleDownloadBackup = (): void => {
		const date = new Date().toISOString().slice(0, 10);
		const safe = sanitizeSettingsForBackup(settings);
		triggerDownload(
			`cine-vault-settings-${date}.json`,
			JSON.stringify(safe, null, 2),
			"application/json;charset=utf-8"
		);
	};

	const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
		const file = e.target.files?.[0];
		if (!file) return;
		const text = await file.text();
		const parsed = parseSettingsBackup(text, settings);
		e.target.value = "";
		if (!parsed) {
			new Notice(t("settings.backupInvalid"));
			return;
		}
		onReplaceSettings(parsed);
		new Notice(t("settings.backupRestored"));
	};

	const handleReset = (): void => {
		if (!confirmingReset) {
			setConfirmingReset(true);
			return;
		}
		setConfirmingReset(false);
		onReplaceSettings({
			...DEFAULT_SETTINGS,
			cardBadges: { ...DEFAULT_SETTINGS.cardBadges },
			tmdbApiKey: settings.tmdbApiKey,
		});
		new Notice(t("settings.saved"));
	};

	return (
		<div className="cvh-settings-stack">
			<SettingCard title={t("graph.settingsTitle")}>
				<p className="cvh-setting-desc">{t("graph.settingsDesc")}</p>
				<SettingRow
					name={t("graph.folder")}
					desc={t("graph.folderDesc")}
					control={
						<input
							type="text"
							className="cvh-input"
							value={settings.graphHubsFolder}
							onChange={(e) => update("graphHubsFolder", e.target.value)}
						/>
					}
				/>
				<SettingRow
					name={t("graph.syncGenres")}
					desc={t("graph.syncGenresDesc")}
					control={
						<input
							type="checkbox"
							checked={settings.graphSyncGenres}
							onChange={(e) => update("graphSyncGenres", e.target.checked)}
						/>
					}
				/>
				<SettingRow
					name={t("graph.syncFranchises")}
					desc={t("graph.syncFranchisesDesc")}
					control={
						<input
							type="checkbox"
							checked={settings.graphSyncFranchises}
							onChange={(e) => update("graphSyncFranchises", e.target.checked)}
						/>
					}
				/>
				<SettingRow
					name={t("graph.syncDirectors")}
					desc={t("graph.syncDirectorsDesc")}
					control={
						<input
							type="checkbox"
							checked={settings.graphSyncDirectors}
							onChange={(e) => update("graphSyncDirectors", e.target.checked)}
						/>
					}
				/>
				<div className="cvh-btn-row">
					<button
						type="button"
						className="cvh-btn-primary"
						disabled={syncingGraph}
						onClick={() => void handleSyncGraph()}
					>
						{syncingGraph ? t("graph.syncing") : t("graph.syncButton")}
					</button>
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={() => openObsidianGlobalGraph(app)}
					>
						{t("graph.openButton")}
					</button>
				</div>
			</SettingCard>

			<SettingCard title={t("settings.exportTitle")}>
				<p className="cvh-setting-desc">{t("settings.exportDesc")}</p>
				<div className="cvh-btn-row">
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={handleExportJson}
					>
						{t("settings.exportJson")} ({items.length})
					</button>
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={handleExportCsv}
					>
						{t("settings.exportCsv")} ({items.length})
					</button>
				</div>
			</SettingCard>

			<SettingCard title={t("settings.backupTitle")}>
				<p className="cvh-setting-desc">{t("settings.backupDesc")}</p>
				<div className="cvh-btn-row">
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={handleDownloadBackup}
					>
						{t("settings.backupDownload")}
					</button>
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={() => fileInputRef.current?.click()}
					>
						{t("settings.backupRestore")}
					</button>
					<button
						type="button"
						className={
							confirmingReset
								? "cvh-btn-secondary is-danger-confirm"
								: "cvh-btn-ghost"
						}
						onClick={handleReset}
						onBlur={() => setConfirmingReset(false)}
					>
						{confirmingReset ? t("settings.resetConfirm") : t("settings.resetDefaults")}
					</button>
					<input
						ref={fileInputRef}
						type="file"
						accept="application/json,.json"
						style={{ display: "none" }}
						onChange={(e) => void handleRestoreFile(e)}
					/>
				</div>
			</SettingCard>
		</div>
	);
};
