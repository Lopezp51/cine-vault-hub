import type {
	MediaEditableFields,
	MediaItem,
	WatchLogEntry,
	WatchStatus,
} from "../types/media";
import { fromStars } from "./rating";
import { mediaItemToEditable } from "./normalize";

export interface LetterboxdInputFile {
	path: string;
	content: string;
}

export type LetterboxdFileKind =
	| "watched"
	| "ratings"
	| "diary"
	| "watchlist"
	| "reviews"
	| "likes_films"
	| "list"
	| "ignored";

export interface ClassifiedLetterboxdFile {
	kind: LetterboxdFileKind;
	normalizedPath: string;
	listName?: string;
}

export interface LetterboxdReviewItem {
	date: string;
	rating?: number;
	rewatch: boolean;
	text: string;
}

export interface LetterboxdParsedFilm {
	key: string;
	title: string;
	year?: number;
	letterboxdUri?: string;
	inWatched: boolean;
	inWatchlist: boolean;
	liked: boolean;
	/** Canonical 0..10 rating converted from Letterboxd 0.5..5 stars. */
	rating?: number;
	watchLog: WatchLogEntry[];
	reviews: LetterboxdReviewItem[];
	tags: string[];
	lists: string[];
	sources: string[];
}

export interface LetterboxdDetectedList {
	id: string;
	name: string;
	count: number;
	suggestedFavorite: boolean;
}

export interface LetterboxdParseResult {
	films: LetterboxdParsedFilm[];
	detectedFiles: string[];
	detectedLists: LetterboxdDetectedList[];
	hasLikesFile: boolean;
	hasReviews: boolean;
	hasWatchlist: boolean;
}

export interface LetterboxdImportOptions {
	includeWatchlist: boolean;
	markLikesAsFavorite: boolean;
	favoriteListNames: string[];
	overwriteRatings: boolean;
	importReviewsToBody: boolean;
}

export type LetterboxdPlanAction = "create" | "update" | "skip";

export interface PlannedLetterboxdItem {
	key: string;
	film: LetterboxdParsedFilm;
	action: LetterboxdPlanAction;
	existingItem?: MediaItem;
	fields: MediaEditableFields;
	changeSummary: string[];
	reviewsToAppend: LetterboxdReviewItem[];
}

export interface LetterboxdImportPlan {
	items: PlannedLetterboxdItem[];
	counts: {
		total: number;
		create: number;
		update: number;
		skip: number;
	};
}

/**
 * RFC 4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF,
 * embedded commas, escaped quotes (""), and multiline quoted fields.
 */
export function parseCsv(rawText: string): string[][] {
	const text = rawText.replace(/^\uFEFF/, "");
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let inQuotes = false;

	for (let i = 0; i < text.length; i += 1) {
		const ch = text[i];
		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					cell += '"';
					i += 1;
				} else {
					inQuotes = false;
				}
			} else {
				cell += ch;
			}
			continue;
		}

		if (ch === '"') {
			inQuotes = true;
		} else if (ch === ",") {
			row.push(cell);
			cell = "";
		} else if (ch === "\r") {
			if (text[i + 1] === "\n") i += 1;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = "";
		} else if (ch === "\n") {
			row.push(cell);
			rows.push(row);
			row = [];
			cell = "";
		} else {
			cell += ch;
		}
	}

	if (cell.length > 0 || row.length > 0) {
		row.push(cell);
		rows.push(row);
	}

	return rows.filter((r) => r.some((value) => value.trim().length > 0));
}

export function normalizeTitleYearKey(title: string, year?: number): string {
	const cleanTitle = title
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
	const safeYear =
		typeof year === "number" && Number.isFinite(year) && year >= 1880 && year <= 2200
			? String(Math.round(year))
			: "";
	return `${cleanTitle}::${safeYear}`;
}

export function normalizeLetterboxdUri(uri?: string): string | undefined {
	if (!uri) return undefined;
	const trimmed = uri.trim();
	if (!trimmed) return undefined;
	try {
		const parsed = new URL(trimmed);
		const normalizedPath = parsed.pathname.replace(/\/+$/, "");
		return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${normalizedPath}`;
	} catch {
		return trimmed.replace(/\/+$/, "");
	}
}

export function classifyLetterboxdFile(rawPath: string): ClassifiedLetterboxdFile {
	const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
	const segments = normalized.split("/").filter(Boolean);
	if (segments.length === 0) {
		return { kind: "ignored", normalizedPath: normalized };
	}

	// Strip outer export folder (e.g. letterboxd-user-2026-.../) if present.
	const lowerSegments = segments.map((s) => s.toLowerCase());
	if (
		lowerSegments.includes("deleted") ||
		lowerSegments.includes("orphaned")
	) {
		return { kind: "ignored", normalizedPath: normalized };
	}

	const fileName = lowerSegments[lowerSegments.length - 1];
	const parentDir = lowerSegments.length >= 2 ? lowerSegments[lowerSegments.length - 2] : "";

	if (parentDir === "likes") {
		if (fileName === "films.csv") {
			return { kind: "likes_films", normalizedPath: "likes/films.csv" };
		}
		return { kind: "ignored", normalizedPath: normalized };
	}

	if (parentDir === "lists" && fileName.endsWith(".csv")) {
		const rawSlug = segments[segments.length - 1].replace(/\.csv$/i, "");
		return {
			kind: "list",
			normalizedPath: `lists/${segments[segments.length - 1]}`,
			listName: rawSlug,
		};
	}

	if (fileName === "watched.csv") return { kind: "watched", normalizedPath: "watched.csv" };
	if (fileName === "ratings.csv") return { kind: "ratings", normalizedPath: "ratings.csv" };
	if (fileName === "diary.csv") return { kind: "diary", normalizedPath: "diary.csv" };
	if (fileName === "watchlist.csv") return { kind: "watchlist", normalizedPath: "watchlist.csv" };
	if (fileName === "reviews.csv") return { kind: "reviews", normalizedPath: "reviews.csv" };

	return { kind: "ignored", normalizedPath: normalized };
}

function parseOptionalYear(raw: string | undefined): number | undefined {
	if (!raw) return undefined;
	const num = Number(raw.trim());
	if (!Number.isFinite(num) || num < 1880 || num > 2200) return undefined;
	return Math.round(num);
}

function parseOptionalStarsToRating(raw: string | undefined): number | undefined {
	if (!raw) return undefined;
	const trimmed = raw.trim().replace(",", ".");
	if (!trimmed) return undefined;
	const num = Number(trimmed);
	if (!Number.isFinite(num) || num <= 0) return undefined;
	return fromStars(num);
}

function parseTagsCell(raw: string | undefined): string[] {
	if (!raw) return [];
	return raw
		.split(",")
		.map((t) => t.trim())
		.filter(Boolean);
}

function addUniqueStrings(target: string[], values: string[]): void {
	const existing = new Set(target.map((v) => v.toLowerCase()));
	for (const val of values) {
		const trimmed = val.trim();
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (existing.has(key)) continue;
		existing.add(key);
		target.push(trimmed);
	}
}

function parseTableRows(rows: string[][]): Array<Record<string, string>> {
	if (rows.length < 2) return [];
	const headers = rows[0].map((h) => h.trim().toLowerCase());
	const records: Array<Record<string, string>> = [];
	for (let i = 1; i < rows.length; i += 1) {
		const values = rows[i];
		const rec: Record<string, string> = {};
		for (let c = 0; c < headers.length; c += 1) {
			const header = headers[c];
			if (!header) continue;
			rec[header] = (values[c] ?? "").trim();
		}
		records.push(rec);
	}
	return records;
}

interface ParsedListCsv {
	listName: string;
	rows: Array<{ name: string; year?: number; url?: string }>;
}

/**
 * Supports Letterboxd List Export v7 (multi-section header + Position,Name,Year,URL,Description)
 * as well as flat CSV lists.
 */
function parseLetterboxdListCsv(content: string, fallbackName: string): ParsedListCsv {
	const rows = parseCsv(content);
	if (rows.length === 0) return { listName: fallbackName, rows: [] };

	let listName = fallbackName;
	let tableStartIdx = 0;

	if (rows[0][0]?.toLowerCase().startsWith("letterboxd list export")) {
		// Metadata header is usually row 1, values row 2.
		if (rows.length >= 3) {
			const metaHeaders = rows[1].map((h) => h.trim().toLowerCase());
			const nameCol = metaHeaders.indexOf("name");
			if (nameCol >= 0 && rows[2][nameCol]?.trim()) {
				listName = rows[2][nameCol].trim();
			}
		}
		for (let i = 2; i < rows.length; i += 1) {
			const cols = rows[i].map((c) => c.trim().toLowerCase());
			if (cols.includes("position") && cols.includes("name")) {
				tableStartIdx = i;
				break;
			}
		}
	}

	const tableRecords = parseTableRows(rows.slice(tableStartIdx));
	const items: Array<{ name: string; year?: number; url?: string }> = [];
	for (const rec of tableRecords) {
		const name = rec.name || rec.title || "";
		if (!name) continue;
		items.push({
			name,
			year: parseOptionalYear(rec.year),
			url: normalizeLetterboxdUri(rec.url || rec["letterboxd uri"]),
		});
	}
	return { listName, rows: items };
}

function mergeWatchLogEntry(list: WatchLogEntry[], next: WatchLogEntry): void {
	const existing = list.find(
		(e) => e.date === next.date && e.rewatch === next.rewatch
	);
	if (existing) {
		if (next.rating !== undefined) existing.rating = next.rating;
		if (next.note && !existing.note) existing.note = next.note;
		return;
	}
	list.push({ ...next });
	list.sort((a, b) => a.date.localeCompare(b.date));
}

export function parseLetterboxdExport(files: LetterboxdInputFile[]): LetterboxdParseResult {
	const classified = files
		.map((file) => ({
			file,
			info: classifyLetterboxdFile(file.path),
		}))
		.filter((entry) => entry.info.kind !== "ignored");

	// Process film-level files BEFORE diary/reviews so canonical film URIs are captured first.
	const orderRank: Record<LetterboxdFileKind, number> = {
		watched: 1,
		ratings: 2,
		watchlist: 3,
		likes_films: 4,
		list: 5,
		diary: 6,
		reviews: 7,
		ignored: 99,
	};
	classified.sort((a, b) => orderRank[a.info.kind] - orderRank[b.info.kind]);

	const filmsByKey = new Map<string, LetterboxdParsedFilm>();
	const keyByUri = new Map<string, string>();
	const detectedFiles: string[] = [];
	const detectedLists: LetterboxdDetectedList[] = [];
	let hasLikesFile = false;
	let hasReviews = false;
	let hasWatchlist = false;

	const findOrCreateFilm = (
		name: string,
		year: number | undefined,
		uri: string | undefined,
		isFilmLevelUri: boolean
	): LetterboxdParsedFilm => {
		const normalizedUri = normalizeLetterboxdUri(uri);
		const titleKey = normalizeTitleYearKey(name, year);

		// For film-level CSVs (watched, ratings, watchlist, likes, lists), URI is canonical film URI.
		// For diary/reviews, URI is a diary entry URI (not film URI), so match Title+Year first!
		let film: LetterboxdParsedFilm | undefined;
		if (isFilmLevelUri && normalizedUri) {
			const mappedKey = keyByUri.get(normalizedUri);
			if (mappedKey) film = filmsByKey.get(mappedKey);
		}
		if (!film) {
			film = filmsByKey.get(titleKey);
		}
		if (!film && normalizedUri) {
			const mappedKey = keyByUri.get(normalizedUri);
			if (mappedKey) film = filmsByKey.get(mappedKey);
		}

		if (!film) {
			film = {
				key: titleKey,
				title: name.trim(),
				year,
				letterboxdUri: isFilmLevelUri ? normalizedUri : undefined,
				inWatched: false,
				inWatchlist: false,
				liked: false,
				watchLog: [],
				reviews: [],
				tags: [],
				lists: [],
				sources: [],
			};
			filmsByKey.set(titleKey, film);
		}

		if (isFilmLevelUri && normalizedUri) {
			if (!film.letterboxdUri) {
				film.letterboxdUri = normalizedUri;
			}
			keyByUri.set(normalizedUri, film.key);
		}
		return film;
	};

	for (const { file, info } of classified) {
		detectedFiles.push(info.normalizedPath);

		if (info.kind === "list") {
			const parsedList = parseLetterboxdListCsv(file.content, info.listName ?? "List");
			if (parsedList.rows.length > 0) {
				detectedLists.push({
					id: info.normalizedPath,
					name: parsedList.listName,
					count: parsedList.rows.length,
					suggestedFavorite: /favorit|fav|top\s*10|all[\s-]*time/i.test(
						parsedList.listName
					),
				});
				for (const item of parsedList.rows) {
					const film = findOrCreateFilm(item.name, item.year, item.url, true);
					addUniqueStrings(film.lists, [parsedList.listName]);
					addUniqueStrings(film.sources, [info.normalizedPath]);
				}
			}
			continue;
		}

		const records = parseTableRows(parseCsv(file.content));
		if (records.length === 0) continue;

		if (info.kind === "likes_films") {
			hasLikesFile = true;
			for (const rec of records) {
				const name = rec.name;
				if (!name) continue;
				const film = findOrCreateFilm(
					name,
					parseOptionalYear(rec.year),
					rec["letterboxd uri"],
					true
				);
				film.liked = true;
				addUniqueStrings(film.sources, [info.normalizedPath]);
			}
			continue;
		}

		if (info.kind === "watched") {
			for (const rec of records) {
				const name = rec.name;
				if (!name) continue;
				const film = findOrCreateFilm(
					name,
					parseOptionalYear(rec.year),
					rec["letterboxd uri"],
					true
				);
				film.inWatched = true;
				addUniqueStrings(film.sources, [info.normalizedPath]);
			}
			continue;
		}

		if (info.kind === "ratings") {
			for (const rec of records) {
				const name = rec.name;
				if (!name) continue;
				const film = findOrCreateFilm(
					name,
					parseOptionalYear(rec.year),
					rec["letterboxd uri"],
					true
				);
				film.inWatched = true;
				const parsedRating = parseOptionalStarsToRating(rec.rating);
				if (parsedRating !== undefined) {
					film.rating = parsedRating;
				}
				addUniqueStrings(film.sources, [info.normalizedPath]);
			}
			continue;
		}

		if (info.kind === "watchlist") {
			hasWatchlist = true;
			for (const rec of records) {
				const name = rec.name;
				if (!name) continue;
				const film = findOrCreateFilm(
					name,
					parseOptionalYear(rec.year),
					rec["letterboxd uri"],
					true
				);
				film.inWatchlist = true;
				addUniqueStrings(film.sources, [info.normalizedPath]);
			}
			continue;
		}

		if (info.kind === "diary" || info.kind === "reviews") {
			for (const rec of records) {
				const name = rec.name;
				if (!name) continue;
				const film = findOrCreateFilm(
					name,
					parseOptionalYear(rec.year),
					rec["letterboxd uri"],
					false
				);
				film.inWatched = true;
				addUniqueStrings(film.sources, [info.normalizedPath]);

				const watchedDate = (rec["watched date"] || rec.date || "").trim();
				const rewatch = rec.rewatch?.toLowerCase() === "yes";
				const entryRating = parseOptionalStarsToRating(rec.rating);
				const tags = parseTagsCell(rec.tags);
				if (tags.length > 0) {
					addUniqueStrings(film.tags, tags);
				}
				if (entryRating !== undefined && film.rating === undefined) {
					film.rating = entryRating;
				}

				const reviewText = (rec.review || "").trim();
				if (reviewText) {
					hasReviews = true;
					const alreadyHas = film.reviews.some(
						(r) => r.date === watchedDate && r.text === reviewText
					);
					if (!alreadyHas) {
						film.reviews.push({
							date: watchedDate,
							rating: entryRating,
							rewatch,
							text: reviewText,
						});
					}
				}

				if (watchedDate) {
					mergeWatchLogEntry(film.watchLog, {
						date: watchedDate,
						rating: entryRating,
						rewatch,
						note: reviewText ? reviewText.slice(0, 240) : undefined,
					});
				}
			}
		}
	}

	const films = Array.from(filmsByKey.values()).sort((a, b) =>
		a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
	);

	return {
		films,
		detectedFiles,
		detectedLists,
		hasLikesFile,
		hasReviews,
		hasWatchlist,
	};
}

function mergeWatchLogs(existing: WatchLogEntry[], incoming: WatchLogEntry[]): WatchLogEntry[] {
	const merged = existing.map((e) => ({ ...e }));
	for (const entry of incoming) {
		mergeWatchLogEntry(merged, entry);
	}
	return merged.sort((a, b) => a.date.localeCompare(b.date));
}

function resolveFilmStatus(film: LetterboxdParsedFilm): WatchStatus {
	if (film.inWatched || film.watchLog.length > 0 || film.rating !== undefined) {
		return "Assistido";
	}
	if (film.inWatchlist) {
		return "Watchlist";
	}
	return "Assistido";
}

function computeIncomingWatchCount(film: LetterboxdParsedFilm, status: WatchStatus): number {
	if (film.watchLog.length > 0) {
		const hasRewatchFlag = film.watchLog.some((e) => e.rewatch);
		if (hasRewatchFlag && film.watchLog.length === 1) {
			return 2;
		}
		return film.watchLog.length;
	}
	return status === "Assistido" ? 1 : 0;
}

export function planLetterboxdImport(
	parsed: LetterboxdParseResult,
	existingItems: MediaItem[],
	options: LetterboxdImportOptions
): LetterboxdImportPlan {
	const byUri = new Map<string, MediaItem>();
	const byTitleYear = new Map<string, MediaItem>();

	for (const item of existingItems) {
		const normUri = normalizeLetterboxdUri(item.letterboxdUri);
		if (normUri) byUri.set(normUri, item);
		byTitleYear.set(normalizeTitleYearKey(item.title, item.year), item);
		if (item.originalTitle) {
			byTitleYear.set(normalizeTitleYearKey(item.originalTitle, item.year), item);
		}
	}

	const favListSet = new Set(options.favoriteListNames.map((n) => n.toLowerCase()));
	const planned: PlannedLetterboxdItem[] = [];
	let createCount = 0;
	let updateCount = 0;
	let skipCount = 0;

	for (const film of parsed.films) {
		const isPureWatchlist =
			film.inWatchlist &&
			!film.inWatched &&
			film.watchLog.length === 0 &&
			film.rating === undefined &&
			!film.liked &&
			film.lists.length === 0;
		if (isPureWatchlist && !options.includeWatchlist) {
			continue;
		}

		const shouldBeFavorite =
			(options.markLikesAsFavorite && film.liked) ||
			film.lists.some((name) => favListSet.has(name.toLowerCase()));

		const incomingStatus = resolveFilmStatus(film);
		const incomingWatchCount = computeIncomingWatchCount(film, incomingStatus);
		const firstWatched = film.watchLog[0]?.date;
		const lastWatched = film.watchLog[film.watchLog.length - 1]?.date;

		const normUri = normalizeLetterboxdUri(film.letterboxdUri);
		const existing =
			(normUri ? byUri.get(normUri) : undefined) ??
			byTitleYear.get(normalizeTitleYearKey(film.title, film.year));

		if (!existing) {
			const fields: MediaEditableFields = {
				type: "filme",
				title: film.title,
				year: film.year,
				status: incomingStatus,
				favorite: shouldBeFavorite,
				rating: film.rating,
				genres: [],
				directors: [],
				cast: [],
				watchCount: incomingWatchCount,
				firstWatched,
				lastWatched,
				watchLog: film.watchLog.length > 0 ? film.watchLog : undefined,
				owned: false,
				streamingServices: [],
				letterboxdUri: film.letterboxdUri,
				tags: [...film.tags],
				notebookEnabled: false,
			};
			createCount += 1;
			planned.push({
				key: film.key,
				film,
				action: "create",
				fields,
				changeSummary: ["new"],
				reviewsToAppend: options.importReviewsToBody ? film.reviews : [],
			});
			continue;
		}

		// Merge non-destructively into existing item
		const base = mediaItemToEditable(existing);
		const changes: string[] = [];

		if (!base.letterboxdUri && film.letterboxdUri) {
			base.letterboxdUri = film.letterboxdUri;
			changes.push("letterboxd_uri");
		}
		if (base.year === undefined && film.year !== undefined) {
			base.year = film.year;
			changes.push("year");
		}
		if (incomingStatus === "Assistido" && base.status === "Watchlist") {
			base.status = "Assistido";
			changes.push("status");
		}
		if (shouldBeFavorite && !base.favorite) {
			base.favorite = true;
			changes.push("favorite");
		}
		if (film.rating !== undefined) {
			if (base.rating === undefined || (options.overwriteRatings && base.rating !== film.rating)) {
				base.rating = film.rating;
				changes.push("rating");
			}
		}

		if (film.watchLog.length > 0) {
			const mergedLog = mergeWatchLogs(existing.watchLog, film.watchLog);
			if (mergedLog.length > existing.watchLog.length) {
				base.watchLog = mergedLog;
				changes.push("watch_log");
			}
			const nextFirst = mergedLog[0]?.date;
			const nextLast = mergedLog[mergedLog.length - 1]?.date;
			if (nextFirst && (!base.firstWatched || nextFirst < base.firstWatched)) {
				base.firstWatched = nextFirst;
				changes.push("first_watched");
			}
			if (nextLast && (!base.lastWatched || nextLast > base.lastWatched)) {
				base.lastWatched = nextLast;
				changes.push("last_watched");
			}
		}

		if (incomingWatchCount > base.watchCount) {
			base.watchCount = incomingWatchCount;
			changes.push("watch_count");
		}

		if (film.tags.length > 0) {
			const beforeLen = base.tags.length;
			addUniqueStrings(base.tags, film.tags);
			if (base.tags.length > beforeLen) {
				changes.push("tags");
			}
		}

		const reviewsToAppend = options.importReviewsToBody ? film.reviews : [];
		if (reviewsToAppend.length > 0) {
			changes.push("reviews");
		}

		if (changes.length > 0) {
			updateCount += 1;
			planned.push({
				key: film.key,
				film,
				action: "update",
				existingItem: existing,
				fields: base,
				changeSummary: changes,
				reviewsToAppend,
			});
		} else {
			skipCount += 1;
			planned.push({
				key: film.key,
				film,
				action: "skip",
				existingItem: existing,
				fields: base,
				changeSummary: [],
				reviewsToAppend: [],
			});
		}
	}

	return {
		items: planned,
		counts: {
			total: planned.length,
			create: createCount,
			update: updateCount,
			skip: skipCount,
		},
	};
}

/**
 * Appends Letterboxd review(s) safely to a note body without duplicating identical reviews.
 */
export function appendLetterboxdReviewsToMarkdown(
	currentMarkdown: string,
	reviews: LetterboxdReviewItem[]
): string {
	if (reviews.length === 0) return currentMarkdown;
	let next = currentMarkdown;
	for (const review of reviews) {
		const trimmed = review.text.trim();
		if (!trimmed) continue;
		if (next.includes(trimmed)) continue;
		const headerParts = ["## Review (Letterboxd)"];
		if (review.date) headerParts.push(`· ${review.date}`);
		const block = `${headerParts.join(" ")}\n\n${trimmed}\n`;
		next = next.endsWith("\n\n")
			? `${next}${block}`
			: next.endsWith("\n")
				? `${next}\n${block}`
				: `${next}\n\n${block}`;
	}
	return next;
}
