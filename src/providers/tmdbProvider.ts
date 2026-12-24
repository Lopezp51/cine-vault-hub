import { requestUrl } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../types/media";
import { isEpisodicType } from "../types/media";
import {
	detectTmdbAuthMode,
	normalizeTmdbDetails,
	normalizeTmdbImages,
	normalizeTmdbSearchResults,
	pickBestTmdbMatch,
	type TmdbAuthMode,
	type TmdbImagesResponse,
	type TmdbMediaKind,
	type TmdbNormalizedDetails,
	type TmdbSearchResult,
} from "../data/tmdbNormalize";

const TMDB_API_BASE = "https://api.themoviedb.org/3";

export interface TmdbConnectionResult {
	ok: boolean;
	authMode?: TmdbAuthMode;
	status?: number;
	message?: string;
}

function buildRequestParams(
	endpoint: string,
	apiKey: string,
	queryParams: Record<string, string | number | undefined> = {}
): { url: string; headers: Record<string, string>; authMode: TmdbAuthMode } {
	const trimmedKey = apiKey.trim();
	const authMode = detectTmdbAuthMode(trimmedKey);
	const params = new URLSearchParams();

	for (const [k, v] of Object.entries(queryParams)) {
		if (v !== undefined && String(v).trim().length > 0) {
			params.set(k, String(v));
		}
	}

	const headers: Record<string, string> = {
		Accept: "application/json",
	};

	if (authMode === "v4") {
		headers.Authorization = `Bearer ${trimmedKey}`;
	} else {
		params.set("api_key", trimmedKey);
	}

	const query = params.toString();
	const url = `${TMDB_API_BASE}${endpoint}${query ? `?${query}` : ""}`;
	return { url, headers, authMode };
}

async function tmdbGetJson(
	endpoint: string,
	apiKey: string,
	queryParams: Record<string, string | number | undefined> = {}
): Promise<Record<string, unknown>> {
	if (!apiKey.trim()) {
		throw new Error("TMDB API key is not configured.");
	}
	const { url, headers } = buildRequestParams(endpoint, apiKey, queryParams);
	const response = await requestUrl({
		url,
		method: "GET",
		headers,
		throw: false,
	});
	if (response.status < 200 || response.status >= 300) {
		const json = response.json as Record<string, unknown> | undefined;
		const statusMsg =
			json && typeof json.status_message === "string"
				? json.status_message
				: `HTTP ${response.status}`;
		throw new Error(statusMsg);
	}
	return (response.json ?? {}) as Record<string, unknown>;
}

export async function testTmdbConnection(apiKey: string): Promise<TmdbConnectionResult> {
	const trimmed = apiKey.trim();
	if (!trimmed) {
		return { ok: false, message: "API key missing" };
	}
	const authMode = detectTmdbAuthMode(trimmed);
	try {
		const { url, headers } = buildRequestParams("/configuration", trimmed);
		const response = await requestUrl({
			url,
			method: "GET",
			headers,
			throw: false,
		});
		if (response.status >= 200 && response.status < 300) {
			return { ok: true, authMode, status: response.status };
		}
		const json = response.json as Record<string, unknown> | undefined;
		const statusMsg =
			json && typeof json.status_message === "string"
				? json.status_message
				: `HTTP ${response.status}`;
		return { ok: false, authMode, status: response.status, message: statusMsg };
	} catch (err) {
		return {
			ok: false,
			authMode,
			message: err instanceof Error ? err.message : String(err),
		};
	}
}

export async function searchTmdb(
	query: string,
	settings: CineVaultSettings,
	scope: "multi" | "movie" | "tv" = "multi",
	year?: number
): Promise<TmdbSearchResult[]> {
	const cleaned = query.trim();
	if (!cleaned) return [];

	const endpoint =
		scope === "movie"
			? "/search/movie"
			: scope === "tv"
				? "/search/tv"
				: "/search/multi";

	const params: Record<string, string | number | undefined> = {
		query: cleaned,
		language: settings.tmdbLanguage || "pt-BR",
		include_adult: "false",
	};
	if (year !== undefined) {
		if (scope === "movie") params.year = year;
		if (scope === "tv") params.first_air_date_year = year;
	}

	const data = await tmdbGetJson(endpoint, settings.tmdbApiKey, params);
	const forcedKind: TmdbMediaKind | undefined = scope === "multi" ? undefined : scope;
	return normalizeTmdbSearchResults(data.results, forcedKind);
}

export async function fetchTmdbDetails(
	tmdbId: number,
	mediaKind: TmdbMediaKind,
	settings: CineVaultSettings
): Promise<TmdbNormalizedDetails> {
	const lang = settings.tmdbLanguage || "pt-BR";
	const raw = await tmdbGetJson(`/${mediaKind}/${tmdbId}`, settings.tmdbApiKey, {
		language: lang,
		append_to_response: "credits,external_ids,watch/providers",
	});

	const normalized = normalizeTmdbDetails(mediaKind, raw, settings.tmdbRegion || "BR");

	// If overview or tagline is empty in a non-English locale, attempt lightweight en-US fallback
	if ((!normalized.overview || !normalized.tagline) && !lang.toLowerCase().startsWith("en")) {
		try {
			const fallbackRaw = await tmdbGetJson(`/${mediaKind}/${tmdbId}`, settings.tmdbApiKey, {
				language: "en-US",
			});
			const fallbackOverview =
				typeof fallbackRaw.overview === "string" ? fallbackRaw.overview.trim() : "";
			const fallbackTagline =
				typeof fallbackRaw.tagline === "string" ? fallbackRaw.tagline.trim() : "";
			if (!normalized.overview && fallbackOverview) {
				normalized.overview = fallbackOverview;
			}
			if (!normalized.tagline && fallbackTagline) {
				normalized.tagline = fallbackTagline;
			}
		} catch {
			// Best-effort fallback only
		}
	}

	return normalized;
}

export async function findAndFetchTmdbForItem(
	item: MediaItem,
	settings: CineVaultSettings
): Promise<TmdbNormalizedDetails | null> {
	const preferredKind: TmdbMediaKind = isEpisodicType(item.type) ? "tv" : "movie";

	if (item.tmdbId) {
		try {
			return await fetchTmdbDetails(item.tmdbId, preferredKind, settings);
		} catch {
			// Fallback to the opposite kind in case a miniseries/anime was stored under movie or vice versa
			const altKind: TmdbMediaKind = preferredKind === "movie" ? "tv" : "movie";
			try {
				return await fetchTmdbDetails(item.tmdbId, altKind, settings);
			} catch {
				return null;
			}
		}
	}

	const primaryQuery = item.originalTitle?.trim() || item.title.trim();
	let results = await searchTmdb(primaryQuery, settings, preferredKind, item.year);

	if (results.length === 0 && item.year !== undefined) {
		results = await searchTmdb(primaryQuery, settings, preferredKind);
	}
	if (results.length === 0 && item.originalTitle && item.originalTitle !== item.title) {
		results = await searchTmdb(item.title, settings, preferredKind, item.year);
	}

	// If a movie query only returns obscure/low-vote results (e.g. an anime/miniseries imported from Letterboxd),
	// also check multi-search so prominent TV/anime entries can win cleanly.
	const topCandidate = pickBestTmdbMatch(results, primaryQuery, item.year, item.type);
	if (
		results.length === 0 ||
		(preferredKind === "movie" &&
			topCandidate &&
			(topCandidate.voteCount ?? 0) < 10 &&
			!topCandidate.backdropPath)
	) {
		const multiResults = await searchTmdb(primaryQuery, settings, "multi");
		if (multiResults.length > 0) {
			const combined = [...results, ...multiResults];
			const better = pickBestTmdbMatch(combined, primaryQuery, item.year, undefined);
			if (better) {
				return fetchTmdbDetails(better.tmdbId, better.mediaKind, settings);
			}
		}
	}

	const best = topCandidate;
	if (!best) return null;

	return fetchTmdbDetails(best.tmdbId, best.mediaKind, settings);
}

/**
 * Fetches all available posters and backdrops for a TMDB movie or TV entry
 * across all languages (including textless `iso_639_1: null` images).
 * Automatically falls back to the alternate kind (`movie` <-> `tv`) if the ID
 * fails on the initially guessed kind.
 */
export async function fetchTmdbImages(
	tmdbId: number,
	mediaKind: TmdbMediaKind,
	settings: CineVaultSettings
): Promise<TmdbImagesResponse> {
	try {
		const raw = await tmdbGetJson(`/${mediaKind}/${tmdbId}/images`, settings.tmdbApiKey);
		return normalizeTmdbImages(tmdbId, mediaKind, raw);
	} catch (firstErr) {
		const altKind: TmdbMediaKind = mediaKind === "movie" ? "tv" : "movie";
		try {
			const rawAlt = await tmdbGetJson(`/${altKind}/${tmdbId}/images`, settings.tmdbApiKey);
			return normalizeTmdbImages(tmdbId, altKind, rawAlt);
		} catch {
			throw firstErr;
		}
	}
}
