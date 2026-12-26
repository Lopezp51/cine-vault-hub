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

test("planObsidianGraphHubs builds clean hierarchical bouquet topology without spiderweb cross-links", async () => {
	const {
		planObsidianGraphHubs,
		buildObsidianGraphConfig,
		isManagedGraphHubMarkdown,
		pickPrimaryGenreKey,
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
			genres: ["Aventura", "Ficção científica"],
			directors: ["Denis Villeneuve"],
		}),
		makeItem({
			filePath: "Filmes/Dune Part Two (2024).md",
			title: "Dune: Part Two",
			year: 2024,
			rating: 10,
			favorite: true,
			franchise: "Dune",
			genres: ["Ação", "Ficção Científica"], // merges into Ficção científica, beats Ação
			directors: ["Denis Villeneuve"],
		}),
		makeItem({
			filePath: "Filmes/Arrival (2016).md",
			title: "Arrival",
			year: 2016,
			rating: 9,
			franchise: "Standalone Only", // 1 work -> treated as standalone
			genres: ["Drama", "Ficção científica"],
			directors: ["Denis Villeneuve"],
		}),
		makeItem({
			filePath: "Filmes/Toy Story (1995).md",
			title: "Toy Story",
			year: 1995,
			rating: 10,
			genres: ["Aventura", "Comédia", "Animação"],
		}),
		makeItem({
			filePath: "Animes/Fullmetal Alchemist Brotherhood (2009).md",
			title: "Fullmetal Alchemist: Brotherhood",
			type: "anime",
			year: 2009,
			rating: 10,
			genres: ["Anime", "Animação", "Drama"],
		}),
		makeItem({
			filePath: "Animes/Steins Gate (2011).md",
			title: "Steins;Gate",
			type: "anime",
			year: 2011,
			rating: 9.5,
			genres: ["Animação", "Ficção científica"],
		}),
	];

	// Specificity: Anime stays separate from Animação; Animação beats Aventura/Comédia; Sci-Fi beats Aventura/Ação/Drama
	assert.equal(pickPrimaryGenreKey(items[0])?.key, "ficcao cientifica");
	assert.equal(pickPrimaryGenreKey(items[3])?.key, "animacao");
	assert.equal(pickPrimaryGenreKey(items[4])?.key, "anime");
	assert.equal(pickPrimaryGenreKey(items[5])?.key, "anime");

	const hubs = planObsidianGraphHubs(items, DEFAULT_SETTINGS, "pt-BR");
	const genres = hubs.filter((h) => h.kind === "genre");
	const franchises = hubs.filter((h) => h.kind === "franchise");
	const directors = hubs.filter((h) => h.kind === "director");

	assert.equal(franchises.length, 1); // Dune (2) — Standalone Only skipped
	assert.equal(genres.length, 2); // Anime (2) + Ficção científica (Dune + Arrival); Animação has only 1
	assert.equal(directors.length, 0);

	const animeHub = genres.find((g) => g.title === "Anime");
	assert.ok(animeHub);
	assert.equal(animeHub.path, "Conexoes/Generos/Anime.md");
	assert.equal(animeHub.count, 2);

	const scifi = genres.find((g) => g.title === "Ficção científica");
	assert.ok(scifi);
	assert.equal(scifi.title, "Ficção científica");
	assert.equal(scifi.count, 3); // 2 in Dune franchise + 1 Arrival
	// Hierarchical: Genre links ONCE to the Dune franchise hub and directly to standalone Arrival (NOT Dune movies again!)
	assert.ok(scifi.markdown.includes("[[Conexoes/Franquias/Dune|Dune]]"));
	assert.ok(scifi.markdown.includes("[[Filmes/Arrival (2016)|Arrival]]"));
	assert.equal(scifi.markdown.includes("[[Filmes/Dune (2021)|Dune]]"), false);
	assert.equal(isManagedGraphHubMarkdown(scifi.markdown), true);
	assert.equal(isManagedGraphHubMarkdown("---\ntitle: User note\n---\n"), false);

	const dune = franchises[0];
	assert.equal(dune.path, "Conexoes/Franquias/Dune.md");
	assert.ok(dune.markdown.indexOf("Dune (2021)") < dune.markdown.indexOf("Dune Part Two (2024)"));

	// Opt-in directors works cleanly
	const withDirs = planObsidianGraphHubs(
		items,
		{ ...DEFAULT_SETTINGS, graphSyncDirectors: true },
		"pt-BR"
	);
	assert.equal(withDirs.filter((h) => h.kind === "director").length, 1);

	// Obsidian graph config sets distinct color groups for Anime vs Animation and tight bouquet forces
	const cfg = buildObsidianGraphConfig(DEFAULT_SETTINGS, { customFlag: true });
	assert.equal(cfg.customFlag, true);
	assert.equal(cfg.linkDistance, 65);
	assert.equal(cfg.linkStrength, 1);
	assert.equal(cfg.colorGroups[0].color.rgb, hexToObsidianRgb("#f97316"));
	const animeGroup = cfg.colorGroups.find((g) => g.query.includes('path:"Animes"'));
	const animGroup = cfg.colorGroups.find((g) => g.query.includes('[genres:"Animação"]'));
	assert.ok(animeGroup);
	assert.ok(animGroup);
	assert.notEqual(animeGroup.color.rgb, animGroup.color.rgb);
});
