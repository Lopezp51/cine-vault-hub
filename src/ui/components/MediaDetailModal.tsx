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
	type MediaItem,
	type WatchStatus,
} from "../../types/media";
import { mediaItemToEditable } from "../../data/normalize";
import { resolveCategoryTheme, CATEGORY_THEME_PALETTES } from "../../data/categoryTheme";
import { computeMediaProgressPercent } from "../../data/showcase";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { openMediaNoteInObsidian, updateMediaFrontmatter } from "../../data/mediaWriter";
import { useI18n } from "../../i18n/react";
import {
	CloseIcon,
	DiscIcon,
	EditIcon,
	ExternalLinkIcon,
	HeartIcon,
	MediaTypeIcon,
	NotebookIcon,
	StatusIcon,
} from "../icons/MediaIcons";
import { RatingEditor } from "./RatingControl";
import { MediaNotebookPanel } from "./MediaNotebookPanel";

export interface MediaDetailModalProps {
	app: App;
	item: MediaItem;
	allItems: MediaItem[];
	settings: CineVaultSettings;
	onClose: () => void;
	onSaved: () => void;
	onSelectItem: (next: MediaItem) => void;
}

function splitCsvInput(raw: string): string[] {
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

function parseOptionalNumber(raw: string): number | undefined {
	const cleaned = raw.trim().replace(",", ".");
	if (!cleaned) return undefined;
	const parsed = Number(cleaned);
	return Number.isFinite(parsed) ? parsed : undefined;
}

function getStatusSlug(status: WatchStatus): string {
	switch (status) {
		case "Assistindo":
			return "watching";
		case "Assistido":
			return "watched";
		case "Watchlist":
			return "watchlist";
		case "Em Dia":
			return "caughtup";
		case "Pausado":
			return "paused";
		case "Abandonado":
			return "dropped";
		case "Biblioteca":
			return "library";
	}
}

function formatShortDate(ms: number, locale: "pt-BR" | "en"): string {
	if (!ms) return "—";
	try {
		return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
			day: "2-digit",
			month: "short",
			year: "numeric",
		}).format(new Date(ms));
	} catch {
		return new Date(ms).toISOString().slice(0, 10);
	}
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
	app,
	item,
	allItems,
	settings,
	onClose,
	onSaved,
	onSelectItem,
}) => {
	const { t, locale, formatMoney, mediaTypeLabel, statusLabel } = useI18n();
	const [isEditing, setIsEditing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [draft, setDraft] = useState<MediaEditableFields>(() => mediaItemToEditable(item));

	const [genresText, setGenresText] = useState(() => item.genres.join(", "));
	const [directorsText, setDirectorsText] = useState(() => item.directors.join(", "));
	const [castText, setCastText] = useState(() => item.cast.join(", "));
	const [streamingText, setStreamingText] = useState(() => item.streamingServices.join(", "));
	const [tagsText, setTagsText] = useState(() => item.tags.join(", "));

	useEffect(() => {
		setDraft(mediaItemToEditable(item));
		setGenresText(item.genres.join(", "));
		setDirectorsText(item.directors.join(", "));
		setCastText(item.cast.join(", "));
		setStreamingText(item.streamingServices.join(", "));
		setTagsText(item.tags.join(", "));
	}, [item]);

	useEffect(() => {
		setIsEditing(false);
	}, [item.id]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") {
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const activeType = isEditing ? draft.type : item.type;
	const activeStatus = draft.status;
	const activeRating = draft.rating;
	const activeFavorite = draft.favorite;
	const activeOwned = draft.owned;
	const activeNotebook = draft.notebookEnabled;
	const palette = CATEGORY_THEME_PALETTES[activeType];

	const modalTheme = useMemo(
		() =>
			resolveCategoryTheme({
				enabled: settings.dynamicThemeEnabled,
				itemType: activeType,
				locale,
			}),
		[settings.dynamicThemeEnabled, activeType, locale]
	);

	const modalStyle = useMemo(
		() =>
			({
				...(modalTheme.active
					? {
							"--cvh-accent": modalTheme.accent,
							"--cvh-accent-fg": modalTheme.accentFg,
							"--cvh-accent-secondary": modalTheme.secondary,
						}
					: {}),
			}) as React.CSSProperties,
		[modalTheme]
	);

	const relatedFranchise = useMemo(() => {
		const f = (item.franchise ?? "").trim().toLowerCase();
		if (!f) return [];
		return allItems
			.filter(
				(other) =>
					other.id !== item.id && (other.franchise ?? "").trim().toLowerCase() === f
			)
			.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
	}, [allItems, item.franchise, item.id]);

	const episodic = isEpisodicType(activeType);
	const progressPct = episodic ? computeMediaProgressPercent(item) : null;

	const hasPhysicalSection =
		item.owned ||
		Boolean(item.mediaFormat && item.mediaFormat !== "Streaming") ||
		Boolean(item.edition) ||
		Boolean(item.store) ||
		Boolean(item.purchaseDate) ||
		item.pricePaid !== undefined ||
		item.priceOriginal !== undefined;

	const savings =
		item.priceOriginal !== undefined &&
		item.pricePaid !== undefined &&
		item.priceOriginal > item.pricePaid
			? item.priceOriginal - item.pricePaid
			: null;

	const updateField = <K extends keyof MediaEditableFields>(
		key: K,
		value: MediaEditableFields[K]
	): void => {
		setDraft((prev) => ({ ...prev, [key]: value }));
	};

	const todayIso = getLocalTodayIso();

	const quickSavePatch = async (patch: Partial<MediaEditableFields>): Promise<void> => {
		const nextDraft: MediaEditableFields = { ...draft, ...patch };
		setDraft(nextDraft);
		if (isEditing) return;

		setSaving(true);
		try {
			const nextFields: MediaEditableFields = {
				...mediaItemToEditable(item),
				...patch,
			};
			await updateMediaFrontmatter(app, item.filePath, nextFields);
			onSaved();
		} finally {
			setSaving(false);
		}
	};

	const handleStatusClick = (st: WatchStatus): void => {
		const patch: Partial<MediaEditableFields> = { status: st };
		if (st === "Assistido") {
			if (draft.watchCount <= 0) {
				patch.watchCount = 1;
			}
			if (!draft.lastWatched) {
				patch.lastWatched = todayIso;
			}
			if (!draft.firstWatched) {
				patch.firstWatched = draft.lastWatched || todayIso;
			}
		}
		void quickSavePatch(patch);
	};

	const handleSave = async (): Promise<void> => {
		if (saving) return;
		setSaving(true);
		try {
			const finalFields: MediaEditableFields = {
				...draft,
				genres: splitCsvInput(genresText),
				directors: splitCsvInput(directorsText),
				cast: splitCsvInput(castText),
				streamingServices: splitCsvInput(streamingText),
				tags: splitCsvInput(tagsText),
			};
			await updateMediaFrontmatter(app, item.filePath, finalFields);
			new Notice(t("detail.savedNotice"));
			setIsEditing(false);
			onSaved();
		} finally {
			setSaving(false);
		}
	};

	const handleCancelEdit = (): void => {
		setDraft(mediaItemToEditable(item));
		setGenresText(item.genres.join(", "));
		setDirectorsText(item.directors.join(", "));
		setCastText(item.cast.join(", "));
		setStreamingText(item.streamingServices.join(", "));
		setTagsText(item.tags.join(", "));
		setIsEditing(false);
	};

	const hasBackdrop = Boolean(item.backdropUrl);

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div
				className={`cvh-modal cvh-studio-modal ${modalTheme.active ? "has-dynamic-theme" : ""} ${hasBackdrop ? "has-cinema-backdrop" : ""}`}
				style={modalStyle}
				onClick={(e) => e.stopPropagation()}
			>
				{/* Cinematic Backdrop / Sleek Studio Topbar */}
				<header
					className={`cvh-studio-hero ${hasBackdrop ? "has-backdrop" : ""}`}
					style={
						hasBackdrop && item.backdropUrl
							? {
									backgroundImage: `linear-gradient(180deg, rgba(12,14,19,0.52) 0%, rgba(12,14,19,0.28) 42%, var(--background-primary) 100%), url("${item.backdropUrl}")`,
								}
							: {
									backgroundImage: `radial-gradient(ellipse 70% 120% at 15% 0%, ${palette.accent}1f, transparent 68%)`,
								}
					}
				>
					<div className="cvh-studio-hero-top">
						<div className="cvh-studio-breadcrumb">
							<MediaTypeIcon type={activeType} size={13} />
							<span>{mediaTypeLabel(activeType)}</span>
							<span className="cvh-crumb-sep">/</span>
							<span className="cvh-crumb-title">{item.title}</span>
							{isEditing && (
								<span className="cvh-mode-chip">{t("detail.editMode")}</span>
							)}
						</div>

						<div className="cvh-studio-actions">
							{!isEditing ? (
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-sm"
									onClick={() => setIsEditing(true)}
								>
									<EditIcon size={13} />
									<span>{t("detail.edit")}</span>
								</button>
							) : (
								<>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={handleCancelEdit}
										disabled={saving}
									>
										{t("detail.cancel")}
									</button>
									<button
										type="button"
										className="cvh-btn-primary cvh-btn-sm"
										onClick={() => void handleSave()}
										disabled={saving}
									>
										{saving ? t("detail.saving") : t("detail.save")}
									</button>
								</>
							)}
							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								onClick={() => void openMediaNoteInObsidian(app, item.filePath)}
							>
								<ExternalLinkIcon size={13} />
								<span>{t("detail.openNote")}</span>
							</button>
							<button
								type="button"
								className="cvh-icon-btn cvh-studio-close"
								title={t("detail.close")}
								onClick={onClose}
							>
								<CloseIcon size={16} />
							</button>
						</div>
					</div>
				</header>

				{/* 3-Column Cinema Editorial Workspace */}
				<div className="cvh-studio-body">
					<div className="cvh-studio-grid">
						{/* LEFT COLUMN: Pure 2:3 Poster Print + Compact Quick Switches */}
						<aside className="cvh-studio-left">
							<div className="cvh-studio-poster-frame">
								{item.posterUrl ? (
									<img
										src={item.posterUrl}
										alt={item.title}
										className="cvh-card-img"
									/>
								) : (
									<div
										className="cvh-poster-fallback cvh-studio-poster-fallback"
										style={{
											background: `radial-gradient(circle at 28% 18%, ${palette.accent}33 0%, transparent 62%), linear-gradient(165deg, var(--background-secondary) 0%, #101116 100%)`,
										}}
									>
										<div className="cvh-poster-fallback-frame">
											<span className="cvh-poster-fallback-kicker">
												<MediaTypeIcon type={activeType} size={13} />
												<span>{mediaTypeLabel(activeType)}</span>
											</span>
											<span className="cvh-studio-fallback-title">
												{item.title}
											</span>
											<span className="cvh-poster-fallback-foot">
												{item.year ?? ""}
											</span>
										</div>
									</div>
								)}
							</div>

							<div className="cvh-quick-switches">
								<button
									type="button"
									className={`cvh-switch-tile ${activeFavorite ? "is-fav-on" : ""}`}
									onClick={() => void quickSavePatch({ favorite: !activeFavorite })}
								>
									<span className="cvh-switch-tile-left">
										<HeartIcon filled={activeFavorite} size={15} />
										<span>{t("detail.favorite")}</span>
									</span>
									<span
										className={`cvh-pill-switch ${activeFavorite ? "is-on is-fav" : ""}`}
									/>
								</button>

								<button
									type="button"
									className={`cvh-switch-tile ${activeOwned ? "is-on" : ""}`}
									onClick={() => void quickSavePatch({ owned: !activeOwned })}
								>
									<span className="cvh-switch-tile-left">
										<DiscIcon size={15} />
										<span>{t("filters.ownedOnly")}</span>
									</span>
									<span
										className={`cvh-pill-switch ${activeOwned ? "is-on" : ""}`}
									/>
								</button>

								{settings.liveNotebookFeatureEnabled && (
									<button
										type="button"
										className={`cvh-switch-tile ${activeNotebook ? "is-on" : ""}`}
										onClick={() =>
											void quickSavePatch({ notebookEnabled: !activeNotebook })
										}
									>
										<span className="cvh-switch-tile-left">
											<NotebookIcon size={15} />
											<span>{t("detail.section.notebook")}</span>
										</span>
										<span
											className={`cvh-pill-switch ${activeNotebook ? "is-on" : ""}`}
										/>
									</button>
								)}
							</div>
						</aside>

						{/* CENTER COLUMN: Editorial Header, Status & 5-Star Rating, Progress, Physical, Related */}
						<main className="cvh-studio-center">
							{/* Editorial Title, Byline, Tagline & Synopsis */}
							<section className="cvh-editorial-header">
								{!isEditing ? (
									<>
										<div className="cvh-editorial-title-line">
											<h2 className="cvh-editorial-h2">{item.title}</h2>
											{item.year && (
												<span className="cvh-editorial-year">
													{item.year}
												</span>
											)}
										</div>

										{item.originalTitle && item.originalTitle !== item.title && (
											<p className="cvh-editorial-original">
												{item.originalTitle}
											</p>
										)}

										<div className="cvh-editorial-byline">
											{item.directors.length > 0 && (
												<span>
													{t("detail.directedBy", {
														names: item.directors.join(", "),
													})}
												</span>
											)}
											{item.runtimeMin && (
												<span>
													{t("card.runtimeMin", {
														min: item.runtimeMin,
													})}
												</span>
											)}
											{item.franchise && (
												<span className="cvh-byline-accent">
													{item.franchise}
												</span>
											)}
										</div>

										{item.tagline && (
											<p className="cvh-editorial-tagline">
												“{item.tagline}”
											</p>
										)}

										{item.overview && (
											<p className="cvh-editorial-overview">
												{item.overview}
											</p>
										)}

										{item.genres.length > 0 && (
											<div className="cvh-chip-list">
												{item.genres.map((g) => (
													<span key={g} className="cvh-genre-tag">
														{g}
													</span>
												))}
											</div>
										)}

										{item.cast.length > 0 && (
											<div className="cvh-meta-inline">
												<span className="cvh-meta-label">
													{t("detail.field.cast")}:
												</span>
												<span className="cvh-meta-val">
													{item.cast.join(", ")}
												</span>
											</div>
										)}
									</>
								) : (
									<div className="cvh-panel-box">
										<div className="cvh-form-grid">
											<label className="cvh-field cvh-field-span2">
												<span>{t("detail.field.title")}</span>
												<input
													type="text"
													value={draft.title}
													onChange={(e) =>
														updateField("title", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.originalTitle")}</span>
												<input
													type="text"
													value={draft.originalTitle ?? ""}
													onChange={(e) =>
														updateField("originalTitle", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.type")}</span>
												<select
													className="dropdown"
													value={draft.type}
													onChange={(e) =>
														updateField(
															"type",
															e.target.value as ConcreteMediaType
														)
													}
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
													value={draft.year ?? ""}
													onChange={(e) =>
														updateField(
															"year",
															parseOptionalNumber(e.target.value)
														)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.runtime")}</span>
												<input
													type="number"
													value={draft.runtimeMin ?? ""}
													onChange={(e) =>
														updateField(
															"runtimeMin",
															parseOptionalNumber(e.target.value)
														)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field cvh-field-span2">
												<span>{t("detail.field.tagline")}</span>
												<input
													type="text"
													value={draft.tagline ?? ""}
													onChange={(e) =>
														updateField("tagline", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field cvh-field-span2">
												<span>{t("detail.field.overview")}</span>
												<textarea
													rows={3}
													value={draft.overview ?? ""}
													onChange={(e) =>
														updateField("overview", e.target.value)
													}
													className="cvh-textarea"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.directors")}</span>
												<input
													type="text"
													value={directorsText}
													onChange={(e) =>
														setDirectorsText(e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.franchise")}</span>
												<input
													type="text"
													value={draft.franchise ?? ""}
													onChange={(e) =>
														updateField("franchise", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field cvh-field-span2">
												<span>{t("detail.field.genres")}</span>
												<input
													type="text"
													value={genresText}
													onChange={(e) => setGenresText(e.target.value)}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field cvh-field-span2">
												<span>{t("detail.field.cast")}</span>
												<input
													type="text"
													value={castText}
													onChange={(e) => setCastText(e.target.value)}
													className="cvh-input"
												/>
											</label>
										</div>
									</div>
								)}
							</section>

							{/* STATUS & RATING — Integrated surface (no nested double borders) */}
							<section className="cvh-panel-box cvh-tracking-box">
								<div className="cvh-panel-head-row">
									<span className="cvh-panel-kicker">
										{t("detail.statusAndRating")}
									</span>
									<span className="cvh-panel-kicker">{t("detail.tracking")}</span>
								</div>

								{/* Status Segmented Strip */}
								<div className="cvh-status-strip" role="group">
									{WATCH_STATUSES.map((st) => {
										const isActive = activeStatus === st;
										const slug = getStatusSlug(st);
										return (
											<button
												key={st}
												type="button"
												aria-pressed={isActive}
												className={`cvh-status-seg is-${slug} ${isActive ? "is-active" : ""}`}
												onClick={() => handleStatusClick(st)}
											>
												<StatusIcon status={st} size={13} />
												<span>{statusLabel(st)}</span>
											</button>
										);
									})}
								</div>

								{/* Seamless 5-Star Boxed Rating Widget */}
								<RatingEditor
									value={activeRating}
									mode={settings.ratingDisplayMode}
									readOnly={false}
									showShortcuts={isEditing}
									onChange={(val) => void quickSavePatch({ rating: val })}
								/>

								{/* Watch Dates & Watch Count */}
								{!isEditing ? (
									(draft.firstWatched ||
										draft.lastWatched ||
										draft.watchCount > 0) && (
										<div className="cvh-dates-summary-row">
											{draft.firstWatched && (
												<div className="cvh-meta-item">
													<span className="cvh-panel-kicker">
														{t("detail.field.firstWatched")}
													</span>
													<span className="cvh-meta-val">
														{draft.firstWatched}
													</span>
												</div>
											)}
											{draft.lastWatched && (
												<div className="cvh-meta-item">
													<span className="cvh-panel-kicker">
														{t("detail.field.lastWatched")}
													</span>
													<span className="cvh-meta-val">
														{draft.lastWatched}
													</span>
												</div>
											)}
											{draft.watchCount > 0 && (
												<div className="cvh-meta-item">
													<span className="cvh-panel-kicker">
														{t("detail.field.watchCount")}
													</span>
													<span className="cvh-meta-val">
														{draft.watchCount}×
													</span>
												</div>
											)}
										</div>
									)
								) : (
									<div className="cvh-dates-edit-grid">
										<label className="cvh-field">
											<span>{t("detail.field.firstWatched")}</span>
											<div className="cvh-input-with-btn">
												<input
													type="date"
													value={draft.firstWatched ?? ""}
													onChange={(e) =>
														updateField("firstWatched", e.target.value)
													}
													className="cvh-input"
												/>
												<button
													type="button"
													className="cvh-btn-secondary cvh-btn-xs"
													onClick={() =>
														updateField("firstWatched", todayIso)
													}
												>
													{t("detail.today")}
												</button>
											</div>
										</label>
										<label className="cvh-field">
											<span>{t("detail.field.lastWatched")}</span>
											<div className="cvh-input-with-btn">
												<input
													type="date"
													value={draft.lastWatched ?? ""}
													onChange={(e) =>
														updateField("lastWatched", e.target.value)
													}
													className="cvh-input"
												/>
												<button
													type="button"
													className="cvh-btn-secondary cvh-btn-xs"
													onClick={() =>
														updateField("lastWatched", todayIso)
													}
												>
													{t("detail.today")}
												</button>
											</div>
										</label>
										<label className="cvh-field">
											<span>{t("detail.field.watchCount")}</span>
											<input
												type="number"
												min={0}
												value={draft.watchCount}
												onChange={(e) =>
													updateField(
														"watchCount",
														Math.max(0, Number(e.target.value) || 0)
													)
												}
												className="cvh-input"
											/>
										</label>
									</div>
								)}
							</section>

							{/* Series / Anime Episode Progress */}
							{episodic &&
								(isEditing ||
									item.seasonsTotal ||
									item.seasonsWatched ||
									item.episodesTotal ||
									item.episodesWatched) && (
									<section className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("detail.section.progress")}
										</span>
										{!isEditing ? (
											<div className="cvh-progress-summary">
												<div className="cvh-meta-grid">
													{(item.seasonsWatched !== undefined ||
														item.seasonsTotal !== undefined) && (
														<div className="cvh-meta-item">
															<span className="cvh-meta-label">
																{t("detail.field.seasonsWatched")}
															</span>
															<span className="cvh-meta-val">
																{item.seasonsWatched ?? 0}
																{item.seasonsTotal
																	? ` / ${item.seasonsTotal}`
																	: ""}
															</span>
														</div>
													)}
													{(item.episodesWatched !== undefined ||
														item.episodesTotal !== undefined) && (
														<div className="cvh-meta-item">
															<span className="cvh-meta-label">
																{t("detail.field.episodesWatched")}
															</span>
															<span className="cvh-meta-val">
																{item.episodesWatched ?? 0}
																{item.episodesTotal
																	? ` / ${item.episodesTotal}`
																	: ""}
															</span>
														</div>
													)}
												</div>
												{progressPct !== null && (
													<div className="cvh-progress-track">
														<div
															className="cvh-progress-fill"
															style={{ width: `${progressPct}%` }}
														/>
													</div>
												)}
											</div>
										) : (
											<div className="cvh-form-grid">
												<label className="cvh-field">
													<span>{t("detail.field.seasonsWatched")}</span>
													<input
														type="number"
														min={0}
														value={draft.seasonsWatched ?? ""}
														onChange={(e) =>
															updateField(
																"seasonsWatched",
																parseOptionalNumber(e.target.value)
															)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.seasonsTotal")}</span>
													<input
														type="number"
														min={0}
														value={draft.seasonsTotal ?? ""}
														onChange={(e) =>
															updateField(
																"seasonsTotal",
																parseOptionalNumber(e.target.value)
															)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.episodesWatched")}</span>
													<input
														type="number"
														min={0}
														value={draft.episodesWatched ?? ""}
														onChange={(e) =>
															updateField(
																"episodesWatched",
																parseOptionalNumber(e.target.value)
															)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.episodesTotal")}</span>
													<input
														type="number"
														min={0}
														value={draft.episodesTotal ?? ""}
														onChange={(e) =>
															updateField(
																"episodesTotal",
																parseOptionalNumber(e.target.value)
															)
														}
														className="cvh-input"
													/>
												</label>
											</div>
										)}
									</section>
								)}

							{/* Physical Media & Spending (conditional in View mode) */}
							{(isEditing || hasPhysicalSection) && (
								<section className="cvh-panel-box">
									<span className="cvh-panel-kicker">
										{t("detail.section.physical")}
									</span>
									{!isEditing ? (
										<div className="cvh-meta-grid">
											{item.mediaFormat && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.mediaFormat")}
													</span>
													<span className="cvh-meta-val">
														{item.mediaFormat}
													</span>
												</div>
											)}
											{item.edition && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.edition")}
													</span>
													<span className="cvh-meta-val">
														{item.edition}
													</span>
												</div>
											)}
											{item.store && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.store")}
													</span>
													<span className="cvh-meta-val">
														{item.store}
													</span>
												</div>
											)}
											{item.purchaseDate && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.purchaseDate")}
													</span>
													<span className="cvh-meta-val">
														{item.purchaseDate}
													</span>
												</div>
											)}
											{item.pricePaid !== undefined && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.pricePaid")}
													</span>
													<span className="cvh-meta-val">
														{formatMoney(item.pricePaid)}
													</span>
												</div>
											)}
											{item.priceOriginal !== undefined && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.priceOriginal")}
													</span>
													<span className="cvh-meta-val">
														{formatMoney(item.priceOriginal)}
													</span>
												</div>
											)}
											{savings !== null && (
												<div className="cvh-meta-item">
													<span className="cvh-meta-label">
														{t("detail.field.savings")}
													</span>
													<span className="cvh-meta-val cvh-text-positive">
														{formatMoney(savings)}
													</span>
												</div>
											)}
										</div>
									) : (
										<div className="cvh-form-grid">
											<label className="cvh-field">
												<span>{t("detail.field.mediaFormat")}</span>
												<select
													className="dropdown"
													value={draft.mediaFormat ?? ""}
													onChange={(e) =>
														updateField(
															"mediaFormat",
															(e.target.value || undefined) as
																| MediaFormat
																| undefined
														)
													}
												>
													<option value="">
														{t("detail.noneFormat")}
													</option>
													{MEDIA_FORMATS.map((fmt) => (
														<option key={fmt} value={fmt}>
															{fmt}
														</option>
													))}
												</select>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.edition")}</span>
												<input
													type="text"
													value={draft.edition ?? ""}
													onChange={(e) =>
														updateField("edition", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.store")}</span>
												<input
													type="text"
													value={draft.store ?? ""}
													onChange={(e) =>
														updateField("store", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.purchaseDate")}</span>
												<input
													type="date"
													value={draft.purchaseDate ?? ""}
													onChange={(e) =>
														updateField("purchaseDate", e.target.value)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.pricePaid")}</span>
												<input
													type="number"
													step="0.01"
													min={0}
													value={draft.pricePaid ?? ""}
													onChange={(e) =>
														updateField(
															"pricePaid",
															parseOptionalNumber(e.target.value)
														)
													}
													className="cvh-input"
												/>
											</label>
											<label className="cvh-field">
												<span>{t("detail.field.priceOriginal")}</span>
												<input
													type="number"
													step="0.01"
													min={0}
													value={draft.priceOriginal ?? ""}
													onChange={(e) =>
														updateField(
															"priceOriginal",
															parseOptionalNumber(e.target.value)
														)
													}
													className="cvh-input"
												/>
											</label>
										</div>
									)}
								</section>
							)}

							{/* Related titles in the same franchise */}
							{relatedFranchise.length > 0 && (
								<section className="cvh-panel-box">
									<div className="cvh-panel-head-row">
										<span className="cvh-panel-kicker">
											{t("detail.relatedFranchise")} ({item.franchise})
										</span>
										<span className="cvh-muted">{relatedFranchise.length}</span>
									</div>
									<div className="cvh-related-strip">
										{relatedFranchise.map((rel) => (
											<button
												key={rel.id}
												type="button"
												className="cvh-related-chip"
												onClick={() => onSelectItem(rel)}
											>
												<span>{rel.title}</span>
												{rel.year && (
													<span className="cvh-muted">({rel.year})</span>
												)}
											</button>
										))}
									</div>
								</section>
							)}

							{/* Live Notebook (opt-in globally + per note) */}
							{settings.liveNotebookFeatureEnabled &&
								activeNotebook &&
								!isEditing && (
									<section className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("detail.section.notebook")}
										</span>
										<MediaNotebookPanel
											app={app}
											item={item}
											settings={settings}
										/>
									</section>
								)}
						</main>

						{/* RIGHT COLUMN: Single Unified Hairline Inspector (less border clutter) */}
						<aside className="cvh-studio-right">
							<div className="cvh-inspector-card">
								<div className="cvh-inspector-section">
									<span className="cvh-panel-kicker">
										{t("detail.field.streaming")}
									</span>
									{!isEditing ? (
										item.streamingServices.length > 0 ? (
											<div className="cvh-chip-list">
												{item.streamingServices.map((svc) => (
													<span
														key={svc}
														className="cvh-pill cvh-pill-subtle"
													>
														{svc}
													</span>
												))}
											</div>
										) : (
											<span className="cvh-muted">
												{t("detail.noStreaming")}
											</span>
										)
									) : (
										<input
											type="text"
											value={streamingText}
											placeholder="Netflix, Prime Video, Max..."
											onChange={(e) => setStreamingText(e.target.value)}
											className="cvh-input"
										/>
									)}
								</div>

								<div className="cvh-inspector-section">
									<span className="cvh-panel-kicker">
										{t("detail.field.tags")}
									</span>
									{!isEditing ? (
										item.tags.length > 0 ? (
											<div className="cvh-chip-list">
												{item.tags.map((tg) => (
													<span
														key={tg}
														className="cvh-pill cvh-pill-subtle"
													>
														#{tg}
													</span>
												))}
											</div>
										) : (
											<span className="cvh-muted">{t("detail.noTags")}</span>
										)
									) : (
										<input
											type="text"
											value={tagsText}
											placeholder="sci-fi, rewatch..."
											onChange={(e) => setTagsText(e.target.value)}
											className="cvh-input"
										/>
									)}
								</div>

								<div className="cvh-inspector-section">
									<span className="cvh-panel-kicker">
										{t("detail.sourcesAndLinks")}
									</span>
									{!isEditing ? (
										item.letterboxdUri || item.tmdbId || item.imdbId ? (
											<div className="cvh-links-stack">
												{item.letterboxdUri && (
													<a
														href={item.letterboxdUri}
														target="_blank"
														rel="noopener noreferrer"
														className="cvh-source-link"
													>
														<span>Letterboxd</span>
														<ExternalLinkIcon size={12} />
													</a>
												)}
												{item.tmdbId && (
													<a
														href={`https://www.themoviedb.org/${episodic ? "tv" : "movie"}/${item.tmdbId}`}
														target="_blank"
														rel="noopener noreferrer"
														className="cvh-source-link"
													>
														<span>TMDB · {item.tmdbId}</span>
														<ExternalLinkIcon size={12} />
													</a>
												)}
												{item.imdbId && (
													<a
														href={`https://www.imdb.com/title/${item.imdbId}`}
														target="_blank"
														rel="noopener noreferrer"
														className="cvh-source-link"
													>
														<span>IMDb · {item.imdbId}</span>
														<ExternalLinkIcon size={12} />
													</a>
												)}
											</div>
										) : (
											<span className="cvh-muted">{t("detail.noLinks")}</span>
										)
									) : (
										<details className="cvh-advanced-details" open>
											<summary>{t("detail.advanced")}</summary>
											<div className="cvh-advanced-stack">
												<label className="cvh-field">
													<span>{t("detail.field.poster")}</span>
													<input
														type="text"
														value={draft.poster ?? ""}
														onChange={(e) =>
															updateField("poster", e.target.value)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.backdrop")}</span>
													<input
														type="text"
														value={draft.backdrop ?? ""}
														onChange={(e) =>
															updateField("backdrop", e.target.value)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.letterboxdUri")}</span>
													<input
														type="text"
														value={draft.letterboxdUri ?? ""}
														onChange={(e) =>
															updateField(
																"letterboxdUri",
																e.target.value
															)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.tmdbId")}</span>
													<input
														type="number"
														value={draft.tmdbId ?? ""}
														onChange={(e) =>
															updateField(
																"tmdbId",
																parseOptionalNumber(e.target.value)
															)
														}
														className="cvh-input"
													/>
												</label>
												<label className="cvh-field">
													<span>{t("detail.field.imdbId")}</span>
													<input
														type="text"
														value={draft.imdbId ?? ""}
														onChange={(e) =>
															updateField("imdbId", e.target.value)
														}
														className="cvh-input"
													/>
												</label>
											</div>
										</details>
									)}
								</div>

								<div className="cvh-inspector-section">
									<span className="cvh-panel-kicker">
										{t("detail.datesAndFile")}
									</span>
									<div className="cvh-file-dates">
										<div className="cvh-kv-row">
											<span className="cvh-muted">
												{t("detail.fileAdded")}
											</span>
											<span>{formatShortDate(item.ctime, locale)}</span>
										</div>
										<div className="cvh-kv-row">
											<span className="cvh-muted">
												{t("detail.fileUpdated")}
											</span>
											<span>{formatShortDate(item.mtime, locale)}</span>
										</div>
									</div>
									<code className="cvh-file-path-code" title={item.filePath}>
										{item.filePath}
									</code>
								</div>
							</div>
						</aside>
					</div>
				</div>
			</div>
		</div>
	);
};
