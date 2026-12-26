import test from "node:test";
import assert from "node:assert/strict";
import { importTs } from "./_loader.mjs";

function makeItem(overrides = {}) {
	return {
		id: overrides.filePath ?? "Filmes/Sample.md",
		filePath: overrides.filePath ?? "Filmes/Sample.md",
		fileName: overrides.fileName ?? "Sample",
		type: "filme",
		title: "Sample",
		status: "Assistido",
		favorite: false,
		genres: [],
		directors: [],
		cast: [],
		watchCount: 1,
		watchLog: [],
		seenInCinema: false,
		owned: false,
		streamingServices: [],
		tags: [],
		notebookEnabled: false,
		mtime: 1000,
		ctime: 1000,
		...overrides,
	};
}

test("cinema flag normalizes from frontmatter and watch_log, serializes cleanly and preserves unknown keys", async () => {
	const {
		normalizeMediaItem,
		applyEditableFieldsToFrontmatter,
		mediaItemToEditable,
	} = await importTs("src/data/normalize.ts");
	const { buildDiaryTimeline, computeDiaryStats, filterDiaryEntries, buildLogSessionPatch } =
		await importTs("src/data/diary.ts");

	const item = normalizeMediaItem(
		{
			title: "Dune: Part Two",
			year: 2024,
			status: "Assistido",
			stars: 5,
			watch_log: [
				{
					date: "2024-03-01",
					stars: 5,
					cinema: true,
					cinema_format: "IMAX",
					cinema_venue: "Cinemark Eldorado",
				},
			],
		},
		"Filmes/Dune Part Two (2024).md",
		"Dune Part Two (2024)"
	);

	assert.equal(item.seenInCinema, true);
	assert.equal(item.cinemaFormat, "IMAX");
	assert.equal(item.cinemaVenue, "Cinemark Eldorado");
	assert.equal(item.watchLog[0].inCinema, true);

	const target = { custom_user_field: "keep-me", no_cinema: true };
	applyEditableFieldsToFrontmatter(target, {
		...mediaItemToEditable(item),
		watchLog: item.watchLog,
	});
	assert.equal(target.custom_user_field, "keep-me");
	assert.equal(target.seen_in_cinema, true);
	assert.equal(target.cinema_format, "IMAX");
	assert.equal("no_cinema" in target, false);

	const homeItem = makeItem({
		filePath: "Filmes/Arrival (2016).md",
		title: "Arrival",
		lastWatched: "2024-03-10",
		seenInCinema: false,
	});

	const timeline = buildDiaryTimeline([item, homeItem]);
	assert.equal(computeDiaryStats(timeline).cinemaSessions, 1);
	const onlyCinema = filterDiaryEntries(timeline, { onlyCinema: true });
	assert.equal(onlyCinema.length, 1);
	assert.equal(onlyCinema[0].item.title, "Dune: Part Two");

	const logPatch = buildLogSessionPatch(homeItem, {
		date: "2026-06-15",
		rating: 10,
		rewatch: true,
		inCinema: true,
		cinemaFormat: "Dolby Cinema",
		cinemaVenue: "UCI",
	});
	assert.equal(logPatch.seenInCinema, true);
	assert.equal(logPatch.cinemaFormat, "Dolby Cinema");
	assert.equal(logPatch.watchLog?.[0]?.inCinema, true);
});

test("extended library filters support cinema, decade, runtime buckets and owned-unwatched cleanly", async () => {
	const { DEFAULT_FILTER_STATE, filterAndSortMedia, hasActiveFilters, classifyRuntimeBucket } =
		await importTs("src/data/filterAndSort.ts");

	assert.equal(classifyRuntimeBucket(78), "short");
	assert.equal(classifyRuntimeBucket(115), "standard");
	assert.equal(classifyRuntimeBucket(155), "long");
	assert.equal(classifyRuntimeBucket(195), "epic");
	assert.equal(classifyRuntimeBucket(undefined), "unknown");

	const items = [
		makeItem({
			filePath: "Filmes/A.md",
			title: "Dune 2",
			year: 2024,
			runtimeMin: 166,
			seenInCinema: true,
			owned: true,
			status: "Assistido",
		}),
		makeItem({
			filePath: "Filmes/B.md",
			title: "Run Lola Run",
			year: 1998,
			runtimeMin: 81,
			seenInCinema: false,
			owned: true,
			status: "Watchlist",
		}),
	];

	const cinemaOnly = { ...DEFAULT_FILTER_STATE, onlyCinema: true };
	assert.equal(hasActiveFilters(cinemaOnly), true);
	assert.equal(filterAndSortMedia(items, cinemaOnly).length, 1);

	const decade90s = { ...DEFAULT_FILTER_STATE, decade: "1990s" };
	assert.equal(hasActiveFilters(decade90s), true);
	assert.equal(filterAndSortMedia(items, decade90s)[0].title, "Run Lola Run");

	const shortOnly = { ...DEFAULT_FILTER_STATE, runtimeBucket: "short" };
	assert.equal(filterAndSortMedia(items, shortOnly)[0].title, "Run Lola Run");

	const ownedUnwatched = { ...DEFAULT_FILTER_STATE, onlyOwnedUnwatched: true };
	assert.equal(filterAndSortMedia(items, ownedUnwatched)[0].title, "Run Lola Run");
	assert.equal(hasActiveFilters(DEFAULT_FILTER_STATE), false);
});

test("triage queue, reversible batch patches, undo stack and Shift+Click range selection work reliably", async () => {
	const {
		buildTriageQueue,
		computeTriageStats,
		buildReversibleTriageChanges,
		pushUndoEntry,
		popUndoEntry,
		computeShiftRangeSelection,
	} = await importTs("src/data/triage.ts");

	const items = [
		makeItem({ filePath: "Filmes/1.md", title: "Alpha", status: "Assistido", rating: undefined }),
		makeItem({ filePath: "Filmes/2.md", title: "Beta", status: "Watchlist", genres: ["Sci-Fi"] }),
		makeItem({
			filePath: "Filmes/3.md",
			title: "Gamma",
			status: "Assistido",
			rating: 9,
			genres: ["Drama"],
			directors: ["Villeneuve"],
			runtimeMin: 120,
			poster: "assets/posters/g.jpg",
		}),
	];

	const stats = computeTriageStats(items);
	assert.equal(stats.unrated, 1);
	assert.equal(stats.watchlist, 1);
	assert.equal(stats.noGenres, 1);

	const unratedQueue = buildTriageQueue(items, "unrated");
	assert.equal(unratedQueue.length, 1);
	assert.equal(unratedQueue[0].title, "Alpha");

	const changes = buildReversibleTriageChanges(items.slice(0, 2), {
		kind: "setCinema",
		seenInCinema: true,
		cinemaFormat: "IMAX",
	});
	assert.equal(changes.length, 2);
	assert.equal(changes[0].before.seenInCinema, false);
	assert.equal(changes[0].after.seenInCinema, true);
	assert.equal(changes[0].after.cinemaFormat, "IMAX");

	let stack = [];
	stack = pushUndoEntry(stack, { id: "u1", label: "Cinema", changes, timestamp: 1 });
	assert.equal(stack.length, 1);
	const popped = popUndoEntry(stack);
	assert.equal(popped.entry?.id, "u1");
	assert.equal(popped.rest.length, 0);

	const ordered = ["Filmes/1.md", "Filmes/2.md", "Filmes/3.md"];
	const sel1 = computeShiftRangeSelection(ordered, null, "Filmes/1.md", new Set(), false);
	assert.deepEqual([...sel1], ["Filmes/1.md"]);
	const selRange = computeShiftRangeSelection(ordered, "Filmes/1.md", "Filmes/3.md", sel1, true);
	assert.deepEqual([...selRange], ordered);
});

test("annual wrapped computes cinema trips, streaks, podium and exports rich Obsidian markdown", async () => {
	const { extractWrappedYears, computeWrappedReport, renderWrappedMarkdown } =
		await importTs("src/data/wrapped.ts");

	const items = [
		makeItem({
			filePath: "Filmes/Dune 2 (2024).md",
			fileName: "Dune 2 (2024)",
			title: "Dune: Part Two",
			year: 2024,
			rating: 10,
			favorite: true,
			runtimeMin: 166,
			genres: ["Sci-Fi", "Adventure"],
			directors: ["Denis Villeneuve"],
			seenInCinema: true,
			cinemaFormat: "IMAX",
			watchCount: 2,
			watchLog: [
				{ date: "2026-03-01", rating: 10, rewatch: false, inCinema: true, cinemaFormat: "IMAX" },
				{ date: "2026-03-02", rating: 10, rewatch: true, inCinema: true, cinemaFormat: "IMAX" },
			],
		}),
		makeItem({
			filePath: "Filmes/Akira (1988).md",
			fileName: "Akira (1988)",
			title: "Akira",
			type: "anime",
			year: 1988,
			rating: 9,
			runtimeMin: 124,
			genres: ["Sci-Fi", "Anime"],
			directors: ["Katsuhiro Otomo"],
			lastWatched: "2026-03-03",
			watchLog: [{ date: "2026-03-03", rating: 9, rewatch: false }],
		}),
	];

	assert.deepEqual(extractWrappedYears(items), [2026]);
	const report = computeWrappedReport(items, 2026, "pt-BR");
	assert.equal(report.totalSessions, 3);
	assert.equal(report.uniqueTitles, 2);
	assert.equal(report.cinemaTripsCount, 2);
	assert.equal(report.rewatchesCount, 1);
	assert.equal(report.records.longestStreakDays, 3);
	assert.equal(report.topRated[0].title, "Dune: Part Two");

	const md = renderWrappedMarkdown(report, {
		locale: "pt-BR",
		ratingDisplayMode: "stars",
		formatMoney: (v) => `R$ ${v.toFixed(2)}`,
		generatedAtIso: "2026-12-22",
	});
	assert.ok(md.includes("type: wrapped"));
	assert.ok(md.includes("cinema_trips: 2"));
	assert.ok(md.includes("[[Dune 2 (2024)|Dune: Part Two]]"));
	assert.ok(md.includes("## Sessões no Cinema"));
});

test("analytics v2 computes all 4 tabs including spending, watchlist health and cinema vs home patterns", async () => {
	const { computeAnalyticsReport } = await importTs("src/data/analytics.ts");

	const items = [
		makeItem({
			filePath: "Filmes/Interstellar.md",
			title: "Interstellar",
			year: 2014,
			status: "Assistido",
			rating: 10,
			runtimeMin: 169,
			genres: ["Sci-Fi"],
			directors: ["Christopher Nolan"],
			owned: true,
			mediaFormat: "4K UHD",
			pricePaid: 80,
			priceOriginal: 120,
			store: "Amazon",
			seenInCinema: true,
			cinemaFormat: "IMAX",
			watchCount: 2,
			watchLog: [
				{ date: "2025-11-10", rating: 10, rewatch: false, inCinema: true, cinemaFormat: "IMAX" },
			],
		}),
		makeItem({
			filePath: "Filmes/ShelfUnwatched.md",
			title: "Blade Runner",
			year: 1982,
			status: "Watchlist",
			watchCount: 0,
			runtimeMin: 95,
			genres: ["Sci-Fi"],
			owned: true,
			mediaFormat: "Blu-ray",
			pricePaid: 50,
			store: "Amazon",
		}),
		makeItem({
			filePath: "Filmes/DroppedFilm.md",
			title: "Boring Movie",
			year: 2020,
			status: "Abandonado",
			rating: 4,
			runtimeMin: 110,
			genres: ["Drama"],
		}),
	];

	const analytics = computeAnalyticsReport(items);

	// Tab 1: Overview
	assert.equal(analytics.overview.totalItems, 3);
	assert.equal(analytics.overview.cinemaCount, 1);

	// Tab 2: Spending
	assert.equal(analytics.spending.totalSpent, 130);
	assert.equal(analytics.spending.totalSavings, 40);
	assert.equal(analytics.spending.unwatchedOwnedItems.length, 1);
	assert.equal(analytics.spending.unwatchedOwnedValue, 50);
	assert.equal(analytics.spending.bestValueItems.length, 1);

	// Tab 3: Watchlist
	assert.equal(analytics.watchlist.totalWatchlist, 1);
	assert.equal(analytics.watchlist.quickWins.length, 1);
	assert.equal(analytics.watchlist.quickWins[0].title, "Blade Runner");

	// Tab 4: Patterns
	assert.equal(analytics.patterns.completionRate, 50);
	assert.equal(analytics.patterns.dropRate, 50);
	assert.equal(analytics.patterns.avgRatingCinema, 10);
	assert.equal(analytics.patterns.cinemaFormats[0].format, "IMAX");
});

test("analytics v2.1 supports watched scope, 10-bar half-star histogram, cast rankings, milestones and exact filters", async () => {
	const { computeAnalyticsReport } = await importTs("src/data/analytics.ts");
	const { DEFAULT_FILTER_STATE, filterAndSortMedia, hasActiveFilters } =
		await importTs("src/data/filterAndSort.ts");

	const items = [
		makeItem({
			filePath: "Filmes/A.md",
			title: "Film A",
			year: 1995,
			status: "Assistido",
			rating: 7, // 3.5★
			runtimeMin: 120,
			genres: ["Sci-Fi"],
			directors: ["Dir One"],
			cast: ["Actor X", "Actor Y"],
			watchCount: 2,
		}),
		makeItem({
			filePath: "Filmes/B.md",
			title: "Film B",
			year: 1999,
			status: "Assistido",
			rating: 9, // 4.5★
			runtimeMin: 150,
			genres: ["Sci-Fi"],
			directors: ["Dir One"],
			cast: ["Actor X"],
			watchCount: 1,
		}),
		makeItem({
			filePath: "Filmes/C.md",
			title: "Film C",
			year: 1997,
			status: "Assistido",
			rating: 9, // 4.5★
			runtimeMin: 90,
			genres: ["Sci-Fi"],
			directors: ["Dir One"],
			cast: ["Actor X"],
			watchCount: 1,
		}),
		makeItem({
			filePath: "Filmes/D.md",
			title: "Watchlist Only",
			year: 2024,
			status: "Watchlist",
			watchCount: 0,
			runtimeMin: 100,
			genres: ["Horror"],
			directors: ["Dir WL"],
			cast: ["Actor WL"],
		}),
	];

	const watchedReport = computeAnalyticsReport(items, "watched");
	assert.equal(watchedReport.overview.totalItems, 3);
	assert.equal(watchedReport.overview.vaultTotalItems, 4);
	assert.equal(watchedReport.overview.topGenres.length, 1); // Excludes Watchlist "Horror"
	assert.equal(watchedReport.overview.halfStarHistogram.length, 10);
	assert.equal(watchedReport.overview.modeStars?.stars, 4.5);
	assert.equal(watchedReport.overview.avgStars, 4.17);
	assert.equal(watchedReport.overview.topCast[0].name, "Actor X");
	assert.equal(watchedReport.overview.topCast[0].count, 3);
	assert.equal(watchedReport.overview.milestones.goldenDecade?.decade, "1990s");
	assert.equal(watchedReport.overview.milestones.oldest?.year, 1995);
	assert.equal(watchedReport.overview.milestones.longest?.runtimeMin, 150);

	// Exact rating & releaseYear filters
	const exactFilter = { ...DEFAULT_FILTER_STATE, exactRating: 7 };
	assert.equal(hasActiveFilters(exactFilter), true);
	assert.equal(filterAndSortMedia(items, exactFilter).length, 1);
	assert.equal(filterAndSortMedia(items, exactFilter)[0].title, "Film A");

	const yearFilter = { ...DEFAULT_FILTER_STATE, releaseYear: 1999 };
	assert.equal(hasActiveFilters(yearFilter), true);
	assert.equal(filterAndSortMedia(items, yearFilter)[0].title, "Film B");
});

test("case-insensitive genre merging and wrapped v2 delta + half-star histogram + cast posters work cleanly", async () => {
	const { computeAnalyticsReport } = await importTs("src/data/analytics.ts");
	const { computeWrappedReport } = await importTs("src/data/wrapped.ts");

	const items = [
		makeItem({
			filePath: "Filmes/1.md",
			title: "Duna 3",
			year: 2026,
			rating: 10,
			genres: ["Ficção científica"],
			directors: ["Denis Villeneuve"],
			cast: ["Timothée Chalamet"],
			seenInCinema: true,
			watchLog: [{ date: "2026-12-18", rating: 10, rewatch: false, inCinema: true, note: "Épico!" }],
		}),
		makeItem({
			filePath: "Filmes/2.md",
			title: "Duna 2",
			year: 2024,
			rating: 9,
			genres: ["Ficção Científica"],
			directors: ["Denis Villeneuve"],
			cast: ["Timothée Chalamet"],
			watchLog: [{ date: "2026-05-20", rating: 9, rewatch: false }],
		}),
		makeItem({
			filePath: "Filmes/3.md",
			title: "Old Film",
			year: 2005,
			rating: 6,
			genres: ["Ficção científica"],
			watchLog: [{ date: "2023-04-10", rating: 6, rewatch: false }],
		}),
	];

	const analytics = computeAnalyticsReport(items, "watched");
	assert.equal(analytics.overview.topGenres.length, 1);
	assert.equal(analytics.overview.topGenres[0].name, "Ficção científica");
	assert.equal(analytics.overview.topGenres[0].count, 3);

	const wrapped2026 = computeWrappedReport(items, 2026, "pt-BR");
	assert.equal(wrapped2026.halfStarHistogram.length, 10);
	assert.equal(wrapped2026.avgStars, 4.75);
	assert.ok((wrapped2026.ratingDeltaStars ?? 0) > 0);
	assert.equal(wrapped2026.cinemaTrips[0].note, "Épico!");
	assert.equal(wrapped2026.topDirectors[0].sampleItems?.length, 2);
	assert.equal(wrapped2026.topCast[0].sampleItems?.length, 2);
});

test("triage smart initial preset, missing-metadata detection and curated list membership toggle work cleanly", async () => {
	const {
		pickInitialTriagePreset,
		getItemMissingMetadataFields,
	} = await importTs("src/data/triage.ts");
	const {
		isItemInListLinks,
		addItemToListEntries,
		removeItemFromListEntries,
	} = await importTs("src/data/curatedLists.ts");

	assert.equal(
		pickInitialTriagePreset({ unrated: 3, watchlist: 10, noGenres: 2, incomplete: 5, all: 20 }),
		"unrated"
	);
	assert.equal(
		pickInitialTriagePreset({ unrated: 0, watchlist: 153, noGenres: 5, incomplete: 21, all: 1026 }),
		"incomplete"
	);
	assert.equal(
		pickInitialTriagePreset({ unrated: 0, watchlist: 12, noGenres: 0, incomplete: 0, all: 40 }),
		"watchlist"
	);
	assert.equal(
		pickInitialTriagePreset({ unrated: 0, watchlist: 0, noGenres: 0, incomplete: 0, all: 40 }),
		"all"
	);

	const sparse = makeItem({
		fileName: "Dune Part Two (2024)",
		title: "Dune: Part Two",
		genres: [],
		directors: ["Denis Villeneuve"],
		runtimeMin: undefined,
		poster: undefined,
	});
	assert.deepEqual(getItemMissingMetadataFields(sparse), ["genres", "runtime", "poster"]);

	const initialEntries = [
		{ link: "Interstellar (2014)", note: "Masterpiece" },
	];
	assert.equal(isItemInListLinks(initialEntries.map((e) => e.link), sparse), false);

	const added = addItemToListEntries(initialEntries, sparse);
	assert.equal(added.length, 2);
	assert.equal(isItemInListLinks(added.map((e) => e.link), sparse), true);

	const removed = removeItemFromListEntries(added, sparse);
	assert.equal(removed.length, 1);
	assert.equal(removed[0].note, "Masterpiece");
});

test("wrapped year switcher slides window to follow selectedYear across full history", async () => {
	const { getVisibleWrappedYears } = await importTs("src/data/wrapped.ts");
	const years = Array.from({ length: 23 }, (_, i) => 2004 + i); // 2004..2026

	assert.deepEqual(getVisibleWrappedYears(years, "all", 6), [2021, 2022, 2023, 2024, 2025, 2026]);
	assert.deepEqual(getVisibleWrappedYears(years, 2026, 6), [2021, 2022, 2023, 2024, 2025, 2026]);
	assert.deepEqual(getVisibleWrappedYears(years, 2018, 6), [2015, 2016, 2017, 2018, 2019, 2020]);
	assert.deepEqual(getVisibleWrappedYears(years, 2004, 6), [2004, 2005, 2006, 2007, 2008, 2009]);
	assert.deepEqual(getVisibleWrappedYears([2024, 2025, 2026], 2024, 6), [2024, 2025, 2026]);
});
