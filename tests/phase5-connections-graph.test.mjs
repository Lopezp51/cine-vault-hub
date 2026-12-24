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
		seenInCinema: overrides.seenInCinema ?? false,
		genres: overrides.genres ?? [],
		directors: overrides.directors ?? [],
		cast: overrides.cast ?? [],
		franchise: overrides.franchise,
		streamingServices: [],
		tags: [],
		posterUrl: null,
		backdropUrl: null,
		watchCount: overrides.status === "Watchlist" ? 0 : 1,
		watchLog: [],
		notebookEnabled: false,
		mtime: 1,
		ctime: 1,
	};
}

test("buildConnectionsGraph builds clean global constellations and filters by layers and thresholds", async () => {
	const {
		buildConnectionsGraph,
		DEFAULT_CONNECTIONS_OPTIONS,
		makeMediaNodeId,
		makeHubNodeId,
		searchGraphNodes,
		getRelatedMediaForNode,
		stepForceSimulation,
	} = await importTs("src/data/connectionsGraph.ts");

	const items = [
		makeItem({
			title: "Dune",
			year: 2021,
			rating: 9,
			favorite: true,
			franchise: "Dune",
			directors: ["Denis Villeneuve"],
			cast: ["Timothée Chalamet", "Rebecca Ferguson"],
			genres: ["Sci-Fi"],
		}),
		makeItem({
			title: "Dune: Part Two",
			year: 2024,
			rating: 10,
			favorite: true,
			seenInCinema: true,
			franchise: "Dune",
			directors: ["Denis Villeneuve"],
			cast: ["Timothée Chalamet", "Rebecca Ferguson"],
			genres: ["Sci-Fi"],
		}),
		makeItem({
			title: "Blade Runner 2049",
			year: 2017,
			rating: 10,
			directors: ["Denis Villeneuve"],
			cast: ["Ryan Gosling"],
			genres: ["Sci-Fi"],
		}),
		makeItem({
			title: "Wonka",
			year: 2023,
			rating: 7,
			directors: ["Paul King"],
			cast: ["Timothée Chalamet"],
			genres: ["Fantasy"],
		}),
		makeItem({
			title: "Lone Watchlist Film",
			year: 2025,
			status: "Watchlist",
			directors: ["Unique Director"],
			cast: ["Unique Actor"],
		}),
	];

	const lists = [
		{
			id: "Listas/Favoritos.md",
			filePath: "Listas/Favoritos.md",
			title: "Favoritos",
			mode: "ranking",
			itemLinks: ["Dune", "Blade Runner 2049"],
			entries: [
				{ link: "Dune" },
				{ link: "Blade Runner 2049" },
			],
			mtime: 1,
			ctime: 1,
		},
	];

	// Default options: franchise + director (2+) + list (1+), cast OFF
	const g1 = buildConnectionsGraph(items, lists, DEFAULT_CONNECTIONS_OPTIONS);
	assert.equal(g1.stats.hubCounts.franchise, 1); // Dune (2 films)
	assert.equal(g1.stats.hubCounts.director, 1); // Denis Villeneuve (3 films)
	assert.equal(g1.stats.hubCounts.list, 1); // Favoritos (2 films)
	assert.equal(g1.stats.hubCounts.cast, 0);
	assert.equal(g1.stats.mediaNodes, 3); // Dune, Dune 2, BR2049 (Wonka & Lone isolated)

	const dvHub = g1.nodeById.get(makeHubNodeId("director", "Denis Villeneuve"));
	assert.ok(dvHub);
	assert.equal(dvHub.degree, 3);
	assert.ok(dvHub.avgRating !== null && Math.abs(dvHub.avgRating - 29 / 3) < 0.01);

	// Turning on cast with threshold 3 brings Timothée Chalamet (3 films) + Wonka!
	const gCast = buildConnectionsGraph(items, lists, {
		...DEFAULT_CONNECTIONS_OPTIONS,
		layers: { ...DEFAULT_CONNECTIONS_OPTIONS.layers, cast: true },
		castMinConnections: 3,
	});
	assert.equal(gCast.stats.hubCounts.cast, 1);
	assert.ok(gCast.nodeById.has(makeHubNodeId("cast", "Timothée Chalamet")));
	assert.ok(gCast.nodeById.has(makeMediaNodeId(items[3].id))); // Wonka

	// Search works accent-insensitively
	const hits = searchGraphNodes(gCast, "timothee");
	assert.equal(hits.length, 1);
	assert.equal(hits[0].label, "Timothée Chalamet");

	// Related media for Dune should rank Dune: Part Two highest (shared franchise + director + cast)
	const related = getRelatedMediaForNode(gCast, makeMediaNodeId(items[0].id));
	assert.ok(related.length >= 2);
	assert.equal(related[0].node.label, "Dune: Part Two");
	assert.equal(related[0].sharedHubs.length, 3);

	// Focus mode (1 hop vs 2 hops) from Dune
	const focus1 = buildConnectionsGraph(items, lists, {
		...DEFAULT_CONNECTIONS_OPTIONS,
		layers: { ...DEFAULT_CONNECTIONS_OPTIONS.layers, cast: true },
		focusNodeId: makeMediaNodeId(items[0].id),
		focusDepth: 1,
	});
	assert.equal(focus1.focusResolvedId, makeMediaNodeId(items[0].id));
	assert.equal(focus1.stats.mediaNodes, 1); // Only Dune itself at 1 hop
	assert.ok(focus1.stats.hubNodes >= 4); // Dune franchise, Villeneuve, Chalamet, Ferguson, Favoritos

	const focus2 = buildConnectionsGraph(items, lists, {
		...DEFAULT_CONNECTIONS_OPTIONS,
		layers: { ...DEFAULT_CONNECTIONS_OPTIONS.layers, cast: true },
		focusNodeId: makeMediaNodeId(items[0].id),
		focusDepth: 2,
	});
	assert.equal(focus2.stats.mediaNodes, 4); // Dune + Dune 2 + BR2049 + Wonka!

	// Force simulation runs cleanly without NaNs
	stepForceSimulation(focus2, 0.7, true);
	for (const node of focus2.nodes) {
		assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
	}
});
