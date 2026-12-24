import type { ConcreteMediaType, MediaEditableFields } from "../types/media";
import { normalizeTitleYearKey } from "./letterboxdParser";

export type TmdbAuthMode = "v3" | "v4";
export type TmdbMediaKind = "movie" | "tv";

export interface TmdbSearchResult {
	tmdbId: number;
	mediaKind: TmdbMediaKind;
	inferredType: ConcreteMediaType;
	title: string;
	originalTitle?: string;
	year?: number;
	overview?: string;
	posterPath?: string;
	backdropPath?: string;
	voteAverage?: number;
	voteCount?: number;
	popularity?: number;
}

export interface TmdbNormalizedDetails {
	tmdbId: number;
	mediaKind: TmdbMediaKind;
	inferredType: ConcreteMediaType;
	imdbId?: string;
	title: string;
	originalTitle?: string;
	tagline?: string;
	overview?: string;
	year?: number;
	runtimeMin?: number;
	genres: string[];
	directors: string[];
	cast: string[];
	franchise?: string;
	seasonsTotal?: number;
	episodesTotal?: number;
	streamingServices: string[];
	posterPath?: string;
	backdropPath?: string;
}

export interface MergeTmdbOptions {
	localPosterPath?: string;
	localBackdropPath?: string;
	overwriteExisting?: boolean;
	keepExistingType?: boolean;
}

export type TmdbImageKind = "poster" | "backdrop";
export type TmdbImageLangFilter = "all" | "textless" | "pt" | "en" | "other";
export type TmdbImageSort = "recommended" | "resolution";

export interface TmdbImageAsset {
	filePath: string;
	iso6391: string | null;
	width: number;
	height: number;
	aspectRatio: number;
	voteAverage: number;
	voteCount: number;
}

export interface TmdbImagesResponse {
	tmdbId: number;
	mediaKind: TmdbMediaKind;
	posters: TmdbImageAsset[];
	backdrops: TmdbImageAsset[];
}

export interface TmdbImageLangCounts {
	all: number;
	textless: number;
	pt: number;
	en: number;
	other: number;
}

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export function detectTmdbAuthMode(rawKey: string): TmdbAuthMode {
	const trimmed = rawKey.trim();
	if (trimmed.startsWith("eyJ") || trimmed.length > 50 || trimmed.includes(".")) {
		return "v4";
	}
	return "v3";
}

export function buildTmdbImageUrl(
	imagePath: string | null | undefined,
	size: "w185" | "w342" | "w500" | "w780" | "w1280" | "original" = "w500"
): string | undefined {
	if (!imagePath) return undefined;
	const trimmed = imagePath.trim();
	if (!trimmed) return undefined;
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
	return `${TMDB_IMAGE_BASE}/${size}${cleanPath}`;
}

function extractYear(dateStr: unknown): number | undefined {
	if (typeof dateStr !== "string") return undefined;
	const match = /^(\d{4})/.exec(dateStr.trim());
	if (!match) return undefined;
	const year = Number(match[1]);
	return Number.isFinite(year) && year >= 1880 && year <= 2200 ? year : undefined;
}

function asString(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function asNumber(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	return undefined;
}

const STREAMING_NAME_NORMALIZATION: Record<string, string> = {
	"amazon prime video": "Prime Video",
	"amazon video": "Prime Video",
	"prime video": "Prime Video",
	"apple tv plus": "Apple TV+",
	"apple tv+": "Apple TV+",
	"disney plus": "Disney+",
	"disney+": "Disney+",
	"hbo max": "Max",
	max: "Max",
	netflix: "Netflix",
	"netflix basic with ads": "Netflix",
	"paramount plus": "Paramount+",
	"paramount+": "Paramount+",
	"paramount+ amazon channel": "Paramount+",
	"paramount+ apple tv channel": "Paramount+",
	crunchyroll: "Crunchyroll",
	mubi: "MUBI",
	globoplay: "Globoplay",
	"star plus": "Disney+",
	"star+": "Disney+",
	"telecine amazon channel": "Telecine",
	telecine: "Telecine",
	"claro video": "Claro video",
	"claro tv+": "Claro tv+",
	"oldflix": "Oldflix",
	"looke": "Looke",
};

export function normalizeStreamingProviderName(rawName: string): string {
	const trimmed = rawName.trim();
	const lower = trimmed.toLowerCase();
	if (lower in STREAMING_NAME_NORMALIZATION) {
		return STREAMING_NAME_NORMALIZATION[lower];
	}
	// Strip noisy channel suffixes like "Amazon Channel" or "Apple TV Channel"
	const stripped = trimmed
		.replace(/\s+(Amazon|Apple TV|Roku Premium)\s+Channel$/i, "")
		.replace(/\s+Standard with Ads$/i, "")
		.trim();
	const strippedLower = stripped.toLowerCase();
	if (strippedLower in STREAMING_NAME_NORMALIZATION) {
		return STREAMING_NAME_NORMALIZATION[strippedLower];
	}
	return stripped || trimmed;
}

export function inferMediaTypeFromTmdb(
	mediaKind: TmdbMediaKind,
	raw: Record<string, unknown>
): ConcreteMediaType {
	const genreIds: number[] = [];
	if (Array.isArray(raw.genre_ids)) {
		for (const id of raw.genre_ids) {
			if (typeof id === "number") genreIds.push(id);
		}
	}
	if (Array.isArray(raw.genres)) {
		for (const g of raw.genres) {
			if (g && typeof g === "object" && typeof (g as Record<string, unknown>).id === "number") {
				genreIds.push((g as Record<string, unknown>).id as number);
			}
		}
	}

	const origLang = (asString(raw.original_language) ?? "").toLowerCase();
	const originCountries = Array.isArray(raw.origin_country)
		? raw.origin_country.filter((c): c is string => typeof c === "string").map((c) => c.toUpperCase())
		: [];
	const isJapaneseAnimation =
		genreIds.includes(16) && (origLang === "ja" || originCountries.includes("JP"));

	if (isJapaneseAnimation) return "anime";
	if (genreIds.includes(99)) return "documentario";

	if (mediaKind === "tv") {
		const tvType = (asString(raw.type) ?? "").toLowerCase();
		if (tvType === "miniseries") return "minisserie";
		return "serie";
	}

	const runtime = asNumber(raw.runtime);
	if (runtime !== undefined && runtime > 0 && runtime <= 40) {
		return "curta";
	}
	return "filme";
}

export function normalizeTmdbSearchResults(
	rawResults: unknown,
	forcedKind?: TmdbMediaKind
): TmdbSearchResult[] {
	if (!Array.isArray(rawResults)) return [];
	const items: TmdbSearchResult[] = [];

	for (const entry of rawResults) {
		if (!entry || typeof entry !== "object") continue;
		const rec = entry as Record<string, unknown>;
		const rawKind = forcedKind ?? asString(rec.media_type);
		if (rawKind !== "movie" && rawKind !== "tv") continue;

		const tmdbId = asNumber(rec.id);
		if (tmdbId === undefined) continue;

		const title =
			rawKind === "movie"
				? asString(rec.title) ?? asString(rec.original_title)
				: asString(rec.name) ?? asString(rec.original_name);
		if (!title) continue;

		const originalTitle =
			rawKind === "movie" ? asString(rec.original_title) : asString(rec.original_name);
		const year =
			rawKind === "movie"
				? extractYear(rec.release_date)
				: extractYear(rec.first_air_date);

		items.push({
			tmdbId,
			mediaKind: rawKind,
			inferredType: inferMediaTypeFromTmdb(rawKind, rec),
			title,
			originalTitle,
			year,
			overview: asString(rec.overview),
			posterPath: asString(rec.poster_path),
			backdropPath: asString(rec.backdrop_path),
			voteAverage: asNumber(rec.vote_average),
			voteCount: asNumber(rec.vote_count),
			popularity: asNumber(rec.popularity),
		});
	}

	return items;
}

export function normalizeTmdbDetails(
	mediaKind: TmdbMediaKind,
	raw: Record<string, unknown>,
	region = "BR"
): TmdbNormalizedDetails {
	const tmdbId = asNumber(raw.id) ?? 0;
	const title =
		mediaKind === "movie"
			? asString(raw.title) ?? asString(raw.original_title) ?? "Untitled"
			: asString(raw.name) ?? asString(raw.original_name) ?? "Untitled";
	const originalTitle =
		mediaKind === "movie" ? asString(raw.original_title) : asString(raw.original_name);
	const year =
		mediaKind === "movie"
			? extractYear(raw.release_date)
			: extractYear(raw.first_air_date);

	const genres: string[] = [];
	if (Array.isArray(raw.genres)) {
		for (const g of raw.genres) {
			if (g && typeof g === "object") {
				const name = asString((g as Record<string, unknown>).name);
				if (name) genres.push(name);
			}
		}
	}

	const credits =
		raw.credits && typeof raw.credits === "object"
			? (raw.credits as Record<string, unknown>)
			: undefined;

	const directors: string[] = [];
	if (mediaKind === "movie" && credits && Array.isArray(credits.crew)) {
		for (const member of credits.crew) {
			if (!member || typeof member !== "object") continue;
			const m = member as Record<string, unknown>;
			if (m.job === "Director") {
				const name = asString(m.name);
				if (name && !directors.includes(name)) directors.push(name);
			}
		}
	} else if (mediaKind === "tv") {
		if (Array.isArray(raw.created_by)) {
			for (const creator of raw.created_by) {
				if (!creator || typeof creator !== "object") continue;
				const name = asString((creator as Record<string, unknown>).name);
				if (name && !directors.includes(name)) directors.push(name);
			}
		}
		if (directors.length === 0 && credits && Array.isArray(credits.crew)) {
			for (const member of credits.crew) {
				if (!member || typeof member !== "object") continue;
				const m = member as Record<string, unknown>;
				if (m.job === "Director" || m.job === "Series Director") {
					const name = asString(m.name);
					if (name && !directors.includes(name)) directors.push(name);
				}
			}
		}
	}

	const cast: string[] = [];
	if (credits && Array.isArray(credits.cast)) {
		for (const person of credits.cast.slice(0, 6)) {
			if (!person || typeof person !== "object") continue;
			const name = asString((person as Record<string, unknown>).name);
			if (name && !cast.includes(name)) cast.push(name);
		}
	}

	const externalIds =
		raw.external_ids && typeof raw.external_ids === "object"
			? (raw.external_ids as Record<string, unknown>)
			: undefined;
	const imdbId = asString(raw.imdb_id) ?? asString(externalIds?.imdb_id);

	let runtimeMin: number | undefined;
	if (mediaKind === "movie") {
		const rt = asNumber(raw.runtime);
		if (rt !== undefined && rt > 0) runtimeMin = Math.round(rt);
	} else if (Array.isArray(raw.episode_run_time) && raw.episode_run_time.length > 0) {
		const rt = asNumber(raw.episode_run_time[0]);
		if (rt !== undefined && rt > 0) runtimeMin = Math.round(rt);
	} else if (
		raw.last_episode_to_air &&
		typeof raw.last_episode_to_air === "object"
	) {
		const rt = asNumber((raw.last_episode_to_air as Record<string, unknown>).runtime);
		if (rt !== undefined && rt > 0) runtimeMin = Math.round(rt);
	}

	let franchise: string | undefined;
	if (raw.belongs_to_collection && typeof raw.belongs_to_collection === "object") {
		const rawCollection = asString(
			(raw.belongs_to_collection as Record<string, unknown>).name
		);
		if (rawCollection) {
			franchise = rawCollection
				.replace(/[:\-–—\s]*(Collection|Coleção)\s*$/i, "")
				.replace(/[:\-–—\s]+$/, "")
				.trim();
		}
	}

	const seasonsTotal =
		mediaKind === "tv" ? asNumber(raw.number_of_seasons) : undefined;
	const episodesTotal =
		mediaKind === "tv" ? asNumber(raw.number_of_episodes) : undefined;

	// Extract streaming services from watch/providers for configured region (e.g. BR)
	const streamingServices: string[] = [];
	const watchProviders = raw["watch/providers"];
	if (watchProviders && typeof watchProviders === "object") {
		const resultsMap = (watchProviders as Record<string, unknown>).results;
		if (resultsMap && typeof resultsMap === "object") {
			const regionKey = region.trim().toUpperCase() || "BR";
			const regionData = (resultsMap as Record<string, unknown>)[regionKey];
			if (regionData && typeof regionData === "object") {
				const regObj = regionData as Record<string, unknown>;
				const buckets = [regObj.flatrate, regObj.free, regObj.ads];
				const seen = new Set<string>();
				for (const bucket of buckets) {
					if (!Array.isArray(bucket)) continue;
					for (const prov of bucket) {
						if (!prov || typeof prov !== "object") continue;
						const rawProvName = asString(
							(prov as Record<string, unknown>).provider_name
						);
						if (!rawProvName) continue;
						const clean = normalizeStreamingProviderName(rawProvName);
						const key = clean.toLowerCase();
						if (seen.has(key)) continue;
						seen.add(key);
						streamingServices.push(clean);
					}
				}
			}
		}
	}

	return {
		tmdbId,
		mediaKind,
		inferredType: inferMediaTypeFromTmdb(mediaKind, raw),
		imdbId,
		title,
		originalTitle,
		tagline: asString(raw.tagline),
		overview: asString(raw.overview),
		year,
		runtimeMin,
		genres,
		directors,
		cast,
		franchise,
		seasonsTotal: seasonsTotal && seasonsTotal > 0 ? Math.round(seasonsTotal) : undefined,
		episodesTotal: episodesTotal && episodesTotal > 0 ? Math.round(episodesTotal) : undefined,
		streamingServices,
		posterPath: asString(raw.poster_path),
		backdropPath: asString(raw.backdrop_path),
	};
}

export function pickBestTmdbMatch(
	results: TmdbSearchResult[],
	title: string,
	year?: number,
	preferredType?: ConcreteMediaType
): TmdbSearchResult | null {
	if (results.length === 0) return null;

	const targetTitleOnly = normalizeTitleYearKey(title, undefined).replace(/::$/, "");
	const preferTv =
		preferredType === "serie" || preferredType === "minisserie" || preferredType === "anime";

	let best: TmdbSearchResult | null = null;
	let bestScore = -Infinity;

	for (let idx = 0; idx < results.length; idx += 1) {
		const candidate = results[idx];
		let score = Math.max(0, 18 - idx * 3);
		const candTitle = normalizeTitleYearKey(candidate.title, undefined).replace(/::$/, "");
		const candOrig = candidate.originalTitle
			? normalizeTitleYearKey(candidate.originalTitle, undefined).replace(/::$/, "")
			: "";

		if (candTitle === targetTitleOnly || candOrig === targetTitleOnly) {
			score += 55;
		} else if (
			candTitle.includes(targetTitleOnly) ||
			targetTitleOnly.includes(candTitle) ||
			(candOrig && (candOrig.includes(targetTitleOnly) || targetTitleOnly.includes(candOrig)))
		) {
			score += 18;
		}

		if (year !== undefined && candidate.year !== undefined) {
			const diff = Math.abs(candidate.year - year);
			if (diff === 0) score += 50;
			else if (diff === 1) score += 25;
			else if (diff <= 2) score += 5;
			else score -= Math.min(40, diff * 4);
		}

		if (preferredType) {
			if (candidate.inferredType === preferredType) {
				score += 14;
			} else if (preferTv && candidate.mediaKind === "tv") {
				score += 8;
			} else if (!preferTv && candidate.mediaKind === "movie") {
				score += 8;
			}
		}

		if (candidate.posterPath) score += 8;
		if (candidate.backdropPath) score += 4;
		if (candidate.voteCount && candidate.voteCount > 0) {
			score += Math.min(36, Math.log10(candidate.voteCount + 1) * 10);
		}
		if (candidate.popularity && candidate.popularity > 0) {
			score += Math.min(18, Math.log10(candidate.popularity + 1) * 6);
		}

		if (score > bestScore) {
			bestScore = score;
			best = candidate;
		}
	}

	return bestScore >= 20 ? best : results[0];
}

/**
 * Safely merges TMDB metadata onto an existing note's editable fields.
 * Never overwrites personal user data (status, rating, favorite, watchCount, physical collection, tags, letterboxdUri).
 */
export function mergeTmdbIntoEditable(
	existing: MediaEditableFields,
	tmdb: TmdbNormalizedDetails,
	options: MergeTmdbOptions = {}
): MediaEditableFields {
	const overwrite = Boolean(options.overwriteExisting);
	const posterValue =
		options.localPosterPath ?? buildTmdbImageUrl(tmdb.posterPath, "w500");
	const backdropValue =
		options.localBackdropPath ?? buildTmdbImageUrl(tmdb.backdropPath, "w1280");

	return {
		...existing,
		type: options.keepExistingType ? existing.type : existing.type || tmdb.inferredType,
		originalTitle:
			overwrite || !existing.originalTitle
				? tmdb.originalTitle ?? existing.originalTitle
				: existing.originalTitle,
		tagline:
			overwrite || !existing.tagline ? tmdb.tagline ?? existing.tagline : existing.tagline,
		overview:
			overwrite || !existing.overview
				? tmdb.overview ?? existing.overview
				: existing.overview,
		year: existing.year ?? tmdb.year,
		runtimeMin:
			overwrite || existing.runtimeMin === undefined
				? tmdb.runtimeMin ?? existing.runtimeMin
				: existing.runtimeMin,
		genres:
			overwrite || existing.genres.length === 0
				? tmdb.genres.length > 0
					? [...tmdb.genres]
					: existing.genres
				: existing.genres,
		directors:
			overwrite || existing.directors.length === 0
				? tmdb.directors.length > 0
					? [...tmdb.directors]
					: existing.directors
				: existing.directors,
		cast:
			overwrite || existing.cast.length === 0
				? tmdb.cast.length > 0
					? [...tmdb.cast]
					: existing.cast
				: existing.cast,
		franchise:
			overwrite || !existing.franchise
				? tmdb.franchise ?? existing.franchise
				: existing.franchise,
		seasonsTotal:
			overwrite || existing.seasonsTotal === undefined
				? tmdb.seasonsTotal ?? existing.seasonsTotal
				: existing.seasonsTotal,
		episodesTotal:
			overwrite || existing.episodesTotal === undefined
				? tmdb.episodesTotal ?? existing.episodesTotal
				: existing.episodesTotal,
		streamingServices:
			overwrite || existing.streamingServices.length === 0
				? tmdb.streamingServices.length > 0
					? [...tmdb.streamingServices]
					: existing.streamingServices
				: existing.streamingServices,
		tmdbId: tmdb.tmdbId || existing.tmdbId,
		imdbId: existing.imdbId ?? tmdb.imdbId,
		poster:
			overwrite || !existing.poster
				? posterValue ?? existing.poster
				: existing.poster,
		backdrop:
			overwrite || !existing.backdrop
				? backdropValue ?? existing.backdrop
				: existing.backdrop,
	};
}

function normalizeImageList(rawList: unknown): TmdbImageAsset[] {
	if (!Array.isArray(rawList)) return [];
	const seen = new Set<string>();
	const assets: TmdbImageAsset[] = [];

	for (const entry of rawList) {
		if (!entry || typeof entry !== "object") continue;
		const rec = entry as Record<string, unknown>;
		const filePath = asString(rec.file_path);
		if (!filePath || !filePath.startsWith("/")) continue;
		if (seen.has(filePath)) continue;
		seen.add(filePath);

		const rawIso = asString(rec.iso_639_1)?.toLowerCase() ?? null;
		const iso6391 = rawIso && rawIso !== "xx" && rawIso !== "zxx" ? rawIso : null;
		const width = Math.max(0, Math.round(asNumber(rec.width) ?? 0));
		const height = Math.max(0, Math.round(asNumber(rec.height) ?? 0));
		const rawAspect = asNumber(rec.aspect_ratio);
		const aspectRatio =
			rawAspect && rawAspect > 0
				? rawAspect
				: width > 0 && height > 0
					? width / height
					: 0;
		const voteAverage = asNumber(rec.vote_average) ?? 0;
		const voteCount = Math.max(0, Math.round(asNumber(rec.vote_count) ?? 0));

		assets.push({
			filePath,
			iso6391,
			width,
			height,
			aspectRatio,
			voteAverage,
			voteCount,
		});
	}

	return assets;
}

export function normalizeTmdbImages(
	tmdbId: number,
	mediaKind: TmdbMediaKind,
	raw: Record<string, unknown>
): TmdbImagesResponse {
	return {
		tmdbId,
		mediaKind,
		posters: normalizeImageList(raw.posters),
		backdrops: normalizeImageList(raw.backdrops),
	};
}

export function summarizeTmdbImageLangs(images: TmdbImageAsset[]): TmdbImageLangCounts {
	const counts: TmdbImageLangCounts = {
		all: images.length,
		textless: 0,
		pt: 0,
		en: 0,
		other: 0,
	};
	for (const img of images) {
		if (img.iso6391 === null) counts.textless += 1;
		else if (img.iso6391 === "pt") counts.pt += 1;
		else if (img.iso6391 === "en") counts.en += 1;
		else counts.other += 1;
	}
	return counts;
}

export function filterAndSortTmdbImages(
	images: TmdbImageAsset[],
	options: {
		kind: TmdbImageKind;
		langFilter: TmdbImageLangFilter;
		preferredLang?: string;
		sortBy?: TmdbImageSort;
	}
): TmdbImageAsset[] {
	const { kind, langFilter, sortBy = "recommended" } = options;
	const prefCode = (options.preferredLang ?? "pt").trim().toLowerCase().slice(0, 2);

	const filtered = images.filter((img) => {
		switch (langFilter) {
			case "all":
				return true;
			case "textless":
				return img.iso6391 === null;
			case "pt":
				return img.iso6391 === "pt";
			case "en":
				return img.iso6391 === "en";
			case "other":
				return img.iso6391 !== null && img.iso6391 !== "pt" && img.iso6391 !== "en";
		}
	});

	const langRank = (img: TmdbImageAsset): number => {
		if (langFilter !== "all") return 0;
		if (kind === "backdrop") {
			if (img.iso6391 === null) return 3;
			if (img.iso6391 === prefCode) return 2;
			if (img.iso6391 === "en") return 1;
			return 0;
		}
		// Posters: prioritize user's preferred language, then English, then textless, then other
		if (img.iso6391 === prefCode) return 3;
		if (img.iso6391 === (prefCode === "en" ? "pt" : "en")) return 2;
		if (img.iso6391 === null) return 1;
		return 0;
	};

	return filtered.slice().sort((a, b) => {
		if (sortBy === "resolution") {
			const areaDiff = b.width * b.height - a.width * a.height;
			if (areaDiff !== 0) return areaDiff;
			if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
			return b.voteAverage - a.voteAverage;
		}

		const rankDiff = langRank(b) - langRank(a);
		if (rankDiff !== 0) return rankDiff;
		if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
		if (Math.abs(b.voteAverage - a.voteAverage) > 0.001) {
			return b.voteAverage - a.voteAverage;
		}
		return b.width * b.height - a.width * a.height;
	});
}
