import type {
	CineVaultSettings,
	ConcreteMediaEntryType,
	ConcreteMediaType,
	MediaEditableFields,
	MediaFormat,
	MediaItem,
	WatchLogEntry,
	WatchStatus,
} from "../types/media";
import { clampRating, fromStars, toStars } from "./rating";

export type RawFrontmatter = Record<string, unknown>;

export interface NormalizeMediaOptions {
	mtime?: number;
	ctime?: number;
	resolveAsset?: (raw: string, filePath: string) => string | null;
}

function firstDefined(fm: RawFrontmatter, keys: string[]): unknown {
	for (const key of keys) {
		if (key in fm && fm[key] !== undefined && fm[key] !== null && fm[key] !== "") {
			return fm[key];
		}
	}
	return undefined;
}

function asString(value: unknown): string | undefined {
	if (typeof value === "string") {
		const trimmed = value.trim();
		return trimmed.length > 0 ? trimmed : undefined;
	}
	if (typeof value === "number" && Number.isFinite(value)) {
		return String(value);
	}
	return undefined;
}

function asNumber(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string") {
		const normalized = value.trim().replace(",", ".");
		if (!normalized) return undefined;
		const parsed = Number(normalized);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
}

function asBoolean(value: unknown, fallback = false): boolean {
	if (typeof value === "boolean") return value;
	if (typeof value === "string") {
		const lower = value.trim().toLowerCase();
		if (["true", "sim", "yes", "1"].includes(lower)) return true;
		if (["false", "não", "nao", "no", "0"].includes(lower)) return false;
	}
	if (typeof value === "number") return value !== 0;
	return fallback;
}

function asStringArray(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value
			.map((v) => asString(v))
			.filter((v): v is string => Boolean(v));
	}
	const single = asString(value);
	if (!single) return [];
	if (single.includes(",")) {
		return single
			.split(",")
			.map((part) => part.trim())
			.filter(Boolean);
	}
	return [single];
}

export function normalizeMediaType(raw: unknown, filePath = ""): ConcreteMediaType {
	const value = (asString(raw) ?? "").toLowerCase();
	if (["filme", "movie", "film", "cinema"].includes(value)) return "filme";
	if (["serie", "série", "series", "tv", "show", "tv-show", "tv_show"].includes(value)) {
		return "serie";
	}
	if (["anime", "animes", "animacao", "animação", "animation"].includes(value)) return "anime";
	if (["minisserie", "minissérie", "miniseries", "limited"].includes(value)) return "minisserie";
	if (["documentario", "documentário", "documentary", "doc"].includes(value)) {
		return "documentario";
	}
	if (["curta", "curta-metragem", "short", "short-film"].includes(value)) return "curta";

	const lowerPath = filePath.toLowerCase();
	if (lowerPath.startsWith("series/") || lowerPath.includes("/series/")) return "serie";
	if (lowerPath.startsWith("animes/") || lowerPath.includes("/animes/")) return "anime";
	return "filme";
}

export function normalizeWatchStatus(raw: unknown): WatchStatus {
	const value = (asString(raw) ?? "").toLowerCase();
	if (["assistindo", "watching", "in progress", "em andamento"].includes(value)) {
		return "Assistindo";
	}
	if (["assistido", "watched", "completed", "concluido", "concluído", "finalizado"].includes(value)) {
		return "Assistido";
	}
	if (["em_dia", "em dia", "caught up", "up to date", "acompanhando"].includes(value)) {
		return "Em Dia";
	}
	if (["pausado", "paused", "on hold"].includes(value)) return "Pausado";
	if (["abandonado", "dropped"].includes(value)) return "Abandonado";
	if (["biblioteca", "library", "owned"].includes(value)) return "Biblioteca";
	return "Watchlist";
}

export function normalizeEntryType(raw: unknown): ConcreteMediaEntryType | undefined {
	const value = (asString(raw) ?? "").toLowerCase();
	if (!value) return undefined;
	if (["season", "temporada", "s"].includes(value)) return "season";
	if (["ova", "oad"].includes(value)) return "ova";
	if (["special", "especial", "recap", "extra"].includes(value)) return "special";
	if (["movie", "filme", "film", "filme_derivado", "spinoff_movie"].includes(value)) return "movie";
	if (["part", "parte", "cour", "arc", "arco"].includes(value)) return "part";
	return undefined;
}

export function normalizeMediaFormat(raw: unknown): MediaFormat | undefined {
	const value = (asString(raw) ?? "").toLowerCase();
	if (!value) return undefined;
	if (["streaming", "stream"].includes(value)) return "Streaming";
	if (["digital", "vod"].includes(value)) return "Digital";
	if (["dvd"].includes(value)) return "DVD";
	if (["bluray", "blu-ray", "bd"].includes(value)) return "Blu-ray";
	if (["4k", "4k_uhd", "4k uhd", "uhd", "4k blu-ray"].includes(value)) return "4K UHD";
	if (["steelbook"].includes(value)) return "Steelbook";
	if (["box", "boxset", "box set", "coleção", "colecao"].includes(value)) return "Boxset";
	return undefined;
}

export function normalizeWatchLog(raw: unknown): WatchLogEntry[] {
	if (!Array.isArray(raw)) return [];
	const entries: WatchLogEntry[] = [];
	for (const item of raw) {
		if (!item || typeof item !== "object") continue;
		const rec = item as Record<string, unknown>;
		const date = asString(rec.date ?? rec.data);
		if (!date) continue;
		const rawRating = asNumber(rec.rating ?? rec.nota);
		const rawStars = asNumber(rec.stars ?? rec.estrelas);
		const rating = rawRating !== undefined ? clampRating(rawRating) : fromStars(rawStars);
		entries.push({
			date,
			rating,
			rewatch: asBoolean(rec.rewatch ?? rec.reassistido, false),
			note: asString(rec.note ?? rec.observacao ?? rec.review),
			inCinema: asBoolean(
				rec.cinema ?? rec.in_cinema ?? rec.no_cinema ?? rec.theater,
				false
			)
				? true
				: undefined,
			cinemaFormat: asString(rec.cinema_format ?? rec.formato_cinema ?? rec.sala),
			cinemaVenue: asString(rec.cinema_venue ?? rec.cinema_nome ?? rec.venue),
		});
	}
	return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeMediaItem(
	fm: RawFrontmatter,
	filePath: string,
	fileName: string,
	options: NormalizeMediaOptions = {}
): MediaItem {
	const type = normalizeMediaType(firstDefined(fm, ["type", "tipo", "media_type"]), filePath);
	const title =
		asString(firstDefined(fm, ["title", "titulo", "título", "name", "nome"])) ?? fileName;
	const originalTitle = asString(
		firstDefined(fm, ["original_title", "titulo_original", "originalTitle"])
	);

	const rawRating = asNumber(firstDefined(fm, ["rating", "nota", "score"]));
	const rawStars = asNumber(firstDefined(fm, ["stars", "estrelas", "letterboxd_rating"]));
	const rating = rawRating !== undefined ? clampRating(rawRating) : fromStars(rawStars);

	const watchLog = normalizeWatchLog(firstDefined(fm, ["watch_log", "diario", "diary"]));
	const explicitWatchCount = asNumber(firstDefined(fm, ["watch_count", "vezes_assistido"]));
	const status = normalizeWatchStatus(firstDefined(fm, ["status", "estado"]));
	const watchCount =
		explicitWatchCount !== undefined
			? Math.max(0, Math.round(explicitWatchCount))
			: watchLog.length > 0
				? watchLog.length
				: status === "Assistido"
					? 1
					: 0;

	const firstWatched =
		asString(firstDefined(fm, ["first_watched", "primeiro_assistido"])) ??
		watchLog[0]?.date;
	const lastWatched =
		asString(firstDefined(fm, ["last_watched", "ultimo_assistido", "watched_date"])) ??
		watchLog[watchLog.length - 1]?.date;

	const latestCinemaLog = [...watchLog].reverse().find((e) => e.inCinema);
	const seenInCinema =
		asBoolean(
			firstDefined(fm, ["seen_in_cinema", "cinema", "no_cinema", "in_cinema", "theater"]),
			false
		) || Boolean(latestCinemaLog);
	const cinemaFormat =
		asString(firstDefined(fm, ["cinema_format", "formato_cinema", "sala"])) ??
		latestCinemaLog?.cinemaFormat;
	const cinemaVenue =
		asString(firstDefined(fm, ["cinema_venue", "cinema_nome", "venue"])) ??
		latestCinemaLog?.cinemaVenue;

	const mediaFormat = normalizeMediaFormat(
		firstDefined(fm, ["media_format", "formato", "midia", "mídia"])
	);
	const owned = asBoolean(
		firstDefined(fm, ["owned", "possui", "na_estante"]),
		mediaFormat !== undefined && mediaFormat !== "Streaming"
	);

	const poster = asString(firstDefined(fm, ["poster", "capa", "cover"]));
	const backdrop = asString(firstDefined(fm, ["backdrop", "banner"]));
	const resolveAsset = options.resolveAsset;
	const posterUrl = poster && resolveAsset ? resolveAsset(poster, filePath) : poster ?? null;
	const backdropUrl =
		backdrop && resolveAsset ? resolveAsset(backdrop, filePath) : backdrop ?? null;

	return {
		id: filePath,
		filePath,
		fileName,
		type,
		title,
		originalTitle,
		tagline: asString(firstDefined(fm, ["tagline", "frase"])),
		overview: asString(firstDefined(fm, ["overview", "sinopse", "synopsis", "description"])),
		year: asNumber(firstDefined(fm, ["year", "ano", "release_year"])),
		status,
		favorite: asBoolean(firstDefined(fm, ["favorite", "favorito", "liked"]), false),
		rating,
		genres: asStringArray(firstDefined(fm, ["genres", "generos", "gêneros"])),
		directors: asStringArray(firstDefined(fm, ["directors", "diretores", "director", "diretor"])),
		cast: asStringArray(firstDefined(fm, ["cast", "elenco"])),
		runtimeMin: asNumber(firstDefined(fm, ["runtime_min", "duracao_min", "runtime"])),
		franchise: asString(firstDefined(fm, ["franchise", "franquia", "collection", "saga"]))
			?.replace(/[:\-–—\s]+$/, "")
			.trim() || undefined,

		entryType: normalizeEntryType(firstDefined(fm, ["entry_type", "tipo_entrada"])),
		parentMedia: asString(
			firstDefined(fm, ["parent_media", "parent_series", "obra_base", "serie_base"])
		),
		seasonNumber: asNumber(firstDefined(fm, ["season_number", "temporada_numero"])),

		seasonsTotal: asNumber(firstDefined(fm, ["seasons_total", "temporadas_total"])),
		seasonsWatched: asNumber(firstDefined(fm, ["seasons_watched", "temporadas_assistidas"])),
		episodesTotal: asNumber(firstDefined(fm, ["episodes_total", "episodios_total"])),
		episodesWatched: asNumber(firstDefined(fm, ["episodes_watched", "episodios_assistidos"])),
		currentSeason: asNumber(firstDefined(fm, ["current_season", "temporada_atual"])),
		currentEpisode: asNumber(firstDefined(fm, ["current_episode", "episodio_atual"])),

		watchCount,
		firstWatched,
		lastWatched,
		watchLog,
		seenInCinema,
		cinemaFormat,
		cinemaVenue,

		owned,
		mediaFormat,
		edition: asString(firstDefined(fm, ["edition", "edicao", "edição"])),
		purchaseDate: asString(firstDefined(fm, ["purchase_date", "data_compra"])),
		pricePaid: asNumber(firstDefined(fm, ["price_paid", "valor_pago"])),
		priceOriginal: asNumber(firstDefined(fm, ["price_original", "valor_original"])),
		store: asString(firstDefined(fm, ["store", "loja"])),
		streamingServices: asStringArray(
			firstDefined(fm, ["streaming_services", "streaming", "onde_assistir"])
		),

		tmdbId: asNumber(firstDefined(fm, ["tmdb_id", "tmdbId"])),
		imdbId: asString(firstDefined(fm, ["imdb_id", "imdbId"])),
		malId: asNumber(firstDefined(fm, ["mal_id", "malId"])),
		kitsuId: asNumber(firstDefined(fm, ["kitsu_id", "kitsuId"])),
		anilistId: asNumber(firstDefined(fm, ["anilist_id", "anilistId"])),
		letterboxdUri: asString(firstDefined(fm, ["letterboxd_uri", "letterboxd_url"])),
		poster,
		backdrop,
		posterUrl,
		backdropUrl,
		tags: asStringArray(firstDefined(fm, ["tags"])),
		notebookEnabled: asBoolean(firstDefined(fm, ["notebook_enabled", "caderno_ativo"]), false),

		mtime: options.mtime ?? 0,
		ctime: options.ctime ?? 0,
	};
}

export function sanitizeFileName(name: string): string {
	return name
		.replace(/[\\/:*?"<>|]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/\.+$/, "")
		.slice(0, 140);
}

export function buildMediaFileName(title: string, year?: number): string {
	const safeTitle = sanitizeFileName(title) || "Untitled";
	if (typeof year === "number" && Number.isFinite(year) && year >= 1880 && year <= 2200) {
		return `${safeTitle} (${Math.round(year)})`;
	}
	return safeTitle;
}

export function getDecadeFolder(year?: number): string | null {
	if (typeof year !== "number" || !Number.isFinite(year) || year < 1880 || year > 2200) {
		return null;
	}
	const decade = Math.floor(Math.round(year) / 10) * 10;
	return `${decade}s`;
}

export function resolveTargetFolder(
	type: ConcreteMediaType,
	year: number | undefined,
	settings: Pick<
		CineVaultSettings,
		"moviesFolder" | "seriesFolder" | "animeFolder" | "organizeByDecade"
	>
): string {
	let baseFolder: string;
	if (type === "anime") {
		baseFolder = settings.animeFolder.trim() || "Animes";
	} else if (type === "serie" || type === "minisserie") {
		baseFolder = settings.seriesFolder.trim() || "Series";
	} else {
		baseFolder = settings.moviesFolder.trim() || "Filmes";
	}

	const cleanBase = baseFolder.replace(/^\/+|\/+$/g, "");
	if (!settings.organizeByDecade) return cleanBase;

	const decade = getDecadeFolder(year);
	return decade ? `${cleanBase}/${decade}` : cleanBase;
}

export function mediaItemToEditable(item: MediaItem): MediaEditableFields {
	return {
		type: item.type,
		title: item.title,
		originalTitle: item.originalTitle,
		tagline: item.tagline,
		overview: item.overview,
		year: item.year,
		status: item.status,
		favorite: item.favorite,
		rating: item.rating,
		genres: [...item.genres],
		directors: [...item.directors],
		cast: [...item.cast],
		runtimeMin: item.runtimeMin,
		franchise: item.franchise,

		entryType: item.entryType,
		parentMedia: item.parentMedia,
		seasonNumber: item.seasonNumber,

		seasonsTotal: item.seasonsTotal,
		seasonsWatched: item.seasonsWatched,
		episodesTotal: item.episodesTotal,
		episodesWatched: item.episodesWatched,
		currentSeason: item.currentSeason,
		currentEpisode: item.currentEpisode,

		watchCount: item.watchCount,
		firstWatched: item.firstWatched,
		lastWatched: item.lastWatched,
		seenInCinema: item.seenInCinema,
		cinemaFormat: item.cinemaFormat,
		cinemaVenue: item.cinemaVenue,

		owned: item.owned,
		mediaFormat: item.mediaFormat,
		edition: item.edition,
		purchaseDate: item.purchaseDate,
		pricePaid: item.pricePaid,
		priceOriginal: item.priceOriginal,
		store: item.store,
		streamingServices: [...item.streamingServices],

		tmdbId: item.tmdbId,
		imdbId: item.imdbId,
		malId: item.malId,
		kitsuId: item.kitsuId,
		anilistId: item.anilistId,
		letterboxdUri: item.letterboxdUri,
		poster: item.poster,
		backdrop: item.backdrop,
		tags: [...item.tags],
		notebookEnabled: item.notebookEnabled,
	};
}

function cleanList(items: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of items) {
		const trimmed = raw.trim();
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(trimmed);
	}
	return out;
}

function cleanString(value: string | undefined): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function cleanNum(value: number | undefined): number | undefined {
	if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
	return value;
}

/**
 * Applies editable fields onto an existing frontmatter object in-place using canonical keys.
 * Unknown YAML keys outside the managed set are strictly preserved.
 */
export function applyEditableFieldsToFrontmatter(
	target: Record<string, unknown>,
	fields: MediaEditableFields
): Record<string, unknown> {
	const setOrDelete = (key: string, value: unknown, legacyAliases: string[] = []): void => {
		for (const alias of legacyAliases) {
			if (alias !== key && alias in target) {
				delete target[alias];
			}
		}
		if (
			value === undefined ||
			value === null ||
			value === "" ||
			(Array.isArray(value) && value.length === 0)
		) {
			delete target[key];
		} else {
			target[key] = value;
		}
	};

	setOrDelete("type", fields.type, ["tipo", "media_type"]);
	setOrDelete("title", cleanString(fields.title) ?? "Untitled", ["titulo", "título"]);
	setOrDelete("original_title", cleanString(fields.originalTitle), [
		"titulo_original",
		"originalTitle",
	]);
	setOrDelete("tagline", cleanString(fields.tagline), ["frase"]);
	setOrDelete("overview", cleanString(fields.overview), [
		"sinopse",
		"synopsis",
		"description",
	]);
	setOrDelete("year", cleanNum(fields.year), ["ano", "release_year"]);
	setOrDelete("status", fields.status, ["estado"]);
	setOrDelete("favorite", fields.favorite ? true : undefined, ["favorito", "liked"]);

	const safeStars = toStars(fields.rating);
	setOrDelete("stars", safeStars, ["rating", "nota", "score", "estrelas"]);

	setOrDelete("genres", cleanList(fields.genres), ["generos", "gêneros"]);
	setOrDelete("directors", cleanList(fields.directors), ["diretores", "director", "diretor"]);
	setOrDelete("cast", cleanList(fields.cast), ["elenco"]);
	setOrDelete("runtime_min", cleanNum(fields.runtimeMin), ["duracao_min", "runtime"]);
	setOrDelete("franchise", cleanString(fields.franchise), ["franquia", "collection", "saga"]);

	setOrDelete("entry_type", fields.entryType, ["tipo_entrada"]);
	setOrDelete("parent_media", cleanString(fields.parentMedia), [
		"parent_series",
		"obra_base",
		"serie_base",
	]);
	setOrDelete("season_number", cleanNum(fields.seasonNumber), ["temporada_numero"]);

	setOrDelete("seasons_total", cleanNum(fields.seasonsTotal), ["temporadas_total"]);
	setOrDelete("seasons_watched", cleanNum(fields.seasonsWatched), ["temporadas_assistidas"]);
	setOrDelete("episodes_total", cleanNum(fields.episodesTotal), ["episodios_total"]);
	setOrDelete("episodes_watched", cleanNum(fields.episodesWatched), ["episodios_assistidos"]);
	setOrDelete("current_season", cleanNum(fields.currentSeason), ["temporada_atual"]);
	setOrDelete("current_episode", cleanNum(fields.currentEpisode), ["episodio_atual"]);

	setOrDelete(
		"watch_count",
		fields.watchCount > 0 ? Math.round(fields.watchCount) : undefined,
		["vezes_assistido"]
	);
	setOrDelete("first_watched", cleanString(fields.firstWatched), ["primeiro_assistido"]);
	setOrDelete("last_watched", cleanString(fields.lastWatched), [
		"ultimo_assistido",
		"watched_date",
	]);

	if (fields.watchLog !== undefined) {
		const serializedLog = fields.watchLog
			.filter((entry) => Boolean(entry.date?.trim()))
			.map((entry) => {
				const rec: Record<string, unknown> = { date: entry.date.trim() };
				const entryStars = toStars(entry.rating);
				if (entryStars !== undefined) rec.stars = entryStars;
				if (entry.rewatch) rec.rewatch = true;
				if (entry.inCinema) rec.cinema = true;
				if (entry.cinemaFormat?.trim()) rec.cinema_format = entry.cinemaFormat.trim();
				if (entry.cinemaVenue?.trim()) rec.cinema_venue = entry.cinemaVenue.trim();
				if (entry.note?.trim()) rec.note = entry.note.trim();
				return rec;
			});
		setOrDelete("watch_log", serializedLog, ["diario", "diary"]);
	}

	if (fields.seenInCinema !== undefined) {
		setOrDelete("seen_in_cinema", fields.seenInCinema ? true : undefined, [
			"cinema",
			"no_cinema",
			"in_cinema",
			"theater",
		]);
	}
	if (fields.cinemaFormat !== undefined || fields.seenInCinema === false) {
		setOrDelete(
			"cinema_format",
			fields.seenInCinema === false ? undefined : cleanString(fields.cinemaFormat),
			["formato_cinema", "sala"]
		);
	}
	if (fields.cinemaVenue !== undefined || fields.seenInCinema === false) {
		setOrDelete(
			"cinema_venue",
			fields.seenInCinema === false ? undefined : cleanString(fields.cinemaVenue),
			["cinema_nome", "venue"]
		);
	}

	setOrDelete("owned", fields.owned ? true : undefined, ["possui", "na_estante"]);
	setOrDelete("media_format", fields.mediaFormat, ["formato", "midia", "mídia"]);
	setOrDelete("edition", cleanString(fields.edition), ["edicao", "edição"]);
	setOrDelete("purchase_date", cleanString(fields.purchaseDate), ["data_compra"]);
	setOrDelete("price_paid", cleanNum(fields.pricePaid), ["valor_pago"]);
	setOrDelete("price_original", cleanNum(fields.priceOriginal), ["valor_original"]);
	setOrDelete("store", cleanString(fields.store), ["loja"]);
	setOrDelete("streaming_services", cleanList(fields.streamingServices), [
		"streaming",
		"onde_assistir",
	]);

	setOrDelete("tmdb_id", cleanNum(fields.tmdbId), ["tmdbId"]);
	setOrDelete("imdb_id", cleanString(fields.imdbId), ["imdbId"]);
	setOrDelete("mal_id", cleanNum(fields.malId), ["malId"]);
	setOrDelete("kitsu_id", cleanNum(fields.kitsuId), ["kitsuId"]);
	setOrDelete("anilist_id", cleanNum(fields.anilistId), ["anilistId"]);
	setOrDelete("letterboxd_uri", cleanString(fields.letterboxdUri), ["letterboxd_url"]);
	setOrDelete("poster", cleanString(fields.poster), ["capa", "cover"]);
	setOrDelete("backdrop", cleanString(fields.backdrop), ["banner"]);
	setOrDelete("tags", cleanList(fields.tags));
	setOrDelete("notebook_enabled", fields.notebookEnabled ? true : undefined, ["caderno_ativo"]);

	return target;
}

export function buildCanonicalFrontmatterPatch(
	fields: MediaEditableFields
): Record<string, unknown> {
	return applyEditableFieldsToFrontmatter({}, fields);
}
