import type { MediaItem } from "../types/media";
import type { ResolvedLocale } from "../i18n/types";
import { sanitizeFileName } from "./normalize";
import { splitFrontmatterAndBody } from "./mediaNotebook";
import {
	normalizeLetterboxdUri,
	normalizeTitleYearKey,
	parseCsv,
} from "./letterboxdParser";

export type CuratedListMode = "ranking" | "shelf";

export type CuratedListSortMode =
	| "rating_desc"
	| "year_desc"
	| "year_asc"
	| "title_asc"
	| "reverse";

const NON_CURATED_LIST_YAML_TYPES = new Set([
	"retrospectiva",
	"wrapped",
	"painel",
	"dashboard",
]);

/**
 * Returns false for non-list notes stored inside `Listas/` (e.g. exported Annual Wrapped reports).
 */
export function isCuratedListFrontmatter(frontmatter: Record<string, unknown>): boolean {
	const rawType = typeof frontmatter.type === "string" ? frontmatter.type.trim().toLowerCase() : "";
	if (rawType && NON_CURATED_LIST_YAML_TYPES.has(rawType)) {
		return false;
	}
	return true;
}

export interface CuratedListItemEntry {
	link: string;
	note?: string;
}

export interface CuratedList {
	id: string;
	filePath: string;
	fileName: string;
	title: string;
	description?: string;
	mode: CuratedListMode;
	itemLinks: string[];
	entries: CuratedListItemEntry[];
	mtime: number;
	ctime: number;
}

export interface ResolvedListEntry {
	link: string;
	note?: string;
	rank: number;
	item?: MediaItem;
}

export interface CuratedListStats {
	total: number;
	watched: number;
	completionPct: number;
	totalRuntimeMin: number;
	avgRating: number | null;
	topGenres: Array<{ name: string; count: number }>;
	heroBackdropUrl?: string | null;
}

export type CuratedListTemplateId =
	| "top10"
	| "bestOfYear"
	| "weekend"
	| "rewatchClassics"
	| "custom";

export interface CuratedListDraft {
	title: string;
	description?: string;
	mode: CuratedListMode;
	itemLinks: string[];
	entries?: CuratedListItemEntry[];
}

function asString(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeCuratedListMode(raw: unknown): CuratedListMode {
	const value = (asString(raw) ?? "").toLowerCase();
	if (["ranking", "ranked", "ordenado", "top"].includes(value)) return "ranking";
	return "shelf";
}

/**
 * Extracts ordered `[[wikilinks]]` and optional curator notes (`— Note text`)
 * from the Markdown body of a curated list note.
 */
export function extractListEntries(markdownBody: string): CuratedListItemEntry[] {
	const entries: CuratedListItemEntry[] = [];
	const seen = new Set<string>();
	const lineRe =
		/^\s*(?:[-*+]|\d+[.)])\s+.*?\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\](?:\s*(?:—|--|-|:)\s*(.+))?$/gm;

	let match: RegExpExecArray | null = lineRe.exec(markdownBody);
	while (match) {
		const target = match[1].trim();
		const note = match[2]?.trim() || undefined;
		const key = target.toLowerCase();
		if (target && !seen.has(key)) {
			seen.add(key);
			entries.push({ link: target, note });
		}
		match = lineRe.exec(markdownBody);
	}

	if (entries.length === 0) {
		const genericRe = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
		let generic = genericRe.exec(markdownBody);
		while (generic) {
			const target = generic[1].trim();
			const key = target.toLowerCase();
			if (target && !seen.has(key)) {
				seen.add(key);
				entries.push({ link: target });
			}
			generic = genericRe.exec(markdownBody);
		}
	}

	return entries;
}

export function extractListWikilinks(markdownBody: string): string[] {
	return extractListEntries(markdownBody).map((e) => e.link);
}

export function parseCuratedListMarkdown(
	rawMarkdown: string,
	frontmatter: Record<string, unknown>,
	filePath: string,
	fileName: string,
	timestamps: { mtime?: number; ctime?: number } = {}
): CuratedList {
	const { body } = splitFrontmatterAndBody(rawMarkdown);
	const title =
		asString(frontmatter.title ?? frontmatter.titulo ?? frontmatter.name) ?? fileName;
	const description = asString(
		frontmatter.description ?? frontmatter.descricao ?? frontmatter.subtitle
	);
	const mode = normalizeCuratedListMode(
		frontmatter.list_mode ?? frontmatter.mode ?? frontmatter.modo
	);

	let entries = extractListEntries(body);
	if (entries.length === 0 && Array.isArray(frontmatter.items)) {
		const seen = new Set<string>();
		const fromFm: CuratedListItemEntry[] = [];
		for (const raw of frontmatter.items) {
			if (typeof raw !== "string") continue;
			const clean = raw
				.trim()
				.replace(/^\[\[/, "")
				.replace(/\]\]$/, "")
				.split("|")[0]
				.trim();
			const key = clean.toLowerCase();
			if (clean && !seen.has(key)) {
				seen.add(key);
				fromFm.push({ link: clean });
			}
		}
		entries = fromFm;
	}

	return {
		id: filePath,
		filePath,
		fileName,
		title,
		description,
		mode,
		entries,
		itemLinks: entries.map((e) => e.link),
		mtime: timestamps.mtime ?? 0,
		ctime: timestamps.ctime ?? 0,
	};
}

function escapeYamlString(value: string): string {
	const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
	return `"${escaped}"`;
}

/**
 * Serializes a curated list into clean, human-readable Markdown with YAML frontmatter and `[[wikilinks]]`.
 */
export function serializeCuratedListMarkdown(draft: CuratedListDraft): string {
	const lines: string[] = [
		"---",
		"type: lista",
		`title: ${escapeYamlString(draft.title.trim() || "Lista")}`,
		`list_mode: ${draft.mode}`,
	];
	if (draft.description?.trim()) {
		lines.push(`description: ${escapeYamlString(draft.description.trim())}`);
	}
	lines.push("---", "");

	if (draft.description?.trim()) {
		lines.push(`> ${draft.description.trim()}`, "");
	}

	const normalizedEntries: CuratedListItemEntry[] =
		draft.entries && draft.entries.length > 0
			? draft.entries
			: draft.itemLinks.map((link) => ({ link }));

	normalizedEntries.forEach((entry, idx) => {
		const clean = entry.link.trim();
		if (!clean) return;
		const cleanNote = entry.note?.replace(/[\r\n]+/g, " ").trim();
		const suffix = cleanNote ? ` — ${cleanNote}` : "";
		if (draft.mode === "ranking") {
			lines.push(`${idx + 1}. [[${clean}]]${suffix}`);
		} else {
			lines.push(`- [[${clean}]]${suffix}`);
		}
	});

	lines.push("");
	return lines.join("\n");
}

const LIST_ITEM_LINE_RE =
	/^\s*(?:[-*+]|\d+[.)])\s+.*?\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\](?:\s*(?:—|--|-|:)\s*(.+))?$/;

/**
 * Updates an existing curated list Markdown file while preserving unknown YAML frontmatter keys
 * and any extra user prose/headings written outside the list items and description blockquote.
 */
export function updateCuratedListMarkdownPreservingExtras(
	existingRaw: string,
	draft: CuratedListDraft
): string {
	const { fm: frontmatterBlock, body } = splitFrontmatterAndBody(existingRaw);
	const cleanTitle = draft.title.trim() || "Lista";
	const cleanDesc = draft.description?.trim() ?? "";

	// Preserve unknown frontmatter keys while updating canonical list metadata
	const managedKeys = new Set([
		"type",
		"title",
		"titulo",
		"name",
		"list_mode",
		"mode",
		"modo",
		"description",
		"descricao",
		"subtitle",
	]);
	const preservedFmLines: string[] = [];
	if (frontmatterBlock) {
		const rawLines = frontmatterBlock
			.replace(/^---\r?\n?/, "")
			.replace(/\r?\n?---\s*$/, "")
			.split(/\r?\n/);
		let skippingMultilineManaged = false;
		for (const line of rawLines) {
			const topKeyMatch = /^([A-Za-z0-9_-]+)\s*:/.exec(line);
			if (topKeyMatch) {
				const keyLower = topKeyMatch[1].toLowerCase();
				skippingMultilineManaged = managedKeys.has(keyLower);
				if (!skippingMultilineManaged) {
					preservedFmLines.push(line);
				}
			} else if (!skippingMultilineManaged && line.trim().length > 0) {
				preservedFmLines.push(line);
			}
		}
	}

	const fmLines: string[] = [
		"---",
		"type: lista",
		`title: ${escapeYamlString(cleanTitle)}`,
		`list_mode: ${draft.mode}`,
	];
	if (cleanDesc) {
		fmLines.push(`description: ${escapeYamlString(cleanDesc)}`);
	}
	for (const extra of preservedFmLines) {
		fmLines.push(extra);
	}
	fmLines.push("---");

	// Extract any extra non-list prose/headings the user may have written in the body
	const bodyLines = body.split(/\r?\n/);
	const extraBodyLines: string[] = [];
	let skippedLeadingQuote = false;
	for (const line of bodyLines) {
		const trimmed = line.trim();
		if (!skippedLeadingQuote && extraBodyLines.length === 0 && trimmed.startsWith(">")) {
			skippedLeadingQuote = true;
			continue;
		}
		if (LIST_ITEM_LINE_RE.test(line)) {
			continue;
		}
		extraBodyLines.push(line);
	}
	const trimmedExtra = extraBodyLines.join("\n").trim();

	const normalizedEntries: CuratedListItemEntry[] =
		draft.entries && draft.entries.length > 0
			? draft.entries
			: draft.itemLinks.map((link) => ({ link }));

	const renderedEntries: string[] = [];
	normalizedEntries.forEach((entry, idx) => {
		const clean = entry.link.trim();
		if (!clean) return;
		const cleanNote = entry.note?.replace(/[\r\n]+/g, " ").trim();
		const suffix = cleanNote ? ` — ${cleanNote}` : "";
		if (draft.mode === "ranking") {
			renderedEntries.push(`${idx + 1}. [[${clean}]]${suffix}`);
		} else {
			renderedEntries.push(`- [[${clean}]]${suffix}`);
		}
	});

	const out: string[] = [...fmLines, ""];
	if (cleanDesc) {
		out.push(`> ${cleanDesc}`, "");
	}
	if (renderedEntries.length > 0) {
		out.push(...renderedEntries);
	}
	if (trimmedExtra) {
		if (renderedEntries.length > 0) out.push("");
		out.push(trimmedExtra);
	}
	out.push("");
	return out.join("\n");
}

export function sortCuratedListEntries(
	entries: CuratedListItemEntry[],
	allItems: MediaItem[],
	mode: CuratedListSortMode
): CuratedListItemEntry[] {
	if (entries.length <= 1) return entries;
	if (mode === "reverse") {
		return entries.slice().reverse();
	}
	const resolved = resolveCuratedListEntries(
		{ itemLinks: entries.map((e) => e.link), entries },
		allItems
	);
	const decorated = entries.map((entry, idx) => ({
		entry,
		item: resolved[idx]?.item,
		idx,
	}));

	decorated.sort((a, b) => {
		const ia = a.item;
		const ib = b.item;
		if (!ia && !ib) return a.idx - b.idx;
		if (!ia) return 1;
		if (!ib) return -1;

		if (mode === "rating_desc") {
			const rDiff = (ib.rating ?? -1) - (ia.rating ?? -1);
			if (rDiff !== 0) return rDiff;
			return ia.title.localeCompare(ib.title);
		}
		if (mode === "year_desc") {
			const yDiff = (ib.year ?? -1) - (ia.year ?? -1);
			if (yDiff !== 0) return yDiff;
			return ia.title.localeCompare(ib.title);
		}
		if (mode === "year_asc") {
			const yDiff = (ia.year ?? 9999) - (ib.year ?? 9999);
			if (yDiff !== 0) return yDiff;
			return ia.title.localeCompare(ib.title);
		}
		return ia.title.localeCompare(ib.title);
	});

	return decorated.map((d) => d.entry);
}

export function buildCuratedListFileName(title: string): string {
	return sanitizeFileName(title) || "Nova Lista";
}

export function resolveCuratedListEntries(
	list: Pick<CuratedList, "itemLinks"> & { entries?: CuratedListItemEntry[] },
	allItems: MediaItem[]
): ResolvedListEntry[] {
	const byFileName = new Map<string, MediaItem>();
	const byPathNoExt = new Map<string, MediaItem>();
	const byTitle = new Map<string, MediaItem>();

	for (const item of allItems) {
		byFileName.set(item.fileName.toLowerCase(), item);
		const pathNoExt = item.filePath.replace(/\.md$/i, "").toLowerCase();
		byPathNoExt.set(pathNoExt, item);
		byTitle.set(item.title.toLowerCase(), item);
	}

	const noteByLink = new Map<string, string | undefined>();
	if (list.entries) {
		for (const e of list.entries) {
			noteByLink.set(e.link.toLowerCase(), e.note);
		}
	}

	const sourceEntries: CuratedListItemEntry[] = list.itemLinks.map((link) => ({
		link,
		note: noteByLink.get(link.toLowerCase()),
	}));

	return sourceEntries.map((entry, idx) => {
		const key = entry.link.trim().replace(/\.md$/i, "").toLowerCase();
		const basename = key.includes("/") ? key.slice(key.lastIndexOf("/") + 1) : key;
		const matched =
			byPathNoExt.get(key) ?? byFileName.get(basename) ?? byTitle.get(basename);
		return {
			link: entry.link,
			note: entry.note,
			rank: idx + 1,
			item: matched,
		};
	});
}

export function computeCuratedListStats(resolved: ResolvedListEntry[]): CuratedListStats {
	let watched = 0;
	let totalRuntimeMin = 0;
	let ratingSum = 0;
	let ratingCount = 0;
	let heroBackdropUrl: string | null | undefined;
	const genreCounts = new Map<string, { label: string; count: number }>();

	for (const entry of resolved) {
		const item = entry.item;
		if (!item) continue;
		if (item.status === "Assistido" || item.status === "Em Dia") watched += 1;
		if (item.runtimeMin && item.runtimeMin > 0) totalRuntimeMin += item.runtimeMin;
		if (item.rating !== undefined) {
			ratingSum += item.rating;
			ratingCount += 1;
		}
		if (!heroBackdropUrl && item.backdropUrl) {
			heroBackdropUrl = item.backdropUrl;
		}
		for (const rawGenre of item.genres) {
			const clean = rawGenre.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const existing = genreCounts.get(key);
			if (existing) {
				existing.count += 1;
				if (existing.label === existing.label.toLowerCase() && clean !== clean.toLowerCase()) {
					existing.label = clean;
				}
			} else {
				genreCounts.set(key, { label: clean, count: 1 });
			}
		}
	}

	const total = resolved.length;
	const topGenres = Array.from(genreCounts.values())
		.map(({ label, count }) => ({ name: label, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 4);

	return {
		total,
		watched,
		completionPct: total > 0 ? Math.round((watched / total) * 100) : 0,
		totalRuntimeMin,
		avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
		topGenres,
		heroBackdropUrl,
	};
}

export function reorderListLinks(
	links: string[],
	fromIndex: number,
	toIndex: number
): string[] {
	if (
		fromIndex === toIndex ||
		fromIndex < 0 ||
		toIndex < 0 ||
		fromIndex >= links.length ||
		toIndex >= links.length
	) {
		return links;
	}
	const next = links.slice();
	const [moved] = next.splice(fromIndex, 1);
	next.splice(toIndex, 0, moved);
	return next;
}

export function reorderListEntries(
	entries: CuratedListItemEntry[],
	fromIndex: number,
	toIndex: number
): CuratedListItemEntry[] {
	if (
		fromIndex === toIndex ||
		fromIndex < 0 ||
		toIndex < 0 ||
		fromIndex >= entries.length ||
		toIndex >= entries.length
	) {
		return entries;
	}
	const next = entries.slice();
	const [moved] = next.splice(fromIndex, 1);
	next.splice(toIndex, 0, moved);
	return next;
}

export function isItemInListLinks(links: readonly string[], item: MediaItem): boolean {
	const lowerTarget = item.fileName.toLowerCase();
	const lowerTitle = item.title.toLowerCase();
	return links.some((l) => {
		const clean = l.trim().replace(/\.md$/i, "").toLowerCase();
		const base = clean.includes("/") ? clean.slice(clean.lastIndexOf("/") + 1) : clean;
		return base === lowerTarget || base === lowerTitle;
	});
}

export function addItemToListLinks(links: string[], item: MediaItem): string[] {
	if (isItemInListLinks(links, item)) return links;
	return [...links, item.fileName];
}

export function removeItemFromListEntries(
	entries: CuratedListItemEntry[],
	item: MediaItem
): CuratedListItemEntry[] {
	const lowerTarget = item.fileName.toLowerCase();
	const lowerTitle = item.title.toLowerCase();
	return entries.filter((entry) => {
		const clean = entry.link.trim().replace(/\.md$/i, "").toLowerCase();
		const base = clean.includes("/") ? clean.slice(clean.lastIndexOf("/") + 1) : clean;
		return base !== lowerTarget && base !== lowerTitle;
	});
}

export function addItemToListEntries(
	entries: CuratedListItemEntry[],
	item: MediaItem,
	note?: string
): CuratedListItemEntry[] {
	const links = entries.map((e) => e.link);
	const nextLinks = addItemToListLinks(links, item);
	if (nextLinks.length === links.length) return entries;
	return [...entries, { link: item.fileName, note: note?.trim() || undefined }];
}

export function updateListEntryNote(
	entries: CuratedListItemEntry[],
	index: number,
	note: string
): CuratedListItemEntry[] {
	if (index < 0 || index >= entries.length) return entries;
	const next = entries.slice();
	next[index] = {
		...next[index],
		note: note.trim() || undefined,
	};
	return next;
}

/**
 * Converts a Letterboxd `lists/*.csv` file (v7 multi-section or flat) into a CuratedListDraft
 * by matching each row against existing vault notes (URI first, then Title+Year).
 */
export function buildCuratedListFromLetterboxdCsv(
	csvContent: string,
	fallbackTitle: string,
	allItems: MediaItem[]
): CuratedListDraft {
	const rows = parseCsv(csvContent);
	let title = fallbackTitle.replace(/\.csv$/i, "").trim() || "Letterboxd List";
	let description: string | undefined;
	let tableStartIdx = 0;

	if (rows.length > 0 && rows[0][0]?.toLowerCase().startsWith("letterboxd list export")) {
		if (rows.length >= 3) {
			const metaHeaders = rows[1].map((h) => h.trim().toLowerCase());
			const nameCol = metaHeaders.indexOf("name");
			const descCol = metaHeaders.indexOf("description");
			if (nameCol >= 0 && rows[2][nameCol]?.trim()) title = rows[2][nameCol].trim();
			if (descCol >= 0 && rows[2][descCol]?.trim()) description = rows[2][descCol].trim();
		}
		for (let i = 2; i < rows.length; i += 1) {
			const cols = rows[i].map((c) => c.trim().toLowerCase());
			if (cols.includes("position") && cols.includes("name")) {
				tableStartIdx = i;
				break;
			}
		}
	}

	const table = rows.slice(tableStartIdx);
	if (table.length < 2) {
		return { title, description, mode: "ranking", itemLinks: [], entries: [] };
	}

	const headers = table[0].map((h) => h.trim().toLowerCase());
	const nameIdx = headers.indexOf("name");
	const yearIdx = headers.indexOf("year");
	const urlIdx = headers.indexOf("url") >= 0 ? headers.indexOf("url") : headers.indexOf("letterboxd uri");
	const descIdx = headers.indexOf("description");

	const byUri = new Map<string, MediaItem>();
	const byTitleYear = new Map<string, MediaItem>();
	for (const item of allItems) {
		const normUri = normalizeLetterboxdUri(item.letterboxdUri);
		if (normUri) byUri.set(normUri, item);
		byTitleYear.set(normalizeTitleYearKey(item.title, item.year), item);
		if (item.originalTitle) {
			byTitleYear.set(normalizeTitleYearKey(item.originalTitle, item.year), item);
		}
	}

	const entries: CuratedListItemEntry[] = [];
	const seen = new Set<string>();

	for (let r = 1; r < table.length; r += 1) {
		const row = table[r];
		const rawName = nameIdx >= 0 ? (row[nameIdx] ?? "").trim() : "";
		if (!rawName) continue;
		const rawYear = yearIdx >= 0 ? Number((row[yearIdx] ?? "").trim()) : NaN;
		const year = Number.isFinite(rawYear) && rawYear >= 1880 ? Math.round(rawYear) : undefined;
		const normUri = urlIdx >= 0 ? normalizeLetterboxdUri(row[urlIdx]) : undefined;
		const note = descIdx >= 0 ? (row[descIdx] ?? "").trim() || undefined : undefined;

		const matched =
			(normUri ? byUri.get(normUri) : undefined) ??
			byTitleYear.get(normalizeTitleYearKey(rawName, year));

		const link = matched ? matched.fileName : year ? `${rawName} (${year})` : rawName;
		const dedupKey = link.toLowerCase();
		if (seen.has(dedupKey)) continue;
		seen.add(dedupKey);
		entries.push({ link, note });
	}

	return {
		title,
		description,
		mode: "ranking",
		itemLinks: entries.map((e) => e.link),
		entries,
	};
}

export function buildCuratedListFromTemplate(
	templateId: CuratedListTemplateId,
	allItems: MediaItem[],
	locale: ResolvedLocale,
	currentYear = new Date().getFullYear()
): CuratedListDraft {
	const pt = locale === "pt-BR";

	if (templateId === "top10") {
		const top = [...allItems]
			.filter((i) => i.rating !== undefined || i.favorite)
			.sort((a, b) => {
				const rDiff = (b.rating ?? -1) - (a.rating ?? -1);
				if (rDiff !== 0) return rDiff;
				if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
				return b.watchCount - a.watchCount;
			})
			.slice(0, 10)
			.map((i) => i.fileName);

		return {
			title: pt ? "Top 10 de Todos os Tempos" : "All-Time Top 10",
			description: pt
				? "Minhas obras definitivas, ordenadas por preferência."
				: "My all-time favorite titles, ranked in order.",
			mode: "ranking",
			itemLinks: top,
			entries: top.map((link) => ({ link })),
		};
	}

	if (templateId === "bestOfYear") {
		const yearStr = String(currentYear);
		const yearItems = [...allItems]
			.filter(
				(i) =>
					i.year === currentYear ||
					(i.lastWatched && i.lastWatched.startsWith(yearStr))
			)
			.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1))
			.slice(0, 10)
			.map((i) => i.fileName);

		return {
			title: pt ? `Melhores de ${currentYear}` : `Best of ${currentYear}`,
			description: pt
				? `Destaques assistidos ou lançados em ${currentYear}.`
				: `Highlights watched or released in ${currentYear}.`,
			mode: "ranking",
			itemLinks: yearItems,
			entries: yearItems.map((link) => ({ link })),
		};
	}

	if (templateId === "weekend") {
		const queue = [...allItems]
			.filter((i) => i.status === "Watchlist")
			.slice(0, 8)
			.map((i) => i.fileName);

		return {
			title: pt ? "Maratona do Fim de Semana" : "Weekend Watch Queue",
			description: pt
				? "Seleção rápida da Watchlist para os próximos dias."
				: "Quick Watchlist picks for the weekend.",
			mode: "shelf",
			itemLinks: queue,
			entries: queue.map((link) => ({ link })),
		};
	}

	if (templateId === "rewatchClassics") {
		const classics = [...allItems]
			.filter((i) => i.favorite || i.watchCount > 1)
			.sort((a, b) => b.watchCount - a.watchCount || (b.rating ?? -1) - (a.rating ?? -1))
			.slice(0, 12)
			.map((i) => i.fileName);

		return {
			title: pt ? "Clássicos para Reassistir" : "Comfort Rewatches",
			description: pt
				? "Filmes, séries e animes que sempre valem mais uma sessão."
				: "Titles that always deserve another watch.",
			mode: "shelf",
			itemLinks: classics,
			entries: classics.map((link) => ({ link })),
		};
	}

	return {
		title: pt ? "Nova Prateleira" : "New Shelf",
		description: "",
		mode: "shelf",
		itemLinks: [],
		entries: [],
	};
}
