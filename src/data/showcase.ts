import type { MediaItem, MediaTypeId } from "../types/media";

export type PodiumMode = "top_rated" | "most_rewatched";

export interface ShowcaseKpis {
	total: number;
	watched: number;
	watchlist: number;
	watching: number;
	favorites: number;
	avgRating: number | null;
}

export interface GenreTile {
	genre: string;
	count: number;
	backdropUrl: string | null;
	posterUrl: string | null;
	sampleType: MediaItem["type"];
}

export interface ShowcaseData {
	kpis: ShowcaseKpis;
	heroCandidates: MediaItem[];
	inProgress: MediaItem[];
	podiumTop5: MediaItem[];
	podiumExtra: MediaItem[];
	recentWatched: MediaItem[];
	onRadar: MediaItem[];
	genreTiles: GenreTile[];
	hallOfFame: MediaItem[];
}

export function computeMediaProgressPercent(item: MediaItem): number | null {
	if (item.episodesTotal && item.episodesTotal > 0) {
		const watched = Math.max(0, item.episodesWatched ?? 0);
		return Math.min(100, Math.round((watched / item.episodesTotal) * 100));
	}
	if (item.seasonsTotal && item.seasonsTotal > 0) {
		const watched = Math.max(0, item.seasonsWatched ?? 0);
		return Math.min(100, Math.round((watched / item.seasonsTotal) * 100));
	}
	return null;
}

export function computeShowcaseKpis(items: MediaItem[]): ShowcaseKpis {
	let watched = 0;
	let watchlist = 0;
	let watching = 0;
	let favorites = 0;
	let ratingSum = 0;
	let ratedCount = 0;

	for (const item of items) {
		if (item.status === "Assistido") watched += 1;
		if (item.status === "Watchlist") watchlist += 1;
		if (item.status === "Assistindo" || item.status === "Em Dia") watching += 1;
		if (item.favorite) favorites += 1;
		if (typeof item.rating === "number" && item.rating > 0) {
			ratingSum += item.rating;
			ratedCount += 1;
		}
	}

	return {
		total: items.length,
		watched,
		watchlist,
		watching,
		favorites,
		avgRating: ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 10) / 10 : null,
	};
}

export function buildShowcaseData(
	items: MediaItem[],
	podiumMode: PodiumMode = "top_rated",
	activeHeroId?: string
): ShowcaseData {
	const kpis = computeShowcaseKpis(items);

	// 1. Hero candidates: Watching -> Caught Up -> Favorites -> Highest rated -> Recent
	const watchingPool = items
		.filter((i) => i.status === "Assistindo")
		.sort((a, b) => b.mtime - a.mtime);
	const caughtUpPool = items
		.filter((i) => i.status === "Em Dia")
		.sort((a, b) => b.mtime - a.mtime);
	const favoritesPool = items
		.filter((i) => i.favorite)
		.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.mtime - a.mtime);
	const fallbackPool = [...items].sort(
		(a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.mtime - a.mtime
	);

	const heroCandidates: MediaItem[] = [];
	const heroSeen = new Set<string>();
	const pushHero = (list: MediaItem[]): void => {
		for (const item of list) {
			if (heroCandidates.length >= 5) return;
			if (heroSeen.has(item.id)) continue;
			heroSeen.add(item.id);
			heroCandidates.push(item);
		}
	};
	pushHero(watchingPool);
	pushHero(caughtUpPool);
	if (heroCandidates.length < 3) pushHero(favoritesPool);
	if (heroCandidates.length < 3) pushHero(fallbackPool);

	const displayedHeroId =
		activeHeroId && heroCandidates.some((c) => c.id === activeHeroId)
			? activeHeroId
			: heroCandidates[0]?.id;

	// 2. In Progress widescreen capsules (deduplicated against displayed Hero when multiple exist)
	const inProgressAll = [...watchingPool, ...caughtUpPool];
	const inProgress =
		inProgressAll.length > 1 && displayedHeroId
			? inProgressAll.filter((i) => i.id !== displayedHeroId).slice(0, 6)
			: inProgressAll.slice(0, 6);

	// 3. Podium Top 5 + #6-#10
	const podiumPool =
		podiumMode === "most_rewatched"
			? items
					.filter((i) => i.watchCount > 0)
					.sort(
						(a, b) =>
							b.watchCount - a.watchCount ||
							(b.rating ?? 0) - (a.rating ?? 0) ||
							(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
							a.title.localeCompare(b.title)
					)
			: items
					.filter((i) => typeof i.rating === "number" && i.rating > 0)
					.sort(
						(a, b) =>
							(b.rating ?? 0) - (a.rating ?? 0) ||
							(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
							b.watchCount - a.watchCount ||
							a.title.localeCompare(b.title)
					);

	const podiumTop5 = podiumPool.slice(0, 5);
	const podiumExtra = podiumPool.slice(5, 10);

	// 4. Dual Panel: Recently Watched + On Radar (Watchlist & Caught Up)
	const recentWatchedPool = items
		.filter((i) => Boolean(i.lastWatched) || i.status === "Assistido")
		.sort((a, b) => {
			const aDate = a.lastWatched ?? "";
			const bDate = b.lastWatched ?? "";
			if (aDate !== bDate) return bDate.localeCompare(aDate);
			return b.mtime - a.mtime;
		});
	const recentWatched =
		recentWatchedPool.length > 1 && displayedHeroId
			? recentWatchedPool.filter((i) => i.id !== displayedHeroId).slice(0, 7)
			: recentWatchedPool.slice(0, 7);

	const onRadar = items
		.filter((i) => i.status === "Watchlist" || i.status === "Em Dia")
		.sort(
			(a, b) =>
				(a.status === "Em Dia" ? 0 : 1) - (b.status === "Em Dia" ? 0 : 1) ||
				(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
				b.mtime - a.mtime
		)
		.slice(0, 7);

	// 5. Discovery: Genre Tiles (top 8 genres)
	const genreMap = new Map<
		string,
		{ label: string; count: number; sample: MediaItem }
	>();
	for (const item of items) {
		for (const g of item.genres) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const existing = genreMap.get(key);
			if (existing) {
				existing.count += 1;
				if (
					!existing.sample.backdropUrl &&
					(item.backdropUrl || (!existing.sample.posterUrl && item.posterUrl))
				) {
					existing.sample = item;
				}
			} else {
				genreMap.set(key, { label: clean, count: 1, sample: item });
			}
		}
	}

	const genreTiles: GenreTile[] = Array.from(genreMap.values())
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.slice(0, 8)
		.map((entry) => ({
			genre: entry.label,
			count: entry.count,
			backdropUrl: entry.sample.backdropUrl ?? null,
			posterUrl: entry.sample.posterUrl ?? null,
			sampleType: entry.sample.type,
		}));

	// 6. Hall of Fame (4x3 = up to 12 items: favorites or rating >= 9)
	const hallOfFame = items
		.filter((i) => i.favorite || (typeof i.rating === "number" && i.rating >= 9))
		.sort(
			(a, b) =>
				(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
				(b.rating ?? 0) - (a.rating ?? 0) ||
				b.watchCount - a.watchCount ||
				a.title.localeCompare(b.title)
		)
		.slice(0, 12);

	return {
		kpis,
		heroCandidates,
		inProgress,
		podiumTop5,
		podiumExtra,
		recentWatched,
		onRadar,
		genreTiles,
		hallOfFame,
	};
}

export function pickWatchlistSuggestion(
	items: MediaItem[],
	typeFilter: MediaTypeId = "all",
	excludeId?: string,
	rng: () => number = Math.random
): MediaItem | null {
	const pool = items.filter(
		(i) => i.status === "Watchlist" && (typeFilter === "all" || i.type === typeFilter)
	);
	if (pool.length === 0) return null;
	if (pool.length === 1) return pool[0];

	const filtered = excludeId ? pool.filter((i) => i.id !== excludeId) : pool;
	const candidates = filtered.length > 0 ? filtered : pool;
	const index = Math.floor(Math.max(0, Math.min(0.999999, rng())) * candidates.length);
	return candidates[index] ?? candidates[0];
}
