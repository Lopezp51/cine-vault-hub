import {
	CONCRETE_MEDIA_TYPES,
	WATCH_STATUSES,
	type ConcreteMediaType,
	type MediaFormat,
	type MediaItem,
	type WatchStatus,
} from "../types/media";
import { buildDiaryTimeline } from "./diary";
import { classifyRuntimeBucket, type RuntimeBucketId } from "./filterAndSort";
import { toStars } from "./rating";

export type AnalyticsTabId = "overview" | "spending" | "watchlist" | "patterns";
export type AnalyticsScope = "watched" | "all";

export interface AnalyticsHalfStarBucket {
	/** 0.5 .. 5.0 in 0.5 increments */
	stars: number;
	/** Canonical 0..10 rating value (stars * 2) */
	ratingValue: number;
	count: number;
	pct: number;
}

export interface AnalyticsDecadePoint {
	decade: string;
	count: number;
	avgRating: number | null;
	avgStars: number | null;
}

export interface AnalyticsReleaseYearPoint {
	year: number;
	count: number;
	avgRating: number | null;
	avgStars: number | null;
}

export interface AnalyticsRankedEntity {
	name: string;
	count: number;
	ratedCount: number;
	avgRating: number | null;
	avgStars: number | null;
	sampleItems: MediaItem[];
}

export interface AnalyticsMilestones {
	oldest: MediaItem | null;
	newest: MediaItem | null;
	longest: MediaItem | null;
	shortest: MediaItem | null;
	mostRewatched: { item: MediaItem; count: number } | null;
	goldenDecade: { decade: string; avgStars: number; avgRating: number; count: number } | null;
	topRatedGenre: { name: string; avgStars: number; avgRating: number; count: number } | null;
}

export interface AnalyticsOverview {
	scope: AnalyticsScope;
	vaultTotalItems: number;
	vaultWatchedCount: number;
	totalItems: number;
	watchedCount: number;
	watchingCount: number;
	watchlistCount: number;
	droppedCount: number;
	pausedCount: number;
	favoritesCount: number;
	ownedCount: number;
	cinemaCount: number;
	totalWatchSessions: number;
	totalRewatches: number;
	totalRuntimeMin: number;
	totalHours: number;
	totalDays: number;
	avgRuntimeMin: number | null;
	avgRating: number | null;
	avgStars: number | null;
	ratedCount: number;
	fiveStarCount: number;
	fourPlusShare: number | null;
	modeStars: { stars: number; count: number } | null;
	byType: Array<{ type: ConcreteMediaType; count: number; pct: number }>;
	byStatus: Array<{ status: WatchStatus; count: number; pct: number }>;
	/** Backwards-compatible aliases sorted by count */
	topGenres: AnalyticsRankedEntity[];
	topDirectors: AnalyticsRankedEntity[];
	topGenresByRating: AnalyticsRankedEntity[];
	topDirectorsByRating: AnalyticsRankedEntity[];
	topCast: AnalyticsRankedEntity[];
	topCastByRating: AnalyticsRankedEntity[];
	byDecade: AnalyticsDecadePoint[];
	byReleaseYear: AnalyticsReleaseYearPoint[];
	peakDecade: { decade: string; count: number } | null;
	halfStarHistogram: AnalyticsHalfStarBucket[];
	ratingHistogram: Array<{ bucket: number; count: number }>;
	milestones: AnalyticsMilestones;
}

export interface AnalyticsSpending {
	ownedCount: number;
	pricedCount: number;
	totalSpent: number;
	totalOriginal: number;
	totalSavings: number;
	avgPricePerItem: number | null;
	costPerHour: number | null;
	unwatchedOwnedItems: MediaItem[];
	unwatchedOwnedValue: number;
	byFormat: Array<{ format: MediaFormat; count: number; totalSpent: number }>;
	byStore: Array<{ store: string; count: number; totalSpent: number }>;
	bestValueItems: Array<{
		item: MediaItem;
		pricePaid: number;
		hours: number;
		costPerHour: number;
	}>;
}

export interface AnalyticsWatchlist {
	totalWatchlist: number;
	estimatedRuntimeMin: number;
	estimatedHours: number;
	knownRuntimeCount: number;
	avgReleaseYear: number | null;
	byRuntimeBucket: Array<{ bucket: RuntimeBucketId; count: number; totalMin: number }>;
	byType: Array<{ type: ConcreteMediaType; count: number }>;
	topGenres: Array<{ name: string; count: number }>;
	quickWins: MediaItem[];
}

export interface AnalyticsPatterns {
	completionRate: number | null;
	dropRate: number | null;
	rewatchRate: number | null;
	cinemaShare: number | null;
	avgRatingCinema: number | null;
	avgStarsCinema: number | null;
	avgRatingHome: number | null;
	avgStarsHome: number | null;
	cinemaSessionsCount: number;
	cinemaFormats: Array<{ format: string; count: number }>;
	cinemaByYear: Array<{ year: number; count: number }>;
	completionByType: Array<{
		type: ConcreteMediaType;
		watched: number;
		dropped: number;
		total: number;
		rate: number;
	}>;
	completionByGenre: Array<{
		genre: string;
		watched: number;
		dropped: number;
		total: number;
		rate: number;
	}>;
	topFranchises: Array<{
		name: string;
		watched: number;
		total: number;
		pct: number;
	}>;
}

export interface AnalyticsReport {
	overview: AnalyticsOverview;
	spending: AnalyticsSpending;
	watchlist: AnalyticsWatchlist;
	patterns: AnalyticsPatterns;
}

function round1(val: number): number {
	return Math.round(val * 10) / 10;
}

function round2(val: number): number {
	return Math.round(val * 100) / 100;
}

interface EntityAccumulator {
	displayName: string;
	casingCounts: Map<string, number>;
	count: number;
	ratingSum: number;
	ratedCount: number;
	items: MediaItem[];
}

function pickRepresentativeItems(items: MediaItem[], limit = 3): MediaItem[] {
	return [...items]
		.sort((a, b) => {
			const hasPosterA = a.posterUrl ? 1 : 0;
			const hasPosterB = b.posterUrl ? 1 : 0;
			if (hasPosterA !== hasPosterB) return hasPosterB - hasPosterA;
			const rDiff = (b.rating ?? -1) - (a.rating ?? -1);
			if (rDiff !== 0) return rDiff;
			if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
			return (b.year ?? 0) - (a.year ?? 0);
		})
		.slice(0, limit);
}

function pickBestCasing(casingCounts: Map<string, number>, fallback: string): string {
	let bestName = fallback;
	let bestCount = -1;
	for (const [variant, count] of casingCounts.entries()) {
		if (count > bestCount) {
			bestCount = count;
			bestName = variant;
		}
	}
	return bestName;
}

function finalizeRanked(
	map: Map<string, EntityAccumulator>,
	limit: number,
	sortBy: "count" | "rating",
	minRatedForRatingSort = 3
): AnalyticsRankedEntity[] {
	const list: AnalyticsRankedEntity[] = [];
	for (const agg of map.values()) {
		if (sortBy === "rating" && agg.ratedCount < minRatedForRatingSort) continue;
		const avgRating = agg.ratedCount > 0 ? round2(agg.ratingSum / agg.ratedCount) : null;
		const avgStars = avgRating !== null ? round2(avgRating / 2) : null;
		const name = pickBestCasing(agg.casingCounts, agg.displayName);
		list.push({
			name,
			count: agg.count,
			ratedCount: agg.ratedCount,
			avgRating,
			avgStars,
			sampleItems: pickRepresentativeItems(agg.items, 3),
		});
	}

	if (sortBy === "rating") {
		list.sort(
			(a, b) =>
				(b.avgRating ?? -1) - (a.avgRating ?? -1) ||
				b.count - a.count ||
				a.name.localeCompare(b.name)
		);
	} else {
		list.sort(
			(a, b) =>
				b.count - a.count ||
				(b.avgRating ?? -1) - (a.avgRating ?? -1) ||
				a.name.localeCompare(b.name)
		);
	}
	return list.slice(0, limit);
}

export function computeAnalyticsReport(
	allItems: MediaItem[],
	scope: AnalyticsScope = "all"
): AnalyticsReport {
	const vaultTotalItems = allItems.length;
	const vaultWatchedItems = allItems.filter((i) => i.status === "Assistido");
	const vaultWatchedCount = vaultWatchedItems.length;

	// Scoped items power Overview taste insights (genres, directors, cast, ratings, decades, milestones)
	const scopedItems = scope === "watched" ? vaultWatchedItems : allItems;
	const timeline = buildDiaryTimeline(allItems);

	// Full-vault composition (Status & Media Types) so stacked bars always show vault health cleanly
	const typeMap = new Map<ConcreteMediaType, number>();
	for (const t of CONCRETE_MEDIA_TYPES) typeMap.set(t, 0);
	const statusMap = new Map<WatchStatus, number>();
	for (const s of WATCH_STATUSES) statusMap.set(s, 0);

	for (const item of allItems) {
		typeMap.set(item.type, (typeMap.get(item.type) ?? 0) + 1);
		statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);
	}

	// --- Overview (scoped) ---
	let watchedCount = 0;
	let watchingCount = 0;
	let watchlistCount = 0;
	let droppedCount = 0;
	let pausedCount = 0;
	let favoritesCount = 0;
	let ownedCount = 0;
	let cinemaCount = 0;
	let totalWatchSessions = 0;
	let totalRewatches = 0;
	let totalRuntimeMin = 0;
	let runtimeCountForAvg = 0;
	let runtimeSumForAvg = 0;
	let ratingSum = 0;
	let ratedCount = 0;
	let fiveStarCount = 0;
	let fourPlusCount = 0;

	const genreAgg = new Map<string, EntityAccumulator>();
	const directorAgg = new Map<string, EntityAccumulator>();
	const castAgg = new Map<string, EntityAccumulator>();
	const decadeAgg = new Map<string, { count: number; ratingSum: number; ratedCount: number }>();
	const yearAgg = new Map<number, { count: number; ratingSum: number; ratedCount: number }>();

	const halfStarBuckets = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
	const halfStarCounts = new Map<number, number>();
	for (const s of halfStarBuckets) halfStarCounts.set(s, 0);

	const starHist = new Map<number, number>([
		[1, 0],
		[2, 0],
		[3, 0],
		[4, 0],
		[5, 0],
	]);

	let oldest: MediaItem | null = null;
	let newest: MediaItem | null = null;
	let longest: MediaItem | null = null;
	let shortest: MediaItem | null = null;
	let mostRewatched: { item: MediaItem; count: number } | null = null;

	const addEntity = (
		map: Map<string, EntityAccumulator>,
		rawName: string,
		item: MediaItem,
		caseInsensitive = false
	): void => {
		const name = rawName.trim();
		if (!name) return;
		const key = caseInsensitive ? name.toLowerCase() : name;
		let agg = map.get(key);
		if (!agg) {
			agg = {
				displayName: name,
				casingCounts: new Map(),
				count: 0,
				ratingSum: 0,
				ratedCount: 0,
				items: [],
			};
			map.set(key, agg);
		}
		agg.casingCounts.set(name, (agg.casingCounts.get(name) ?? 0) + 1);
		agg.count += 1;
		agg.items.push(item);
		if (item.rating !== undefined) {
			agg.ratingSum += item.rating;
			agg.ratedCount += 1;
		}
	};

	for (const item of scopedItems) {
		if (item.status === "Assistido") watchedCount += 1;
		else if (item.status === "Assistindo") watchingCount += 1;
		else if (item.status === "Watchlist") watchlistCount += 1;
		else if (item.status === "Abandonado") droppedCount += 1;
		else if (item.status === "Pausado") pausedCount += 1;

		if (item.favorite) favoritesCount += 1;
		if (item.owned) ownedCount += 1;
		if (item.seenInCinema) cinemaCount += 1;

		const sessions = Math.max(item.watchCount, item.watchLog.length);
		totalWatchSessions += sessions;
		if (sessions > 1) {
			totalRewatches += sessions - 1;
			if (!mostRewatched || sessions > mostRewatched.count) {
				mostRewatched = { item, count: sessions };
			}
		}

		if (item.runtimeMin && item.runtimeMin > 0) {
			runtimeCountForAvg += 1;
			runtimeSumForAvg += item.runtimeMin;
			if (sessions > 0) {
				totalRuntimeMin += item.runtimeMin * sessions;
			}
			if (!longest || item.runtimeMin > (longest.runtimeMin ?? 0)) {
				longest = item;
			}
			if (!shortest || item.runtimeMin < (shortest.runtimeMin ?? Infinity)) {
				shortest = item;
			}
		}

		if (item.rating !== undefined) {
			ratingSum += item.rating;
			ratedCount += 1;
			if (item.rating >= 9.5) fiveStarCount += 1;
			if (item.rating >= 8) fourPlusCount += 1;

			const stars = toStars(item.rating);
			if (stars !== undefined) {
				const clampedHalf = Math.max(0.5, Math.min(5, Math.round(stars * 2) / 2));
				halfStarCounts.set(clampedHalf, (halfStarCounts.get(clampedHalf) ?? 0) + 1);

				const bucket = Math.max(1, Math.min(5, Math.ceil(stars)));
				starHist.set(bucket, (starHist.get(bucket) ?? 0) + 1);
			}
		}

		for (const g of item.genres) addEntity(genreAgg, g, item, true);
		for (const d of item.directors) addEntity(directorAgg, d, item, false);
		for (const c of item.cast.slice(0, 6)) addEntity(castAgg, c, item, false);

		if (item.year && item.year >= 1880 && item.year <= 2200) {
			const roundedYear = Math.round(item.year);
			if (!oldest || roundedYear < (oldest.year ?? 9999)) oldest = item;
			if (!newest || roundedYear > (newest.year ?? 0)) newest = item;

			const dec = `${Math.floor(roundedYear / 10) * 10}s`;
			const dRec = decadeAgg.get(dec) ?? { count: 0, ratingSum: 0, ratedCount: 0 };
			dRec.count += 1;
			if (item.rating !== undefined) {
				dRec.ratingSum += item.rating;
				dRec.ratedCount += 1;
			}
			decadeAgg.set(dec, dRec);

			const yRec = yearAgg.get(roundedYear) ?? { count: 0, ratingSum: 0, ratedCount: 0 };
			yRec.count += 1;
			if (item.rating !== undefined) {
				yRec.ratingSum += item.rating;
				yRec.ratedCount += 1;
			}
			yearAgg.set(roundedYear, yRec);
		}
	}

	// --- Spending, Watchlist & Patterns always compute on full vault ---
	let allWatchedCount = 0;
	let allDroppedCount = 0;
	let allPausedCount = 0;
	let allOwnedCount = 0;
	let allCinemaCount = 0;

	let pricedCount = 0;
	let totalSpent = 0;
	let totalOriginal = 0;
	let totalSavings = 0;
	let spentWatchedHours = 0;
	let spentWatchedCost = 0;
	const unwatchedOwnedItems: MediaItem[] = [];
	let unwatchedOwnedValue = 0;
	const formatMap = new Map<MediaFormat, { count: number; totalSpent: number }>();
	const storeMap = new Map<string, { count: number; totalSpent: number }>();
	const bestValueCandidates: Array<{
		item: MediaItem;
		pricePaid: number;
		hours: number;
		costPerHour: number;
	}> = [];

	const watchlistItems: MediaItem[] = [];
	const wlBucketOrder: RuntimeBucketId[] = ["short", "standard", "long", "epic", "unknown"];
	const wlBuckets = new Map<RuntimeBucketId, { count: number; totalMin: number }>();
	for (const b of wlBucketOrder) wlBuckets.set(b, { count: 0, totalMin: 0 });
	const wlTypeMap = new Map<ConcreteMediaType, number>();
	const wlGenreMap = new Map<string, { label: string; count: number }>();
	let wlEstimatedMin = 0;
	let wlKnownRuntime = 0;
	let wlYearSum = 0;
	let wlYearCount = 0;

	let rewatchedItemsCount = 0;
	let cinemaRatingSum = 0;
	let cinemaRatingCount = 0;
	let homeRatingSum = 0;
	let homeRatingCount = 0;
	const cinemaFormatMap = new Map<string, number>();
	const typeCompletionMap = new Map<
		ConcreteMediaType,
		{ watched: number; dropped: number; total: number }
	>();
	const genreCompletionMap = new Map<
		string,
		{ label: string; watched: number; dropped: number; total: number }
	>();
	const franchiseMap = new Map<string, { watched: number; total: number }>();

	for (const item of allItems) {
		if (item.status === "Assistido") allWatchedCount += 1;
		else if (item.status === "Abandonado") allDroppedCount += 1;
		else if (item.status === "Pausado") allPausedCount += 1;

		if (item.owned) allOwnedCount += 1;
		if (item.seenInCinema) allCinemaCount += 1;

		const sessions = Math.max(item.watchCount, item.watchLog.length);
		if (sessions > 1) rewatchedItemsCount += 1;

		if (item.rating !== undefined) {
			if (item.seenInCinema) {
				cinemaRatingSum += item.rating;
				cinemaRatingCount += 1;
			} else if (item.status === "Assistido" || sessions > 0) {
				homeRatingSum += item.rating;
				homeRatingCount += 1;
			}
		}

		for (const g of item.genres) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const gc = genreCompletionMap.get(key) ?? {
				label: clean,
				watched: 0,
				dropped: 0,
				total: 0,
			};
			gc.total += 1;
			if (item.status === "Assistido") gc.watched += 1;
			if (item.status === "Abandonado") gc.dropped += 1;
			genreCompletionMap.set(key, gc);
		}

		// Spending
		if (item.owned || item.pricePaid !== undefined) {
			const paid = item.pricePaid ?? 0;
			if (item.pricePaid !== undefined) {
				pricedCount += 1;
				totalSpent += paid;
			}
			if (item.priceOriginal !== undefined) {
				totalOriginal += item.priceOriginal;
				if (item.pricePaid !== undefined && item.priceOriginal > item.pricePaid) {
					totalSavings += item.priceOriginal - item.pricePaid;
				}
			}
			if (item.owned && item.status !== "Assistido") {
				unwatchedOwnedItems.push(item);
				unwatchedOwnedValue += paid;
			}
			if (item.mediaFormat && item.mediaFormat !== "Streaming") {
				const f = formatMap.get(item.mediaFormat) ?? { count: 0, totalSpent: 0 };
				f.count += 1;
				f.totalSpent += paid;
				formatMap.set(item.mediaFormat, f);
			}
			if (item.store?.trim()) {
				const st = item.store.trim();
				const sRec = storeMap.get(st) ?? { count: 0, totalSpent: 0 };
				sRec.count += 1;
				sRec.totalSpent += paid;
				storeMap.set(st, sRec);
			}
			if (
				paid > 0 &&
				item.runtimeMin &&
				item.runtimeMin > 0 &&
				sessions > 0 &&
				item.status !== "Watchlist"
			) {
				const hours = (item.runtimeMin * sessions) / 60;
				spentWatchedHours += hours;
				spentWatchedCost += paid;
				bestValueCandidates.push({
					item,
					pricePaid: paid,
					hours: round1(hours),
					costPerHour: round2(paid / hours),
				});
			}
		}

		// Watchlist
		if (item.status === "Watchlist") {
			watchlistItems.push(item);
			const bucket = classifyRuntimeBucket(item.runtimeMin);
			const bRec = wlBuckets.get(bucket)!;
			bRec.count += 1;
			if (item.runtimeMin && item.runtimeMin > 0) {
				bRec.totalMin += item.runtimeMin;
				wlEstimatedMin += item.runtimeMin;
				wlKnownRuntime += 1;
			}
			wlTypeMap.set(item.type, (wlTypeMap.get(item.type) ?? 0) + 1);
			for (const g of item.genres) {
				const clean = g.trim();
				if (!clean) continue;
				const key = clean.toLowerCase();
				const existing = wlGenreMap.get(key);
				if (existing) existing.count += 1;
				else wlGenreMap.set(key, { label: clean, count: 1 });
			}
			if (item.year && item.year >= 1880) {
				wlYearSum += item.year;
				wlYearCount += 1;
			}
		}

		// Patterns: completion & franchise
		const tc = typeCompletionMap.get(item.type) ?? { watched: 0, dropped: 0, total: 0 };
		tc.total += 1;
		if (item.status === "Assistido") tc.watched += 1;
		if (item.status === "Abandonado") tc.dropped += 1;
		typeCompletionMap.set(item.type, tc);

		if (item.franchise) {
			const fr = franchiseMap.get(item.franchise) ?? { watched: 0, total: 0 };
			fr.total += 1;
			if (item.status === "Assistido") fr.watched += 1;
			franchiseMap.set(item.franchise, fr);
		}
	}

	// Cinema sessions & formats
	const cinemaYearMap = new Map<number, number>();
	let cinemaSessionsCount = 0;
	const seenCinemaTimelineIds = new Set<string>();
	for (const entry of timeline) {
		if (!entry.inCinema) continue;
		cinemaSessionsCount += 1;
		seenCinemaTimelineIds.add(entry.item.id);
		cinemaYearMap.set(entry.year, (cinemaYearMap.get(entry.year) ?? 0) + 1);
		const fmt = entry.cinemaFormat?.trim() || "2D";
		cinemaFormatMap.set(fmt, (cinemaFormatMap.get(fmt) ?? 0) + 1);
	}
	for (const item of allItems) {
		if (item.seenInCinema && !seenCinemaTimelineIds.has(item.id)) {
			cinemaSessionsCount += 1;
			const fmt = item.cinemaFormat?.trim() || "2D";
			cinemaFormatMap.set(fmt, (cinemaFormatMap.get(fmt) ?? 0) + 1);
		}
	}

	const denomVault = Math.max(1, vaultTotalItems);
	const byType = CONCRETE_MEDIA_TYPES.map((type) => {
		const count = typeMap.get(type) ?? 0;
		return { type, count, pct: round1((count / denomVault) * 100) };
	})
		.filter((e) => e.count > 0)
		.sort((a, b) => b.count - a.count);

	const byStatus = WATCH_STATUSES.map((status) => {
		const count = statusMap.get(status) ?? 0;
		return { status, count, pct: round1((count / denomVault) * 100) };
	})
		.filter((e) => e.count > 0)
		.sort((a, b) => b.count - a.count);

	const halfStarHistogram: AnalyticsHalfStarBucket[] = halfStarBuckets.map((stars) => {
		const count = halfStarCounts.get(stars) ?? 0;
		return {
			stars,
			ratingValue: stars * 2,
			count,
			pct: ratedCount > 0 ? round1((count / ratedCount) * 100) : 0,
		};
	});

	let modeStars: { stars: number; count: number } | null = null;
	for (const b of halfStarHistogram) {
		if (b.count > 0 && (!modeStars || b.count > modeStars.count)) {
			modeStars = { stars: b.stars, count: b.count };
		}
	}

	const byDecade: AnalyticsDecadePoint[] = Array.from(decadeAgg.entries())
		.map(([decade, rec]) => {
			const avgRating = rec.ratedCount > 0 ? round2(rec.ratingSum / rec.ratedCount) : null;
			return {
				decade,
				count: rec.count,
				avgRating,
				avgStars: avgRating !== null ? round2(avgRating / 2) : null,
			};
		})
		.sort((a, b) => a.decade.localeCompare(b.decade));

	const peakDecade =
		byDecade.length > 0
			? [...byDecade].sort((a, b) => b.count - a.count)[0]
			: null;

	const goldenDecadeRaw = byDecade
		.filter((d) => d.count >= 3 && d.avgRating !== null && d.avgStars !== null)
		.sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.count - a.count)[0];

	const allYearsSorted = Array.from(yearAgg.keys()).sort((a, b) => a - b);
	const maxYear = allYearsSorted[allYearsSorted.length - 1] ?? new Date().getFullYear();
	const minRecentYear = Math.max(allYearsSorted[0] ?? maxYear, maxYear - 24);
	const byReleaseYear: AnalyticsReleaseYearPoint[] = [];
	if (allYearsSorted.length > 0) {
		for (let y = minRecentYear; y <= maxYear; y += 1) {
			const rec = yearAgg.get(y);
			const avgRating =
				rec && rec.ratedCount > 0 ? round2(rec.ratingSum / rec.ratedCount) : null;
			byReleaseYear.push({
				year: y,
				count: rec?.count ?? 0,
				avgRating,
				avgStars: avgRating !== null ? round2(avgRating / 2) : null,
			});
		}
	}

	const topGenres = finalizeRanked(genreAgg, 10, "count");
	const topGenresByRating = finalizeRanked(genreAgg, 10, "rating", 3);
	const topDirectors = finalizeRanked(directorAgg, 8, "count");
	const topDirectorsByRating = finalizeRanked(directorAgg, 8, "rating", 3);
	const topCast = finalizeRanked(castAgg, 8, "count");
	const topCastByRating = finalizeRanked(castAgg, 8, "rating", 3);

	const avgRating = ratedCount > 0 ? round2(ratingSum / ratedCount) : null;
	const avgStars = avgRating !== null ? round2(avgRating / 2) : null;
	const totalHours = Math.round(totalRuntimeMin / 60);
	const totalDays = round1(totalRuntimeMin / 1440);
	const avgRuntimeMin =
		runtimeCountForAvg > 0 ? Math.round(runtimeSumForAvg / runtimeCountForAvg) : null;

	const byFormat = Array.from(formatMap.entries())
		.map(([format, rec]) => ({
			format,
			count: rec.count,
			totalSpent: round2(rec.totalSpent),
		}))
		.sort((a, b) => b.count - a.count || b.totalSpent - a.totalSpent);

	const byStore = Array.from(storeMap.entries())
		.map(([store, rec]) => ({
			store,
			count: rec.count,
			totalSpent: round2(rec.totalSpent),
		}))
		.sort((a, b) => b.totalSpent - a.totalSpent || b.count - a.count)
		.slice(0, 8);

	const quickWins = watchlistItems
		.filter((i) => i.runtimeMin && i.runtimeMin > 0 && i.runtimeMin <= 105)
		.sort((a, b) => (a.runtimeMin ?? 999) - (b.runtimeMin ?? 999))
		.slice(0, 8);

	const finishedOrAbandoned = allWatchedCount + allDroppedCount + allPausedCount;
	const completionRate =
		finishedOrAbandoned > 0 ? Math.round((allWatchedCount / finishedOrAbandoned) * 100) : null;
	const dropRate =
		finishedOrAbandoned > 0 ? Math.round((allDroppedCount / finishedOrAbandoned) * 100) : null;
	const rewatchRate =
		allWatchedCount > 0 ? Math.round((rewatchedItemsCount / allWatchedCount) * 100) : null;
	const cinemaShare =
		allWatchedCount > 0 ? Math.round((allCinemaCount / allWatchedCount) * 100) : null;
	const avgRatingCinema =
		cinemaRatingCount > 0 ? round2(cinemaRatingSum / cinemaRatingCount) : null;
	const avgRatingHome = homeRatingCount > 0 ? round2(homeRatingSum / homeRatingCount) : null;

	const completionByType = Array.from(typeCompletionMap.entries())
		.filter(([, rec]) => rec.watched + rec.dropped > 0)
		.map(([type, rec]) => ({
			type,
			watched: rec.watched,
			dropped: rec.dropped,
			total: rec.total,
			rate: Math.round((rec.watched / (rec.watched + rec.dropped)) * 100),
		}))
		.sort((a, b) => b.total - a.total);

	const completionByGenre = Array.from(genreCompletionMap.values())
		.filter((rec) => rec.watched + rec.dropped >= 3)
		.map((rec) => ({
			genre: rec.label,
			watched: rec.watched,
			dropped: rec.dropped,
			total: rec.total,
			rate: Math.round((rec.watched / (rec.watched + rec.dropped)) * 100),
		}))
		.sort((a, b) => b.total - a.total)
		.slice(0, 10);

	const topFranchises = Array.from(franchiseMap.entries())
		.filter(([, rec]) => rec.total >= 2)
		.map(([name, rec]) => ({
			name,
			watched: rec.watched,
			total: rec.total,
			pct: Math.round((rec.watched / rec.total) * 100),
		}))
		.sort((a, b) => b.total - a.total || b.pct - a.pct)
		.slice(0, 10);

	const topGenreRated = topGenresByRating[0];

	return {
		overview: {
			scope,
			vaultTotalItems,
			vaultWatchedCount,
			totalItems: scopedItems.length,
			watchedCount,
			watchingCount,
			watchlistCount,
			droppedCount,
			pausedCount,
			favoritesCount,
			ownedCount,
			cinemaCount,
			totalWatchSessions,
			totalRewatches,
			totalRuntimeMin,
			totalHours,
			totalDays,
			avgRuntimeMin,
			avgRating,
			avgStars,
			ratedCount,
			fiveStarCount,
			fourPlusShare: ratedCount > 0 ? Math.round((fourPlusCount / ratedCount) * 100) : null,
			modeStars,
			byType,
			byStatus,
			topGenres,
			topDirectors,
			topGenresByRating,
			topDirectorsByRating,
			topCast,
			topCastByRating,
			byDecade,
			byReleaseYear,
			peakDecade: peakDecade
				? { decade: peakDecade.decade, count: peakDecade.count }
				: null,
			halfStarHistogram,
			ratingHistogram: [1, 2, 3, 4, 5].map((bucket) => ({
				bucket,
				count: starHist.get(bucket) ?? 0,
			})),
			milestones: {
				oldest,
				newest,
				longest,
				shortest,
				mostRewatched,
				goldenDecade:
					goldenDecadeRaw &&
					goldenDecadeRaw.avgStars !== null &&
					goldenDecadeRaw.avgRating !== null
						? {
								decade: goldenDecadeRaw.decade,
								avgStars: goldenDecadeRaw.avgStars,
								avgRating: goldenDecadeRaw.avgRating,
								count: goldenDecadeRaw.count,
							}
						: null,
				topRatedGenre:
					topGenreRated &&
					topGenreRated.avgStars !== null &&
					topGenreRated.avgRating !== null
						? {
								name: topGenreRated.name,
								avgStars: topGenreRated.avgStars,
								avgRating: topGenreRated.avgRating,
								count: topGenreRated.count,
							}
						: null,
			},
		},
		spending: {
			ownedCount: allOwnedCount,
			pricedCount,
			totalSpent: round2(totalSpent),
			totalOriginal: round2(totalOriginal),
			totalSavings: round2(totalSavings),
			avgPricePerItem: pricedCount > 0 ? round2(totalSpent / pricedCount) : null,
			costPerHour:
				spentWatchedHours > 0 ? round2(spentWatchedCost / spentWatchedHours) : null,
			unwatchedOwnedItems: unwatchedOwnedItems.sort(
				(a, b) => (b.pricePaid ?? 0) - (a.pricePaid ?? 0)
			),
			unwatchedOwnedValue: round2(unwatchedOwnedValue),
			byFormat,
			byStore,
			bestValueItems: bestValueCandidates
				.sort((a, b) => a.costPerHour - b.costPerHour)
				.slice(0, 6),
		},
		watchlist: {
			totalWatchlist: watchlistItems.length,
			estimatedRuntimeMin: wlEstimatedMin,
			estimatedHours: round1(wlEstimatedMin / 60),
			knownRuntimeCount: wlKnownRuntime,
			avgReleaseYear: wlYearCount > 0 ? Math.round(wlYearSum / wlYearCount) : null,
			byRuntimeBucket: wlBucketOrder.map((bucket) => ({
				bucket,
				count: wlBuckets.get(bucket)!.count,
				totalMin: wlBuckets.get(bucket)!.totalMin,
			})),
			byType: Array.from(wlTypeMap.entries())
				.map(([type, count]) => ({ type, count }))
				.sort((a, b) => b.count - a.count),
			topGenres: Array.from(wlGenreMap.values())
				.map((rec) => ({ name: rec.label, count: rec.count }))
				.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
				.slice(0, 8),
			quickWins,
		},
		patterns: {
			completionRate,
			dropRate,
			rewatchRate,
			cinemaShare,
			avgRatingCinema,
			avgStarsCinema: avgRatingCinema !== null ? round2(avgRatingCinema / 2) : null,
			avgRatingHome,
			avgStarsHome: avgRatingHome !== null ? round2(avgRatingHome / 2) : null,
			cinemaSessionsCount,
			cinemaFormats: Array.from(cinemaFormatMap.entries())
				.map(([format, count]) => ({ format, count }))
				.sort((a, b) => b.count - a.count),
			cinemaByYear: Array.from(cinemaYearMap.entries())
				.map(([year, count]) => ({ year, count }))
				.sort((a, b) => a.year - b.year),
			completionByType,
			completionByGenre,
			topFranchises,
		},
	};
}
