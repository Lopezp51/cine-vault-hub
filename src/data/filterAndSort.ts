import {
	CONCRETE_MEDIA_TYPES,
	type ChildFilterMode,
	type ConcreteMediaType,
	type MediaItem,
	type MediaSortKey,
	type MediaTypeId,
	type WatchStatus,
} from "../types/media";
import { matchesChildVisibility } from "./seriesTracker";

export type DockSourceKind = "streaming" | "format";

export interface DockTypeEntry {
	id: ConcreteMediaType;
	count: number;
}

export interface DockSourceEntry {
	key: string; // e.g. "streaming:Netflix" or "format:4K UHD"
	label: string;
	kind: DockSourceKind;
	count: number;
}

export type RuntimeBucketId = "short" | "standard" | "long" | "epic" | "unknown";

export interface MediaFilterState {
	type: MediaTypeId;
	source: string | null;
	status: WatchStatus | "all";
	genre: string | "all";
	franchise: string | "all";
	decade: string | "all";
	releaseYear: number | null;
	runtimeBucket: RuntimeBucketId | "all";
	onlyFavorites: boolean;
	onlyOwned: boolean;
	onlyCinema: boolean;
	onlyOwnedUnwatched: boolean;
	childFilter?: ChildFilterMode;
	minRating: number;
	exactRating: number | null;
	searchQuery: string;
	sortBy: MediaSortKey;
}

export const DEFAULT_FILTER_STATE: MediaFilterState = {
	type: "all",
	source: null,
	status: "all",
	genre: "all",
	franchise: "all",
	decade: "all",
	releaseYear: null,
	runtimeBucket: "all",
	onlyFavorites: false,
	onlyOwned: false,
	onlyCinema: false,
	onlyOwnedUnwatched: false,
	childFilter: "default",
	minRating: 0,
	exactRating: null,
	searchQuery: "",
	sortBy: "last_watched",
};

export function hasActiveFilters(state: MediaFilterState): boolean {
	return (
		state.type !== "all" ||
		state.source !== null ||
		state.status !== "all" ||
		state.genre !== "all" ||
		state.franchise !== "all" ||
		state.decade !== "all" ||
		state.releaseYear !== null ||
		state.runtimeBucket !== "all" ||
		state.onlyFavorites ||
		state.onlyOwned ||
		state.onlyCinema ||
		state.onlyOwnedUnwatched ||
		(state.childFilter !== undefined && state.childFilter !== "default") ||
		state.minRating > 0 ||
		state.exactRating !== null ||
		state.searchQuery.trim().length > 0
	);
}

export function classifyRuntimeBucket(runtimeMin?: number): RuntimeBucketId {
	if (typeof runtimeMin !== "number" || !Number.isFinite(runtimeMin) || runtimeMin <= 0) {
		return "unknown";
	}
	if (runtimeMin < 90) return "short";
	if (runtimeMin <= 130) return "standard";
	if (runtimeMin <= 170) return "long";
	return "epic";
}

export function buildDockLevel1(items: MediaItem[]): {
	total: number;
	nonEmpty: DockTypeEntry[];
	empty: DockTypeEntry[];
	all: DockTypeEntry[];
} {
	const counts = new Map<ConcreteMediaType, number>();
	for (const t of CONCRETE_MEDIA_TYPES) {
		counts.set(t, 0);
	}
	for (const item of items) {
		counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
	}

	const all: DockTypeEntry[] = CONCRETE_MEDIA_TYPES.map((id) => ({
		id,
		count: counts.get(id) ?? 0,
	}));

	return {
		total: items.length,
		nonEmpty: all.filter((e) => e.count > 0),
		empty: all.filter((e) => e.count === 0),
		all,
	};
}

const KNOWN_STREAMING_SUGGESTIONS = [
	"Netflix",
	"Prime Video",
	"Max",
	"Disney+",
	"Apple TV+",
	"MUBI",
	"Crunchyroll",
	"Globoplay",
];

const KNOWN_PHYSICAL_FORMATS = ["4K UHD", "Blu-ray", "Steelbook", "DVD", "Boxset", "Digital"];

export function buildDockLevel2(
	items: MediaItem[],
	selectedType: MediaTypeId
): {
	nonEmpty: DockSourceEntry[];
	empty: DockSourceEntry[];
} {
	const scoped = selectedType === "all" ? items : items.filter((i) => i.type === selectedType);

	const map = new Map<string, DockSourceEntry>();
	const addCount = (kind: DockSourceKind, label: string): void => {
		const clean = label.trim();
		if (!clean) return;
		const key = `${kind}:${clean.toLowerCase()}`;
		const existing = map.get(key);
		if (existing) {
			existing.count += 1;
		} else {
			map.set(key, { key, label: clean, kind, count: 1 });
		}
	};

	for (const item of scoped) {
		for (const svc of item.streamingServices) {
			addCount("streaming", svc);
		}
		if (item.mediaFormat && item.mediaFormat !== "Streaming") {
			addCount("format", item.mediaFormat);
		}
	}

	const nonEmpty = Array.from(map.values()).sort((a, b) => {
		if (b.count !== a.count) return b.count - a.count;
		if (a.kind !== b.kind) return a.kind === "streaming" ? -1 : 1;
		return a.label.localeCompare(b.label);
	});

	const empty: DockSourceEntry[] = [];
	for (const s of KNOWN_STREAMING_SUGGESTIONS) {
		const key = `streaming:${s.toLowerCase()}`;
		if (!map.has(key)) {
			empty.push({ key, label: s, kind: "streaming", count: 0 });
		}
	}
	for (const f of KNOWN_PHYSICAL_FORMATS) {
		const key = `format:${f.toLowerCase()}`;
		if (!map.has(key)) {
			empty.push({ key, label: f, kind: "format", count: 0 });
		}
	}

	return { nonEmpty, empty };
}

export function extractAvailableGenres(items: MediaItem[]): string[] {
	const counts = new Map<string, { label: string; count: number }>();
	for (const item of items) {
		for (const g of item.genres) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const existing = counts.get(key);
			if (existing) {
				existing.count += 1;
			} else {
				counts.set(key, { label: clean, count: 1 });
			}
		}
	}
	return Array.from(counts.values())
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.map((entry) => entry.label);
}

function matchesSearch(item: MediaItem, queryLower: string): boolean {
	if (!queryLower) return true;
	const haystack: string[] = [
		item.title,
		item.originalTitle ?? "",
		item.franchise ?? "",
		item.year ? String(item.year) : "",
		item.store ?? "",
		item.edition ?? "",
		item.cinemaFormat ?? "",
		item.cinemaVenue ?? "",
		...item.genres,
		...item.directors,
		...item.cast,
		...item.streamingServices,
		...item.tags,
	];
	return haystack.some((part) => part.toLowerCase().includes(queryLower));
}

function matchesSource(item: MediaItem, sourceKey: string): boolean {
	const sep = sourceKey.indexOf(":");
	if (sep === -1) return true;
	const kind = sourceKey.slice(0, sep);
	const val = sourceKey.slice(sep + 1).toLowerCase();
	if (kind === "streaming") {
		return item.streamingServices.some((s) => s.trim().toLowerCase() === val);
	}
	if (kind === "format") {
		return (item.mediaFormat ?? "").toLowerCase() === val;
	}
	return true;
}

export interface FilterMediaOptions {
	hideChildrenFromLibrary?: boolean;
}

export function filterAndSortMedia(
	items: MediaItem[],
	state: MediaFilterState,
	options: FilterMediaOptions = {}
): MediaItem[] {
	const queryLower = state.searchQuery.trim().toLowerCase();
	const genreLower = state.genre === "all" ? "" : state.genre.toLowerCase();
	const franchiseLower =
		state.franchise && state.franchise !== "all" ? state.franchise.trim().toLowerCase() : "";
	const hideChildren = options.hideChildrenFromLibrary ?? false;

	const filtered = items.filter((item) => {
		if (!matchesChildVisibility(item, state.childFilter, hideChildren)) return false;
		if (state.type !== "all" && item.type !== state.type) return false;
		if (state.source && !matchesSource(item, state.source)) return false;
		if (state.status !== "all" && item.status !== state.status) return false;
		if (genreLower && !item.genres.some((g) => g.trim().toLowerCase() === genreLower)) {
			return false;
		}
		if (franchiseLower && (item.franchise ?? "").trim().toLowerCase() !== franchiseLower) {
			return false;
		}
		if (state.decade && state.decade !== "all") {
			const itemDecade =
				typeof item.year === "number" && Number.isFinite(item.year)
					? `${Math.floor(Math.round(item.year) / 10) * 10}s`
					: null;
			if (itemDecade !== state.decade) return false;
		}
		if (state.releaseYear !== null) {
			if (item.year === undefined || Math.round(item.year) !== state.releaseYear) {
				return false;
			}
		}
		if (state.runtimeBucket && state.runtimeBucket !== "all") {
			if (classifyRuntimeBucket(item.runtimeMin) !== state.runtimeBucket) return false;
		}
		if (state.onlyFavorites && !item.favorite) return false;
		if (state.onlyOwned && !item.owned) return false;
		if (state.onlyCinema && !item.seenInCinema) return false;
		if (state.onlyOwnedUnwatched && (!item.owned || item.status === "Assistido")) {
			return false;
		}
		if (state.exactRating !== null) {
			if (item.rating === undefined || Math.abs(item.rating - state.exactRating) > 0.25) {
				return false;
			}
		}
		if (state.minRating > 0 && (item.rating ?? 0) < state.minRating) return false;
		if (queryLower && !matchesSearch(item, queryLower)) return false;
		return true;
	});

	const sorted = [...filtered];
	sorted.sort((a, b) => {
		switch (state.sortBy) {
			case "title":
				return a.title.localeCompare(b.title);
			case "year_desc":
				return (b.year ?? -1) - (a.year ?? -1) || a.title.localeCompare(b.title);
			case "year_asc":
				return (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title);
			case "rating_desc": {
				const diff = (b.rating ?? -1) - (a.rating ?? -1);
				if (diff !== 0) return diff;
				if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
				return a.title.localeCompare(b.title);
			}
			case "last_watched": {
				const aDate = a.lastWatched ?? "";
				const bDate = b.lastWatched ?? "";
				if (aDate !== bDate) return bDate.localeCompare(aDate);
				return b.mtime - a.mtime;
			}
			case "rewatches": {
				const diff = b.watchCount - a.watchCount;
				if (diff !== 0) return diff;
				return (b.rating ?? -1) - (a.rating ?? -1) || a.title.localeCompare(b.title);
			}
			case "recent":
			default:
				return b.mtime - a.mtime || a.title.localeCompare(b.title);
		}
	});

	return sorted;
}
