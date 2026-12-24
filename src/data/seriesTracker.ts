import {
	isEpisodicType,
	type MediaEditableFields,
	type MediaItem,
} from "../types/media";

export interface FranchiseOption {
	name: string;
	count: number;
	watched: number;
}

export interface FranchiseSummary {
	name: string;
	total: number;
	watched: number;
	watching: number;
	watchlist: number;
	completionPct: number;
	avgRating: number | null;
	totalRuntimeMin: number;
	chronological: MediaItem[];
}

/**
 * Computes a clean patch for incrementing or decrementing episode progress (`+1 ep` / `-1 ep`).
 * Automatically promotes status to `Assistindo` when starting and to `Assistido` on completion.
 */
export function buildEpisodeDeltaPatch(
	item: MediaItem,
	delta: number,
	todayIso: string
): Partial<MediaEditableFields> {
	if (!isEpisodicType(item.type) || delta === 0) return {};

	const currentWatched = Math.max(0, Math.round(item.episodesWatched ?? 0));
	const total =
		item.episodesTotal !== undefined && item.episodesTotal > 0
			? Math.round(item.episodesTotal)
			: undefined;

	let nextWatched = Math.max(0, currentWatched + Math.round(delta));
	if (total !== undefined) {
		nextWatched = Math.min(total, nextWatched);
	}
	if (nextWatched === currentWatched) return {};

	const patch: Partial<MediaEditableFields> = {
		episodesWatched: nextWatched,
	};

	if (item.currentEpisode !== undefined) {
		patch.currentEpisode = Math.max(0, item.currentEpisode + Math.round(delta));
	}

	if (total !== undefined && nextWatched >= total) {
		patch.status = "Assistido";
		if (item.seasonsTotal && item.seasonsTotal > 0) {
			patch.seasonsWatched = item.seasonsTotal;
		}
		if (item.watchCount <= 0) {
			patch.watchCount = 1;
		}
		if (!item.firstWatched) {
			patch.firstWatched = todayIso;
		}
		patch.lastWatched = todayIso;
	} else if (
		delta > 0 &&
		(item.status === "Watchlist" || item.status === "Pausado" || item.status === "Biblioteca")
	) {
		patch.status = "Assistindo";
	} else if (delta < 0 && item.status === "Assistido" && total !== undefined && nextWatched < total) {
		patch.status = "Assistindo";
	}

	return patch;
}

export function extractAvailableFranchises(items: MediaItem[]): FranchiseOption[] {
	const map = new Map<string, { name: string; count: number; watched: number }>();

	for (const item of items) {
		const raw = (item.franchise ?? "").trim();
		if (!raw) continue;
		const key = raw.toLowerCase();
		const isDone = item.status === "Assistido" || item.status === "Em Dia";
		const existing = map.get(key);
		if (existing) {
			existing.count += 1;
			if (isDone) existing.watched += 1;
		} else {
			map.set(key, { name: raw, count: 1, watched: isDone ? 1 : 0 });
		}
	}

	return Array.from(map.values()).sort((a, b) => {
		if (b.count !== a.count) return b.count - a.count;
		return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
	});
}

export function computeFranchiseSummary(
	items: MediaItem[],
	franchiseName: string
): FranchiseSummary | null {
	const key = franchiseName.trim().toLowerCase();
	if (!key) return null;

	const matched = items.filter(
		(item) => (item.franchise ?? "").trim().toLowerCase() === key
	);
	if (matched.length === 0) return null;

	let watched = 0;
	let watching = 0;
	let watchlist = 0;
	let ratingSum = 0;
	let ratingCount = 0;
	let totalRuntimeMin = 0;

	for (const item of matched) {
		if (item.status === "Assistido" || item.status === "Em Dia") watched += 1;
		else if (item.status === "Assistindo") watching += 1;
		else if (item.status === "Watchlist") watchlist += 1;

		if (item.rating !== undefined) {
			ratingSum += item.rating;
			ratingCount += 1;
		}
		if (item.runtimeMin && item.runtimeMin > 0) {
			totalRuntimeMin += item.runtimeMin;
		}
	}

	const chronological = [...matched].sort(
		(a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title)
	);

	return {
		name: matched[0].franchise ?? franchiseName,
		total: matched.length,
		watched,
		watching,
		watchlist,
		completionPct: Math.round((watched / matched.length) * 100),
		avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
		totalRuntimeMin,
		chronological,
	};
}
