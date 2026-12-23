import React, { useRef, useState } from "react";
import { Notice } from "obsidian";
import { DEFAULT_SETTINGS, type CineVaultSettings, type MediaItem } from "../../types/media";
import {
	exportCollectionToCsv,
	exportCollectionToJson,
	parseSettingsBackup,
	sanitizeSettingsForBackup,
} from "../../data/settingsHelpers";
import { useI18n } from "../../i18n/react";
import { SettingCard } from "../components/SettingsPrimitives";

export interface DataTabProps {
	settings: CineVaultSettings;
	items: MediaItem[];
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

export const DataTab: React.FC<DataTabProps> = ({ settings, items, onReplaceSettings }) => {
	const { t } = useI18n();
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const [confirmingReset, setConfirmingReset] = useState(false);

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
