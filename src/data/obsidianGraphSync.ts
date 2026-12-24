import type { ResolvedLocale } from "../i18n/types";
import type { CineVaultSettings, MediaItem } from "../types/media";
import { formatRating } from "./rating";
import { sanitizeFileName } from "./normalize";

export type GraphHubKind = "genre" | "franchise" | "director";

export interface PlannedGraphHubNote {
	path: string;
	kind: GraphHubKind;
	title: string;
	count: number;
	markdown: string;
}

export interface ObsidianGraphColorGroup {
	query: string;
	color: {
		a: number;
		rgb: number;
	};
}

export function hexToObsidianRgb(hex: string): number {
	const clean = hex.trim().replace(/^#/, "");
	const parsed = Number.parseInt(clean, 16);
	return Number.isFinite(parsed) ? parsed : 15051084;
}

function normalizeBucketKey(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/\s+/g, " ");
}

function cleanFolder(raw: string, fallback: string): string {
	const cleaned = raw.trim().replace(/^\/+|\/+$/g, "");
	return cleaned || fallback;
}

function escapeYamlScalar(value: string): string {
	if (/[:#[\]{}&*!|>'"%@`\r\n]/.test(value) || /^\s|\s$/.test(value)) {
		return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
	}
	return value;
}

function pickCanonicalLabel(counts: Map<string, number>): string {
	let bestLabel = "";
	let bestCount = -1;
	for (const [label, count] of counts.entries()) {
		if (count > bestCount || (count === bestCount && label.localeCompare(bestLabel) < 0)) {
			bestLabel = label;
			bestCount = count;
		}
	}
	return bestLabel;
}

/**
 * Specificity priority so each work/franchise orbits its most distinctive primary genre
 * (preventing generic tags like "Adventure" or "Action" from swallowing Animation, Horror, or Sci-Fi).
 * Lower rank = higher priority.
 */
const GENRE_SPECIFICITY_RANK: Record<string, number> = {
	animacao: 1,
	animation: 1,
	anime: 1,
	documentario: 2,
	documentary: 2,
	terror: 3,
	horror: 3,
	faroeste: 4,
	western: 4,
	guerra: 5,
	war: 5,
	historia: 6,
	history: 6,
	musica: 7,
	music: 7,
	"ficcao cientifica": 8,
	"science fiction": 8,
	"sci-fi & fantasy": 8,
	"sci-fi": 8,
	fantasia: 9,
	fantasy: 9,
	misterio: 10,
	mystery: 10,
	crime: 11,
	thriller: 12,
	romance: 13,
	comedia: 14,
	comedy: 14,
	familia: 15,
	family: 15,
	acao: 16,
	action: 16,
	"action & adventure": 16,
	aventura: 17,
	adventure: 17,
	drama: 18,
	"cinema tv": 19,
	"tv movie": 19,
};

const GENRE_CANONICAL_MERGE: Record<string, string> = {
	"sci-fi & fantasy": "ficcao cientifica",
	"science fiction": "ficcao cientifica",
	"sci-fi": "ficcao cientifica",
	"action & adventure": "acao",
	action: "acao",
	animation: "animacao",
	anime: "animacao",
	documentary: "documentario",
	horror: "terror",
	western: "faroeste",
	war: "guerra",
	history: "historia",
	music: "musica",
	fantasy: "fantasia",
	mystery: "misterio",
	comedy: "comedia",
	family: "familia",
	adventure: "aventura",
};

export function pickPrimaryGenreKey(item: MediaItem): { key: string; rawLabel: string } | null {
	if (item.type === "anime") {
		const animGenre = item.genres.find((g) => {
			const k = normalizeBucketKey(g);
			return k === "animacao" || k === "animation" || k === "anime";
		});
		return { key: "animacao", rawLabel: animGenre?.trim() || "Animação" };
	}
	if (item.type === "documentario") {
		return { key: "documentario", rawLabel: "Documentário" };
	}

	let bestKey: string | null = null;
	let bestLabel = "";
	let bestRank = Infinity;

	for (const raw of item.genres) {
		const clean = raw.trim();
		if (!clean) continue;
		const norm = normalizeBucketKey(clean);
		const mergedKey = GENRE_CANONICAL_MERGE[norm] ?? norm;
		const rank = GENRE_SPECIFICITY_RANK[mergedKey] ?? GENRE_SPECIFICITY_RANK[norm] ?? 50;
		if (rank < bestRank) {
			bestRank = rank;
			bestKey = mergedKey;
			bestLabel = clean;
		}
	}

	return bestKey ? { key: bestKey, rawLabel: bestLabel } : null;
}

interface HubAccumulator {
	labelCounts: Map<string, number>;
	items: MediaItem[];
}

function buildHubMarkdown(
	kind: GraphHubKind,
	title: string,
	items: MediaItem[],
	settings: CineVaultSettings,
	locale: ResolvedLocale,
	extraSection?: { heading: string; links: Array<{ path: string; title: string; count: number }> }
): string {
	const pt = locale === "pt-BR";
	const sorted = items.slice().sort((a, b) => {
		if (kind === "franchise") {
			return (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title);
		}
		return (
			(b.rating ?? -1) - (a.rating ?? -1) ||
			(b.year ?? 0) - (a.year ?? 0) ||
			a.title.localeCompare(b.title)
		);
	});

	const watchedCount = sorted.filter(
		(i) => i.status === "Assistido" || i.watchCount > 0 || i.watchLog.length > 0
	).length;
	const rated = sorted.filter((i) => i.rating !== undefined && i.rating > 0);
	const avgRating =
		rated.length > 0
			? rated.reduce((acc, i) => acc + (i.rating ?? 0), 0) / rated.length
			: null;

	const kindSubtitle =
		kind === "franchise"
			? pt
				? "Franquia / Saga"
				: "Franchise / Saga"
			: kind === "genre"
				? pt
					? "Gênero Principal"
					: "Primary Genre"
				: pt
					? "Direção"
					: "Director";

	const totalCount =
		sorted.length +
		(extraSection ? extraSection.links.reduce((acc, l) => acc + l.count, 0) : 0);

	const summaryParts: string[] = [
		pt ? `**${totalCount} obras**` : `**${totalCount} titles**`,
	];
	if (extraSection && extraSection.links.length > 0) {
		summaryParts.push(
			pt
				? `${extraSection.links.length} franquias`
				: `${extraSection.links.length} franchises`
		);
	}
	if (sorted.length > 0) {
		summaryParts.push(pt ? `${watchedCount} assistidas` : `${watchedCount} watched`);
	}
	if (avgRating !== null) {
		const formattedAvg = formatRating(avgRating, settings.ratingDisplayMode);
		summaryParts.push(pt ? `Média **${formattedAvg}**` : `Avg **${formattedAvg}**`);
	}

	const lines: string[] = [
		"---",
		"type: graph-hub",
		`hub_kind: ${kind}`,
		`title: ${escapeYamlScalar(title)}`,
		`count: ${totalCount}`,
		"managed_by: cine-vault-hub",
		"---",
		"",
		`# ${title}`,
		"",
		`> **${kindSubtitle}** · ${summaryParts.join(" · ")}`,
		"",
	];

	if (extraSection && extraSection.links.length > 0) {
		lines.push(`## ${extraSection.heading}`, "");
		for (const sub of extraSection.links) {
			const targetWithoutExt = sub.path.replace(/\.md$/i, "");
			const unit = pt ? "obras" : "titles";
			lines.push(`- [[${targetWithoutExt}|${sub.title}]] (${sub.count} ${unit})`);
		}
		lines.push("");
	}

	if (sorted.length > 0) {
		if (extraSection && extraSection.links.length > 0) {
			lines.push(pt ? "## Obras avulsas" : "## Standalone titles", "");
		}
		for (const item of sorted) {
			const targetWithoutExt = item.filePath.replace(/\.md$/i, "");
			const link = `[[${targetWithoutExt}|${item.title}]]`;
			const yearPart = item.year ? ` (${item.year})` : "";
			const ratingPart =
				item.rating !== undefined && item.rating > 0
					? ` — ${formatRating(item.rating, settings.ratingDisplayMode)}`
					: "";
			const favPart = item.favorite ? " ♥" : "";
			lines.push(`- ${link}${yearPart}${ratingPart}${favPart}`);
		}
		lines.push("");
	}

	return lines.join("\n");
}

function allocatePath(
	rootFolder: string,
	subFolder: string,
	title: string,
	usedPaths: Set<string>
): string {
	const baseFile = sanitizeFileName(title) || "Hub";
	let candidate = `${rootFolder}/${subFolder}/${baseFile}.md`;
	let suffix = 2;
	while (usedPaths.has(candidate.toLowerCase())) {
		candidate = `${rootFolder}/${subFolder}/${baseFile} ${suffix}.md`;
		suffix += 1;
	}
	usedPaths.add(candidate.toLowerCase());
	return candidate;
}

/**
 * Plans a clean hierarchical "bouquet" graph topology (inspired by Ink Vault):
 * - Franchises (2+ works) become crisp radial flower hubs containing their works.
 * - When Genres are also enabled, each Franchise hub links ONCE to its primary Genre hub
 *   (instead of every movie shooting 4-5 cross-edges across the screen), and standalone works
 *   link cleanly to their 1 primary Genre hub — creating airy, readable colored constellations!
 */
export function planObsidianGraphHubs(
	items: MediaItem[],
	settings: CineVaultSettings,
	locale: ResolvedLocale = "pt-BR"
): PlannedGraphHubNote[] {
	const rootFolder = cleanFolder(settings.graphHubsFolder, "Conexoes");
	const planned: PlannedGraphHubNote[] = [];
	const usedPaths = new Set<string>();
	const pt = locale === "pt-BR";

	// 1. Collect Franchises (2+ works)
	const franchiseItemIds = new Set<string>();
	const franchiseMetaList: Array<{
		path: string;
		title: string;
		items: MediaItem[];
		primaryGenreKey: string | null;
		primaryGenreLabel: string | null;
	}> = [];

	if (settings.graphSyncFranchises) {
		const minFranchise = Math.max(2, settings.graphMinFranchiseCount || 2);
		const franchiseMap = new Map<string, HubAccumulator>();

		for (const item of items) {
			const raw = item.franchise?.trim();
			if (!raw) continue;
			const key = normalizeBucketKey(raw);
			if (!key) continue;
			let acc = franchiseMap.get(key);
			if (!acc) {
				acc = { labelCounts: new Map(), items: [] };
				franchiseMap.set(key, acc);
			}
			acc.labelCounts.set(raw, (acc.labelCounts.get(raw) ?? 0) + 1);
			acc.items.push(item);
		}

		const qualifying = Array.from(franchiseMap.values())
			.filter((b) => b.items.length >= minFranchise)
			.map((b) => ({ title: pickCanonicalLabel(b.labelCounts), items: b.items }))
			.sort((a, b) => a.title.localeCompare(b.title));

		for (const entry of qualifying) {
			const path = allocatePath(rootFolder, "Franquias", entry.title, usedPaths);
			for (const m of entry.items) franchiseItemIds.add(m.id);

			// Determine dominant primary genre of this franchise
			const genreVotes = new Map<string, { count: number; labelCounts: Map<string, number> }>();
			for (const m of entry.items) {
				const pg = pickPrimaryGenreKey(m);
				if (!pg) continue;
				let vote = genreVotes.get(pg.key);
				if (!vote) {
					vote = { count: 0, labelCounts: new Map() };
					genreVotes.set(pg.key, vote);
				}
				vote.count += 1;
				vote.labelCounts.set(pg.rawLabel, (vote.labelCounts.get(pg.rawLabel) ?? 0) + 1);
			}

			let domKey: string | null = null;
			let domLabel: string | null = null;
			let domCount = -1;
			for (const [gKey, vote] of genreVotes.entries()) {
				const rank = GENRE_SPECIFICITY_RANK[gKey] ?? 50;
				const curRank = domKey ? GENRE_SPECIFICITY_RANK[domKey] ?? 50 : 99;
				if (vote.count > domCount || (vote.count === domCount && rank < curRank)) {
					domKey = gKey;
					domCount = vote.count;
					domLabel = pickCanonicalLabel(vote.labelCounts);
				}
			}

			franchiseMetaList.push({
				path,
				title: entry.title,
				items: entry.items,
				primaryGenreKey: domKey,
				primaryGenreLabel: domLabel,
			});

			planned.push({
				path,
				kind: "franchise",
				title: entry.title,
				count: entry.items.length,
				markdown: buildHubMarkdown("franchise", entry.title, entry.items, settings, locale),
			});
		}
	}

	// 2. Collect Primary Genres (hierarchical: links Franchise hubs + standalone works)
	if (settings.graphSyncGenres) {
		const genreBuckets = new Map<
			string,
			{
				labelCounts: Map<string, number>;
				standaloneItems: MediaItem[];
				franchises: Array<{ path: string; title: string; count: number }>;
			}
		>();

		const ensureGenre = (key: string, label: string) => {
			let bucket = genreBuckets.get(key);
			if (!bucket) {
				bucket = { labelCounts: new Map(), standaloneItems: [], franchises: [] };
				genreBuckets.set(key, bucket);
			}
			bucket.labelCounts.set(label, (bucket.labelCounts.get(label) ?? 0) + 1);
			return bucket;
		};

		// Attach franchise hubs to their primary genre
		for (const fr of franchiseMetaList) {
			if (!fr.primaryGenreKey || !fr.primaryGenreLabel) continue;
			const bucket = ensureGenre(fr.primaryGenreKey, fr.primaryGenreLabel);
			bucket.franchises.push({ path: fr.path, title: fr.title, count: fr.items.length });
		}

		// Attach standalone items (not already inside a qualifying franchise) to their 1 primary genre
		for (const item of items) {
			if (franchiseItemIds.has(item.id)) continue;
			const pg = pickPrimaryGenreKey(item);
			if (!pg) continue;
			const bucket = ensureGenre(pg.key, pg.rawLabel);
			bucket.standaloneItems.push(item);
		}

		const genreEntries = Array.from(genreBuckets.values())
			.filter((b) => b.standaloneItems.length + b.franchises.length >= 2)
			.map((b) => ({
				title: pickCanonicalLabel(b.labelCounts),
				standaloneItems: b.standaloneItems,
				franchises: b.franchises.sort((a, c) => c.count - a.count || a.title.localeCompare(c.title)),
			}))
			.sort((a, b) => a.title.localeCompare(b.title));

		for (const entry of genreEntries) {
			const path = allocatePath(rootFolder, "Generos", entry.title, usedPaths);
			const totalCount =
				entry.standaloneItems.length +
				entry.franchises.reduce((acc, f) => acc + f.count, 0);
			planned.push({
				path,
				kind: "genre",
				title: entry.title,
				count: totalCount,
				markdown: buildHubMarkdown(
					"genre",
					entry.title,
					entry.standaloneItems,
					settings,
					locale,
					entry.franchises.length > 0
						? {
								heading: pt ? "Franquias & Sagas" : "Franchises & Sagas",
								links: entry.franchises,
							}
						: undefined
				),
			});
		}
	}

	// 3. Optional Directors (opt-in)
	if (settings.graphSyncDirectors) {
		const minDir = Math.max(2, settings.graphMinDirectorCount || 2);
		const dirMap = new Map<string, HubAccumulator>();
		for (const item of items) {
			const seen = new Set<string>();
			for (const raw of item.directors) {
				const clean = raw.trim();
				if (!clean) continue;
				const key = normalizeBucketKey(clean);
				if (!key || seen.has(key)) continue;
				seen.add(key);
				let acc = dirMap.get(key);
				if (!acc) {
					acc = { labelCounts: new Map(), items: [] };
					dirMap.set(key, acc);
				}
				acc.labelCounts.set(clean, (acc.labelCounts.get(clean) ?? 0) + 1);
				acc.items.push(item);
			}
		}

		const dirEntries = Array.from(dirMap.values())
			.filter((b) => b.items.length >= minDir)
			.map((b) => ({ title: pickCanonicalLabel(b.labelCounts), items: b.items }))
			.sort((a, b) => a.title.localeCompare(b.title));

		for (const entry of dirEntries) {
			const path = allocatePath(rootFolder, "Diretores", entry.title, usedPaths);
			planned.push({
				path,
				kind: "director",
				title: entry.title,
				count: entry.items.length,
				markdown: buildHubMarkdown("director", entry.title, entry.items, settings, locale),
			});
		}
	}

	return planned;
}

/**
 * Builds a vibrant, bouquet-friendly `.obsidian/graph.json` configuration inspired by Ink Vault:
 * - Orange/Gold sun centers for Genres & Franchises
 * - Distinct jewel-tone color families for the works themselves (Purple Animation/Anime,
 *   Electric Blue Sci-Fi/Fantasy, Coral Red Horror/Thriller/Crime, Emerald Comedy/Family/Romance,
 *   Sky Action/Adventure, Rose Drama/Doc)
 * - Tight flower-petal link forces (`linkDistance: 65`, `linkStrength: 1`, `repelStrength: 10.5`)
 */
export function buildObsidianGraphConfig(
	settings: CineVaultSettings,
	existingConfig: Record<string, unknown> = {}
): Record<string, unknown> {
	const hubs = cleanFolder(settings.graphHubsFolder, "Conexoes");
	const lists = cleanFolder(settings.listsFolder, "Listas");
	const series = cleanFolder(settings.seriesFolder, "Series");
	const anime = cleanFolder(settings.animeFolder, "Animes");

	const colorGroups: ObsidianGraphColorGroup[] = [
		// Hub suns (Orange & Warm Gold — crisp flower cores)
		{ query: `path:"${hubs}/Generos"`, color: { a: 1, rgb: hexToObsidianRgb("#f97316") } },
		{ query: `path:"${hubs}/Franquias"`, color: { a: 1, rgb: hexToObsidianRgb("#f59e0b") } },
		{ query: `path:"${hubs}/Diretores"`, color: { a: 1, rgb: hexToObsidianRgb("#22d3ee") } },
		{ query: `path:"${lists}"`, color: { a: 1, rgb: hexToObsidianRgb("#fbbf24") } },
		// Vibrant media petal colors by family (first match wins!)
		{
			query: `path:"${anime}" OR [genres:"Animação"] OR [genres:"Animation"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#a855f7") },
		},
		{
			query: `[genres:"Terror"] OR [genres:"Horror"] OR [genres:"Thriller"] OR [genres:"Crime"] OR [genres:"Mistério"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#ef4444") },
		},
		{
			query: `[genres:"Ficção científica"] OR [genres:"Ficção Científica"] OR [genres:"Sci-Fi & Fantasy"] OR [genres:"Fantasia"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#3b82f6") },
		},
		{
			query: `[genres:"Comédia"] OR [genres:"Família"] OR [genres:"Romance"] OR [genres:"Documentário"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#10b981") },
		},
		{
			query: `path:"${series}" OR [genres:"Ação"] OR [genres:"Aventura"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#38bdf8") },
		},
		{
			query: `[genres:"Drama"] OR [genres:"História"] OR [genres:"Guerra"]`,
			color: { a: 1, rgb: hexToObsidianRgb("#ec4899") },
		},
	];

	return {
		...existingConfig,
		showTags: false,
		showAttachments: false,
		hideUnresolved: true,
		showOrphans: true,
		"collapse-color-groups": false,
		colorGroups,
		showArrow: false,
		textFadeMultiplier: 0,
		nodeSizeMultiplier: 1.05,
		lineSizeMultiplier: 0.72,
		centerStrength: 0.48,
		repelStrength: 10.5,
		linkStrength: 1,
		linkDistance: 65,
	};
}

export function isManagedGraphHubMarkdown(rawMarkdown: string): boolean {
	return /^---[\s\S]*?managed_by:\s*cine-vault-hub\b[\s\S]*?---/m.test(rawMarkdown);
}
