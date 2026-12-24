import test from "node:test";
import assert from "node:assert/strict";
import { importTs } from "./_loader.mjs";

function makeItem(overrides) {
	return {
		id: overrides.filePath ?? `Filmes/${overrides.title}.md`,
		filePath: overrides.filePath ?? `Filmes/${overrides.title}.md`,
		fileName: overrides.title,
		type: overrides.type ?? "filme",
		title: overrides.title,
		year: overrides.year ?? 2020,
		status: overrides.status ?? "Assistido",
		rating: overrides.rating,
		favorite: overrides.favorite ?? false,
		owned: false,
		seenInCinema: false,
		genres: overrides.genres ?? [],
		directors: overrides.directors ?? [],
		cast: [],
		franchise: overrides.franchise,
		streamingServices: [],
		tags: [],
		posterUrl: null,
		backdropUrl: null,
		watchCount: 1,
		watchLog: [],
		notebookEnabled: false,
		mtime: 1,
		ctime: 1,
	};
}

test("planObsidianGraphHubs deduplicates genres case-insensitively, filters thresholds, and builds managed MOCs", async () => {
	const {
		planObsidianGraphHubs,
		buildObsidianGraphConfig,
		isManagedGraphHubMarkdown,
		hexToObsidianRgb,
	} = await importTs("src/data/obsidianGraphSync.ts");
	const { DEFAULT_SETTINGS } = await importTs("src/types/media.ts");

	const items = [
		makeItem({
			filePath: "Filmes/Dune (2021).md",
			title: "Dune",
			year: 2021,
			rating: 8,
			franchise: "Dune",
			genres: ["Ficção científica", "Aventura"],
			directors: ["Denis Villeneuve"],
		}),
		makeItem({
			filePath: "Filmes/Dune Part Two (2024).md",
			title: "Dune: Part Two",
			year: 2024,
			rating: 10,
			favorite: true,
			franchise: "Dune",
			genres: ["Ficção Científica", "Aventura"], // casing variation should merge cleanly
			directors: ["Denis Villeneuve"],
		}),
		makeItem({
			filePath: "Filmes/Arrival (2016).md",
			title: "Arrival",
			year: 2016,
			rating: 9,
			franchise: "Standalone Only", // 1 work -> skipped
			genres: ["Ficção científica", "Raro"], // Raro has only 1 work -> skipped
			directors: ["Denis Villeneuve"],
		}),
	];

	const hubs = planObsidianGraphHubs(items, DEFAULT_SETTINGS, "pt-BR");
	const genres = hubs.filter((h) => h.kind === "genre");
	const franchises = hubs.filter((h) => h.kind === "franchise");
	const directors = hubs.filter((h) => h.kind === "director");

	assert.equal(genres.length, 2); // Aventura (2), Ficção científica (3) — Raro skipped
	assert.equal(franchises.length, 1); // Dune (2) — Standalone Only skipped
	assert.equal(directors.length, 0); // Directors opt-in off by default

	const scifi = genres.find((g) => g.title.toLowerCase().includes("fic"));
	assert.ok(scifi);
	assert.equal(scifi.title, "Ficção científica"); // Most frequent casing wins
	assert.equal(scifi.count, 3);
	assert.ok(scifi.markdown.includes("[[Filmes/Dune (2021)|Dune]]"));
	assert.ok(scifi.markdown.includes("type: graph-hub"));
	assert.equal(isManagedGraphHubMarkdown(scifi.markdown), true);
	assert.equal(isManagedGraphHubMarkdown("---\ntitle: User note\n---\n"), false);

	const dune = franchises[0];
	assert.equal(dune.path, "Conexoes/Franquias/Dune.md");
	// Franchise items sorted chronologically
	assert.ok(dune.markdown.indexOf("Dune (2021)") < dune.markdown.indexOf("Dune Part Two (2024)"));

	// Opt-in directors works cleanly
	const withDirs = planObsidianGraphHubs(
		items,
		{ ...DEFAULT_SETTINGS, graphSyncDirectors: true },
		"pt-BR"
	);
	assert.equal(withDirs.filter((h) => h.kind === "director").length, 1);

	// Obsidian graph config preserves extra keys and sets RGB color groups
	const cfg = buildObsidianGraphConfig(DEFAULT_SETTINGS, { customFlag: true });
	assert.equal(cfg.customFlag, true);
	assert.equal(cfg.colorGroups.length, 7);
	assert.equal(cfg.colorGroups[0].color.rgb, hexToObsidianRgb("#34d399"));
	assert.equal(cfg.colorGroups[1].query, 'path:"Conexoes/Franquias"');
});
