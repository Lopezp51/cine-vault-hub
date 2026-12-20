import type {
	ConcreteMediaType,
	MediaFormat,
	MediaItem,
	WatchLogEntry,
	WatchStatus,
} from "../types/media";
import { clampRating, fromStars } from "./rating";

export type RawFrontmatter = Record<string, unknown>;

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
		});
	}
	return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeMediaItem(
	fm: RawFrontmatter,
	filePath: string,
	fileName: string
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

	const mediaFormat = normalizeMediaFormat(
		firstDefined(fm, ["media_format", "formato", "midia", "mídia"])
	);
	const owned = asBoolean(
		firstDefined(fm, ["owned", "possui", "na_estante"]),
		mediaFormat !== undefined && mediaFormat !== "Streaming"
	);

	return {
		id: filePath,
		filePath,
		fileName,
		type,
		title,
		originalTitle,
		year: asNumber(firstDefined(fm, ["year", "ano", "release_year"])),
		status,
		favorite: asBoolean(firstDefined(fm, ["favorite", "favorito", "liked"]), false),
		rating,
		genres: asStringArray(firstDefined(fm, ["genres", "generos", "gêneros"])),
		directors: asStringArray(firstDefined(fm, ["directors", "diretores", "director", "diretor"])),
		cast: asStringArray(firstDefined(fm, ["cast", "elenco"])),
		runtimeMin: asNumber(firstDefined(fm, ["runtime_min", "duracao_min", "runtime"])),
		franchise: asString(firstDefined(fm, ["franchise", "franquia", "collection", "saga"])),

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
		letterboxdUri: asString(firstDefined(fm, ["letterboxd_uri", "letterboxd_url"])),
		poster: asString(firstDefined(fm, ["poster", "capa", "cover"])),
		backdrop: asString(firstDefined(fm, ["backdrop", "banner"])),
		tags: asStringArray(firstDefined(fm, ["tags"])),
		notebookEnabled: asBoolean(firstDefined(fm, ["notebook_enabled", "caderno_ativo"]), false),
	};
}
