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

export interface AnalyticsOverview {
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
	avgRating: number | null;
	ratedCount: number;
	byType: Array<{ type: ConcreteMediaType; count: number; pct: number }>;
	byStatus: Array<{ status: WatchStatus; count: number; pct: number }>;
	topGenres: Array<{ name: string; count: number; avgRating: number | null }>;
	topDirectors: Array<{ name: string; count: number; avgRating: number | null }>;
	byDecade: Array<{ decade: string; count: number }>;
	ratingHistogram: Array<{ bucket: number; count: number }>;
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
	avgRatingHome: number | null;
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

export function computeAnalyticsReport(items: MediaItem[]): AnalyticsReport {
	const totalItems = items.length;
	const timeline = buildDiaryTimeline(items);

	// --- Overview ---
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
	let ratingSum = 0;
	let ratedCount = 0;

	const typeMap = new Map<ConcreteMediaType, number>();
	for (const t of CONCRETE_MEDIA_TYPES) typeMap.set(t, 0);
	const statusMap = new Map<WatchStatus, number>();
	for (const s of WATCH_STATUSES) statusMap.set(s, 0);

	const genreAgg = new Map<string, { count: number; ratingSum: number; ratingCount: number }>();
	const directorAgg = new Map<string, { count: number; ratingSum: number; ratingCount: number }>();
	const decadeMap = new Map<string, number>();
	const starHist = new Map<number, number>([
		[1, 0],
		[2, 0],
		[3, 0],
		[4, 0],
		[5, 0],
	]);

	// --- Spending ---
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

	// --- Watchlist ---
	const watchlistItems: MediaItem[] = [];
	const wlBucketOrder: RuntimeBucketId[] = ["short", "standard", "long", "epic", "unknown"];
	const wlBuckets = new Map<RuntimeBucketId, { count: number; totalMin: number }>();
	for (const b of wlBucketOrder) wlBuckets.set(b, { count: 0, totalMin: 0 });
	const wlTypeMap = new Map<ConcreteMediaType, number>();
	const wlGenreMap = new Map<string, number>();
	let wlEstimatedMin = 0;
	let wlKnownRuntime = 0;
	let wlYearSum = 0;
	let wlYearCount = 0;

	// --- Patterns ---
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
		{ watched: number; dropped: number; total: number }
	>();
	const franchiseMap = new Map<string, { watched: number; total: number }>();

	for (const item of items) {
		typeMap.set(item.type, (typeMap.get(item.type) ?? 0) + 1);
		statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);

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
			rewatchedItemsCount += 1;
		}

		if (item.runtimeMin && item.runtimeMin > 0 && sessions > 0) {
			totalRuntimeMin += item.runtimeMin * sessions;
		}

		if (item.rating !== undefined) {
			ratingSum += item.rating;
			ratedCount += 1;
			const stars = toStars(item.rating);
			if (stars !== undefined) {
				const bucket = Math.max(1, Math.min(5, Math.ceil(stars)));
				starHist.set(bucket, (starHist.get(bucket) ?? 0) + 1);
			}
			if (item.seenInCinema) {
				cinemaRatingSum += item.rating;
				cinemaRatingCount += 1;
			} else if (item.status === "Assistido" || sessions > 0) {
				homeRatingSum += item.rating;
				homeRatingCount += 1;
			}
		}

		for (const g of item.genres) {
			const agg = genreAgg.get(g) ?? { count: 0, ratingSum: 0, ratingCount: 0 };
			agg.count += 1;
			if (item.rating !== undefined) {
				agg.ratingSum += item.rating;
				agg.ratingCount += 1;
			}
			genreAgg.set(g, agg);

			const gc = genreCompletionMap.get(g) ?? { watched: 0, dropped: 0, total: 0 };
			gc.total += 1;
			if (item.status === "Assistido") gc.watched += 1;
			if (item.status === "Abandonado") gc.dropped += 1;
			genreCompletionMap.set(g, gc);
		}

		for (const d of item.directors) {
			const agg = directorAgg.get(d) ?? { count: 0, ratingSum: 0, ratingCount: 0 };
			agg.count += 1;
			if (item.rating !== undefined) {
				agg.ratingSum += item.rating;
				agg.ratingCount += 1;
			}
			directorAgg.set(d, agg);
		}

		if (item.year && item.year >= 1880 && item.year <= 2200) {
			const dec = `${Math.floor(item.year / 10) * 10}s`;
			decadeMap.set(dec, (decadeMap.get(dec) ?? 0) + 1);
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
				wlGenreMap.set(g, (wlGenreMap.get(g) ?? 0) + 1);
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

	// Cinema sessions & formats from diary timeline (plus untimed cinema flags)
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
	for (const item of items) {
		if (item.seenInCinema && !seenCinemaTimelineIds.has(item.id)) {
			cinemaSessionsCount += 1;
			const fmt = item.cinemaFormat?.trim() || "2D";
			cinemaFormatMap.set(fmt, (cinemaFormatMap.get(fmt) ?? 0) + 1);
		}
	}

	const denomTotal = Math.max(1, totalItems);
	const byType = CONCRETE_MEDIA_TYPES.map((type) => {
		const count = typeMap.get(type) ?? 0;
		return { type, count, pct: Math.round((count / denomTotal) * 100) };
	}).filter((e) => e.count > 0);

	const byStatus = WATCH_STATUSES.map((status) => {
		const count = statusMap.get(status) ?? 0;
		return { status, count, pct: Math.round((count / denomTotal) * 100) };
	}).filter((e) => e.count > 0);

	const topGenres = Array.from(genreAgg.entries())
		.map(([name, agg]) => ({
			name,
			count: agg.count,
			avgRating: agg.ratingCount > 0 ? round1(agg.ratingSum / agg.ratingCount) : null,
		}))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 10);

	const topDirectors = Array.from(directorAgg.entries())
		.map(([name, agg]) => ({
			name,
			count: agg.count,
			avgRating: agg.ratingCount > 0 ? round1(agg.ratingSum / agg.ratingCount) : null,
		}))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 8);

	const byDecade = Array.from(decadeMap.entries())
		.map(([decade, count]) => ({ decade, count }))
		.sort((a, b) => a.decade.localeCompare(b.decade));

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

	const finishedOrAbandoned = watchedCount + droppedCount + pausedCount;
	const completionRate =
		finishedOrAbandoned > 0 ? Math.round((watchedCount / finishedOrAbandoned) * 100) : null;
	const dropRate =
		finishedOrAbandoned > 0 ? Math.round((droppedCount / finishedOrAbandoned) * 100) : null;
	const rewatchRate =
		watchedCount > 0 ? Math.round((rewatchedItemsCount / watchedCount) * 100) : null;
	const cinemaShare =
		watchedCount > 0 ? Math.round((cinemaCount / watchedCount) * 100) : null;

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

	const completionByGenre = Array.from(genreCompletionMap.entries())
		.filter(([, rec]) => rec.watched + rec.dropped >= 3)
		.map(([genre, rec]) => ({
			genre,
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

	return {
		overview: {
			totalItems,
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
			avgRating: ratedCount > 0 ? round1(ratingSum / ratedCount) : null,
			ratedCount,
			byType,
			byStatus,
			topGenres,
			topDirectors,
			byDecade,
			ratingHistogram: [1, 2, 3, 4, 5].map((bucket) => ({
				bucket,
				count: starHist.get(bucket) ?? 0,
			})),
		},
		spending: {
			ownedCount,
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
			topGenres: Array.from(wlGenreMap.entries())
				.map(([name, count]) => ({ name, count }))
				.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
				.slice(0, 8),
			quickWins,
		},
		patterns: {
			completionRate,
			dropRate,
			rewatchRate,
			cinemaShare,
			avgRatingCinema:
				cinemaRatingCount > 0 ? round1(cinemaRatingSum / cinemaRatingCount) : null,
			avgRatingHome: homeRatingCount > 0 ? round1(homeRatingSum / homeRatingCount) : null,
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
