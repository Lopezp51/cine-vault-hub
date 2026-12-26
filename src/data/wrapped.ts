import type { ResolvedLocale } from "../i18n/types";
import type { ConcreteMediaType, MediaItem, RatingDisplayMode } from "../types/media";
import { buildDiaryTimeline, getShortMonthLabels, type DiaryTimelineEntry } from "./diary";
import { formatRating, toStars } from "./rating";

export interface WrappedRankedEntry {
	name: string;
	count: number;
	pct: number;
	sampleItems?: MediaItem[];
}

export interface WrappedHalfStarBucket {
	stars: number;
	ratingValue: number;
	count: number;
}

export interface WrappedMonthSlice {
	month: number;
	label: string;
	sessions: number;
	cinemaSessions: number;
	runtimeMin: number;
	highlightItem: MediaItem | null;
}

export interface WrappedCinemaTrip {
	item: MediaItem;
	date: string;
	format?: string;
	venue?: string;
	rating?: number;
	note?: string;
}

export interface WrappedPersona {
	id: string;
	title: string;
	subtitle: string;
}

export interface WrappedRecords {
	longest: MediaItem | null;
	shortest: MediaItem | null;
	oldest: MediaItem | null;
	newest: MediaItem | null;
	mostRewatched: { item: MediaItem; count: number } | null;
	firstWatch: DiaryTimelineEntry | null;
	lastWatch: DiaryTimelineEntry | null;
	busiestMonth: { month: number; label: string; count: number } | null;
	busiestDay: { date: string; count: number; titles: string[] } | null;
	longestStreakDays: number;
}

export interface WrappedReport {
	year: number | "all";
	periodLabel: string;
	totalSessions: number;
	uniqueTitles: number;
	moviesCount: number;
	seriesCount: number;
	animeCount: number;
	otherCount: number;
	totalRuntimeMin: number;
	totalHours: number;
	totalDays: number;
	rewatchesCount: number;
	newDiscoveriesCount: number;
	cinemaTripsCount: number;
	cinemaUniqueCount: number;
	cinemaTrips: WrappedCinemaTrip[];
	avgRating: number | null;
	avgStars: number | null;
	vaultAvgRating: number | null;
	vaultAvgStars: number | null;
	ratingDeltaStars: number | null;
	ratingDeltaTen: number | null;
	ratedCount: number;
	fiveStarCount: number;
	favoritesCount: number;
	totalSpent: number;
	purchasesCount: number;
	topRated: MediaItem[];
	monthlyBreakdown: WrappedMonthSlice[];
	topGenres: WrappedRankedEntry[];
	topDirectors: WrappedRankedEntry[];
	topCast: WrappedRankedEntry[];
	topDecades: WrappedRankedEntry[];
	topFranchises: WrappedRankedEntry[];
	mediaTypeMix: Array<{ type: ConcreteMediaType; count: number; pct: number }>;
	halfStarHistogram: WrappedHalfStarBucket[];
	ratingHistogram: Array<{ bucket: number; count: number }>;
	records: WrappedRecords;
	persona: WrappedPersona;
}

function round2(val: number): number {
	return Math.round(val * 100) / 100;
}

export function extractWrappedYears(items: MediaItem[]): number[] {
	const timeline = buildDiaryTimeline(items);
	const years = new Set<number>();
	for (const entry of timeline) {
		years.add(entry.year);
	}
	return Array.from(years).sort((a, b) => b - a);
}

/**
 * Returns a sliding window of up to `maxVisible` ascending years that always
 * keeps `selectedYear` visible (and centered when possible) in the top switcher.
 */
export function getVisibleWrappedYears(
	yearsAsc: number[],
	selectedYear: number | "all",
	maxVisible = 6
): number[] {
	if (yearsAsc.length <= maxVisible) return yearsAsc;
	if (typeof selectedYear !== "number") {
		return yearsAsc.slice(-maxVisible);
	}
	const idx = yearsAsc.indexOf(selectedYear);
	if (idx === -1) {
		return yearsAsc.slice(-maxVisible);
	}
	const half = Math.floor(maxVisible / 2);
	let start = idx - half;
	if (start < 0) start = 0;
	if (start + maxVisible > yearsAsc.length) {
		start = Math.max(0, yearsAsc.length - maxVisible);
	}
	return yearsAsc.slice(start, start + maxVisible);
}

function computeLongestStreakDays(datesIso: string[]): number {
	if (datesIso.length === 0) return 0;
	const uniqueDays = Array.from(new Set(datesIso)).sort();
	let best = 1;
	let current = 1;

	const toDayNumber = (iso: string): number => {
		const parts = iso.split("-").map(Number);
		return Math.floor(Date.UTC(parts[0], (parts[1] ?? 1) - 1, parts[2] ?? 1) / 86_400_000);
	};

	for (let i = 1; i < uniqueDays.length; i += 1) {
		const diff = toDayNumber(uniqueDays[i]) - toDayNumber(uniqueDays[i - 1]);
		if (diff === 1) {
			current += 1;
			if (current > best) best = current;
		} else if (diff > 1) {
			current = 1;
		}
	}
	return best;
}

function pickTopPosters(items: MediaItem[], limit = 3): MediaItem[] {
	const seen = new Set<string>();
	const unique: MediaItem[] = [];
	for (const item of items) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		unique.push(item);
	}
	return unique
		.sort((a, b) => {
			const pa = a.posterUrl ? 1 : 0;
			const pb = b.posterUrl ? 1 : 0;
			if (pa !== pb) return pb - pa;
			return (b.rating ?? -1) - (a.rating ?? -1);
		})
		.slice(0, limit);
}

function computePersona(
	data: {
		cinemaTripsCount: number;
		totalSessions: number;
		rewatchesCount: number;
		fiveStarCount: number;
		avgRating: number | null;
		topGenre?: string;
		oldestYear?: number;
		topDecade?: string;
		animeCount: number;
		seriesCount: number;
	},
	locale: ResolvedLocale
): WrappedPersona {
	const pt = locale === "pt-BR";
	if (
		data.cinemaTripsCount >= 6 ||
		(data.totalSessions >= 4 && data.cinemaTripsCount / data.totalSessions >= 0.3)
	) {
		return {
			id: "cinema-regular",
			title: pt ? "Frequentador de Sala Escura" : "Silver Screen Regular",
			subtitle: pt
				? "Nada substitui a magia da telona, do som alto e da pipoca."
				: "Nothing beats the magic of the big screen and theater lights.",
		};
	}
	if (data.totalSessions > 0 && data.rewatchesCount / data.totalSessions >= 0.22) {
		return {
			id: "comfort-rewatcher",
			title: pt ? "Guardião dos Clássicos" : "Comfort Rewatcher",
			subtitle: pt
				? "Você sabe voltar às grandes obras que sempre entregam emoção."
				: "You love returning to timeless favorites that never miss.",
		};
	}
	if (data.topDecade && parseInt(data.topDecade, 10) <= 1990) {
		return {
			id: "time-traveler",
			title: pt ? "Cinéfilo Viajante do Tempo" : "Classic Era Time Traveler",
			subtitle: pt
				? `Sua década mais explorada foi ${data.topDecade} — curadoria de respeito.`
				: `Your most explored decade was the ${data.topDecade} — impeccable taste.`,
		};
	}
	if (data.animeCount >= Math.max(5, data.totalSessions * 0.35)) {
		return {
			id: "anime-voyager",
			title: pt ? "Explorador de Animes" : "Anime Voyager",
			subtitle: pt
				? "Animação japonesa dominou sua programação neste período."
				: "Japanese animation led your watch queue this period.",
		};
	}
	if (data.seriesCount >= Math.max(5, data.totalSessions * 0.4)) {
		return {
			id: "binge-architect",
			title: pt ? "Maratonista de Temporadas" : "Season Binge Architect",
			subtitle: pt
				? "Narrativas longas e cliffhangers ditaram seu ritmo."
				: "Long-form storytelling and cliffhangers set your pace.",
		};
	}
	if (data.fiveStarCount >= 5 && (data.avgRating ?? 0) >= 8.2) {
		return {
			id: "five-star-hunter",
			title: pt ? "Caçador de Obras-Primas" : "Masterpiece Hunter",
			subtitle: pt
				? "Curadoria afiada: uma coleção recheada de 5 estrelas."
				: "Sharp curation: your watch history is packed with 5-star hits.",
		};
	}
	if (data.topGenre) {
		return {
			id: "genre-specialist",
			title: pt ? `Devoto de ${data.topGenre}` : `${data.topGenre} Devotee`,
			subtitle: pt
				? `${data.topGenre} foi a força gravitacional da sua tela.`
				: `${data.topGenre} was the gravitational pull of your screen.`,
		};
	}
	return {
		id: "eclectic-cinephile",
		title: pt ? "Cinéfilo Eclético" : "Eclectic Cinephile",
		subtitle: pt
			? "Aberto a todos os gêneros, épocas e formatos de narrativa."
			: "Open to every genre, era, and format of visual storytelling.",
	};
}

export function computeWrappedReport(
	items: MediaItem[],
	year: number | "all",
	locale: ResolvedLocale
): WrappedReport {
	const allTimeline = buildDiaryTimeline(items);
	const entries =
		year === "all" ? allTimeline : allTimeline.filter((entry) => entry.year === year);

	// All-time vault average rating for Year-vs-Vault context
	let vaultRatingSum = 0;
	let vaultRatingCount = 0;
	for (const item of items) {
		if (item.rating !== undefined && item.status === "Assistido") {
			vaultRatingSum += item.rating;
			vaultRatingCount += 1;
		}
	}
	const vaultAvgRating =
		vaultRatingCount > 0 ? round2(vaultRatingSum / vaultRatingCount) : null;
	const vaultAvgStars = vaultAvgRating !== null ? round2(vaultAvgRating / 2) : null;

	const shortMonths = getShortMonthLabels(locale);
	const periodLabel =
		year === "all"
			? locale === "pt-BR"
				? "Todos os Tempos"
				: "All Time"
			: String(year);

	const uniqueItemsMap = new Map<string, MediaItem>();
	const itemSessionCounts = new Map<string, number>();
	const cinemaTrips: WrappedCinemaTrip[] = [];
	const cinemaItemIds = new Set<string>();

	const monthBuckets = Array.from({ length: 12 }, (_, idx) => ({
		month: idx + 1,
		label: shortMonths[idx] ?? String(idx + 1),
		sessions: 0,
		cinemaSessions: 0,
		runtimeMin: 0,
		bestItem: null as MediaItem | null,
		bestScore: -1,
	}));

	const dayBuckets = new Map<string, string[]>();
	const genreCounts = new Map<string, { label: string; count: number }>();
	const directorAcc = new Map<string, { count: number; items: MediaItem[] }>();
	const castAcc = new Map<string, { count: number; items: MediaItem[] }>();
	const decadeCounts = new Map<string, number>();
	const franchiseCounts = new Map<string, number>();
	const typeCounts = new Map<ConcreteMediaType, number>();

	const halfStarBuckets = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
	const halfStarMap = new Map<number, number>();
	for (const s of halfStarBuckets) halfStarMap.set(s, 0);

	const starHistogramMap = new Map<number, number>([
		[1, 0],
		[2, 0],
		[3, 0],
		[4, 0],
		[5, 0],
	]);

	let totalRuntimeMin = 0;
	let rewatchesCount = 0;
	let ratingSum = 0;
	let ratedCount = 0;
	let fiveStarCount = 0;

	for (const entry of entries) {
		const item = entry.item;
		uniqueItemsMap.set(item.id, item);
		itemSessionCounts.set(item.id, (itemSessionCounts.get(item.id) ?? 0) + 1);

		if (entry.rewatch) rewatchesCount += 1;
		if (item.runtimeMin && item.runtimeMin > 0) {
			totalRuntimeMin += item.runtimeMin;
		}

		if (entry.inCinema) {
			cinemaItemIds.add(item.id);
			cinemaTrips.push({
				item,
				date: entry.date,
				format: entry.cinemaFormat,
				venue: entry.cinemaVenue,
				rating: entry.rating,
				note: entry.note,
			});
		}

		if (entry.rating !== undefined) {
			ratingSum += entry.rating;
			ratedCount += 1;
			if (entry.rating >= 9.5) fiveStarCount += 1;
			const stars = toStars(entry.rating);
			if (stars !== undefined) {
				const clampedHalf = Math.max(0.5, Math.min(5, Math.round(stars * 2) / 2));
				halfStarMap.set(clampedHalf, (halfStarMap.get(clampedHalf) ?? 0) + 1);

				const bucket = Math.max(1, Math.min(5, Math.ceil(stars)));
				starHistogramMap.set(bucket, (starHistogramMap.get(bucket) ?? 0) + 1);
			}
		}

		const mb = monthBuckets[entry.month - 1];
		if (mb) {
			mb.sessions += 1;
			if (entry.inCinema) mb.cinemaSessions += 1;
			if (item.runtimeMin && item.runtimeMin > 0) mb.runtimeMin += item.runtimeMin;
			const score =
				(entry.rating ?? item.rating ?? 5) +
				(item.favorite ? 2 : 0) +
				(item.posterUrl ? 0.5 : 0);
			if (score > mb.bestScore) {
				mb.bestScore = score;
				mb.bestItem = item;
			}
		}

		const dayList = dayBuckets.get(entry.date);
		if (dayList) dayList.push(item.title);
		else dayBuckets.set(entry.date, [item.title]);

		typeCounts.set(item.type, (typeCounts.get(item.type) ?? 0) + 1);
		for (const g of item.genres) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			const existing = genreCounts.get(key);
			if (existing) existing.count += 1;
			else genreCounts.set(key, { label: clean, count: 1 });
		}
		for (const d of item.directors) {
			const clean = d.trim();
			if (!clean) continue;
			const rec = directorAcc.get(clean) ?? { count: 0, items: [] };
			rec.count += 1;
			rec.items.push(item);
			directorAcc.set(clean, rec);
		}
		for (const c of item.cast.slice(0, 6)) {
			const clean = c.trim();
			if (!clean) continue;
			const rec = castAcc.get(clean) ?? { count: 0, items: [] };
			rec.count += 1;
			rec.items.push(item);
			castAcc.set(clean, rec);
		}
		if (item.year && item.year >= 1880 && item.year <= 2200) {
			const dec = `${Math.floor(item.year / 10) * 10}s`;
			decadeCounts.set(dec, (decadeCounts.get(dec) ?? 0) + 1);
		}
		if (item.franchise) {
			franchiseCounts.set(item.franchise, (franchiseCounts.get(item.franchise) ?? 0) + 1);
		}
	}

	// Include cinema items without dated watch logs when viewing "all"
	if (year === "all") {
		for (const item of items) {
			if (item.seenInCinema && !cinemaItemIds.has(item.id)) {
				cinemaItemIds.add(item.id);
				cinemaTrips.push({
					item,
					date: item.lastWatched ?? "",
					format: item.cinemaFormat,
					venue: item.cinemaVenue,
					rating: item.rating,
				});
			}
		}
	}

	const uniqueItems = Array.from(uniqueItemsMap.values());

	let moviesCount = 0;
	let seriesCount = 0;
	let animeCount = 0;
	let otherCount = 0;
	let favoritesCount = 0;
	for (const item of uniqueItems) {
		if (item.favorite) favoritesCount += 1;
		if (item.type === "filme") moviesCount += 1;
		else if (item.type === "serie" || item.type === "minisserie") seriesCount += 1;
		else if (item.type === "anime") animeCount += 1;
		else otherCount += 1;
	}

	let totalSpent = 0;
	let purchasesCount = 0;
	for (const item of items) {
		if (item.pricePaid === undefined || item.pricePaid <= 0) continue;
		if (year !== "all") {
			const pYear = item.purchaseDate ? Number(item.purchaseDate.slice(0, 4)) : NaN;
			if (pYear !== year) continue;
		}
		totalSpent += item.pricePaid;
		purchasesCount += 1;
	}

	const topRated = [...uniqueItems]
		.filter((i) => i.rating !== undefined)
		.sort((a, b) => {
			const rDiff = (b.rating ?? 0) - (a.rating ?? 0);
			if (rDiff !== 0) return rDiff;
			if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
			const cDiff = (itemSessionCounts.get(b.id) ?? 0) - (itemSessionCounts.get(a.id) ?? 0);
			if (cDiff !== 0) return cDiff;
			return a.title.localeCompare(b.title);
		})
		.slice(0, 5);

	const totalDenom = Math.max(1, entries.length);

	const topGenres: WrappedRankedEntry[] = Array.from(genreCounts.values())
		.map((rec) => ({
			name: rec.label,
			count: rec.count,
			pct: Math.round((rec.count / totalDenom) * 100),
		}))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.slice(0, 6);

	const toPeopleRanked = (
		map: Map<string, { count: number; items: MediaItem[] }>,
		limit: number
	): WrappedRankedEntry[] =>
		Array.from(map.entries())
			.map(([name, rec]) => ({
				name,
				count: rec.count,
				pct: Math.round((rec.count / totalDenom) * 100),
				sampleItems: pickTopPosters(rec.items, 3),
			}))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
			.slice(0, limit);

	const topDirectors = toPeopleRanked(directorAcc, 5);
	const topCast = toPeopleRanked(castAcc, 5);

	const toSimpleRanked = (map: Map<string, number>, limit: number): WrappedRankedEntry[] =>
		Array.from(map.entries())
			.map(([name, count]) => ({
				name,
				count,
				pct: Math.round((count / totalDenom) * 100),
			}))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
			.slice(0, limit);

	const topDecades = toSimpleRanked(decadeCounts, 6);
	const topFranchises = toSimpleRanked(franchiseCounts, 5);

	const mediaTypeMix = Array.from(typeCounts.entries())
		.map(([type, count]) => ({
			type,
			count,
			pct: Math.round((count / totalDenom) * 100),
		}))
		.sort((a, b) => b.count - a.count);

	const monthlyBreakdown: WrappedMonthSlice[] = monthBuckets.map((m) => ({
		month: m.month,
		label: m.label,
		sessions: m.sessions,
		cinemaSessions: m.cinemaSessions,
		runtimeMin: m.runtimeMin,
		highlightItem: m.bestItem,
	}));

	const busiestMonthRaw = [...monthlyBreakdown]
		.filter((m) => m.sessions > 0)
		.sort((a, b) => b.sessions - a.sessions)[0];

	let busiestDay: WrappedRecords["busiestDay"] = null;
	for (const [date, titles] of dayBuckets.entries()) {
		if (!busiestDay || titles.length > busiestDay.count) {
			busiestDay = { date, count: titles.length, titles };
		}
	}

	const withRuntime = uniqueItems.filter((i) => i.runtimeMin && i.runtimeMin > 0);
	const longest =
		withRuntime.length > 0
			? [...withRuntime].sort((a, b) => (b.runtimeMin ?? 0) - (a.runtimeMin ?? 0))[0]
			: null;
	const shortest =
		withRuntime.length > 0
			? [...withRuntime].sort((a, b) => (a.runtimeMin ?? 0) - (b.runtimeMin ?? 0))[0]
			: null;

	const withYear = uniqueItems.filter((i) => i.year && i.year >= 1880);
	const oldest =
		withYear.length > 0
			? [...withYear].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))[0]
			: null;
	const newest =
		withYear.length > 0
			? [...withYear].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))[0]
			: null;

	let mostRewatched: WrappedRecords["mostRewatched"] = null;
	for (const [id, count] of itemSessionCounts.entries()) {
		const item = uniqueItemsMap.get(id);
		if (!item) continue;
		const effectiveCount = year === "all" ? Math.max(count, item.watchCount) : count;
		if (effectiveCount > 1 && (!mostRewatched || effectiveCount > mostRewatched.count)) {
			mostRewatched = { item, count: effectiveCount };
		}
	}

	const chronological = [...entries].sort((a, b) => a.date.localeCompare(b.date));
	const firstWatch = chronological[0] ?? null;
	const lastWatch = chronological[chronological.length - 1] ?? null;
	const longestStreakDays = computeLongestStreakDays(entries.map((e) => e.date));

	const avgRating = ratedCount > 0 ? round2(ratingSum / ratedCount) : null;
	const avgStars = avgRating !== null ? round2(avgRating / 2) : null;
	const ratingDeltaStars =
		year !== "all" && avgStars !== null && vaultAvgStars !== null
			? round2(avgStars - vaultAvgStars)
			: null;
	const ratingDeltaTen =
		year !== "all" && avgRating !== null && vaultAvgRating !== null
			? round2(avgRating - vaultAvgRating)
			: null;

	const totalHours = Math.round((totalRuntimeMin / 60) * 10) / 10;
	const totalDays = Math.round((totalHours / 24) * 10) / 10;

	const persona = computePersona(
		{
			cinemaTripsCount: cinemaTrips.length,
			totalSessions: entries.length,
			rewatchesCount,
			fiveStarCount,
			avgRating,
			topGenre: topGenres[0]?.name,
			oldestYear: oldest?.year,
			topDecade: topDecades[0]?.name,
			animeCount,
			seriesCount,
		},
		locale
	);

	return {
		year,
		periodLabel,
		totalSessions: entries.length,
		uniqueTitles: uniqueItems.length,
		moviesCount,
		seriesCount,
		animeCount,
		otherCount,
		totalRuntimeMin,
		totalHours,
		totalDays,
		rewatchesCount,
		newDiscoveriesCount: Math.max(0, entries.length - rewatchesCount),
		cinemaTripsCount: cinemaTrips.length,
		cinemaUniqueCount: cinemaItemIds.size,
		cinemaTrips: cinemaTrips.sort((a, b) => b.date.localeCompare(a.date)),
		avgRating,
		avgStars,
		vaultAvgRating,
		vaultAvgStars,
		ratingDeltaStars,
		ratingDeltaTen,
		ratedCount,
		fiveStarCount,
		favoritesCount,
		totalSpent: round2(totalSpent),
		purchasesCount,
		topRated,
		monthlyBreakdown,
		topGenres,
		topDirectors,
		topCast,
		topDecades,
		topFranchises,
		mediaTypeMix,
		halfStarHistogram: halfStarBuckets.map((stars) => ({
			stars,
			ratingValue: stars * 2,
			count: halfStarMap.get(stars) ?? 0,
		})),
		ratingHistogram: [1, 2, 3, 4, 5].map((bucket) => ({
			bucket,
			count: starHistogramMap.get(bucket) ?? 0,
		})),
		records: {
			longest,
			shortest,
			oldest,
			newest,
			mostRewatched,
			firstWatch,
			lastWatch,
			busiestMonth: busiestMonthRaw
				? {
						month: busiestMonthRaw.month,
						label: busiestMonthRaw.label,
						count: busiestMonthRaw.sessions,
					}
				: null,
			busiestDay,
			longestStreakDays,
		},
		persona,
	};
}

function wikilink(item: MediaItem): string {
	return item.fileName === item.title
		? `[[${item.fileName}]]`
		: `[[${item.fileName}|${item.title}]]`;
}

export function renderWrappedMarkdown(
	report: WrappedReport,
	options: {
		locale: ResolvedLocale;
		ratingDisplayMode: RatingDisplayMode;
		formatMoney: (amount: number) => string;
		generatedAtIso: string;
	}
): string {
	const pt = options.locale === "pt-BR";
	const lines: string[] = [];

	lines.push("---");
	lines.push("type: wrapped");
	lines.push(`period: "${report.periodLabel}"`);
	if (typeof report.year === "number") {
		lines.push(`year: ${report.year}`);
	}
	lines.push(`sessions: ${report.totalSessions}`);
	lines.push(`unique_titles: ${report.uniqueTitles}`);
	lines.push(`hours_watched: ${report.totalHours}`);
	lines.push(`cinema_trips: ${report.cinemaTripsCount}`);
	lines.push(`rewatches: ${report.rewatchesCount}`);
	if (report.avgRating !== null) {
		lines.push(`avg_rating: ${report.avgRating}`);
	}
	lines.push(`generated_at: ${options.generatedAtIso}`);
	lines.push("---");
	lines.push("");
	lines.push(
		pt
			? `# Retrospectiva Cine Vault — ${report.periodLabel}`
			: `# Cine Vault Wrapped — ${report.periodLabel}`
	);
	lines.push("");
	lines.push(`> [!quote] ${report.persona.title}`);
	lines.push(`> ${report.persona.subtitle}`);
	lines.push("");

	lines.push(pt ? "## Resumo do Período" : "## Period Summary");
	lines.push("");
	lines.push(pt ? "| Métrica | Valor |" : "| Metric | Value |");
	lines.push("| --- | ---: |");
	lines.push(`| ${pt ? "Sessões registradas" : "Watch sessions"} | **${report.totalSessions}** |`);
	lines.push(`| ${pt ? "Obras únicas" : "Unique titles"} | **${report.uniqueTitles}** |`);
	lines.push(
		`| ${pt ? "Tempo total" : "Total watch time"} | **${report.totalHours}h** (${report.totalDays} ${pt ? "dias" : "days"}) |`
	);
	lines.push(`| ${pt ? "Idas ao cinema" : "Theater trips"} | **${report.cinemaTripsCount}** |`);
	lines.push(`| ${pt ? "Rewatches" : "Rewatches"} | **${report.rewatchesCount}** |`);
	if (report.avgRating !== null) {
		lines.push(
			`| ${pt ? "Nota média" : "Average rating"} | **${formatRating(report.avgRating, options.ratingDisplayMode)}** |`
		);
	}
	lines.push(`| ${pt ? "Notas máximas (5★)" : "5-star hits"} | **${report.fiveStarCount}** |`);
	if (report.totalSpent > 0) {
		lines.push(
			`| ${pt ? "Investido em mídia física" : "Physical media spent"} | **${options.formatMoney(report.totalSpent)}** |`
		);
	}
	lines.push("");

	if (report.topRated.length > 0) {
		lines.push(pt ? "## Pódio Top 5" : "## Top 5 Podium");
		lines.push("");
		report.topRated.forEach((item, idx) => {
			const ratingStr =
				item.rating !== undefined
					? ` — ${formatRating(item.rating, options.ratingDisplayMode)}`
					: "";
			const yearStr = item.year ? ` (${item.year})` : "";
			lines.push(`${idx + 1}. ${wikilink(item)}${yearStr}${ratingStr}`);
		});
		lines.push("");
	}

	if (report.cinemaTrips.length > 0) {
		lines.push(pt ? "## Sessões no Cinema" : "## Theater Trips");
		lines.push("");
		for (const trip of report.cinemaTrips) {
			const details = [trip.date, trip.format, trip.venue].filter(Boolean).join(" · ");
			const ratingStr =
				trip.rating !== undefined
					? ` — ${formatRating(trip.rating, options.ratingDisplayMode)}`
					: "";
			lines.push(`- ${wikilink(trip.item)}${details ? ` (${details})` : ""}${ratingStr}`);
		}
		lines.push("");
	}

	if (report.monthlyBreakdown.some((m) => m.sessions > 0)) {
		lines.push(pt ? "## Linha do Tempo Mensal" : "## Monthly Timeline");
		lines.push("");
		lines.push(
			pt
				? "| Mês | Sessões | Cinema | Destaque |"
				: "| Month | Sessions | Theater | Highlight |"
		);
		lines.push("| --- | ---: | ---: | --- |");
		for (const m of report.monthlyBreakdown) {
			if (m.sessions === 0) continue;
			const hl = m.highlightItem ? wikilink(m.highlightItem) : "—";
			lines.push(`| ${m.label} | ${m.sessions} | ${m.cinemaSessions} | ${hl} |`);
		}
		lines.push("");
	}

	if (report.topGenres.length > 0) {
		lines.push(pt ? "## Principais Gêneros" : "## Top Genres");
		lines.push("");
		for (const g of report.topGenres) {
			lines.push(`- **${g.name}**: ${g.count} (${g.pct}%)`);
		}
		lines.push("");
	}

	if (report.topDirectors.length > 0) {
		lines.push(pt ? "## Diretores Mais Assistidos" : "## Most Watched Directors");
		lines.push("");
		for (const d of report.topDirectors) {
			lines.push(`- **${d.name}**: ${d.count}`);
		}
		lines.push("");
	}

	lines.push(pt ? "## Recordes" : "## Records");
	lines.push("");
	if (report.records.busiestMonth) {
		lines.push(
			`- **${pt ? "Mês mais intenso" : "Busiest month"}**: ${report.records.busiestMonth.label} (${report.records.busiestMonth.count})`
		);
	}
	if (report.records.longestStreakDays > 1) {
		lines.push(
			`- **${pt ? "Maior sequência diária" : "Longest daily streak"}**: ${report.records.longestStreakDays} ${pt ? "dias" : "days"}`
		);
	}
	if (report.records.oldest) {
		lines.push(
			`- **${pt ? "Obra mais antiga" : "Oldest release"}**: ${wikilink(report.records.oldest)} (${report.records.oldest.year})`
		);
	}
	if (report.records.longest) {
		lines.push(
			`- **${pt ? "Mais longa" : "Longest runtime"}**: ${wikilink(report.records.longest)} (${report.records.longest.runtimeMin} min)`
		);
	}
	if (report.records.mostRewatched) {
		lines.push(
			`- **${pt ? "Mais reassistida" : "Most rewatched"}**: ${wikilink(report.records.mostRewatched.item)} (${report.records.mostRewatched.count}×)`
		);
	}
	lines.push("");

	return lines.join("\n");
}
