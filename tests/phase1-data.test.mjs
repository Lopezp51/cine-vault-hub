import test from "node:test";
import assert from "node:assert/strict";
import { importTs } from "./_loader.mjs";

function makeItem(overrides = {}) {
	return {
		id: overrides.filePath ?? "Filmes/Sample.md",
		filePath: overrides.filePath ?? "Filmes/Sample.md",
		fileName: overrides.fileName ?? "Sample",
		type: "filme",
		title: "Sample Movie",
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

test("normalize helpers build clean filenames, resolve flat/decade folders, and preserve unknown YAML keys", async () => {
	const {
		buildMediaFileName,
		resolveTargetFolder,
		applyEditableFieldsToFrontmatter,
		mediaItemToEditable,
	} = await importTs("src/data/normalize.ts");

	assert.equal(buildMediaFileName("Duna: Parte Dois", 2024), "Duna Parte Dois (2024)");
	assert.equal(buildMediaFileName("Sem Ano", undefined), "Sem Ano");

	const baseSettings = {
		moviesFolder: "Filmes",
		seriesFolder: "Series",
		animeFolder: "Animes",
		organizeByDecade: false,
	};
	assert.equal(resolveTargetFolder("filme", 2021, baseSettings), "Filmes");
	assert.equal(resolveTargetFolder("documentario", 2021, baseSettings), "Filmes");
	assert.equal(resolveTargetFolder("curta", 2021, baseSettings), "Filmes");
	assert.equal(resolveTargetFolder("serie", 2021, baseSettings), "Series");
	assert.equal(resolveTargetFolder("minisserie", 2021, baseSettings), "Series");
	assert.equal(resolveTargetFolder("anime", 2021, baseSettings), "Animes");

	const decadeSettings = { ...baseSettings, organizeByDecade: true };
	assert.equal(resolveTargetFolder("filme", 2021, decadeSettings), "Filmes/2020s");
	assert.equal(resolveTargetFolder("anime", 1998, decadeSettings), "Animes/1990s");
	assert.equal(resolveTargetFolder("serie", undefined, decadeSettings), "Series");

	// Unknown frontmatter keys MUST survive edits untouched
	const existingFm = {
		titulo: "Antigo",
		meu_campo_customizado: "nao-apagar",
		dataview_meta: { score: 42 },
	};
	const editable = mediaItemToEditable(
		makeItem({
			title: "Blade Runner 2049",
			year: 2017,
			rating: 9,
			favorite: true,
			genres: ["Sci-Fi", "sci-fi", "Neo-Noir"],
		})
	);
	applyEditableFieldsToFrontmatter(existingFm, editable);

	assert.equal(existingFm.title, "Blade Runner 2049");
	assert.equal("titulo" in existingFm, false);
	assert.equal(existingFm.stars, 4.5);
	assert.equal(existingFm.meu_campo_customizado, "nao-apagar");
	assert.deepEqual(existingFm.dataview_meta, { score: 42 });
	assert.deepEqual(existingFm.genres, ["Sci-Fi", "Neo-Noir"]);
});

test("categoryTheme resolves WCAG foreground and toggles dynamically per category", async () => {
	const { computeAccentForeground, resolveCategoryTheme } = await importTs(
		"src/data/categoryTheme.ts"
	);

	assert.equal(computeAccentForeground("#ffffff"), "#161412");
	assert.equal(computeAccentForeground("#111827"), "#ffffff");

	const off = resolveCategoryTheme({
		enabled: false,
		activeTab: "library",
		selectedType: "anime",
	});
	assert.equal(off.active, false);

	const onAll = resolveCategoryTheme({
		enabled: true,
		activeTab: "library",
		selectedType: "all",
	});
	assert.equal(onAll.active, false);

	const onAnime = resolveCategoryTheme({
		enabled: true,
		activeTab: "library",
		selectedType: "anime",
		locale: "pt-BR",
	});
	assert.equal(onAnime.active, true);
	assert.equal(onAnime.typeId, "anime");
	assert.equal(onAnime.label, "Animes");
});

test("filterAndSort builds 2-level Dock (Type -> Streaming/Format) and sorts accurately", async () => {
	const { buildDockLevel1, buildDockLevel2, filterAndSortMedia, DEFAULT_FILTER_STATE } =
		await importTs("src/data/filterAndSort.ts");

	const items = [
		makeItem({
			filePath: "Filmes/Duna (2021).md",
			title: "Duna",
			type: "filme",
			year: 2021,
			rating: 9.5,
			favorite: true,
			owned: true,
			mediaFormat: "4K UHD",
			streamingServices: ["Max"],
			genres: ["Sci-Fi"],
			watchCount: 3,
			lastWatched: "2026-08-10",
		}),
		makeItem({
			filePath: "Animes/Frieren (2023).md",
			title: "Frieren",
			type: "anime",
			year: 2023,
			status: "Assistindo",
			rating: 10,
			streamingServices: ["Crunchyroll", "Netflix"],
			genres: ["Fantasia"],
			watchCount: 1,
		}),
	];

	const l1 = buildDockLevel1(items);
	assert.equal(l1.total, 2);
	assert.equal(l1.nonEmpty.length, 2);
	assert.equal(l1.empty.length, 4);

	const l2All = buildDockLevel2(items, "all");
	assert.ok(l2All.nonEmpty.some((s) => s.key === "streaming:max"));
	assert.ok(l2All.nonEmpty.some((s) => s.key === "format:4k uhd"));

	const onlyOwned4k = filterAndSortMedia(items, {
		...DEFAULT_FILTER_STATE,
		source: "format:4k uhd",
		onlyOwned: true,
	});
	assert.equal(onlyOwned4k.length, 1);
	assert.equal(onlyOwned4k[0].title, "Duna");

	const byRewatches = filterAndSortMedia(items, {
		...DEFAULT_FILTER_STATE,
		sortBy: "rewatches",
	});
	assert.equal(byRewatches[0].title, "Duna");

	assert.equal(DEFAULT_FILTER_STATE.sortBy, "last_watched");
	const byDefaultSort = filterAndSortMedia(items, DEFAULT_FILTER_STATE);
	assert.equal(byDefaultSort[0].title, "Duna");
});

test("showcase builds deduplicated Hero, In Progress, Podium Top 5 modes, Dual Panel and Watchlist picker", async () => {
	const { buildShowcaseData, pickWatchlistSuggestion } = await importTs("src/data/showcase.ts");

	const items = [
		makeItem({
			filePath: "Series/Severance.md",
			title: "Severance",
			type: "serie",
			status: "Assistindo",
			episodesWatched: 5,
			episodesTotal: 10,
			mtime: 3000,
		}),
		makeItem({
			filePath: "Animes/Monster.md",
			title: "Monster",
			type: "anime",
			status: "Assistindo",
			episodesWatched: 20,
			episodesTotal: 74,
			mtime: 2000,
		}),
		makeItem({
			filePath: "Filmes/Interstellar.md",
			title: "Interstellar",
			status: "Assistido",
			rating: 10,
			favorite: true,
			watchCount: 4,
			lastWatched: "2026-09-01",
			genres: ["Sci-Fi"],
		}),
		makeItem({
			filePath: "Filmes/Arrival.md",
			title: "Arrival",
			status: "Watchlist",
			genres: ["Sci-Fi"],
		}),
	];

	const dataTop = buildShowcaseData(items, "top_rated", "Series/Severance.md");
	assert.equal(dataTop.kpis.total, 4);
	assert.equal(dataTop.kpis.watched, 1);
	assert.equal(dataTop.kpis.watchlist, 1);
	assert.equal(dataTop.heroCandidates[0].title, "Severance");
	// Deduplicated against displayed hero
	assert.deepEqual(
		dataTop.inProgress.map((i) => i.title),
		["Monster"]
	);
	assert.equal(dataTop.podiumTop5[0].title, "Interstellar");
	assert.equal(dataTop.onRadar[0].title, "Arrival");
	assert.equal(dataTop.hallOfFame[0].title, "Interstellar");

	const dataRewatch = buildShowcaseData(items, "most_rewatched");
	assert.equal(dataRewatch.podiumTop5[0].title, "Interstellar");

	const picked = pickWatchlistSuggestion(items, "filme", undefined, () => 0.1);
	assert.equal(picked?.title, "Arrival");
});

test("showcase v2 deduplicates genre backdrops, supports recent_top window, and varies tied podium/Hall of Fame", async () => {
	const { buildShowcaseData } = await importTs("src/data/showcase.ts");
	const { formatAverageRating } = await importTs("src/data/rating.ts");

	assert.equal(formatAverageRating(6.24, "stars", 2), "★ 3.12");

	const items = [
		makeItem({
			filePath: "Filmes/Alpha.md",
			title: "Alpha",
			rating: 10,
			favorite: true,
			lastWatched: "2026-12-01",
			genres: ["Aventura", "Comédia", "Família"],
			backdropUrl: "app://local/alpha-bd.jpg",
			posterUrl: "app://local/alpha-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Beta.md",
			title: "Beta",
			rating: 10,
			favorite: true,
			lastWatched: "2026-11-10",
			genres: ["Aventura", "Comédia"],
			backdropUrl: "app://local/beta-bd.jpg",
			posterUrl: "app://local/beta-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Gamma.md",
			title: "Gamma",
			rating: 10,
			favorite: true,
			lastWatched: "2026-10-15",
			genres: ["Família", "Comédia"],
			backdropUrl: "app://local/gamma-bd.jpg",
			posterUrl: "app://local/gamma-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Delta.md",
			title: "Delta",
			rating: 10,
			favorite: true,
			lastWatched: "2026-09-20",
			genres: ["Drama"],
			backdropUrl: "app://local/delta-bd.jpg",
			posterUrl: "app://local/delta-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Epsilon.md",
			title: "Epsilon",
			rating: 10,
			favorite: true,
			lastWatched: "2026-08-05",
			genres: ["Aventura"],
			backdropUrl: "app://local/epsilon-bd.jpg",
			posterUrl: "app://local/epsilon-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Zeta.md",
			title: "Zeta",
			rating: 10,
			favorite: true,
			lastWatched: "2024-01-10",
			genres: ["Drama"],
			backdropUrl: "app://local/zeta-bd.jpg",
			posterUrl: "app://local/zeta-p.jpg",
		}),
		makeItem({
			filePath: "Filmes/Eta.md",
			title: "Eta",
			rating: 10,
			favorite: true,
			lastWatched: "2023-06-10",
			genres: ["Aventura"],
			backdropUrl: "app://local/eta-bd.jpg",
			posterUrl: "app://local/eta-p.jpg",
		}),
	];

	const recent = buildShowcaseData(items, "recent_top", undefined, {
		referenceDateIso: "2026-12-22",
	});
	assert.equal(recent.podiumRecentWindow, "6m");
	// Zeta (2024) and Eta (2023) must be excluded from 6-month recent podium
	assert.equal(recent.podiumTop5.length, 5);
	assert.equal(
		recent.podiumTop5.some((i) => i.title === "Zeta" || i.title === "Eta"),
		false
	);

	// Genre backdrops must be 100% unique across all tiles
	const usedBackdrops = recent.genreTiles.map((g) => g.backdropUrl).filter(Boolean);
	assert.equal(usedBackdrops.length, new Set(usedBackdrops).size);

	// Hall of Fame exposes full pool count and changes ordering across seeds
	const hallA = buildShowcaseData(items, "top_rated", undefined, { hallSeed: 11, podiumSeed: 11 });
	const hallB = buildShowcaseData(items, "top_rated", undefined, { hallSeed: 99991, podiumSeed: 99991 });
	assert.equal(hallA.hallOfFameTotal, 7);
	assert.notDeepEqual(
		hallA.hallOfFame.map((i) => i.title),
		hallB.hallOfFame.map((i) => i.title)
	);
	assert.notDeepEqual(
		hallA.podiumTop5.map((i) => i.title),
		hallB.podiumTop5.map((i) => i.title)
	);
});

test("mediaNotebook appends cinema quick-logs without altering frontmatter, applies templates idempotently, and generates valid Canvas JSON", async () => {
	const {
		appendNotebookEntry,
		applyNotebookTemplate,
		appendCanvasLink,
		extractLinkedCanvasPaths,
		buildInitialCanvasJson,
	} = await importTs("src/data/mediaNotebook.ts");

	const original = "---\ntitle: Duna\ncustom_key: keep-me\n---\n";
	const afterQuote = appendNotebookEntry(
		original,
		{ tag: "quote", text: "Fear is the mind-killer.", meta: "Paul Atreides" },
		"pt-BR"
	);
	assert.ok(afterQuote.startsWith("---\ntitle: Duna\ncustom_key: keep-me\n---\n"));
	assert.ok(afterQuote.includes("## Citações Marcantes"));
	assert.ok(afterQuote.includes('*"Fear is the mind-killer."* — **Paul Atreides**'));

	const afterScene = appendNotebookEntry(
		afterQuote,
		{ tag: "scene", text: "Chegada em Arrakis", meta: "00:38:12" },
		"pt-BR"
	);
	assert.ok(afterScene.includes("## Cenas Marcantes"));
	assert.ok(afterScene.includes("(`00:38:12`)"));

	const tpl1 = applyNotebookTemplate(afterScene, "review", "pt-BR");
	assert.equal(tpl1.applied, true);
	const tpl2 = applyNotebookTemplate(tpl1.markdown, "review", "pt-BR");
	assert.equal(tpl2.applied, false);

	const linked = appendCanvasLink(tpl1.markdown, "assets/canvas/Duna (2021).canvas", "pt-BR");
	assert.deepEqual(extractLinkedCanvasPaths(linked), ["assets/canvas/Duna (2021).canvas"]);

	const canvasJson = JSON.parse(
		buildInitialCanvasJson(makeItem({ title: "Duna", filePath: "Filmes/Duna (2021).md" }), "pt-BR")
	);
	assert.equal(canvasJson.nodes.length, 3);
	assert.equal(canvasJson.edges.length, 2);
	assert.equal(canvasJson.nodes[0].file, "Filmes/Duna (2021).md");
});

test("settingsHelpers strips tmdbApiKey from backups, preserves local key on restore, and escapes CSV", async () => {
	const {
		sanitizeSettingsForBackup,
		parseSettingsBackup,
		exportCollectionToCsv,
	} = await importTs("src/data/settingsHelpers.ts");
	const { DEFAULT_SETTINGS } = await importTs("src/types/media.ts");

	const withSecret = {
		...DEFAULT_SETTINGS,
		tmdbApiKey: "SUPER_SECRET_TMDB_KEY",
		organizeByDecade: true,
		cardWidthPx: 210,
	};

	const backup = sanitizeSettingsForBackup(withSecret);
	assert.equal("tmdbApiKey" in backup, false);
	assert.equal(backup.organizeByDecade, true);

	const restored = parseSettingsBackup(JSON.stringify(backup), {
		...DEFAULT_SETTINGS,
		tmdbApiKey: "LOCAL_KEY_STAY",
	});
	assert.ok(restored);
	assert.equal(restored.tmdbApiKey, "LOCAL_KEY_STAY");
	assert.equal(restored.organizeByDecade, true);
	assert.equal(restored.cardWidthPx, 210);

	const csv = exportCollectionToCsv([
		makeItem({ title: 'O Poderoso Chefão, "Parte II"', year: 1974, rating: 10 }),
	]);
	assert.ok(csv.startsWith("\uFEFFTitle,"));
	assert.ok(csv.includes('"O Poderoso Chefão, ""Parte II"""'));
});
