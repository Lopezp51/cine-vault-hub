import {
	DEFAULT_CARD_BADGES,
	DEFAULT_SETTINGS,
	type CardBadgeVisibility,
	type CineVaultSettings,
	type MediaItem,
} from "../types/media";
import { toStars } from "./rating";

export type SanitizedSettingsBackup = Omit<CineVaultSettings, "tmdbApiKey">;

export function mergeWithDefaultSettings(
	raw: Partial<CineVaultSettings> | null | undefined
): CineVaultSettings {
	const src = raw ?? {};
	const mergedBadges: CardBadgeVisibility = {
		...DEFAULT_CARD_BADGES,
		...(src.cardBadges ?? {}),
	};
	return {
		...DEFAULT_SETTINGS,
		...src,
		cardBadges: mergedBadges,
	};
}

/**
 * Strips sensitive API keys before exporting settings backup JSON.
 */
export function sanitizeSettingsForBackup(settings: CineVaultSettings): SanitizedSettingsBackup {
	const { tmdbApiKey: _omit, ...safe } = settings;
	return {
		...safe,
		cardBadges: { ...settings.cardBadges },
	};
}

export function parseSettingsBackup(
	jsonText: string,
	currentSettings: CineVaultSettings
): CineVaultSettings | null {
	try {
		const parsed: unknown = JSON.parse(jsonText);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		const rec = parsed as Partial<CineVaultSettings>;
		const merged = mergeWithDefaultSettings(rec);
		// Always preserve local API key instead of overwriting from external backup.
		merged.tmdbApiKey = currentSettings.tmdbApiKey;
		return merged;
	} catch {
		return null;
	}
}

export function exportCollectionToJson(items: MediaItem[]): string {
	const payload = items.map((item) => ({
		filePath: item.filePath,
		type: item.type,
		title: item.title,
		originalTitle: item.originalTitle,
		year: item.year,
		status: item.status,
		favorite: item.favorite,
		stars: toStars(item.rating),
		rating: item.rating,
		genres: item.genres,
		directors: item.directors,
		cast: item.cast,
		runtimeMin: item.runtimeMin,
		franchise: item.franchise,
		seasonsWatched: item.seasonsWatched,
		seasonsTotal: item.seasonsTotal,
		episodesWatched: item.episodesWatched,
		episodesTotal: item.episodesTotal,
		watchCount: item.watchCount,
		firstWatched: item.firstWatched,
		lastWatched: item.lastWatched,
		owned: item.owned,
		mediaFormat: item.mediaFormat,
		edition: item.edition,
		purchaseDate: item.purchaseDate,
		pricePaid: item.pricePaid,
		priceOriginal: item.priceOriginal,
		store: item.store,
		streamingServices: item.streamingServices,
		tmdbId: item.tmdbId,
		imdbId: item.imdbId,
		letterboxdUri: item.letterboxdUri,
		tags: item.tags,
	}));
	return JSON.stringify(payload, null, 2);
}

function escapeCsvCell(value: unknown): string {
	if (value === undefined || value === null) return "";
	const str = Array.isArray(value) ? value.join("; ") : String(value);
	if (/[",\r\n]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

export function exportCollectionToCsv(items: MediaItem[]): string {
	const headers = [
		"Title",
		"Original Title",
		"Type",
		"Year",
		"Status",
		"Favorite",
		"Stars (0.5-5)",
		"Genres",
		"Directors",
		"Runtime (min)",
		"Franchise",
		"Episodes Watched",
		"Episodes Total",
		"Watch Count",
		"Last Watched",
		"Owned",
		"Format",
		"Price Paid",
		"Price Original",
		"Store",
		"Streaming",
		"File Path",
	];

	const rows = items.map((item) =>
		[
			item.title,
			item.originalTitle,
			item.type,
			item.year,
			item.status,
			item.favorite ? "true" : "false",
			toStars(item.rating),
			item.genres,
			item.directors,
			item.runtimeMin,
			item.franchise,
			item.episodesWatched,
			item.episodesTotal,
			item.watchCount,
			item.lastWatched,
			item.owned ? "true" : "false",
			item.mediaFormat,
			item.pricePaid,
			item.priceOriginal,
			item.store,
			item.streamingServices,
			item.filePath,
		]
			.map(escapeCsvCell)
			.join(",")
	);

	return `\uFEFF${headers.join(",")}\n${rows.join("\n")}`;
}
