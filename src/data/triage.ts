import type { MediaEditableFields, MediaItem, WatchStatus } from "../types/media";

export type TriagePresetId = "unrated" | "watchlist" | "no_genres" | "incomplete" | "all";

export interface TriageQueueStats {
	unrated: number;
	watchlist: number;
	noGenres: number;
	incomplete: number;
	all: number;
}

export interface TriageUndoItem {
	filePath: string;
	before: Partial<MediaEditableFields>;
	after: Partial<MediaEditableFields>;
}

export interface TriageUndoEntry {
	id: string;
	label: string;
	changes: TriageUndoItem[];
	timestamp: number;
}

export type TriageAction =
	| { kind: "setStatus"; status: WatchStatus; todayIso?: string }
	| { kind: "setRating"; rating: number | undefined }
	| { kind: "setFavorite"; favorite: boolean }
	| { kind: "setOwned"; owned: boolean }
	| { kind: "setCinema"; seenInCinema: boolean; cinemaFormat?: string }
	| { kind: "addTag"; tag: string }
	| { kind: "addGenre"; genre: string }
	| { kind: "setFranchise"; franchise: string };

export type TriageMissingField = "genres" | "directors" | "runtime" | "poster";

export function isItemUnratedWatched(item: MediaItem): boolean {
	return item.status === "Assistido" && item.rating === undefined;
}

export function getItemMissingMetadataFields(item: MediaItem): TriageMissingField[] {
	const missing: TriageMissingField[] = [];
	if (item.genres.length === 0) missing.push("genres");
	if (item.directors.length === 0) missing.push("directors");
	if (item.runtimeMin === undefined) missing.push("runtime");
	if (!item.poster) missing.push("poster");
	return missing;
}

export function isItemMissingMetadata(item: MediaItem): boolean {
	return getItemMissingMetadataFields(item).length > 0;
}

/**
 * Picks the most actionable non-empty triage preset when opening the modal so
 * the user does not land on an empty queue while other queues still have items.
 */
export function pickInitialTriagePreset(stats: TriageQueueStats): TriagePresetId {
	if (stats.unrated > 0) return "unrated";
	if (stats.incomplete > 0) return "incomplete";
	if (stats.noGenres > 0) return "no_genres";
	if (stats.watchlist > 0) return "watchlist";
	return "all";
}

export function computeTriageStats(items: MediaItem[]): TriageQueueStats {
	let unrated = 0;
	let watchlist = 0;
	let noGenres = 0;
	let incomplete = 0;
	for (const item of items) {
		if (isItemUnratedWatched(item)) unrated += 1;
		if (item.status === "Watchlist") watchlist += 1;
		if (item.genres.length === 0) noGenres += 1;
		if (isItemMissingMetadata(item)) incomplete += 1;
	}
	return {
		unrated,
		watchlist,
		noGenres,
		incomplete,
		all: items.length,
	};
}

export function buildTriageQueue(
	items: MediaItem[],
	preset: TriagePresetId,
	searchQuery = ""
): MediaItem[] {
	const q = searchQuery.trim().toLowerCase();
	const filtered = items.filter((item) => {
		if (preset === "unrated" && !isItemUnratedWatched(item)) return false;
		if (preset === "watchlist" && item.status !== "Watchlist") return false;
		if (preset === "no_genres" && item.genres.length > 0) return false;
		if (preset === "incomplete" && !isItemMissingMetadata(item)) return false;
		if (q) {
			const hay = `${item.title} ${item.originalTitle ?? ""} ${item.year ?? ""} ${item.franchise ?? ""} ${item.directors.join(" ")} ${item.genres.join(" ")}`.toLowerCase();
			if (!hay.includes(q)) return false;
		}
		return true;
	});

	return [...filtered].sort((a, b) => {
		const aDate = a.lastWatched ?? "";
		const bDate = b.lastWatched ?? "";
		if (aDate !== bDate) return bDate.localeCompare(aDate);
		if (a.mtime !== b.mtime) return b.mtime - a.mtime;
		return a.title.localeCompare(b.title);
	});
}

function buildSingleChange(item: MediaItem, action: TriageAction): TriageUndoItem | null {
	switch (action.kind) {
		case "setStatus": {
			const after: Partial<MediaEditableFields> = { status: action.status };
			const before: Partial<MediaEditableFields> = { status: item.status };
			let changed = item.status !== action.status;

			if (action.status === "Assistido") {
				if (item.watchCount <= 0) {
					before.watchCount = item.watchCount;
					after.watchCount = 1;
					changed = true;
				}
				if (action.todayIso && !item.lastWatched) {
					before.lastWatched = item.lastWatched;
					after.lastWatched = action.todayIso;
					changed = true;
				}
				if (action.todayIso && !item.firstWatched) {
					before.firstWatched = item.firstWatched;
					after.firstWatched = item.lastWatched || action.todayIso;
					changed = true;
				}
			}

			return changed ? { filePath: item.filePath, before, after } : null;
		}
		case "setRating": {
			if (item.rating === action.rating) return null;
			return {
				filePath: item.filePath,
				before: { rating: item.rating },
				after: { rating: action.rating },
			};
		}
		case "setFavorite": {
			if (item.favorite === action.favorite) return null;
			return {
				filePath: item.filePath,
				before: { favorite: item.favorite },
				after: { favorite: action.favorite },
			};
		}
		case "setOwned": {
			if (item.owned === action.owned) return null;
			return {
				filePath: item.filePath,
				before: { owned: item.owned },
				after: { owned: action.owned },
			};
		}
		case "setCinema": {
			const cleanFmt = action.cinemaFormat?.trim() || undefined;
			const formatChanged =
				action.seenInCinema && cleanFmt !== undefined && item.cinemaFormat !== cleanFmt;
			if (item.seenInCinema === action.seenInCinema && !formatChanged) return null;

			const before: Partial<MediaEditableFields> = {
				seenInCinema: item.seenInCinema,
				cinemaFormat: item.cinemaFormat,
			};
			const after: Partial<MediaEditableFields> = {
				seenInCinema: action.seenInCinema,
				cinemaFormat: action.seenInCinema ? cleanFmt ?? item.cinemaFormat : undefined,
			};
			return { filePath: item.filePath, before, after };
		}
		case "addTag": {
			const clean = action.tag.trim().replace(/^#+/, "");
			if (!clean) return null;
			if (item.tags.some((tg) => tg.toLowerCase() === clean.toLowerCase())) return null;
			return {
				filePath: item.filePath,
				before: { tags: [...item.tags] },
				after: { tags: [...item.tags, clean] },
			};
		}
		case "addGenre": {
			const clean = action.genre.trim();
			if (!clean) return null;
			if (item.genres.some((g) => g.toLowerCase() === clean.toLowerCase())) return null;
			return {
				filePath: item.filePath,
				before: { genres: [...item.genres] },
				after: { genres: [...item.genres, clean] },
			};
		}
		case "setFranchise": {
			const clean = action.franchise.trim() || undefined;
			if ((item.franchise ?? undefined) === clean) return null;
			return {
				filePath: item.filePath,
				before: { franchise: item.franchise },
				after: { franchise: clean },
			};
		}
	}
}

export function buildReversibleTriageChanges(
	targets: MediaItem[],
	action: TriageAction
): TriageUndoItem[] {
	const changes: TriageUndoItem[] = [];
	for (const item of targets) {
		const change = buildSingleChange(item, action);
		if (change) changes.push(change);
	}
	return changes;
}

export function pushUndoEntry(
	stack: readonly TriageUndoEntry[],
	entry: TriageUndoEntry,
	maxSize = 50
): TriageUndoEntry[] {
	if (entry.changes.length === 0) return [...stack];
	const next = [...stack, entry];
	return next.length > maxSize ? next.slice(next.length - maxSize) : next;
}

export function popUndoEntry(stack: readonly TriageUndoEntry[]): {
	entry: TriageUndoEntry | null;
	rest: TriageUndoEntry[];
} {
	if (stack.length === 0) return { entry: null, rest: [] };
	const entry = stack[stack.length - 1];
	return { entry, rest: stack.slice(0, -1) };
}

/**
 * Pure Shift+Click range selection helper for batch triage tables.
 */
export function computeShiftRangeSelection(
	orderedIds: readonly string[],
	anchorId: string | null,
	targetId: string,
	currentSelected: ReadonlySet<string>,
	shiftKey: boolean
): Set<string> {
	const next = new Set(currentSelected);
	if (shiftKey && anchorId) {
		const a = orderedIds.indexOf(anchorId);
		const b = orderedIds.indexOf(targetId);
		if (a !== -1 && b !== -1) {
			const start = Math.min(a, b);
			const end = Math.max(a, b);
			for (let i = start; i <= end; i += 1) {
				next.add(orderedIds[i]);
			}
			return next;
		}
	}
	if (next.has(targetId)) {
		next.delete(targetId);
	} else {
		next.add(targetId);
	}
	return next;
}
