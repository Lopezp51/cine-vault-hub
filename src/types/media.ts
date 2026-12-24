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

export const CONCRETE_MEDIA_TYPES: readonly ConcreteMediaType[] = [
	"filme",
	"serie",
	"anime",
	"minisserie",
	"documentario",
	"curta",
] as const;

export type WatchStatus =
	| "Assistindo"
	| "Assistido"
	| "Watchlist"
	| "Em Dia"
	| "Pausado"
	| "Abandonado"
	| "Biblioteca";

export const WATCH_STATUSES: readonly WatchStatus[] = [
	"Assistindo",
	"Assistido",
	"Watchlist",
	"Em Dia",
	"Pausado",
	"Abandonado",
	"Biblioteca",
] as const;

export type MediaFormat =
	| "Streaming"
	| "Digital"
	| "DVD"
	| "Blu-ray"
	| "4K UHD"
	| "Steelbook"
	| "Boxset";

export const MEDIA_FORMATS: readonly MediaFormat[] = [
	"Streaming",
	"Digital",
	"DVD",
	"Blu-ray",
	"4K UHD",
	"Steelbook",
	"Boxset",
] as const;

export const CINEMA_FORMATS: readonly string[] = [
	"2D",
	"IMAX",
	"3D",
	"Dolby Cinema",
	"4DX",
	"VIP",
	"MacroXE",
	"Drive-In",
] as const;

export type MediaEntryType = "" | "season" | "ova" | "special" | "movie" | "part";

export type ConcreteMediaEntryType = Exclude<MediaEntryType, "">;

export const MEDIA_ENTRY_TYPES: readonly MediaEntryType[] = [
	"",
	"season",
	"ova",
	"special",
	"movie",
	"part",
] as const;

export type ChildFilterMode = "default" | "include" | "only";

export type RatingDisplayMode = "stars" | "ten" | "both";

export type ViewMode = "poster" | "wide" | "compact";

export type HubTab = "showcase" | "library" | "diary" | "lists" | "analytics";

export type MediaSortKey =
	| "recent"
	| "title"
	| "year_desc"
	| "year_asc"
	| "rating_desc"
	| "last_watched"
	| "rewatches";

export type CardGridSizingMode = "width" | "columns";

export type SettingsLayoutMode = "tabs" | "list";

export interface CardBadgeVisibility {
	showStatus: boolean;
	showRating: boolean;
	showYear: boolean;
	showType: boolean;
	showFavorite: boolean;
	showProgress: boolean;
	showOwnedFormat: boolean;
}

export const DEFAULT_CARD_BADGES: CardBadgeVisibility = {
	showStatus: true,
	showRating: true,
	showYear: true,
	showType: true,
	showFavorite: true,
	showProgress: true,
	showOwnedFormat: true,
};

export interface WatchLogEntry {
	date: string;
	rating?: number;
	rewatch: boolean;
	note?: string;
	inCinema?: boolean;
	cinemaFormat?: string;
	cinemaVenue?: string;
}

export interface MediaItem {
	id: string;
	filePath: string;
	fileName: string;
	type: ConcreteMediaType;
	title: string;
	originalTitle?: string;
	tagline?: string;
	overview?: string;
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

	// Parent ↔ Child hierarchy (Series ↔ Seasons / OVAs / Specials / Spin-off movies)
	entryType?: ConcreteMediaEntryType;
	parentMedia?: string;
	seasonNumber?: number;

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
	seenInCinema: boolean;
	cinemaFormat?: string;
	cinemaVenue?: string;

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
	malId?: number;
	kitsuId?: number;
	anilistId?: number;
	letterboxdUri?: string;
	poster?: string;
	backdrop?: string;
	posterUrl?: string | null;
	backdropUrl?: string | null;
	tags: string[];
	notebookEnabled: boolean;

	// File timestamps (ms) for sorting
	mtime: number;
	ctime: number;
}

export interface MediaEditableFields {
	type: ConcreteMediaType;
	title: string;
	originalTitle?: string;
	tagline?: string;
	overview?: string;
	year?: number;
	status: WatchStatus;
	favorite: boolean;
	rating?: number;
	genres: string[];
	directors: string[];
	cast: string[];
	runtimeMin?: number;
	franchise?: string;

	entryType?: ConcreteMediaEntryType;
	parentMedia?: string;
	seasonNumber?: number;

	seasonsTotal?: number;
	seasonsWatched?: number;
	episodesTotal?: number;
	episodesWatched?: number;
	currentSeason?: number;
	currentEpisode?: number;

	watchCount: number;
	firstWatched?: string;
	lastWatched?: string;
	watchLog?: WatchLogEntry[];
	seenInCinema?: boolean;
	cinemaFormat?: string;
	cinemaVenue?: string;

	owned: boolean;
	mediaFormat?: MediaFormat;
	edition?: string;
	purchaseDate?: string;
	pricePaid?: number;
	priceOriginal?: number;
	store?: string;
	streamingServices: string[];

	tmdbId?: number;
	imdbId?: string;
	malId?: number;
	kitsuId?: number;
	anilistId?: number;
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
	liveNotebookFeatureEnabled: boolean;
	defaultViewMode: ViewMode;
	cardSizingMode: CardGridSizingMode;
	cardWidthPx: number;
	gridColumns: number;
	modalBannerHeightPx: number;
	cardBadges: CardBadgeVisibility;
	settingsLayoutMode: SettingsLayoutMode;
	hideChildrenFromLibrary: boolean;
	organizeByDecade: boolean;
	moviesFolder: string;
	seriesFolder: string;
	animeFolder: string;
	listsFolder: string;
	assetsFolder: string;
	tmdbApiKey: string;
	tmdbLanguage: string;
	tmdbRegion: string;
	downloadAssetsLocally: boolean;
	graphHubsFolder: string;
	graphSyncGenres: boolean;
	graphSyncFranchises: boolean;
	graphSyncDirectors: boolean;
	graphMinFranchiseCount: number;
	graphMinDirectorCount: number;
}

export const DEFAULT_SETTINGS: CineVaultSettings = {
	language: "auto",
	currency: "auto",
	ratingDisplayMode: "stars",
	dynamicThemeEnabled: true,
	liveNotebookFeatureEnabled: false,
	defaultViewMode: "poster",
	cardSizingMode: "width",
	cardWidthPx: 185,
	gridColumns: 5,
	modalBannerHeightPx: 220,
	cardBadges: { ...DEFAULT_CARD_BADGES },
	settingsLayoutMode: "tabs",
	hideChildrenFromLibrary: true,
	organizeByDecade: false,
	moviesFolder: "Filmes",
	seriesFolder: "Series",
	animeFolder: "Animes",
	listsFolder: "Listas",
	assetsFolder: "assets",
	tmdbApiKey: "",
	tmdbLanguage: "pt-BR",
	tmdbRegion: "BR",
	downloadAssetsLocally: true,
	graphHubsFolder: "Conexoes",
	graphSyncGenres: true,
	graphSyncFranchises: true,
	graphSyncDirectors: false,
	graphMinFranchiseCount: 2,
	graphMinDirectorCount: 2,
};

export function isEpisodicType(type: ConcreteMediaType): boolean {
	return type === "serie" || type === "anime" || type === "minisserie";
}
