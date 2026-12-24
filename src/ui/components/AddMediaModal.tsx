import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import {
	CONCRETE_MEDIA_TYPES,
	MEDIA_FORMATS,
	WATCH_STATUSES,
	isEpisodicType,
	type CineVaultSettings,
	type ConcreteMediaType,
	type MediaEditableFields,
	type MediaFormat,
	type WatchStatus,
} from "../../types/media";
import { createMediaNote, previewNewMediaPath } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { buildTmdbImageUrl, type TmdbSearchResult } from "../../data/tmdbNormalize";
import { resolveAndDownloadTmdbArtwork } from "../../data/posterDownloader";
import { fetchTmdbDetails, searchTmdb } from "../../providers/tmdbProvider";
import { useI18n } from "../../i18n/react";
import { CloseIcon, SearchIcon, SparklesIcon } from "../icons/MediaIcons";
import { RatingEditor } from "./RatingControl";

export interface AddMediaModalProps {
	app: App;
	settings: CineVaultSettings;
	initialType?: ConcreteMediaType;
	onClose: () => void;
	onCreated: (filePath: string) => void;
	onOpenSettings?: () => void;
}

export const AddMediaModal: React.FC<AddMediaModalProps> = ({
	app,
	settings,
	initialType = "filme",
	onClose,
	onCreated,
	onOpenSettings,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const [title, setTitle] = useState("");
	const [originalTitle, setOriginalTitle] = useState("");
	const [tagline, setTagline] = useState("");
	const [overview, setOverview] = useState("");
	const [type, setType] = useState<ConcreteMediaType>(initialType);
	const [yearText, setYearText] = useState("");
	const [runtimeText, setRuntimeText] = useState("");
	const [status, setStatus] = useState<WatchStatus>("Watchlist");
	const [rating, setRating] = useState<number | undefined>(undefined);
	const [favorite, setFavorite] = useState(false);
	const [seenInCinema, setSeenInCinema] = useState(false);
	const [genresText, setGenresText] = useState("");
	const [directorsText, setDirectorsText] = useState("");
	const [castText, setCastText] = useState("");
	const [franchise, setFranchise] = useState("");
	const [streamingText, setStreamingText] = useState("");
	const [mediaFormat, setMediaFormat] = useState<MediaFormat | "">("");
	const [poster, setPoster] = useState("");
	const [backdrop, setBackdrop] = useState("");
	const [tmdbId, setTmdbId] = useState<number | undefined>(undefined);
	const [imdbId, setImdbId] = useState<string | undefined>(undefined);
	const [tmdbPosterPath, setTmdbPosterPath] = useState<string | undefined>(undefined);
	const [tmdbBackdropPath, setTmdbBackdropPath] = useState<string | undefined>(undefined);
	const [seasonsTotalText, setSeasonsTotalText] = useState("");
	const [episodesTotalText, setEpisodesTotalText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	// TMDB unified search state
	const hasTmdbKey = settings.tmdbApiKey.trim().length > 0;
	const [tmdbQuery, setTmdbQuery] = useState("");
	const [tmdbScope, setTmdbScope] = useState<"multi" | "movie" | "tv">("multi");
	const [tmdbSearching, setTmdbSearching] = useState(false);
	const [tmdbFetchingDetails, setTmdbFetchingDetails] = useState(false);
	const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
	const [tmdbSearchedOnce, setTmdbSearchedOnce] = useState(false);
	const [tmdbError, setTmdbError] = useState<string | null>(null);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const parsedYear = useMemo(() => {
		const num = Number(yearText.trim());
		return Number.isFinite(num) && num >= 1880 && num <= 2200 ? Math.round(num) : undefined;
	}, [yearText]);

	const previewPath = useMemo(
		() =>
			previewNewMediaPath(
				{ type, title: title.trim() || "Título", year: parsedYear },
				settings
			),
		[type, title, parsedYear, settings]
	);

	const handleTmdbSearch = async (): Promise<void> => {
		const q = tmdbQuery.trim();
		if (!q || !hasTmdbKey || tmdbSearching) return;
		setTmdbSearching(true);
		setTmdbError(null);
		setTmdbSearchedOnce(true);
		try {
			const res = await searchTmdb(q, settings, tmdbScope);
			setTmdbResults(res.slice(0, 8));
		} catch (err) {
			setTmdbResults([]);
			setTmdbError(err instanceof Error ? err.message : String(err));
		} finally {
			setTmdbSearching(false);
		}
	};

	const handleSelectTmdbResult = async (result: TmdbSearchResult): Promise<void> => {
		if (tmdbFetchingDetails) return;
		setTmdbFetchingDetails(true);
		setTmdbError(null);
		try {
			const details = await fetchTmdbDetails(result.tmdbId, result.mediaKind, settings);
			setTitle(details.title);
			setOriginalTitle(details.originalTitle ?? "");
			setTagline(details.tagline ?? "");
			setOverview(details.overview ?? "");
			setType(details.inferredType);
			setYearText(details.year ? String(details.year) : "");
			setRuntimeText(details.runtimeMin ? String(details.runtimeMin) : "");
			setGenresText(details.genres.join(", "));
			setDirectorsText(details.directors.join(", "));
			setCastText(details.cast.join(", "));
			setFranchise(details.franchise ?? "");
			setStreamingText(details.streamingServices.join(", "));
			setSeasonsTotalText(details.seasonsTotal ? String(details.seasonsTotal) : "");
			setEpisodesTotalText(details.episodesTotal ? String(details.episodesTotal) : "");
			setTmdbId(details.tmdbId);
			setImdbId(details.imdbId);
			setTmdbPosterPath(details.posterPath);
			setTmdbBackdropPath(details.backdropPath);
			setPoster(buildTmdbImageUrl(details.posterPath, "w500") ?? "");
			setBackdrop(buildTmdbImageUrl(details.backdropPath, "w1280") ?? "");
			setTmdbResults([]);
			setTmdbSearchedOnce(false);
			new Notice(t("tmdb.filledNotice"));
		} catch (err) {
			setTmdbError(err instanceof Error ? err.message : String(err));
		} finally {
			setTmdbFetchingDetails(false);
		}
	};

	const handleSubmit = async (e: React.FormEvent): Promise<void> => {
		e.preventDefault();
		if (!title.trim()) {
			setError(t("addModal.titleRequired"));
			return;
		}
		if (submitting) return;
		setError(null);
		setSubmitting(true);

		try {
			const today = getLocalTodayIso();
			const seasonsTotal = Number(seasonsTotalText.trim());
			const episodesTotal = Number(episodesTotalText.trim());
			const runtimeMin = Number(runtimeText.trim());

			let finalPoster = poster.trim() || undefined;
			let finalBackdrop = backdrop.trim() || undefined;

			// Download TMDB artwork locally when offline-first mode is enabled
			const defaultRemotePoster = buildTmdbImageUrl(tmdbPosterPath, "w500");
			const defaultRemoteBackdrop = buildTmdbImageUrl(tmdbBackdropPath, "w1280");
			const shouldDownloadPoster =
				Boolean(tmdbPosterPath) &&
				(!finalPoster || finalPoster === defaultRemotePoster);
			const shouldDownloadBackdrop =
				Boolean(tmdbBackdropPath) &&
				(!finalBackdrop || finalBackdrop === defaultRemoteBackdrop);

			if ((shouldDownloadPoster || shouldDownloadBackdrop) && settings.downloadAssetsLocally) {
				const downloaded = await resolveAndDownloadTmdbArtwork(
					app,
					{
						title: title.trim(),
						tmdbId,
						posterPath: shouldDownloadPoster ? tmdbPosterPath : undefined,
						backdropPath: shouldDownloadBackdrop ? tmdbBackdropPath : undefined,
					},
					settings
				);
				if (downloaded.poster) finalPoster = downloaded.poster;
				if (downloaded.backdrop) finalBackdrop = downloaded.backdrop;
			}

			const fields: MediaEditableFields = {
				type,
				title: title.trim(),
				originalTitle: originalTitle.trim() || undefined,
				tagline: tagline.trim() || undefined,
				overview: overview.trim() || undefined,
				year: parsedYear,
				runtimeMin:
					Number.isFinite(runtimeMin) && runtimeMin > 0
						? Math.round(runtimeMin)
						: undefined,
				status,
				favorite,
				rating,
				genres: genresText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				directors: directorsText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				cast: castText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				franchise: franchise.trim() || undefined,
				seasonsTotal:
					isEpisodicType(type) && Number.isFinite(seasonsTotal) && seasonsTotal > 0
						? Math.round(seasonsTotal)
						: undefined,
				episodesTotal:
					isEpisodicType(type) && Number.isFinite(episodesTotal) && episodesTotal > 0
						? Math.round(episodesTotal)
						: undefined,
				watchCount: status === "Assistido" ? 1 : 0,
				firstWatched: status === "Assistido" ? today : undefined,
				lastWatched: status === "Assistido" ? today : undefined,
				seenInCinema,
				owned: Boolean(mediaFormat && mediaFormat !== "Streaming"),
				mediaFormat: mediaFormat || undefined,
				streamingServices: streamingText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				tmdbId,
				imdbId,
				poster: finalPoster,
				backdrop: finalBackdrop,
				tags: [],
				notebookEnabled: false,
			};

			const created = await createMediaNote(app, fields, settings);
			new Notice(t("addModal.createdNotice", { path: created.path }));
			onCreated(created.path);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div className="cvh-modal cvh-add-modal" onClick={(e) => e.stopPropagation()}>
				<div className="cvh-modal-header">
					<div>
						<h2 className="cvh-modal-title">{t("addModal.title")}</h2>
						<p className="cvh-modal-subtitle">{t("addModal.subtitle")}</p>
					</div>
					<button type="button" className="cvh-icon-btn" onClick={onClose}>
						<CloseIcon size={16} />
					</button>
				</div>

				<div className="cvh-add-modal-scroll">
				{/* TMDB Unified Search Box */}
				{hasTmdbKey ? (
					<div className="cvh-tmdb-search-box">
						<div className="cvh-tmdb-search-head">
							<span className="cvh-panel-kicker">
								<SparklesIcon size={12} /> {t("tmdb.searchLabel")}
							</span>
							<div className="cvh-segmented-sm">
								{(["multi", "movie", "tv"] as const).map((sc) => (
									<button
										key={sc}
										type="button"
										className={`cvh-seg-btn ${tmdbScope === sc ? "is-active" : ""}`}
										onClick={() => setTmdbScope(sc)}
									>
										{sc === "multi"
											? t("tmdb.filterAll")
											: sc === "movie"
												? t("tmdb.filterMovie")
												: t("tmdb.filterTv")}
									</button>
								))}
							</div>
						</div>

						<div className="cvh-tmdb-search-row">
							<div className="cvh-search-box cvh-tmdb-search-input-wrap">
								<SearchIcon size={14} className="cvh-search-icon" />
								<input
									type="text"
									className="cvh-search-input"
									placeholder={t("tmdb.searchPlaceholder")}
									value={tmdbQuery}
									onChange={(e) => setTmdbQuery(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											void handleTmdbSearch();
										}
									}}
								/>
							</div>
							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								disabled={tmdbSearching || !tmdbQuery.trim()}
								onClick={() => void handleTmdbSearch()}
							>
								{tmdbSearching ? t("tmdb.searching") : t("tmdb.searchBtn")}
							</button>
						</div>

						{tmdbId !== undefined && (
							<div className="cvh-tmdb-filled-banner">
								<div className="cvh-tmdb-filled-left">
									{poster && (
										<img
											src={poster}
											alt=""
											className="cvh-tmdb-filled-thumb"
										/>
									)}
									<span className="cvh-pill cvh-pill-list-badge">
										<SparklesIcon size={11} />
										<span>
											{t("addModal.tmdbFilledBadge", { id: tmdbId })}
										</span>
									</span>
								</div>
								<button
									type="button"
									className="cvh-btn-ghost cvh-btn-xs"
									onClick={() => {
										setTmdbId(undefined);
										setImdbId(undefined);
										setTmdbPosterPath(undefined);
										setTmdbBackdropPath(undefined);
									}}
								>
									{t("addModal.tmdbClear")}
								</button>
							</div>
						)}

						{tmdbFetchingDetails && (
							<p className="cvh-muted">{t("tmdb.fetchingDetails")}</p>
						)}
						{tmdbError && <p className="cvh-error-text">{tmdbError}</p>}

						{tmdbResults.length > 0 && (
							<div className="cvh-tmdb-results-grid">
								{tmdbResults.map((res) => {
									const thumb = buildTmdbImageUrl(res.posterPath, "w185");
									return (
										<button
											key={`${res.mediaKind}-${res.tmdbId}`}
											type="button"
											className="cvh-tmdb-result-card"
											disabled={tmdbFetchingDetails}
											onClick={() => void handleSelectTmdbResult(res)}
										>
											<div className="cvh-tmdb-result-thumb">
												{thumb ? (
													<img src={thumb} alt={res.title} />
												) : (
													<span className="cvh-muted">?</span>
												)}
											</div>
											<div className="cvh-tmdb-result-meta">
												<span className="cvh-tmdb-result-title">
													{res.title}
												</span>
												<span className="cvh-muted">
													{mediaTypeLabel(res.inferredType)}
													{res.year ? ` · ${res.year}` : ""}
													{res.voteAverage
														? ` · ★ ${res.voteAverage.toFixed(1)}`
														: ""}
												</span>
											</div>
										</button>
									);
								})}
							</div>
						)}

						{tmdbSearchedOnce &&
							!tmdbSearching &&
							tmdbResults.length === 0 &&
							!tmdbError && <p className="cvh-muted">{t("tmdb.noResults")}</p>}
					</div>
				) : (
					<div className="cvh-tmdb-hint-bar">
						<span className="cvh-muted">{t("tmdb.notConfiguredHint")}</span>
						{onOpenSettings && (
							<button
								type="button"
								className="cvh-btn-ghost cvh-btn-xs"
								onClick={() => {
									onClose();
									onOpenSettings();
								}}
							>
								{t("tmdb.openSettings")}
							</button>
						)}
					</div>
				)}

				<form className="cvh-add-form" onSubmit={(e) => void handleSubmit(e)}>
					<div className="cvh-form-grid">
						<label className="cvh-field cvh-field-span2">
							<span>{t("detail.field.title")} *</span>
							<input
								type="text"
								autoFocus={!hasTmdbKey}
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.type")}</span>
							<select
								className="dropdown"
								value={type}
								onChange={(e) => setType(e.target.value as ConcreteMediaType)}
							>
								{CONCRETE_MEDIA_TYPES.map((tp) => (
									<option key={tp} value={tp}>
										{mediaTypeLabel(tp)}
									</option>
								))}
							</select>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.year")}</span>
							<input
								type="number"
								placeholder="2024"
								value={yearText}
								onChange={(e) => setYearText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.status")}</span>
							<select
								className="dropdown"
								value={status}
								onChange={(e) => setStatus(e.target.value as WatchStatus)}
							>
								{WATCH_STATUSES.map((st) => (
									<option key={st} value={st}>
										{statusLabel(st)}
									</option>
								))}
							</select>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.mediaFormat")}</span>
							<select
								className="dropdown"
								value={mediaFormat}
								onChange={(e) => setMediaFormat(e.target.value as MediaFormat | "")}
							>
								<option value="">{t("detail.noneFormat")}</option>
								{MEDIA_FORMATS.map((fmt) => (
									<option key={fmt} value={fmt}>
										{fmt}
									</option>
								))}
							</select>
						</label>

						{isEpisodicType(type) && (
							<>
								<label className="cvh-field">
									<span>{t("detail.field.seasonsTotal")}</span>
									<input
										type="number"
										min={1}
										value={seasonsTotalText}
										onChange={(e) => setSeasonsTotalText(e.target.value)}
										className="cvh-input"
									/>
								</label>
								<label className="cvh-field">
									<span>{t("detail.field.episodesTotal")}</span>
									<input
										type="number"
										min={1}
										value={episodesTotalText}
										onChange={(e) => setEpisodesTotalText(e.target.value)}
										className="cvh-input"
									/>
								</label>
							</>
						)}

						<label className="cvh-field">
							<span>{t("detail.field.genres")}</span>
							<input
								type="text"
								placeholder="Sci-Fi, Drama"
								value={genresText}
								onChange={(e) => setGenresText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.directors")}</span>
							<input
								type="text"
								value={directorsText}
								onChange={(e) => setDirectorsText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.streaming")}</span>
							<input
								type="text"
								placeholder="Netflix, MUBI"
								value={streamingText}
								onChange={(e) => setStreamingText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.runtime")}</span>
							<input
								type="number"
								min={1}
								value={runtimeText}
								onChange={(e) => setRuntimeText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field cvh-field-span2">
							<span>{t("detail.field.poster")}</span>
							<input
								type="text"
								placeholder="assets/posters/duna.jpg ou https://..."
								value={poster}
								onChange={(e) => setPoster(e.target.value)}
								className="cvh-input"
							/>
						</label>

						{overview && (
							<label className="cvh-field cvh-field-span2">
								<span>{t("detail.field.overview")}</span>
								<textarea
									rows={2}
									value={overview}
									onChange={(e) => setOverview(e.target.value)}
									className="cvh-textarea"
								/>
							</label>
						)}

						<div className="cvh-add-toggles-row cvh-field-span2">
							<label className="cvh-field cvh-field-check">
								<input
									type="checkbox"
									checked={favorite}
									onChange={(e) => setFavorite(e.target.checked)}
								/>
								<span>{t("detail.favorite")}</span>
							</label>
							<label className="cvh-field cvh-field-check">
								<input
									type="checkbox"
									checked={seenInCinema}
									onChange={(e) => setSeenInCinema(e.target.checked)}
								/>
								<span>{t("cinema.toggleLabel")}</span>
							</label>
						</div>
					</div>

					<div className="cvh-add-rating-box">
						<RatingEditor
							value={rating}
							mode={settings.ratingDisplayMode}
							showShortcuts={false}
							onChange={setRating}
						/>
					</div>

					<div className="cvh-path-preview">
						<span className="cvh-muted">{t("addModal.filePreview")}</span>
						<code>{previewPath}</code>
					</div>

					{error && <p className="cvh-error-text">{error}</p>}
				</form>
				</div>

				<div className="cvh-modal-footer cvh-add-modal-footer">
					<button
						type="button"
						className="cvh-btn-secondary"
						onClick={onClose}
						disabled={submitting}
					>
						{t("detail.cancel")}
					</button>
					<button
						type="button"
						className="cvh-btn-primary"
						disabled={submitting}
						onClick={() => {
							const form = document.querySelector<HTMLFormElement>(".cvh-add-form");
							form?.requestSubmit();
						}}
					>
						{submitting ? t("addModal.creating") : t("addModal.submit")}
					</button>
				</div>
			</div>
		</div>
	);
};
