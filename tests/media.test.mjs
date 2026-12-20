import test from "node:test";
import assert from "node:assert/strict";
import { importTs } from "./_loader.mjs";

test("rating conversion between 0.5-5 stars and 0-10 canonical scale", async () => {
	const { fromStars, toStars, formatRating, formatStarGlyphs } = await importTs(
		"src/data/rating.ts"
	);

	assert.equal(fromStars(4.5), 9);
	assert.equal(fromStars(5), 10);
	assert.equal(fromStars(0.5), 1);
	assert.equal(toStars(9), 4.5);
	assert.equal(toStars(7), 3.5);
	assert.equal(formatStarGlyphs(9), "★★★★½");
	assert.equal(formatRating(9, "ten"), "9/10");
	assert.equal(formatRating(9, "stars"), "★★★★½ (4.5★)");
	assert.equal(formatRating(9, "both"), "★★★★½ · 9/10");
});

test("normalizeMediaItem supports bilingual YAML aliases, watch_log and physical collection", async () => {
	const { normalizeMediaItem } = await importTs("src/data/normalize.ts");

	const item = normalizeMediaItem(
		{
			tipo: "filme",
			titulo: "Blade Runner 2049",
			ano: 2017,
			status: "watched",
			favorito: true,
			estrelas: 4.5,
			generos: ["Ficção Científica", "Neo-Noir"],
			diretores: ["Denis Villeneuve"],
			duracao_min: 164,
			formato: "steelbook",
			valor_pago: 189.9,
			valor_original: 249.9,
			watch_log: [
				{ date: "2018-03-12", stars: 4.5, rewatch: false },
				{ date: "2026-08-19", rating: 9.5, rewatch: true, note: "4K UHD" },
			],
		},
		"Filmes/Blade Runner 2049.md",
		"Blade Runner 2049"
	);

	assert.equal(item.type, "filme");
	assert.equal(item.status, "Assistido");
	assert.equal(item.rating, 9);
	assert.equal(item.favorite, true);
	assert.equal(item.watchCount, 2);
	assert.equal(item.firstWatched, "2018-03-12");
	assert.equal(item.lastWatched, "2026-08-19");
	assert.equal(item.owned, true);
	assert.equal(item.mediaFormat, "Steelbook");
	assert.equal(item.pricePaid, 189.9);
	assert.equal(item.priceOriginal, 249.9);
});

test("normalizeMediaItem infers series/anime type from folder path when type is omitted", async () => {
	const { normalizeMediaItem } = await importTs("src/data/normalize.ts");

	const anime = normalizeMediaItem(
		{
			title: "Frieren",
			status: "watching",
			episodes_total: 28,
			episodes_watched: 14,
		},
		"Animes/Frieren.md",
		"Frieren"
	);

	assert.equal(anime.type, "anime");
	assert.equal(anime.status, "Assistindo");
	assert.equal(anime.episodesTotal, 28);
	assert.equal(anime.episodesWatched, 14);
});
