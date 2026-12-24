import {
	isEpisodicType,
	type ChildFilterMode,
	type ConcreteMediaEntryType,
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
	childCount: number;
	chronological: MediaItem[];
}

export function isChildEntry(
	item: Pick<MediaItem, "entryType" | "parentMedia">
): boolean {
	return Boolean(item.entryType) || Boolean(item.parentMedia?.trim());
}

/**
 * Normalizes a wikilink (`[[Path/Note|Alias]]`), file path (`Animes/Attack on Titan (2013).md`),
 * note stem, or title into a comparable lowercase key without diacritics.
 */
export function normalizeMediaLinkKey(ref: string | undefined): string {
	let s = String(ref ?? "").trim();
	if (!s) return "";
	const wiki = s.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
	if (wiki) s = wiki[1].trim();
	s = s.replace(/\\/g, "/");
	if (s.includes("/")) {
		s = s.split("/").pop() ?? s;
	}
	s = s.replace(/\.md$/i, "").trim();
	return s
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\s+/g, " ");
}

export function formatParentMediaWikilink(
	item: Pick<MediaItem, "fileName" | "title">
): string {
	const stem = item.fileName.replace(/\.md$/i, "").trim() || item.title.trim();
	return stem ? `[[${stem}]]` : "";
}

export function resolveParentMedia(
	child: Pick<MediaItem, "parentMedia" | "filePath">,
	allItems: MediaItem[]
): MediaItem | null {
	const targetKey = normalizeMediaLinkKey(child.parentMedia);
	if (!targetKey) return null;

	for (const candidate of allItems) {
		if (candidate.filePath === child.filePath) continue;
		if (normalizeMediaLinkKey(candidate.fileName) === targetKey) {
			return candidate;
		}
	}

	for (const candidate of allItems) {
		if (candidate.filePath === child.filePath) continue;
		if (normalizeMediaLinkKey(candidate.title) === targetKey) {
			return candidate;
		}
	}

	return null;
}

const ENTRY_TYPE_SORT_RANK: Record<ConcreteMediaEntryType, number> = {
	season: 1,
	part: 2,
	movie: 3,
	ova: 4,
	special: 5,
};

export function getChildrenForParent(
	parent: Pick<MediaItem, "filePath" | "fileName" | "title">,
	allItems: MediaItem[]
): MediaItem[] {
	const stemKey = normalizeMediaLinkKey(parent.fileName);
	const titleKey = normalizeMediaLinkKey(parent.title);
	if (!stemKey && !titleKey) return [];

	return allItems
		.filter((candidate) => {
			if (candidate.filePath === parent.filePath) return false;
			if (!candidate.parentMedia?.trim()) return false;
			const refKey = normalizeMediaLinkKey(candidate.parentMedia);
			return refKey === stemKey || (titleKey.length > 0 && refKey === titleKey);
		})
		.sort((a, b) => {
			const aSeason =
				a.seasonNumber !== undefined && a.seasonNumber > 0 ? a.seasonNumber : 9999;
			const bSeason =
				b.seasonNumber !== undefined && b.seasonNumber > 0 ? b.seasonNumber : 9999;
			if (aSeason !== bSeason) return aSeason - bSeason;

			const aRank = a.entryType ? ENTRY_TYPE_SORT_RANK[a.entryType] : 9;
			const bRank = b.entryType ? ENTRY_TYPE_SORT_RANK[b.entryType] : 9;
			if (aRank !== bRank) return aRank - bRank;

			const aYear = a.year ?? 9999;
			const bYear = b.year ?? 9999;
			if (aYear !== bYear) return aYear - bYear;

			return a.title.localeCompare(b.title);
		});
}

export function buildChildCountMap(allItems: MediaItem[]): Map<string, number> {
	const countsByKey = new Map<string, number>();
	for (const item of allItems) {
		if (!item.parentMedia?.trim()) continue;
		const key = normalizeMediaLinkKey(item.parentMedia);
		if (!key) continue;
		countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
	}

	const result = new Map<string, number>();
	for (const item of allItems) {
		if (isChildEntry(item)) continue;
		const stemKey = normalizeMediaLinkKey(item.fileName);
		const titleKey = normalizeMediaLinkKey(item.title);
		const count =
			(countsByKey.get(stemKey) ?? 0) +
			(titleKey && titleKey !== stemKey ? (countsByKey.get(titleKey) ?? 0) : 0);
		if (count > 0) {
			result.set(item.id, count);
		}
	}
	return result;
}

export function matchesChildVisibility(
	item: Pick<MediaItem, "entryType" | "parentMedia">,
	childFilter: ChildFilterMode | undefined,
	hideChildrenFromLibrary: boolean
): boolean {
	const child = isChildEntry(item);
	if (childFilter === "only") return child;
	if (childFilter === "include") return true;
	return hideChildrenFromLibrary ? !child : true;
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

export function extractAvailableFranchises(
	items: MediaItem[],
	excludeChildren = false
): FranchiseOption[] {
	const map = new Map<string, { name: string; count: number; watched: number }>();

	for (const item of items) {
		if (excludeChildren && isChildEntry(item)) continue;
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
	franchiseName: string,
	excludeChildren = false
): FranchiseSummary | null {
	const key = franchiseName.trim().toLowerCase();
	if (!key) return null;

	const allMatched = items.filter(
		(item) => (item.franchise ?? "").trim().toLowerCase() === key
	);
	if (allMatched.length === 0) return null;

	let childCount = 0;
	for (const item of allMatched) {
		if (isChildEntry(item)) childCount += 1;
	}

	const matched = excludeChildren
		? allMatched.filter((item) => !isChildEntry(item))
		: allMatched;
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
		name: allMatched[0].franchise ?? franchiseName,
		total: matched.length,
		watched,
		watching,
		watchlist,
		completionPct: Math.round((watched / matched.length) * 100),
		avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
		totalRuntimeMin,
		childCount,
		chronological,
	};
}
