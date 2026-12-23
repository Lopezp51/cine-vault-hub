import React from "react";
import type {
	CardBadgeVisibility,
	CardGridSizingMode,
	CineVaultSettings,
	MediaItem,
	ViewMode,
} from "../../types/media";
import { useI18n } from "../../i18n/react";
import { MediaCard } from "../../ui/components/MediaCard";
import { SettingCard, SettingRow } from "../components/SettingsPrimitives";

const DEMO_PREVIEW_ITEM: MediaItem = {
	id: "__demo__",
	filePath: "Filmes/Blade Runner 2049 (2017).md",
	fileName: "Blade Runner 2049 (2017)",
	type: "filme",
	title: "Blade Runner 2049",
	year: 2017,
	status: "Assistido",
	favorite: true,
	rating: 9,
	genres: ["Ficção Científica", "Neo-Noir"],
	directors: ["Denis Villeneuve"],
	cast: ["Ryan Gosling", "Harrison Ford"],
	runtimeMin: 164,
	watchCount: 3,
	watchLog: [],
	seenInCinema: true,
	cinemaFormat: "IMAX",
	owned: true,
	mediaFormat: "4K UHD",
	streamingServices: ["Prime Video"],
	tags: [],
	notebookEnabled: false,
	mtime: 0,
	ctime: 0,
};

export interface CardsTabProps {
	settings: CineVaultSettings;
	sampleItem?: MediaItem;
	update: <K extends keyof CineVaultSettings>(key: K, value: CineVaultSettings[K]) => void;
}

export const CardsTab: React.FC<CardsTabProps> = ({ settings, sampleItem, update }) => {
	const { t } = useI18n();
	const previewItem = sampleItem ?? DEMO_PREVIEW_ITEM;

	const toggleBadge = (key: keyof CardBadgeVisibility): void => {
		update("cardBadges", {
			...settings.cardBadges,
			[key]: !settings.cardBadges[key],
		});
	};

	const badgeDefs: Array<{ key: keyof CardBadgeVisibility; labelKey: Parameters<typeof t>[0] }> =
		[
			{ key: "showStatus", labelKey: "settings.badge.status" },
			{ key: "showRating", labelKey: "settings.badge.rating" },
			{ key: "showYear", labelKey: "settings.badge.year" },
			{ key: "showType", labelKey: "settings.badge.type" },
			{ key: "showFavorite", labelKey: "settings.badge.favorite" },
			{ key: "showProgress", labelKey: "settings.badge.progress" },
			{ key: "showOwnedFormat", labelKey: "settings.badge.ownedFormat" },
		];

	return (
		<div className="cvh-settings-stack">
			<SettingCard title={t("settings.tab.cards")}>
				<SettingRow
					name={t("settings.defaultViewMode")}
					desc={t("settings.defaultViewMode.desc")}
					control={
						<select
							className="dropdown"
							value={settings.defaultViewMode}
							onChange={(e) =>
								update("defaultViewMode", e.target.value as ViewMode)
							}
						>
							<option value="poster">{t("view.poster")}</option>
							<option value="wide">{t("view.wide")}</option>
							<option value="compact">{t("view.compact")}</option>
						</select>
					}
				/>

				<SettingRow
					name={t("settings.cardSizingMode")}
					desc={t("settings.cardSizingMode.desc")}
					control={
						<select
							className="dropdown"
							value={settings.cardSizingMode}
							onChange={(e) =>
								update("cardSizingMode", e.target.value as CardGridSizingMode)
							}
						>
							<option value="width">{t("settings.cardSizingMode.width")}</option>
							<option value="columns">{t("settings.cardSizingMode.columns")}</option>
						</select>
					}
				/>

				{settings.cardSizingMode === "width" ? (
					<SettingRow
						name={t("settings.cardWidthPx")}
						control={
							<div className="cvh-range-control">
								<input
									type="range"
									min={130}
									max={280}
									step={5}
									value={settings.cardWidthPx}
									onChange={(e) => update("cardWidthPx", Number(e.target.value))}
								/>
								<span className="cvh-range-val">{settings.cardWidthPx}px</span>
							</div>
						}
					/>
				) : (
					<SettingRow
						name={t("settings.gridColumns")}
						control={
							<div className="cvh-range-control">
								<input
									type="range"
									min={2}
									max={10}
									step={1}
									value={settings.gridColumns}
									onChange={(e) => update("gridColumns", Number(e.target.value))}
								/>
								<span className="cvh-range-val">{settings.gridColumns}</span>
							</div>
						}
					/>
				)}

				<div className="cvh-badges-grid">
					<div className="cvh-setting-name" style={{ gridColumn: "1 / -1" }}>
						{t("settings.badgesTitle")}
					</div>
					{badgeDefs.map((b) => (
						<label key={b.key} className="cvh-field-check">
							<input
								type="checkbox"
								checked={settings.cardBadges[b.key]}
								onChange={() => toggleBadge(b.key)}
							/>
							<span>{t(b.labelKey)}</span>
						</label>
					))}
				</div>
			</SettingCard>

			<SettingCard title={t("settings.livePreview")}>
				<p className="cvh-setting-desc">
					{sampleItem ? t("settings.livePreviewVault") : t("settings.livePreviewDemo")}
				</p>
				<div
					className="cvh-settings-preview-stage"
					style={{
						maxWidth:
							settings.defaultViewMode === "poster"
								? `${Math.max(150, Math.min(260, settings.cardWidthPx))}px`
								: "100%",
					}}
				>
					<MediaCard
						item={previewItem}
						viewMode={settings.defaultViewMode}
						ratingDisplayMode={settings.ratingDisplayMode}
						badges={settings.cardBadges}
						onSelect={() => undefined}
					/>
				</div>
			</SettingCard>
		</div>
	);
};
