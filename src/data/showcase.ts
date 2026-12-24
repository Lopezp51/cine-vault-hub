import type { MediaItem, MediaTypeId } from "../types/media";

export type PodiumMode = "recent_top" | "top_rated" | "most_rewatched";
export type PodiumRecentWindow = "6m" | "12m" | "recent";

export interface ShowcaseBuildOptions {
	podiumSeed?: number;
	hallSeed?: number;
	referenceDateIso?: string;
}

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
	avgRating: number | null;
	backdropUrl: string | null;
	posterUrl: string | null;
	sampleTitle: string;
	sampleType: MediaItem["type"];
}

export interface ShowcaseData {
	kpis: ShowcaseKpis;
	heroCandidates: MediaItem[];
	inProgress: MediaItem[];
	podiumTop5: MediaItem[];
	podiumExtra: MediaItem[];
	podiumRecentWindow: PodiumRecentWindow;
	podiumHasTies: boolean;
	recentWatched: MediaItem[];
	onRadar: MediaItem[];
	genreTiles: GenreTile[];
	hallOfFame: MediaItem[];
	hallOfFameTotal: number;
}

/**
 * Deterministic 32-bit hash for stable seeded tie-breaking and shuffling.
 */
function seededScore(key: string, seed: number): number {
	let h = (2166136261 ^ (seed >>> 0)) >>> 0;
	for (let i = 0; i < key.length; i += 1) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	h ^= h >>> 13;
	h = Math.imul(h, 1274126177) >>> 0;
	h ^= h >>> 16;
	return h >>> 0;
}

function getLatestWatchIso(item: MediaItem): string | null {
	let best = item.lastWatched?.trim() || "";
	for (const entry of item.watchLog) {
		const d = entry.date?.trim() || "";
		if (d && d > best) best = d;
	}
	return /^\d{4}-\d{2}-\d{2}/.test(best) ? best.slice(0, 10) : null;
}

function parseIsoDayMs(iso: string): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
	if (!m) return null;
	const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	return Number.isFinite(ms) ? ms : null;
}

function resolveReferenceDateMs(items: MediaItem[], referenceDateIso?: string): number {
	if (referenceDateIso) {
		const parsed = parseIsoDayMs(referenceDateIso);
		if (parsed !== null) return parsed;
	}
	const nowMs = Date.now();
	let latestItemMs = 0;
	for (const item of items) {
		const iso = getLatestWatchIso(item);
		if (!iso) continue;
		const ms = parseIsoDayMs(iso);
		if (ms !== null && ms > latestItemMs) latestItemMs = ms;
	}
	return Math.max(nowMs, latestItemMs);
}

function hasArtworkScore(item: MediaItem): number {
	if (item.backdropUrl) return 2;
	if (item.posterUrl) return 1;
	return 0;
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
		avgRating: ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 100) / 100 : null,
	};
}

export function buildShowcaseData(
	items: MediaItem[],
	podiumMode: PodiumMode = "recent_top",
	activeHeroId?: string,
	options: ShowcaseBuildOptions = {}
): ShowcaseData {
	const podiumSeed = options.podiumSeed ?? 0;
	const hallSeed = options.hallSeed ?? 0;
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

	// 3. Podium Top 5 + #6-#10 (dynamic modes + seeded tie rotation)
	let podiumRecentWindow: PodiumRecentWindow = "6m";
	let podiumPool: MediaItem[] = [];
	let podiumHasTies = false;

	if (podiumMode === "most_rewatched") {
		podiumPool = items
			.filter((i) => i.watchCount > 0)
			.sort((a, b) => {
				if (b.watchCount !== a.watchCount) return b.watchCount - a.watchCount;
				if ((b.rating ?? 0) !== (a.rating ?? 0)) return (b.rating ?? 0) - (a.rating ?? 0);
				if (b.favorite !== a.favorite) return b.favorite ? 1 : -1;
				if (podiumSeed !== 0) {
					return seededScore(a.id, podiumSeed) - seededScore(b.id, podiumSeed);
				}
				return a.title.localeCompare(b.title);
			});
		podiumHasTies = podiumPool.length > 10;
	} else if (podiumMode === "recent_top") {
		const refMs = resolveReferenceDateMs(items, options.referenceDateIso);
		const dayMs = 86_400_000;
		const ratedWithDate = items
			.filter((i) => typeof i.rating === "number" && i.rating > 0)
			.map((item) => {
				const iso = getLatestWatchIso(item);
				const ms = iso ? parseIsoDayMs(iso) : null;
				return { item, iso: iso ?? "", ms };
			});

		const within6m = ratedWithDate.filter(
			(e) => e.ms !== null && refMs - e.ms <= 183 * dayMs
		);
		const within12m = ratedWithDate.filter(
			(e) => e.ms !== null && refMs - e.ms <= 366 * dayMs
		);

		let scoped = within6m;
		if (within6m.length >= 10) {
			podiumRecentWindow = "6m";
			scoped = within6m;
		} else if (
			within12m.length >= 10 ||
			(within12m.length > within6m.length && within12m.length >= 5)
		) {
			podiumRecentWindow = "12m";
			scoped = within12m;
		} else if (within6m.length >= 5) {
			podiumRecentWindow = "6m";
			scoped = within6m;
		} else {
			podiumRecentWindow = "recent";
			scoped = [...ratedWithDate]
				.sort((a, b) => b.iso.localeCompare(a.iso) || b.item.mtime - a.item.mtime)
				.slice(0, 24);
		}

		scoped.sort((a, b) => {
			if ((b.item.rating ?? 0) !== (a.item.rating ?? 0)) {
				return (b.item.rating ?? 0) - (a.item.rating ?? 0);
			}
			if (b.item.favorite !== a.item.favorite) return b.item.favorite ? 1 : -1;
			const artDiff = hasArtworkScore(b.item) - hasArtworkScore(a.item);
			if (artDiff !== 0) return artDiff;
			if (podiumSeed !== 0) {
				return seededScore(a.item.id, podiumSeed) - seededScore(b.item.id, podiumSeed);
			}
			if (a.iso !== b.iso) return b.iso.localeCompare(a.iso);
			return a.item.title.localeCompare(b.item.title);
		});

		podiumPool = scoped.map((e) => e.item);
		podiumHasTies =
			(podiumPool.length > 5 && podiumPool[4]?.rating === podiumPool[5]?.rating) ||
			(podiumPool.length > 10 && podiumPool[9]?.rating === podiumPool[10]?.rating);
	} else {
		// top_rated: smart tie-breaking with artwork priority + seeded rotation
		const rated = items.filter((i) => typeof i.rating === "number" && i.rating > 0);
		podiumPool = [...rated].sort((a, b) => {
			if ((b.rating ?? 0) !== (a.rating ?? 0)) return (b.rating ?? 0) - (a.rating ?? 0);
			if (podiumSeed !== 0) {
				const artDiff = hasArtworkScore(b) - hasArtworkScore(a);
				if (artDiff !== 0) return artDiff;
				return seededScore(a.id, podiumSeed) - seededScore(b.id, podiumSeed);
			}
			if (b.favorite !== a.favorite) return b.favorite ? 1 : -1;
			const artDiff = hasArtworkScore(b) - hasArtworkScore(a);
			if (artDiff !== 0) return artDiff;
			if (b.watchCount !== a.watchCount) return b.watchCount - a.watchCount;
			const aDate = getLatestWatchIso(a) ?? "";
			const bDate = getLatestWatchIso(b) ?? "";
			if (aDate !== bDate) return bDate.localeCompare(aDate);
			return a.title.localeCompare(b.title);
		});
		podiumHasTies =
			(podiumPool.length > 5 && podiumPool[4]?.rating === podiumPool[5]?.rating) ||
			(podiumPool.length > 10 && podiumPool[9]?.rating === podiumPool[10]?.rating);
	}

	const podiumTop5 = podiumPool.slice(0, 5);
	const podiumExtra = podiumPool.slice(5, 10);

	// 4. Recently Watched (up to 10 items, strictly chronological by watch date)
	const recentWatchedPool = items
		.filter((i) => Boolean(getLatestWatchIso(i)) || i.status === "Assistido")
		.sort((a, b) => {
			const aDate = getLatestWatchIso(a) ?? "";
			const bDate = getLatestWatchIso(b) ?? "";
			if (aDate !== bDate) return bDate.localeCompare(aDate);
			return b.mtime - a.mtime;
		});
	const recentWatched = recentWatchedPool.slice(0, 10);

	// 5. On Radar (Watchlist & Caught Up)
	const onRadar = items
		.filter((i) => i.status === "Watchlist" || i.status === "Em Dia")
		.sort(
			(a, b) =>
				(a.status === "Em Dia" ? 0 : 1) - (b.status === "Em Dia" ? 0 : 1) ||
				(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
				b.mtime - a.mtime
		)
		.slice(0, 6);

	// 6. Discovery: Genre Tiles (top 8 genres with 100% deduplicated artwork across tiles)
	const genreBuckets = new Map<
		string,
		{ label: string; count: number; ratingSum: number; ratedCount: number; candidates: MediaItem[] }
	>();
	for (const item of items) {
		const seenForItem = new Set<string>();
		for (const g of item.genres) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			if (seenForItem.has(key)) continue;
			seenForItem.add(key);

			let bucket = genreBuckets.get(key);
			if (!bucket) {
				bucket = { label: clean, count: 0, ratingSum: 0, ratedCount: 0, candidates: [] };
				genreBuckets.set(key, bucket);
			}
			bucket.count += 1;
			if (typeof item.rating === "number" && item.rating > 0) {
				bucket.ratingSum += item.rating;
				bucket.ratedCount += 1;
			}
			bucket.candidates.push(item);
		}
	}

	const topGenres = Array.from(genreBuckets.values())
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.slice(0, 8);

	// Assign artwork from most-constrained (smallest) to largest genre to maximize unique backdrops
	const usedItemIds = new Set<string>();
	const usedArtUrls = new Set<string>();
	const chosenSamples = new Map<string, MediaItem>();

	const assignmentOrder = [...topGenres].sort(
		(a, b) => a.candidates.length - b.candidates.length || a.label.localeCompare(b.label)
	);

	const scoreGenreCandidate = (item: MediaItem, genreKey: string): number => {
		const art = item.backdropUrl ? 100 : item.posterUrl ? 40 : 0;
		const fav = item.favorite ? 18 : 0;
		const rating = (item.rating ?? 0) * 2;
		// Slightly prefer titles where this genre is primary (index 0) for thematic visual fit
		const primaryBonus =
			item.genres[0]?.trim().toLowerCase() === genreKey ? 15 : 0;
		return art + fav + rating + primaryBonus;
	};

	for (const bucket of assignmentOrder) {
		const key = bucket.label.toLowerCase();
		const sortedCandidates = [...bucket.candidates].sort(
			(a, b) =>
				scoreGenreCandidate(b, key) - scoreGenreCandidate(a, key) ||
				b.mtime - a.mtime ||
				a.title.localeCompare(b.title)
		);

		const pickUnique = (requireBackdrop: boolean): MediaItem | undefined =>
			sortedCandidates.find((cand) => {
				if (usedItemIds.has(cand.id)) return false;
				const artUrl = cand.backdropUrl ?? (requireBackdrop ? null : cand.posterUrl ?? null);
				if (!artUrl) return false;
				return !usedArtUrls.has(artUrl);
			});

		const chosen =
			pickUnique(true) ??
			pickUnique(false) ??
			sortedCandidates.find((c) => !usedItemIds.has(c.id)) ??
			sortedCandidates[0];

		if (chosen) {
			chosenSamples.set(key, chosen);
			usedItemIds.add(chosen.id);
			if (chosen.backdropUrl) usedArtUrls.add(chosen.backdropUrl);
			if (chosen.posterUrl) usedArtUrls.add(chosen.posterUrl);
		}
	}

	const genreTiles: GenreTile[] = topGenres.map((bucket) => {
		const sample = chosenSamples.get(bucket.label.toLowerCase()) ?? bucket.candidates[0];
		return {
			genre: bucket.label,
			count: bucket.count,
			avgRating:
				bucket.ratedCount > 0
					? Math.round((bucket.ratingSum / bucket.ratedCount) * 100) / 100
					: null,
			backdropUrl: sample?.backdropUrl ?? null,
			posterUrl: sample?.posterUrl ?? null,
			sampleTitle: sample?.title ?? "",
			sampleType: sample?.type ?? "filme",
		};
	});

	// 7. Hall of Fame (full eligible pool + seeded variety selection up to 24 items)
	const hallPool = items.filter(
		(i) => i.favorite || (typeof i.rating === "number" && i.rating >= 9)
	);
	const hallOfFameTotal = hallPool.length;

	const hallOfFame = [...hallPool]
		.sort((a, b) => {
			if (hallSeed !== 0) {
				// Seeded variety across ALL top-rated/favorite gems (still subtly favoring items with posters)
				const aHasPoster = a.posterUrl ? 1 : 0;
				const bHasPoster = b.posterUrl ? 1 : 0;
				if (bHasPoster !== aHasPoster) return bHasPoster - aHasPoster;
				return seededScore(a.id, hallSeed) - seededScore(b.id, hallSeed);
			}
			return (
				(b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) ||
				(b.rating ?? 0) - (a.rating ?? 0) ||
				b.watchCount - a.watchCount ||
				a.title.localeCompare(b.title)
			);
		})
		.slice(0, 24);

	return {
		kpis,
		heroCandidates,
		inProgress,
		podiumTop5,
		podiumExtra,
		podiumRecentWindow,
		podiumHasTies,
		recentWatched,
		onRadar,
		genreTiles,
		hallOfFame,
		hallOfFameTotal,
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
