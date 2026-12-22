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
		owned: false,
		streamingServices: [],
		tags: [],
		notebookEnabled: false,
		mtime: 1000,
		ctime: 1000,
		...overrides,
	};
}

test("diary builds reverse-chronological timeline, groups by month, logs and deletes sessions safely", async () => {
	const {
		buildDiaryTimeline,
		extractDiaryYears,
		filterDiaryEntries,
		groupDiaryByMonth,
		computeDiaryStats,
		buildLogSessionPatch,
		buildDeleteSessionPatch,
	} = await importTs("src/data/diary.ts");

	const items = [
		makeItem({
			filePath: "Filmes/Dune (2021).md",
			fileName: "Dune (2021)",
			title: "Dune",
			year: 2021,
			rating: 9,
			watchCount: 2,
			firstWatched: "2024-02-10",
			lastWatched: "2026-05-20",
			watchLog: [
				{ date: "2024-02-10", rating: 9, rewatch: false, note: "First watch" },
				{ date: "2026-05-20", rating: 10, rewatch: true, note: "IMAX rewatch" },
			],
		}),
		makeItem({
			filePath: "Filmes/Arrival (2016).md",
			fileName: "Arrival (2016)",
			title: "Arrival",
			year: 2016,
			rating: 10,
			lastWatched: "2026-05-03",
			watchLog: [],
		}),
	];

	const timeline = buildDiaryTimeline(items);
	assert.equal(timeline.length, 3);
	assert.equal(timeline[0].date, "2026-05-20");
	assert.equal(timeline[0].rewatch, true);
	assert.equal(timeline[1].date, "2026-05-03");
	assert.equal(timeline[1].synthetic, true);
	assert.equal(timeline[2].date, "2024-02-10");

	assert.deepEqual(extractDiaryYears(timeline), [2026, 2024]);

	const only2026 = filterDiaryEntries(timeline, { year: 2026 });
	assert.equal(only2026.length, 2);
	const groups = groupDiaryByMonth(only2026, "pt-BR");
	assert.equal(groups.length, 1);
	assert.equal(groups[0].key, "2026-05");

	const stats = computeDiaryStats(timeline);
	assert.equal(stats.totalSessions, 3);
	assert.equal(stats.uniqueTitles, 2);
	assert.equal(stats.rewatches, 1);

	// Logging a new session upgrades Watchlist -> Assistido and computes watch_count
	const watchlistItem = makeItem({
		filePath: "Filmes/Akira (1988).md",
		title: "Akira",
		status: "Watchlist",
		watchCount: 0,
		watchLog: [],
	});
	const logPatch = buildLogSessionPatch(watchlistItem, {
		date: "2026-06-15",
		rating: 10,
		rewatch: false,
		note: "Neo-Tokyo!",
	});
	assert.equal(logPatch.status, "Assistido");
	assert.equal(logPatch.watchCount, 1);
	assert.equal(logPatch.firstWatched, "2026-06-15");
	assert.equal(logPatch.lastWatched, "2026-06-15");
	assert.equal(logPatch.rating, 10);
	assert.equal(logPatch.watchLog?.length, 1);

	// Deleting a session recalculates dates & count
	const delPatch = buildDeleteSessionPatch(items[0], 1);
	assert.equal(delPatch.watchLog?.length, 1);
	assert.equal(delPatch.lastWatched, "2024-02-10");
	assert.equal(delPatch.watchCount, 1);
});

test("seriesTracker handles +1/-1 episode progress, auto-completion, and franchise summaries", async () => {
	const {
		buildEpisodeDeltaPatch,
		extractAvailableFranchises,
		computeFranchiseSummary,
	} = await importTs("src/data/seriesTracker.ts");
	const { DEFAULT_FILTER_STATE, filterAndSortMedia } = await importTs(
		"src/data/filterAndSort.ts"
	);

	const anime = makeItem({
		filePath: "Animes/Cyberpunk Edgerunners (2022).md",
		type: "anime",
		title: "Cyberpunk: Edgerunners",
		status: "Watchlist",
		seasonsTotal: 1,
		episodesTotal: 10,
		episodesWatched: 0,
		watchCount: 0,
	});

	// First +1 ep promotes Watchlist -> Assistindo
	const step1 = buildEpisodeDeltaPatch(anime, 1, "2026-06-10");
	assert.equal(step1.episodesWatched, 1);
	assert.equal(step1.status, "Assistindo");

	// Final +1 ep completes the series -> Assistido + dates + seasonsWatched
	const almostDone = { ...anime, status: "Assistindo", episodesWatched: 9 };
	const complete = buildEpisodeDeltaPatch(almostDone, 1, "2026-06-20");
	assert.equal(complete.episodesWatched, 10);
	assert.equal(complete.status, "Assistido");
	assert.equal(complete.seasonsWatched, 1);
	assert.equal(complete.watchCount, 1);
	assert.equal(complete.lastWatched, "2026-06-20");

	// Movie ignores episode delta
	const movie = makeItem({ type: "filme", franchise: "Dune", year: 2021, rating: 9, runtimeMin: 155 });
	assert.deepEqual(buildEpisodeDeltaPatch(movie, 1, "2026-06-20"), {});

	// Franchise summary + filter
	const franchiseItems = [
		movie,
		makeItem({
			filePath: "Filmes/Dune Part Two (2024).md",
			title: "Dune: Part Two",
			franchise: "Dune",
			year: 2024,
			status: "Watchlist",
			runtimeMin: 166,
		}),
		makeItem({
			filePath: "Filmes/Arrival (2016).md",
			title: "Arrival",
			year: 2016,
		}),
	];

	const franchises = extractAvailableFranchises(franchiseItems);
	assert.equal(franchises.length, 1);
	assert.equal(franchises[0].name, "Dune");
	assert.equal(franchises[0].count, 2);

	const summary = computeFranchiseSummary(franchiseItems, "Dune");
	assert.ok(summary);
	assert.equal(summary.total, 2);
	assert.equal(summary.watched, 1);
	assert.equal(summary.completionPct, 50);
	assert.equal(summary.totalRuntimeMin, 321);

	const filtered = filterAndSortMedia(franchiseItems, {
		...DEFAULT_FILTER_STATE,
		franchise: "Dune",
		sortBy: "year_asc",
	});
	assert.equal(filtered.length, 2);
	assert.equal(filtered[0].year, 2021);
	assert.equal(filtered[1].year, 2024);
});

test("curatedLists parses, serializes, reorders, resolves wikilinks, and builds templates", async () => {
	const {
		parseCuratedListMarkdown,
		serializeCuratedListMarkdown,
		resolveCuratedListEntries,
		reorderListLinks,
		addItemToListLinks,
		buildCuratedListFromTemplate,
	} = await importTs("src/data/curatedLists.ts");

	const items = [
		makeItem({
			filePath: "Filmes/The Empire Strikes Back (1980).md",
			fileName: "The Empire Strikes Back (1980)",
			title: "The Empire Strikes Back",
			rating: 10,
			favorite: true,
		}),
		makeItem({
			filePath: "Filmes/Blade Runner 2049 (2017).md",
			fileName: "Blade Runner 2049 (2017)",
			title: "Blade Runner 2049",
			rating: 9,
			favorite: true,
		}),
	];

	const md = serializeCuratedListMarkdown({
		title: "Sci-Fi Essentials",
		description: "Best sci-fi ever made",
		mode: "ranking",
		itemLinks: ["Blade Runner 2049 (2017)", "The Empire Strikes Back (1980)"],
	});

	assert.ok(md.includes("type: lista"));
	assert.ok(md.includes("list_mode: ranking"));
	assert.ok(md.includes("1. [[Blade Runner 2049 (2017)]]"));
	assert.ok(md.includes("2. [[The Empire Strikes Back (1980)]]"));

	const parsed = parseCuratedListMarkdown(
		md,
		{ type: "lista", title: "Sci-Fi Essentials", list_mode: "ranking", description: "Best sci-fi ever made" },
		"Listas/Sci-Fi Essentials.md",
		"Sci-Fi Essentials"
	);
	assert.equal(parsed.mode, "ranking");
	assert.deepEqual(parsed.itemLinks, [
		"Blade Runner 2049 (2017)",
		"The Empire Strikes Back (1980)",
	]);

	// Reorder via Drag & Drop helper
	const reordered = reorderListLinks(parsed.itemLinks, 1, 0);
	assert.deepEqual(reordered, [
		"The Empire Strikes Back (1980)",
		"Blade Runner 2049 (2017)",
	]);

	// Deduplicated add
	const noDup = addItemToListLinks(reordered, items[0]);
	assert.equal(noDup.length, 2);

	const resolved = resolveCuratedListEntries({ ...parsed, itemLinks: reordered }, items);
	assert.equal(resolved[0].rank, 1);
	assert.equal(resolved[0].item?.title, "The Empire Strikes Back");

	// Template generation
	const top10 = buildCuratedListFromTemplate("top10", items, "pt-BR");
	assert.equal(top10.mode, "ranking");
	assert.equal(top10.itemLinks[0], "The Empire Strikes Back (1980)");
});

test("diary heatmap, calendar month matrix, and curated list curator notes + Letterboxd list CSV import", async () => {
	const {
		buildDiaryTimeline,
		buildDiaryHeatmap,
		buildDiaryCalendarMonth,
		computeDiaryStats,
	} = await importTs("src/data/diary.ts");
	const {
		parseCuratedListMarkdown,
		serializeCuratedListMarkdown,
		resolveCuratedListEntries,
		computeCuratedListStats,
		buildCuratedListFromLetterboxdCsv,
	} = await importTs("src/data/curatedLists.ts");

	const items = [
		makeItem({
			filePath: "Filmes/The Empire Strikes Back (1980).md",
			fileName: "The Empire Strikes Back (1980)",
			title: "The Empire Strikes Back",
			year: 1980,
			rating: 10,
			runtimeMin: 124,
			genres: ["Sci-Fi", "Aventura"],
			directors: ["Irvin Kershner"],
			letterboxdUri: "https://boxd.it/27Vw",
			backdropUrl: "app://local/empire-bg.jpg",
			watchLog: [
				{ date: "2026-05-22", rating: 10, rewatch: true, note: "Still the best" },
			],
		}),
		makeItem({
			filePath: "Filmes/Dune (2021).md",
			fileName: "Dune (2021)",
			title: "Dune",
			year: 2021,
			rating: 9,
			runtimeMin: 155,
			genres: ["Sci-Fi"],
			directors: ["Denis Villeneuve"],
			watchLog: [{ date: "2026-05-22", rating: 9, rewatch: false }],
		}),
	];

	const timeline = buildDiaryTimeline(items);
	const stats = computeDiaryStats(timeline);
	assert.equal(stats.totalRuntimeMin, 279);
	assert.equal(stats.topGenres[0].name, "Sci-Fi");
	assert.equal(stats.topGenres[0].count, 2);
	assert.equal(stats.starHistogram.find((b) => b.bucket === 5)?.count, 2);

	const heatmap = buildDiaryHeatmap(timeline, 2026);
	assert.equal(heatmap.activeDays, 1);
	assert.equal(heatmap.monthlyCounts[4], 2); // May = index 4
	assert.ok(heatmap.weeks.length >= 52);

	const calMay = buildDiaryCalendarMonth(timeline, 2026, 5);
	assert.equal(calMay.length % 7, 0);
	const may22 = calMay.find((c) => c.date === "2026-05-22");
	assert.ok(may22);
	assert.equal(may22.entries.length, 2);

	// Curator notes round-trip in Markdown
	const mdWithNotes = serializeCuratedListMarkdown({
		title: "My Classics",
		mode: "ranking",
		itemLinks: ["The Empire Strikes Back (1980)"],
		entries: [
			{
				link: "The Empire Strikes Back (1980)",
				note: "Melhor sequência da história",
			},
		],
	});
	assert.ok(mdWithNotes.includes("1. [[The Empire Strikes Back (1980)]] — Melhor sequência da história"));

	const reparsed = parseCuratedListMarkdown(
		mdWithNotes,
		{ type: "lista", title: "My Classics", list_mode: "ranking" },
		"Listas/My Classics.md",
		"My Classics"
	);
	assert.equal(reparsed.entries[0].note, "Melhor sequência da história");

	const resolved = resolveCuratedListEntries(reparsed, items);
	const listStats = computeCuratedListStats(resolved);
	assert.equal(listStats.totalRuntimeMin, 124);
	assert.equal(listStats.heroBackdropUrl, "app://local/empire-bg.jpg");

	// Letterboxd v7 list CSV import maps to existing vault note
	const lbCsv = [
		"Letterboxd list export v7",
		"Date,Name,Tags,URL,Description",
		"2023-01-11,Favoritos,,https://boxd.it/ksEyE,Meus preferidos",
		"",
		"Position,Name,Year,URL,Description",
		"1,The Empire Strikes Back,1980,https://boxd.it/27Vw,Obra-prima",
		"2,Dune,2021,https://boxd.it/other,",
	].join("\n");

	const imported = buildCuratedListFromLetterboxdCsv(lbCsv, "favoritos.csv", items);
	assert.equal(imported.title, "Favoritos");
	assert.equal(imported.description, "Meus preferidos");
	assert.equal(imported.entries?.length, 2);
	assert.equal(imported.entries?.[0].link, "The Empire Strikes Back (1980)");
	assert.equal(imported.entries?.[0].note, "Obra-prima");
	assert.equal(imported.entries?.[1].link, "Dune (2021)");
});
