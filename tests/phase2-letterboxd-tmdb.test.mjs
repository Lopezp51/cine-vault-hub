import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { importTs } from "./_loader.mjs";

function makeExistingItem(overrides = {}) {
	return {
		id: overrides.filePath ?? "Filmes/Sample.md",
		filePath: overrides.filePath ?? "Filmes/Sample.md",
		fileName: overrides.fileName ?? "Sample",
		type: "filme",
		title: "Sample",
		status: "Assistido",
		favorite: false,
		genres: ["Sci-Fi"],
		directors: ["Denis Villeneuve"],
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

function buildTestZip(entries) {
	const localParts = [];
	const centralParts = [];
	let offset = 0;

	for (const entry of entries) {
		const nameBuf = Buffer.from(entry.path, "utf8");
		const rawBuf = Buffer.from(entry.content, "utf8");
		const compressedBuf = entry.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
		const method = entry.deflate ? 8 : 0;

		const localHeader = Buffer.alloc(30);
		localHeader.writeUInt32LE(0x04034b50, 0);
		localHeader.writeUInt16LE(20, 4);
		localHeader.writeUInt16LE(0, 6);
		localHeader.writeUInt16LE(method, 8);
		localHeader.writeUInt32LE(compressedBuf.length, 18);
		localHeader.writeUInt32LE(rawBuf.length, 22);
		localHeader.writeUInt16LE(nameBuf.length, 26);
		localHeader.writeUInt16LE(0, 28);

		localParts.push(localHeader, nameBuf, compressedBuf);

		const centralHeader = Buffer.alloc(46);
		centralHeader.writeUInt32LE(0x02014b50, 0);
		centralHeader.writeUInt16LE(20, 4);
		centralHeader.writeUInt16LE(20, 6);
		centralHeader.writeUInt16LE(0, 8);
		centralHeader.writeUInt16LE(method, 10);
		centralHeader.writeUInt32LE(compressedBuf.length, 20);
		centralHeader.writeUInt32LE(rawBuf.length, 24);
		centralHeader.writeUInt16LE(nameBuf.length, 28);
		centralHeader.writeUInt16LE(0, 30);
		centralHeader.writeUInt16LE(0, 32);
		centralHeader.writeUInt32LE(offset, 42);

		centralParts.push(centralHeader, nameBuf);
		offset += localHeader.length + nameBuf.length + compressedBuf.length;
	}

	const centralDirBuf = Buffer.concat(centralParts);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);
	eocd.writeUInt16LE(entries.length, 8);
	eocd.writeUInt16LE(entries.length, 10);
	eocd.writeUInt32LE(centralDirBuf.length, 12);
	eocd.writeUInt32LE(offset, 16);

	const full = Buffer.concat([...localParts, centralDirBuf, eocd]);
	return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

test("parseCsv handles BOM, quoted commas, escaped quotes, and multiline reviews", async () => {
	const { parseCsv } = await importTs("src/data/letterboxdParser.ts");
	const sample =
		'\uFEFFDate,Name,Year,Review\r\n2026-05-01,"Star Wars, Episode V",1980,"Masterpiece ""truly"".\nSecond line."\r\n';
	const rows = parseCsv(sample);

	assert.equal(rows.length, 2);
	assert.deepEqual(rows[0], ["Date", "Name", "Year", "Review"]);
	assert.equal(rows[1][1], "Star Wars, Episode V");
	assert.equal(rows[1][3], 'Masterpiece "truly".\nSecond line.');
});

test("parseLetterboxdExport merges film URIs, diary entry URIs, likes, lists v7, and ignores deleted/orphaned", async () => {
	const { parseLetterboxdExport, classifyLetterboxdFile } = await importTs(
		"src/data/letterboxdParser.ts"
	);

	assert.equal(
		classifyLetterboxdFile("letterboxd-user/deleted/diary.csv").kind,
		"ignored"
	);
	assert.equal(
		classifyLetterboxdFile("letterboxd-user/orphaned/reviews.csv").kind,
		"ignored"
	);
	assert.equal(
		classifyLetterboxdFile("letterboxd-user/likes/films.csv").kind,
		"likes_films"
	);

	const files = [
		{
			path: "letterboxd-user/watched.csv",
			content: [
				"Date,Name,Year,Letterboxd URI",
				"2022-08-27,Maleficent,2014,https://boxd.it/38C6",
				"2022-08-27,The Empire Strikes Back,1980,https://boxd.it/27Vw",
			].join("\n"),
		},
		{
			path: "letterboxd-user/ratings.csv",
			content: [
				"Date,Name,Year,Letterboxd URI,Rating",
				"2022-08-27,The Empire Strikes Back,1980,https://boxd.it/27Vw,5",
				"2026-05-23,Maleficent,2014,https://boxd.it/38C6,4",
			].join("\n"),
		},
		{
			path: "letterboxd-user/diary.csv",
			content: [
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
				"2026-05-23,Maleficent,2014,https://boxd.it/et2Iur,4,Yes,\"fantasy, rewatch\",2026-05-22",
			].join("\n"),
		},
		{
			path: "letterboxd-user/reviews.csv",
			content: [
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date",
				'2026-05-23,Maleficent,2014,https://boxd.it/et2Iur,4,Yes,"Great visuals!",fantasy,2026-05-22',
			].join("\n"),
		},
		{
			path: "letterboxd-user/watchlist.csv",
			content: [
				"Date,Name,Year,Letterboxd URI",
				"2026-01-10,Dune: Messiah,2026,https://boxd.it/dune3",
			].join("\n"),
		},
		{
			path: "letterboxd-user/likes/films.csv",
			content: [
				"Date,Name,Year,Letterboxd URI",
				"2022-08-27,The Empire Strikes Back,1980,https://boxd.it/27Vw",
			].join("\n"),
		},
		{
			path: "letterboxd-user/lists/favoritos.csv",
			content: [
				"Letterboxd list export v7",
				"Date,Name,Tags,URL,Description",
				"2023-01-11,Favoritos,,https://boxd.it/ksEyE,",
				"",
				"Position,Name,Year,URL,Description",
				"1,The Empire Strikes Back,1980,https://boxd.it/27Vw,",
			].join("\n"),
		},
		{
			path: "letterboxd-user/deleted/diary.csv",
			content: "Date,Name,Year,Letterboxd URI\n2020-01-01,Ghost Deleted,2000,https://boxd.it/nope",
		},
	];

	const result = parseLetterboxdExport(files);
	assert.equal(result.films.length, 3);
	assert.equal(result.hasLikesFile, true);
	assert.equal(result.hasWatchlist, true);
	assert.equal(result.hasReviews, true);
	assert.equal(result.detectedLists.length, 1);
	assert.equal(result.detectedLists[0].name, "Favoritos");
	assert.equal(result.detectedLists[0].suggestedFavorite, true);

	const maleficent = result.films.find((f) => f.title === "Maleficent");
	assert.ok(maleficent);
	// Film URI from watched/ratings must NOT be overwritten by diary entry URI
	assert.equal(maleficent.letterboxdUri, "https://boxd.it/38C6");
	assert.equal(maleficent.rating, 8);
	// Diary + Reviews for same date/rewatch deduplicated into 1 watchLog entry with review note
	assert.equal(maleficent.watchLog.length, 1);
	assert.equal(maleficent.watchLog[0].date, "2026-05-22");
	assert.equal(maleficent.watchLog[0].rewatch, true);
	assert.equal(maleficent.watchLog[0].note, "Great visuals!");
	assert.deepEqual(maleficent.tags, ["fantasy", "rewatch"]);

	const empire = result.films.find((f) => f.title === "The Empire Strikes Back");
	assert.ok(empire);
	assert.equal(empire.liked, true);
	assert.deepEqual(empire.lists, ["Favoritos"]);
	assert.equal(empire.rating, 10);
});

test("planLetterboxdImport deduplicates safely without overwriting user fields or duplicating reviews", async () => {
	const {
		parseLetterboxdExport,
		planLetterboxdImport,
		appendLetterboxdReviewsToMarkdown,
	} = await importTs("src/data/letterboxdParser.ts");
	const { applyEditableFieldsToFrontmatter } = await importTs("src/data/normalize.ts");

	const parsed = parseLetterboxdExport([
		{
			path: "ratings.csv",
			content: [
				"Date,Name,Year,Letterboxd URI,Rating",
				"2022-08-27,Blade Runner 2049,2017,https://boxd.it/br49,4.5",
				"2024-01-01,Arrival,2016,https://boxd.it/arrv,5",
			].join("\n"),
		},
		{
			path: "watchlist.csv",
			content: "Date,Name,Year,Letterboxd URI\n2025-01-01,Dune 3,2026,https://boxd.it/d3",
		},
	]);

	const existing = [
		makeExistingItem({
			filePath: "Filmes/Blade Runner 2049 (2017).md",
			title: "Blade Runner 2049",
			year: 2017,
			rating: 10,
			genres: ["Sci-Fi", "Neo-Noir"],
			directors: ["Denis Villeneuve"],
			poster: "assets/posters/br2049.jpg",
		}),
	];

	const plan = planLetterboxdImport(parsed, existing, {
		includeWatchlist: false,
		markLikesAsFavorite: true,
		favoriteListNames: [],
		overwriteRatings: false,
		importReviewsToBody: true,
	});

	assert.equal(plan.counts.total, 2); // Dune 3 excluded by includeWatchlist: false
	assert.equal(plan.counts.create, 1); // Arrival
	assert.equal(plan.counts.update, 1); // Blade Runner 2049 gets letterboxdUri only

	const brUpdate = plan.items.find((i) => i.film.title === "Blade Runner 2049");
	assert.ok(brUpdate);
	assert.equal(brUpdate.action, "update");
	assert.equal(brUpdate.fields.rating, 10); // Preserved user's rating because overwriteRatings=false
	assert.equal(brUpdate.fields.letterboxdUri, "https://boxd.it/br49");
	assert.equal(brUpdate.fields.poster, "assets/posters/br2049.jpg");
	assert.deepEqual(brUpdate.fields.directors, ["Denis Villeneuve"]);

	// Watch log serialization in frontmatter
	const fm = { custom_user_field: "keep-me" };
	applyEditableFieldsToFrontmatter(fm, {
		...brUpdate.fields,
		watchLog: [{ date: "2026-05-22", rating: 9, rewatch: true, note: "Still iconic" }],
	});
	assert.equal(fm.custom_user_field, "keep-me");
	assert.deepEqual(fm.watch_log, [
		{ date: "2026-05-22", stars: 4.5, rewatch: true, note: "Still iconic" },
	]);

	// Review append idempotency
	const reviews = [{ date: "2026-05-22", rewatch: false, text: "Unforgettable cinema." }];
	const once = appendLetterboxdReviewsToMarkdown("---\ntitle: Test\n---\n", reviews);
	const twice = appendLetterboxdReviewsToMarkdown(once, reviews);
	assert.equal(once, twice);
	assert.ok(once.includes("## Review (Letterboxd) · 2026-05-22"));
});

test("zipReader extracts stored and deflated CSV entries from ZIP buffers", async () => {
	const { extractTextEntriesFromZip } = await importTs("src/data/zipReader.ts");
	const zipBuf = buildTestZip([
		{
			path: "letterboxd-export/watched.csv",
			content: "Date,Name,Year,Letterboxd URI\n2024-01-01,Akira,1988,https://boxd.it/akira",
			deflate: true,
		},
		{
			path: "letterboxd-export/likes/films.csv",
			content: "Date,Name,Year,Letterboxd URI\n2024-01-01,Akira,1988,https://boxd.it/akira",
			deflate: false,
		},
		{
			path: "letterboxd-export/readme.txt",
			content: "ignored",
			deflate: false,
		},
	]);

	const entries = await extractTextEntriesFromZip(zipBuf);
	assert.equal(entries.length, 2);
	assert.equal(entries[0].path, "letterboxd-export/watched.csv");
	assert.ok(entries[0].content.includes("Akira"));
	assert.equal(entries[1].path, "letterboxd-export/likes/films.csv");
});

test("tmdbNormalize detects v3/v4 auth, infers media types, extracts BR streaming, and merges safely", async () => {
	const {
		detectTmdbAuthMode,
		normalizeTmdbDetails,
		normalizeTmdbSearchResults,
		pickBestTmdbMatch,
		mergeTmdbIntoEditable,
	} = await importTs("src/data/tmdbNormalize.ts");
	const { mediaItemToEditable } = await importTs("src/data/normalize.ts");

	assert.equal(detectTmdbAuthMode("1234567890abcdef1234567890abcdef"), "v3");
	assert.equal(
		detectTmdbAuthMode("eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIxMjMifQ.signature"),
		"v4"
	);

	const rawMovie = {
		id: 335984,
		title: "Blade Runner 2049",
		original_title: "Blade Runner 2049",
		tagline: "The key to the future is finally unearthed.",
		overview: "Officer K discovers a long-buried secret.",
		release_date: "2017-10-04",
		runtime: 164,
		genres: [
			{ id: 878, name: "Ficção científica" },
			{ id: 18, name: "Drama" },
		],
		belongs_to_collection: { name: "Blade Runner Collection" },
		external_ids: { imdb_id: "tt1856101" },
		poster_path: "/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
		backdrop_path: "/ilRyazdMJwN05exqhwK4tMKBYZs.jpg",
		credits: {
			crew: [
				{ job: "Director", name: "Denis Villeneuve" },
				{ job: "Producer", name: "Ridley Scott" },
			],
			cast: [
				{ name: "Ryan Gosling" },
				{ name: "Harrison Ford" },
				{ name: "Ana de Armas" },
			],
		},
		"watch/providers": {
			results: {
				BR: {
					flatrate: [
						{ provider_name: "Netflix" },
						{ provider_name: "Amazon Prime Video" },
						{ provider_name: "HBO Max" },
					],
				},
			},
		},
	};

	const details = normalizeTmdbDetails("movie", rawMovie, "BR");
	assert.equal(details.inferredType, "filme");
	assert.equal(details.year, 2017);
	assert.equal(details.runtimeMin, 164);
	assert.equal(details.franchise, "Blade Runner");
	assert.equal(details.imdbId, "tt1856101");
	assert.deepEqual(details.directors, ["Denis Villeneuve"]);
	assert.deepEqual(details.cast, ["Ryan Gosling", "Harrison Ford", "Ana de Armas"]);
	assert.deepEqual(details.streamingServices, ["Netflix", "Prime Video", "Max"]);

	// Anime TV inference
	const animeDetails = normalizeTmdbDetails(
		"tv",
		{
			id: 105248,
			name: "Cyberpunk: Edgerunners",
			original_language: "ja",
			origin_country: ["JP"],
			genres: [{ id: 16, name: "Animação" }],
			number_of_seasons: 1,
			number_of_episodes: 10,
			created_by: [{ name: "Hiroyuki Imaishi" }],
		},
		"BR"
	);
	assert.equal(animeDetails.inferredType, "anime");
	assert.equal(animeDetails.seasonsTotal, 1);
	assert.equal(animeDetails.episodesTotal, 10);

	// Best match scoring: localized title with high votes beats obscure substring match
	const localizedParasite = normalizeTmdbSearchResults([
		{
			id: 496243,
			media_type: "movie",
			title: "Parasita",
			original_title: "기생충",
			release_date: "2019-05-30",
			poster_path: "/parasita.jpg",
			backdrop_path: "/parasita-bg.jpg",
			vote_count: 18500,
			popularity: 85,
		},
		{
			id: 1493942,
			media_type: "movie",
			title: "Parasites",
			original_title: "Parasites",
			release_date: "2019-01-01",
			vote_count: 0,
			popularity: 0.6,
		},
	]);
	assert.equal(
		pickBestTmdbMatch(localizedParasite, "Parasite", 2019, "filme")?.tmdbId,
		496243
	);

	// Franchise trailing colon cleanup ("Toy Story: Coleção" -> "Toy Story")
	const toyStoryDetails = normalizeTmdbDetails(
		"movie",
		{
			id: 1084244,
			title: "Toy Story 5",
			belongs_to_collection: { name: "Toy Story: Coleção" },
		},
		"BR"
	);
	assert.equal(toyStoryDetails.franchise, "Toy Story");

	const searchList = normalizeTmdbSearchResults([
		{
			id: 1,
			media_type: "movie",
			title: "Dune",
			release_date: "1984-12-14",
			popularity: 40,
		},
		{
			id: 2,
			media_type: "movie",
			title: "Dune",
			release_date: "2021-09-15",
			popularity: 95,
		},
	]);
	const picked = pickBestTmdbMatch(searchList, "Dune", 2021, "filme");
	assert.equal(picked?.tmdbId, 2);

	// Merge preserves user's personal fields
	const userNote = mediaItemToEditable(
		makeExistingItem({
			title: "Blade Runner 2049",
			status: "Assistido",
			rating: 10,
			favorite: true,
			genres: [],
			directors: [],
			owned: true,
			mediaFormat: "4K UHD",
			letterboxdUri: "https://boxd.it/br49",
		})
	);
	const merged = mergeTmdbIntoEditable(userNote, details, {
		localPosterPath: "assets/posters/blade-runner-2049-335984.jpg",
		localBackdropPath: "assets/backdrops/blade-runner-2049-335984.jpg",
	});
	assert.equal(merged.status, "Assistido");
	assert.equal(merged.rating, 10);
	assert.equal(merged.favorite, true);
	assert.equal(merged.owned, true);
	assert.equal(merged.mediaFormat, "4K UHD");
	assert.equal(merged.letterboxdUri, "https://boxd.it/br49");
	assert.equal(merged.poster, "assets/posters/blade-runner-2049-335984.jpg");
	assert.equal(merged.backdrop, "assets/backdrops/blade-runner-2049-335984.jpg");
	assert.deepEqual(merged.streamingServices, ["Netflix", "Prime Video", "Max"]);
});

test("navHistory supports push, back, forward, replace, and branch truncation", async () => {
	const {
		createNavHistory,
		pushNavHistory,
		replaceNavHistory,
		goBack,
		goForward,
		canGoBack,
		canGoForward,
		currentNavState,
	} = await importTs("src/data/navHistory.ts");

	const eq = (a, b) => a === b;
	let hist = createNavHistory("showcase");
	assert.equal(canGoBack(hist), false);
	assert.equal(canGoForward(hist), false);

	hist = pushNavHistory(hist, "library", eq);
	hist = pushNavHistory(hist, "library", eq); // duplicate no-op
	assert.equal(hist.entries.length, 2);
	hist = pushNavHistory(hist, "detail:1", eq);
	assert.equal(currentNavState(hist), "detail:1");
	assert.equal(canGoBack(hist), true);

	hist = goBack(hist);
	assert.equal(currentNavState(hist), "library");
	assert.equal(canGoForward(hist), true);

	// Replace updates in place without adding entry
	hist = replaceNavHistory(hist, "library:filtered");
	assert.equal(currentNavState(hist), "library:filtered");
	assert.equal(hist.entries.length, 3);

	hist = goForward(hist);
	assert.equal(currentNavState(hist), "detail:1");

	// Pushing after stepping back truncates forward branch
	hist = goBack(hist);
	hist = pushNavHistory(hist, "detail:2", eq);
	assert.equal(canGoForward(hist), false);
	assert.deepEqual(hist.entries, ["showcase", "library:filtered", "detail:2"]);
});

test("TMDB images normalize, summarize languages, filter textless/pt/en/other, and sort properly", async () => {
	const {
		normalizeTmdbImages,
		summarizeTmdbImageLangs,
		filterAndSortTmdbImages,
	} = await importTs("src/data/tmdbNormalize.ts");

	const normalized = normalizeTmdbImages(438631, "movie", {
		posters: [
			{ file_path: "/en-hi.jpg", iso_639_1: "en", width: 2000, height: 3000, vote_average: 5.4, vote_count: 10 },
			{ file_path: "/pt-1.jpg", iso_639_1: "pt", width: 1000, height: 1500, vote_average: 5.2, vote_count: 4 },
			{ file_path: "/pt-1.jpg", iso_639_1: "pt", width: 1000, height: 1500, vote_average: 5.2, vote_count: 4 }, // duplicate
			{ file_path: "/clean.jpg", iso_639_1: null, width: 2000, height: 3000, vote_average: 5.5, vote_count: 8 },
			{ file_path: "/ja-1.jpg", iso_639_1: "ja", width: 1400, height: 2100, vote_average: 5.1, vote_count: 2 },
			{ file_path: "invalid-no-slash.jpg", iso_639_1: "en", width: 500, height: 750 },
		],
		backdrops: [
			{ file_path: "/bd-en.jpg", iso_639_1: "en", width: 3840, height: 2160, vote_average: 5.6, vote_count: 12 },
			{ file_path: "/bd-clean.jpg", iso_639_1: null, width: 1920, height: 1080, vote_average: 5.3, vote_count: 5 },
			{ file_path: "/bd-xx.jpg", iso_639_1: "xx", width: 3840, height: 2160, vote_average: 5.1, vote_count: 1 },
		],
	});

	assert.equal(normalized.posters.length, 4);
	assert.equal(normalized.backdrops.length, 3);

	const posterCounts = summarizeTmdbImageLangs(normalized.posters);
	assert.deepEqual(posterCounts, { all: 4, textless: 1, pt: 1, en: 1, other: 1 });

	const backdropCounts = summarizeTmdbImageLangs(normalized.backdrops);
	assert.deepEqual(backdropCounts, { all: 3, textless: 2, pt: 0, en: 1, other: 0 });

	// Posters recommended in pt-BR should put PT first, then EN, then textless, then other
	const ptPosters = filterAndSortTmdbImages(normalized.posters, {
		kind: "poster",
		langFilter: "all",
		preferredLang: "pt-BR",
		sortBy: "recommended",
	});
	assert.deepEqual(
		ptPosters.map((p) => p.filePath),
		["/pt-1.jpg", "/en-hi.jpg", "/clean.jpg", "/ja-1.jpg"]
	);

	// Backdrops recommended should prioritize textless first
	const recBackdrops = filterAndSortTmdbImages(normalized.backdrops, {
		kind: "backdrop",
		langFilter: "all",
		preferredLang: "pt-BR",
		sortBy: "recommended",
	});
	assert.equal(recBackdrops[0].filePath, "/bd-clean.jpg");
	assert.equal(recBackdrops[1].filePath, "/bd-xx.jpg");
	assert.equal(recBackdrops[2].filePath, "/bd-en.jpg");

	// Resolution sort ignores language buckets and sorts by pixel area desc
	const resBackdrops = filterAndSortTmdbImages(normalized.backdrops, {
		kind: "backdrop",
		langFilter: "all",
		preferredLang: "pt-BR",
		sortBy: "resolution",
	});
	assert.equal(resBackdrops[0].filePath, "/bd-en.jpg");
	assert.equal(resBackdrops[1].filePath, "/bd-xx.jpg");
	assert.equal(resBackdrops[2].filePath, "/bd-clean.jpg");

	// Textless filter keeps only null iso6391
	const textlessOnly = filterAndSortTmdbImages(normalized.backdrops, {
		kind: "backdrop",
		langFilter: "textless",
	});
	assert.equal(textlessOnly.length, 2);
});
