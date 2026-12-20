import type { CurrencyPreference, LanguagePreference } from "../i18n/types";

export type MediaTypeId =
	| "all"
	| "filme"
	| "serie"
	| "anime"
	| "minisserie"
	| "documentario"
	| "curta";

export type ConcreteMediaType = Exclude<MediaTypeId, "all">;

export type WatchStatus =
	| "Assistindo"
	| "Assistido"
	| "Watchlist"
	| "Em Dia"
	| "Pausado"
	| "Abandonado"
	| "Biblioteca";

export type MediaFormat =
	| "Streaming"
	| "Digital"
	| "DVD"
	| "Blu-ray"
	| "4K UHD"
	| "Steelbook"
	| "Boxset";

export type RatingDisplayMode = "stars" | "ten" | "both";

export type ViewMode = "poster" | "wide" | "compact";

export type HubTab = "showcase" | "library" | "diary" | "lists";

export interface WatchLogEntry {
	date: string;
	rating?: number;
	rewatch: boolean;
	note?: string;
}

export interface MediaItem {
	id: string;
	filePath: string;
	fileName: string;
	type: ConcreteMediaType;
	title: string;
	originalTitle?: string;
	year?: number;
	status: WatchStatus;
	favorite: boolean;
	/** Canonical rating in 0..10 (step 0.5). Maps directly to 0.5..5 stars via rating / 2. */
	rating?: number;
	genres: string[];
	directors: string[];
	cast: string[];
	runtimeMin?: number;
	franchise?: string;

	// Series / Anime progress
	seasonsTotal?: number;
	seasonsWatched?: number;
	episodesTotal?: number;
	episodesWatched?: number;
	currentSeason?: number;
	currentEpisode?: number;

	// Watch diary & rewatches
	watchCount: number;
	firstWatched?: string;
	lastWatched?: string;
	watchLog: WatchLogEntry[];

	// Physical collection & spending
	owned: boolean;
	mediaFormat?: MediaFormat;
	edition?: string;
	purchaseDate?: string;
	pricePaid?: number;
	priceOriginal?: number;
	store?: string;
	streamingServices: string[];

	// External IDs & media
	tmdbId?: number;
	imdbId?: string;
	letterboxdUri?: string;
	poster?: string;
	backdrop?: string;
	tags: string[];
	notebookEnabled: boolean;
}

export interface CineVaultSettings {
	language: LanguagePreference;
	currency: CurrencyPreference;
	ratingDisplayMode: RatingDisplayMode;
	dynamicThemeEnabled: boolean;
	defaultViewMode: ViewMode;
	moviesFolder: string;
	seriesFolder: string;
	animeFolder: string;
	listsFolder: string;
	assetsFolder: string;
	tmdbApiKey: string;
	tmdbLanguage: string;
	tmdbRegion: string;
}

export const DEFAULT_SETTINGS: CineVaultSettings = {
	language: "auto",
	currency: "auto",
	ratingDisplayMode: "both",
	dynamicThemeEnabled: true,
	defaultViewMode: "poster",
	moviesFolder: "Filmes",
	seriesFolder: "Series",
	animeFolder: "Animes",
	listsFolder: "Listas",
	assetsFolder: "assets",
	tmdbApiKey: "",
	tmdbLanguage: "pt-BR",
	tmdbRegion: "BR",
};
