import type {
	MediaEditableFields,
	MediaItem,
	WatchLogEntry,
} from "../types/media";
import type { ResolvedLocale } from "../i18n/types";
import { toStars } from "./rating";

export interface DiaryTimelineEntry {
	id: string;
	item: MediaItem;
	date: string;
	year: number;
	month: number;
	day: number;
	rating?: number;
	rewatch: boolean;
	inCinema: boolean;
	cinemaFormat?: string;
	cinemaVenue?: string;
	note?: string;
	/** True when synthesized from `lastWatched` because `watch_log` is empty. */
	synthetic: boolean;
	/** Original index inside `item.watchLog` (undefined for synthetic entries). */
	logIndex?: number;
}

export interface DiaryMonthGroup {
	key: string; // YYYY-MM
	year: number;
	month: number;
	label: string;
	entries: DiaryTimelineEntry[];
}

export interface DiaryHalfStarBucket {
	rating: number; // 1..10 canonical scale
	stars: number; // 0.5..5.0
	label: string;
	count: number;
}

export interface DiaryStats {
	totalSessions: number;
	uniqueTitles: number;
	rewatches: number;
	cinemaSessions: number;
	avgRating: number | null;
	totalRuntimeMin: number;
	longestStreakDays: number;
	starHistogram: Array<{ bucket: number; count: number }>;
	halfStarHistogram: DiaryHalfStarBucket[];
	topGenres: Array<{ name: string; count: number }>;
	topDirectors: Array<{ name: string; count: number }>;
}

export interface DiaryHeatmapCell {
	date: string;
	inYear: boolean;
	count: number;
	level: 0 | 1 | 2 | 3 | 4;
	titles: string[];
	month: number;
}

export interface DiaryHeatmapMonthLabel {
	month: number; // 1..12
	weekIndex: number;
}

export interface DiaryHeatmapData {
	year: number;
	weeks: DiaryHeatmapCell[][];
	monthLabels: DiaryHeatmapMonthLabel[];
	monthlyCounts: number[]; // length 12 (Jan..Dec)
	maxMonthCount: number;
	activeDays: number;
}

export interface DiaryCalendarCell {
	date: string;
	day: number;
	inMonth: boolean;
	entries: DiaryTimelineEntry[];
}

export interface LogSessionInput {
	date: string;
	rating?: number;
	rewatch: boolean;
	inCinema?: boolean;
	cinemaFormat?: string;
	cinemaVenue?: string;
	note?: string;
	updateItemRating?: boolean;
}

function parseIsoDateParts(raw: string): { year: number; month: number; day: number } | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
	return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Builds a reverse-chronological timeline of all watch sessions across the vault.
 */
export function buildDiaryTimeline(items: MediaItem[]): DiaryTimelineEntry[] {
	const entries: DiaryTimelineEntry[] = [];

	for (const item of items) {
		if (item.watchLog.length > 0) {
			item.watchLog.forEach((log, idx) => {
				const parts = parseIsoDateParts(log.date);
				if (!parts) return;
				entries.push({
					id: `${item.id}::log::${idx}::${log.date}`,
					item,
					date: log.date.slice(0, 10),
					year: parts.year,
					month: parts.month,
					day: parts.day,
					rating: log.rating ?? item.rating,
					rewatch: log.rewatch,
					inCinema: Boolean(log.inCinema),
					cinemaFormat: log.cinemaFormat ?? (log.inCinema ? item.cinemaFormat : undefined),
					cinemaVenue: log.cinemaVenue ?? (log.inCinema ? item.cinemaVenue : undefined),
					note: log.note,
					synthetic: false,
					logIndex: idx,
				});
			});
		} else if (item.lastWatched) {
			const parts = parseIsoDateParts(item.lastWatched);
			if (!parts) continue;
			entries.push({
				id: `${item.id}::last::${item.lastWatched}`,
				item,
				date: item.lastWatched.slice(0, 10),
				year: parts.year,
				month: parts.month,
				day: parts.day,
				rating: item.rating,
				rewatch: item.watchCount > 1,
				inCinema: item.seenInCinema,
				cinemaFormat: item.seenInCinema ? item.cinemaFormat : undefined,
				cinemaVenue: item.seenInCinema ? item.cinemaVenue : undefined,
				synthetic: true,
			});
		}
	}

	entries.sort((a, b) => {
		const dateCmp = b.date.localeCompare(a.date);
		if (dateCmp !== 0) return dateCmp;
		if (a.item.mtime !== b.item.mtime) return b.item.mtime - a.item.mtime;
		return a.item.title.localeCompare(b.item.title);
	});

	return entries;
}

export function extractDiaryYears(entries: DiaryTimelineEntry[]): number[] {
	const years = new Set<number>();
	for (const e of entries) years.add(e.year);
	return Array.from(years).sort((a, b) => b - a);
}

export function filterDiaryEntries(
	entries: DiaryTimelineEntry[],
	options: {
		year?: number | "all";
		month?: number | "all";
		day?: string | null;
		onlyRewatches?: boolean;
		onlyCinema?: boolean;
		exactRating?: number | null;
		genre?: string | null;
		director?: string | null;
		searchQuery?: string;
	}
): DiaryTimelineEntry[] {
	const q = (options.searchQuery ?? "").trim().toLowerCase();
	const genreNeedle = options.genre?.trim().toLowerCase() ?? "";
	const directorNeedle = options.director?.trim().toLowerCase() ?? "";
	const dayNeedle = options.day?.trim() ?? "";

	return entries.filter((entry) => {
		if (options.year !== undefined && options.year !== "all" && entry.year !== options.year) {
			return false;
		}
		if (options.month !== undefined && options.month !== "all" && entry.month !== options.month) {
			return false;
		}
		if (dayNeedle && entry.date !== dayNeedle) {
			return false;
		}
		if (options.onlyRewatches && !entry.rewatch) return false;
		if (options.onlyCinema && !entry.inCinema) return false;
		if (options.exactRating !== undefined && options.exactRating !== null) {
			if (entry.rating === undefined || Math.round(entry.rating) !== options.exactRating) {
				return false;
			}
		}
		if (genreNeedle) {
			const hasGenre = entry.item.genres.some((g) => g.trim().toLowerCase() === genreNeedle);
			if (!hasGenre) return false;
		}
		if (directorNeedle) {
			const hasDir = entry.item.directors.some(
				(d) => d.trim().toLowerCase() === directorNeedle
			);
			if (!hasDir) return false;
		}
		if (q) {
			const hay = `${entry.item.title} ${entry.item.originalTitle ?? ""} ${entry.item.directors.join(" ")} ${entry.item.genres.join(" ")} ${entry.note ?? ""} ${entry.cinemaFormat ?? ""} ${entry.cinemaVenue ?? ""} ${entry.date}`.toLowerCase();
			if (!hay.includes(q)) return false;
		}
		return true;
	});
}

export function findLatestActiveMonthForYear(
	entries: DiaryTimelineEntry[],
	year: number
): number | null {
	let bestMonth: number | null = null;
	for (const entry of entries) {
		if (entry.year !== year) continue;
		if (bestMonth === null || entry.month > bestMonth) {
			bestMonth = entry.month;
		}
	}
	return bestMonth;
}

export function formatDiaryMonthLabel(
	year: number,
	month: number,
	locale: ResolvedLocale
): string {
	const date = new Date(year, month - 1, 1);
	try {
		const formatted = new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
			month: "long",
			year: "numeric",
		}).format(date);
		return formatted.charAt(0).toUpperCase() + formatted.slice(1);
	} catch {
		return `${year}-${String(month).padStart(2, "0")}`;
	}
}

export function getShortMonthLabels(locale: ResolvedLocale): string[] {
	const out: string[] = [];
	for (let m = 0; m < 12; m += 1) {
		try {
			const label = new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
				month: "short",
			})
				.format(new Date(2026, m, 1))
				.replace(/\.$/, "");
			out.push(label.charAt(0).toUpperCase() + label.slice(1));
		} catch {
			out.push(String(m + 1));
		}
	}
	return out;
}

export function getWeekdayLabels(locale: ResolvedLocale): string[] {
	return locale === "pt-BR"
		? ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
		: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
}

export function groupDiaryByMonth(
	entries: DiaryTimelineEntry[],
	locale: ResolvedLocale
): DiaryMonthGroup[] {
	const groups = new Map<string, DiaryMonthGroup>();
	for (const entry of entries) {
		const key = `${entry.year}-${String(entry.month).padStart(2, "0")}`;
		let group = groups.get(key);
		if (!group) {
			group = {
				key,
				year: entry.year,
				month: entry.month,
				label: formatDiaryMonthLabel(entry.year, entry.month, locale),
				entries: [],
			};
			groups.set(key, group);
		}
		group.entries.push(entry);
	}
	return Array.from(groups.values()).sort((a, b) => b.key.localeCompare(a.key));
}

const HALF_STAR_LABELS: ReadonlyArray<{ rating: number; stars: number; label: string }> = [
	{ rating: 1, stars: 0.5, label: "½★" },
	{ rating: 2, stars: 1, label: "1★" },
	{ rating: 3, stars: 1.5, label: "1½" },
	{ rating: 4, stars: 2, label: "2★" },
	{ rating: 5, stars: 2.5, label: "2½" },
	{ rating: 6, stars: 3, label: "3★" },
	{ rating: 7, stars: 3.5, label: "3½" },
	{ rating: 8, stars: 4, label: "4★" },
	{ rating: 9, stars: 4.5, label: "4½" },
	{ rating: 10, stars: 5, label: "5★" },
];

function computeLongestDateStreak(dates: Set<string>): number {
	if (dates.size === 0) return 0;
	const dayNumbers = Array.from(dates)
		.map((iso) => {
			const parts = parseIsoDateParts(iso);
			if (!parts) return null;
			return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000);
		})
		.filter((n): n is number => n !== null)
		.sort((a, b) => a - b);

	if (dayNumbers.length === 0) return 0;
	let best = 1;
	let cur = 1;
	for (let i = 1; i < dayNumbers.length; i += 1) {
		if (dayNumbers[i] === dayNumbers[i - 1] + 1) {
			cur += 1;
			if (cur > best) best = cur;
		} else if (dayNumbers[i] !== dayNumbers[i - 1]) {
			cur = 1;
		}
	}
	return best;
}

export function computeDiaryStats(entries: DiaryTimelineEntry[]): DiaryStats {
	const uniqueIds = new Set<string>();
	const uniqueDates = new Set<string>();
	let rewatches = 0;
	let cinemaSessions = 0;
	let ratingSum = 0;
	let ratingCount = 0;
	let totalRuntimeMin = 0;

	const histCounts = new Map<number, number>([
		[1, 0],
		[2, 0],
		[3, 0],
		[4, 0],
		[5, 0],
	]);
	const halfCounts = new Map<number, number>();
	for (let r = 1; r <= 10; r += 1) halfCounts.set(r, 0);

	// Case-insensitive genre merging preserving best display casing
	const genreCounts = new Map<string, { label: string; count: number }>();
	const directorCounts = new Map<string, { label: string; count: number }>();

	for (const e of entries) {
		uniqueIds.add(e.item.id);
		uniqueDates.add(e.date);
		if (e.rewatch) rewatches += 1;
		if (e.inCinema) cinemaSessions += 1;
		if (e.item.runtimeMin && e.item.runtimeMin > 0) {
			totalRuntimeMin += e.item.runtimeMin;
		}
		if (e.rating !== undefined) {
			ratingSum += e.rating;
			ratingCount += 1;
			const rounded = Math.max(1, Math.min(10, Math.round(e.rating)));
			halfCounts.set(rounded, (halfCounts.get(rounded) ?? 0) + 1);
			const stars = toStars(e.rating);
			if (stars !== undefined) {
				const bucket = Math.max(1, Math.min(5, Math.ceil(stars)));
				histCounts.set(bucket, (histCounts.get(bucket) ?? 0) + 1);
			}
		}
		for (const rawGenre of e.item.genres) {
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
		for (const rawDir of e.item.directors) {
			const clean = rawDir.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const existing = directorCounts.get(key);
			if (existing) {
				existing.count += 1;
			} else {
				directorCounts.set(key, { label: clean, count: 1 });
			}
		}
	}

	const topGenres = Array.from(genreCounts.values())
		.map(({ label, count }) => ({ name: label, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 6);

	const topDirectors = Array.from(directorCounts.values())
		.map(({ label, count }) => ({ name: label, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 5);

	return {
		totalSessions: entries.length,
		uniqueTitles: uniqueIds.size,
		rewatches,
		cinemaSessions,
		avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
		totalRuntimeMin,
		longestStreakDays: computeLongestDateStreak(uniqueDates),
		starHistogram: [1, 2, 3, 4, 5].map((bucket) => ({
			bucket,
			count: histCounts.get(bucket) ?? 0,
		})),
		halfStarHistogram: HALF_STAR_LABELS.map((b) => ({
			...b,
			count: halfCounts.get(b.rating) ?? 0,
		})),
		topGenres,
		topDirectors,
	};
}

/**
 * Builds a 52/53-week GitHub-style annual cinema activity heatmap + monthly counts.
 */
export function buildDiaryHeatmap(
	entries: DiaryTimelineEntry[],
	year: number
): DiaryHeatmapData {
	const byDate = new Map<string, string[]>();
	const monthlyCounts = Array.from({ length: 12 }, () => 0);

	for (const e of entries) {
		if (e.year !== year) continue;
		monthlyCounts[e.month - 1] += 1;
		const existing = byDate.get(e.date);
		if (existing) existing.push(e.item.title);
		else byDate.set(e.date, [e.item.title]);
	}

	const jan1 = new Date(year, 0, 1);
	const dec31 = new Date(year, 11, 31);
	const start = new Date(year, 0, 1 - jan1.getDay()); // Sunday on or before Jan 1
	const end = new Date(year, 11, 31 + (6 - dec31.getDay())); // Saturday on or after Dec 31

	const weeks: DiaryHeatmapCell[][] = [];
	let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
	let activeDays = 0;

	while (cursor <= end) {
		const week: DiaryHeatmapCell[] = [];
		for (let dow = 0; dow < 7; dow += 1) {
			const y = cursor.getFullYear();
			const m = cursor.getMonth() + 1;
			const d = cursor.getDate();
			const inYear = y === year;
			const date = toIsoDate(y, m, d);
			const titles = inYear ? byDate.get(date) ?? [] : [];
			const count = titles.length;
			if (count > 0) activeDays += 1;
			const level: 0 | 1 | 2 | 3 | 4 =
				count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count === 3 ? 3 : 4;
			week.push({ date, inYear, count, level, titles, month: m });
			cursor = new Date(y, m - 1, d + 1);
		}
		weeks.push(week);
	}

	const monthLabels: DiaryHeatmapMonthLabel[] = [];
	const seenMonths = new Set<number>();
	weeks.forEach((week, weekIndex) => {
		const firstInYearOfMonth = week.find((cell) => cell.inYear && cell.date.endsWith("-01"));
		const fallbackFirst = weekIndex === 0 ? week.find((cell) => cell.inYear) : undefined;
		const anchor = firstInYearOfMonth ?? fallbackFirst;
		if (anchor && !seenMonths.has(anchor.month)) {
			seenMonths.add(anchor.month);
			monthLabels.push({ month: anchor.month, weekIndex });
		}
	});

	return {
		year,
		weeks,
		monthLabels,
		monthlyCounts,
		maxMonthCount: Math.max(1, ...monthlyCounts),
		activeDays,
	};
}

/**
 * Builds a Sun–Sat monthly calendar matrix with logged movie posters per day.
 */
export function buildDiaryCalendarMonth(
	entries: DiaryTimelineEntry[],
	year: number,
	month: number
): DiaryCalendarCell[] {
	const byDate = new Map<string, DiaryTimelineEntry[]>();
	for (const e of entries) {
		if (e.year !== year || e.month !== month) continue;
		const list = byDate.get(e.date);
		if (list) list.push(e);
		else byDate.set(e.date, [e]);
	}

	const firstDay = new Date(year, month - 1, 1);
	const daysInMonth = new Date(year, month, 0).getDate();
	const startOffset = firstDay.getDay(); // 0 = Sun
	const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

	const cells: DiaryCalendarCell[] = [];
	for (let i = 0; i < totalCells; i += 1) {
		const dayNum = i - startOffset + 1;
		const cellDate = new Date(year, month - 1, dayNum);
		const cy = cellDate.getFullYear();
		const cm = cellDate.getMonth() + 1;
		const cd = cellDate.getDate();
		const inMonth = cm === month && cy === year;
		const iso = toIsoDate(cy, cm, cd);
		cells.push({
			date: iso,
			day: cd,
			inMonth,
			entries: inMonth ? byDate.get(iso) ?? [] : [],
		});
	}

	return cells;
}

/**
 * Computes a safe frontmatter patch for logging a new watch session / rewatch.
 */
export function buildLogSessionPatch(
	item: MediaItem,
	input: LogSessionInput
): Partial<MediaEditableFields> {
	const cleanDate = input.date.trim().slice(0, 10);
	const cleanCinemaFormat = input.inCinema ? input.cinemaFormat?.trim() || undefined : undefined;
	const cleanCinemaVenue = input.inCinema ? input.cinemaVenue?.trim() || undefined : undefined;
	const newEntry: WatchLogEntry = {
		date: cleanDate,
		rating: input.rating,
		rewatch: input.rewatch,
		inCinema: input.inCinema ? true : undefined,
		cinemaFormat: cleanCinemaFormat,
		cinemaVenue: cleanCinemaVenue,
		note: input.note?.trim() || undefined,
	};

	const nextLog = [...item.watchLog, newEntry].sort((a, b) =>
		a.date.localeCompare(b.date)
	);

	const earliest = nextLog[0]?.date ?? cleanDate;
	const latest = nextLog[nextLog.length - 1]?.date ?? cleanDate;

	const firstWatched =
		item.firstWatched && item.firstWatched < earliest ? item.firstWatched : earliest;
	const lastWatched =
		item.lastWatched && item.lastWatched > latest ? item.lastWatched : latest;

	let nextWatchCount = Math.max(item.watchCount + 1, nextLog.length);
	if (input.rewatch && nextWatchCount < 2) {
		nextWatchCount = 2;
	}

	const nextStatus =
		item.status === "Watchlist" || item.status === "Biblioteca"
			? "Assistido"
			: item.status;

	const patch: Partial<MediaEditableFields> = {
		status: nextStatus,
		watchLog: nextLog,
		watchCount: nextWatchCount,
		firstWatched,
		lastWatched,
	};

	if (input.inCinema) {
		patch.seenInCinema = true;
		if (cleanCinemaFormat) patch.cinemaFormat = cleanCinemaFormat;
		if (cleanCinemaVenue) patch.cinemaVenue = cleanCinemaVenue;
	}

	if (
		input.rating !== undefined &&
		(input.updateItemRating !== false || item.rating === undefined)
	) {
		patch.rating = input.rating;
	}

	return patch;
}

/**
 * Removes a watch log entry at `logIndex` and recalculates watch count & dates cleanly.
 */
export function buildDeleteSessionPatch(
	item: MediaItem,
	logIndex: number
): Partial<MediaEditableFields> {
	if (logIndex < 0 || logIndex >= item.watchLog.length) {
		return {};
	}
	const nextLog = item.watchLog.filter((_, idx) => idx !== logIndex);
	const nextWatchCount =
		nextLog.length > 0
			? Math.max(nextLog.length, item.watchCount - 1)
			: Math.max(0, item.watchCount - 1);

	return {
		watchLog: nextLog,
		watchCount: nextWatchCount,
		firstWatched: nextLog[0]?.date,
		lastWatched: nextLog[nextLog.length - 1]?.date,
	};
}
