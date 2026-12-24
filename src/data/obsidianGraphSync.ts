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

interface HubAccumulator {
	labelCounts: Map<string, number>;
	items: MediaItem[];
}

function buildHubMarkdown(
	kind: GraphHubKind,
	title: string,
	items: MediaItem[],
	settings: CineVaultSettings,
	locale: ResolvedLocale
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
					? "Gênero"
					: "Genre"
				: pt
					? "Direção"
					: "Director";

	const summaryParts: string[] = [
		pt ? `**${sorted.length} obras**` : `**${sorted.length} titles**`,
		pt ? `${watchedCount} assistidas` : `${watchedCount} watched`,
	];
	if (avgRating !== null) {
		const formattedAvg = formatRating(avgRating, settings.ratingDisplayMode);
		summaryParts.push(pt ? `Média **${formattedAvg}**` : `Avg **${formattedAvg}**`);
	}

	const lines: string[] = [
		"---",
		"type: graph-hub",
		`hub_kind: ${kind}`,
		`title: ${escapeYamlScalar(title)}`,
		`count: ${sorted.length}`,
		"managed_by: cine-vault-hub",
		"---",
		"",
		`# ${title}`,
		"",
		`> **${kindSubtitle}** · ${summaryParts.join(" · ")}`,
		"",
	];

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
	return lines.join("\n");
}

function collectBuckets(
	items: MediaItem[],
	extract: (item: MediaItem) => string[]
): Map<string, HubAccumulator> {
	const map = new Map<string, HubAccumulator>();
	for (const item of items) {
		const seenInItem = new Set<string>();
		for (const raw of extract(item)) {
			const clean = raw.trim();
			if (!clean) continue;
			const key = normalizeBucketKey(clean);
			if (!key || seenInItem.has(key)) continue;
			seenInItem.add(key);
			let acc = map.get(key);
			if (!acc) {
				acc = { labelCounts: new Map(), items: [] };
				map.set(key, acc);
			}
			acc.labelCounts.set(clean, (acc.labelCounts.get(clean) ?? 0) + 1);
			acc.items.push(item);
		}
	}
	return map;
}

export function planObsidianGraphHubs(
	items: MediaItem[],
	settings: CineVaultSettings,
	locale: ResolvedLocale = "pt-BR"
): PlannedGraphHubNote[] {
	const rootFolder = cleanFolder(settings.graphHubsFolder, "Conexoes");
	const planned: PlannedGraphHubNote[] = [];
	const usedPaths = new Set<string>();

	const emitBucketGroup = (
		kind: GraphHubKind,
		subFolder: string,
		buckets: Map<string, HubAccumulator>,
		minCount: number
	) => {
		const entries = Array.from(buckets.values())
			.filter((b) => b.items.length >= minCount)
			.map((b) => ({ title: pickCanonicalLabel(b.labelCounts), items: b.items }))
			.sort((a, b) => a.title.localeCompare(b.title));

		for (const entry of entries) {
			const baseFile = sanitizeFileName(entry.title) || "Hub";
			let candidate = `${rootFolder}/${subFolder}/${baseFile}.md`;
			let suffix = 2;
			while (usedPaths.has(candidate.toLowerCase())) {
				candidate = `${rootFolder}/${subFolder}/${baseFile} ${suffix}.md`;
				suffix += 1;
			}
			usedPaths.add(candidate.toLowerCase());
			planned.push({
				path: candidate,
				kind,
				title: entry.title,
				count: entry.items.length,
				markdown: buildHubMarkdown(kind, entry.title, entry.items, settings, locale),
			});
		}
	};

	if (settings.graphSyncGenres) {
		const genreBuckets = collectBuckets(items, (item) => item.genres);
		emitBucketGroup("genre", "Generos", genreBuckets, 2);
	}

	if (settings.graphSyncFranchises) {
		const franchiseBuckets = collectBuckets(items, (item) =>
			item.franchise?.trim() ? [item.franchise] : []
		);
		emitBucketGroup(
			"franchise",
			"Franquias",
			franchiseBuckets,
			Math.max(2, settings.graphMinFranchiseCount || 2)
		);
	}

	if (settings.graphSyncDirectors) {
		const directorBuckets = collectBuckets(items, (item) => item.directors);
		emitBucketGroup(
			"director",
			"Diretores",
			directorBuckets,
			Math.max(2, settings.graphMinDirectorCount || 2)
		);
	}

	return planned;
}

/**
 * Builds a clean, cinematic `.obsidian/graph.json` configuration preserving
 * existing unrelated settings while styling Genres, Franchises, Lists and media types.
 */
export function buildObsidianGraphConfig(
	settings: CineVaultSettings,
	existingConfig: Record<string, unknown> = {}
): Record<string, unknown> {
	const hubs = cleanFolder(settings.graphHubsFolder, "Conexoes");
	const lists = cleanFolder(settings.listsFolder, "Listas");
	const movies = cleanFolder(settings.moviesFolder, "Filmes");
	const series = cleanFolder(settings.seriesFolder, "Series");
	const anime = cleanFolder(settings.animeFolder, "Animes");

	const colorGroups: ObsidianGraphColorGroup[] = [
		{ query: `path:"${hubs}/Generos"`, color: { a: 1, rgb: hexToObsidianRgb("#34d399") } },
		{ query: `path:"${hubs}/Franquias"`, color: { a: 1, rgb: hexToObsidianRgb("#e5a94c") } },
		{ query: `path:"${hubs}/Diretores"`, color: { a: 1, rgb: hexToObsidianRgb("#38bdf8") } },
		{ query: `path:"${lists}"`, color: { a: 1, rgb: hexToObsidianRgb("#fb923c") } },
		{ query: `path:"${series}"`, color: { a: 1, rgb: hexToObsidianRgb("#60a5fa") } },
		{ query: `path:"${anime}"`, color: { a: 1, rgb: hexToObsidianRgb("#c084fc") } },
		{ query: `path:"${movies}"`, color: { a: 1, rgb: hexToObsidianRgb("#d6d3d1") } },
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
		textFadeMultiplier: -0.4,
		nodeSizeMultiplier: 1.15,
		lineSizeMultiplier: 0.85,
		centerStrength: 0.35,
		repelStrength: 13,
		linkStrength: 0.65,
		linkDistance: 190,
	};
}

export function isManagedGraphHubMarkdown(rawMarkdown: string): boolean {
	return /^---[\s\S]*?managed_by:\s*cine-vault-hub\b[\s\S]*?---/m.test(rawMarkdown);
}
