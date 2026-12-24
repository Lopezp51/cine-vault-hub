import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import {
	CINEMA_FORMATS,
	CONCRETE_MEDIA_TYPES,
	MEDIA_ENTRY_TYPES,
	MEDIA_FORMATS,
	WATCH_STATUSES,
	isEpisodicType,
	type CineVaultSettings,
	type ConcreteMediaEntryType,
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
import {
	buildEpisodeDeltaPatch,
	formatParentMediaWikilink,
	getChildrenForParent,
	isChildEntry,
	resolveParentMedia,
} from "../../data/seriesTracker";
import {
	addItemToListEntries,
	isItemInListLinks,
	removeItemFromListEntries,
	type CuratedList,
} from "../../data/curatedLists";
import {
	deleteMediaNote,
	openMediaNoteInObsidian,
	openObsidianLocalGraphForNote,
	saveCuratedListNote,
	updateMediaFrontmatter,
} from "../../data/mediaWriter";
import {
	buildTmdbImageUrl,
	mergeTmdbIntoEditable,
	type TmdbImageKind,
	type TmdbMediaKind,
	type TmdbSearchResult,
} from "../../data/tmdbNormalize";
import { resolveAndDownloadTmdbArtwork } from "../../data/posterDownloader";
import { fetchTmdbDetails, searchTmdb } from "../../providers/tmdbProvider";
import { useI18n } from "../../i18n/react";
import {
	CalendarIcon,
	CloseIcon,
	DiscIcon,
	EditIcon,
	ExternalLinkIcon,
	HeartIcon,
	ImageIcon,
	LayersIcon,
	ListIcon,
	MediaTypeIcon,
	NetworkIcon,
	NotebookIcon,
	PlusIcon,
	RefreshIcon,
	RepeatIcon,
	SparklesIcon,
	StatusIcon,
	TicketIcon,
	TrashIcon,
} from "../icons/MediaIcons";
import { RatingBadge, RatingEditor } from "./RatingControl";
import { MediaNotebookPanel } from "./MediaNotebookPanel";
import { LogSessionModal } from "./LogSessionModal";
import { TmdbArtworkPickerModal } from "./TmdbArtworkPickerModal";

export interface MediaDetailModalProps {
	app: App;
	item: MediaItem;
	allItems: MediaItem[];
	curatedLists?: CuratedList[];
	settings: CineVaultSettings;
	onClose: () => void;
	onSaved: () => void;
	onDeleted?: (filePath: string) => void;
	onPatchItem?: (filePath: string, patch: Partial<MediaEditableFields>) => void;
	onSelectItem: (next: MediaItem) => void;
	onExploreFranchise?: (franchise: string) => void;
	onListsChanged?: () => Promise<void>;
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

function formatIsoDate(iso: string | undefined, locale: "pt-BR" | "en"): string {
	if (!iso) return "—";
	const clean = iso.trim();
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
	if (!match) return clean;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const localDate = new Date(year, month - 1, day);
	if (Number.isNaN(localDate.getTime())) return clean;
	try {
		return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
			day: "2-digit",
			month: "short",
			year: "numeric",
		}).format(localDate);
	} catch {
		return clean;
	}
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
	app,
	item,
	allItems,
	curatedLists = [],
	settings,
	onClose,
	onSaved,
	onDeleted,
	onPatchItem,
	onSelectItem,
	onExploreFranchise,
	onListsChanged,
}) => {
	const { t, locale, formatMoney, mediaTypeLabel, statusLabel } = useI18n();
	const [isEditing, setIsEditing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [confirmingDelete, setConfirmingDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [draft, setDraft] = useState<MediaEditableFields>(() => mediaItemToEditable(item));

	const [genresText, setGenresText] = useState(() => item.genres.join(", "));
	const [directorsText, setDirectorsText] = useState(() => item.directors.join(", "));
	const [castText, setCastText] = useState(() => item.cast.join(", "));
	const [streamingText, setStreamingText] = useState(() => item.streamingServices.join(", "));
	const [tagsText, setTagsText] = useState(() => item.tags.join(", "));

	// Individual TMDB enrichment panel state
	const hasTmdbKey = settings.tmdbApiKey.trim().length > 0;
	const [showTmdbPanel, setShowTmdbPanel] = useState(false);
	const [tmdbLoading, setTmdbLoading] = useState(false);
	const [tmdbApplying, setTmdbApplying] = useState(false);
	const [tmdbCandidates, setTmdbCandidates] = useState<TmdbSearchResult[]>([]);
	const [tmdbOverwrite, setTmdbOverwrite] = useState(false);
	const [tmdbError, setTmdbError] = useState<string | null>(null);
	const [showLogSession, setShowLogSession] = useState(false);
	const [showListPicker, setShowListPicker] = useState(false);
	const [artworkPickerTab, setArtworkPickerTab] = useState<TmdbImageKind | null>(null);
	const [backdropFailed, setBackdropFailed] = useState(false);
	const [parentQuery, setParentQuery] = useState("");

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
		setConfirmingDelete(false);
		setDeleting(false);
		setShowTmdbPanel(false);
		setShowLogSession(false);
		setShowListPicker(false);
		setArtworkPickerTab(null);
		setBackdropFailed(false);
		setParentQuery("");
		setTmdbCandidates([]);
		setTmdbError(null);
	}, [item.id]);

	useEffect(() => {
		setBackdropFailed(false);
	}, [item.backdropUrl]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") {
				if (showLogSession || artworkPickerTab !== null) return;
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, showLogSession, artworkPickerTab]);

	const activeType = isEditing ? draft.type : item.type;
	const activeStatus = draft.status;
	const activeRating = draft.rating;
	const activeFavorite = draft.favorite;
	const activeOwned = draft.owned;
	const activeCinema = Boolean(draft.seenInCinema);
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
				"--cvh-studio-banner-height": `${settings.modalBannerHeightPx ?? 220}px`,
				...(modalTheme.active
					? {
							"--cvh-accent": modalTheme.accent,
							"--cvh-accent-fg": modalTheme.accentFg,
							"--cvh-accent-secondary": modalTheme.secondary,
						}
					: {}),
			}) as React.CSSProperties,
		[modalTheme, settings.modalBannerHeightPx]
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

	const activeParentRef = isEditing ? draft.parentMedia : item.parentMedia;
	const activeEntryType = isEditing ? draft.entryType : item.entryType;
	const activeSeasonNumber = isEditing ? draft.seasonNumber : item.seasonNumber;
	const isChild = isChildEntry({ entryType: activeEntryType, parentMedia: activeParentRef });

	const resolvedParent = useMemo(
		() =>
			resolveParentMedia(
				{ parentMedia: activeParentRef, filePath: item.filePath },
				allItems
			),
		[activeParentRef, item.filePath, allItems]
	);

	const linkedChildren = useMemo(
		() => getChildrenForParent(item, allItems),
		[item, allItems]
	);

	const watchedChildrenCount = useMemo(
		() =>
			linkedChildren.filter(
				(child) => child.status === "Assistido" || child.status === "Em Dia"
			).length,
		[linkedChildren]
	);

	const parentCandidates = useMemo(() => {
		const q = parentQuery
			.normalize("NFD")
			.replace(/[\u0300-\u036f]/g, "")
			.toLowerCase()
			.trim();
		if (!q) return [];
		return allItems
			.filter((candidate) => {
				if (candidate.filePath === item.filePath) return false;
				if (isChildEntry(candidate)) return false;
				const hay = `${candidate.title} ${candidate.originalTitle ?? ""} ${candidate.fileName}`
					.normalize("NFD")
					.replace(/[\u0300-\u036f]/g, "")
					.toLowerCase();
				return hay.includes(q);
			})
			.slice(0, 8);
	}, [parentQuery, allItems, item.filePath]);

	const formatChildEntryBadge = (
		entryType: ConcreteMediaEntryType | undefined,
		seasonNumber: number | undefined
	): string => {
		if (entryType === "season" && seasonNumber !== undefined && seasonNumber > 0) {
			return `S${seasonNumber}`;
		}
		if (entryType) {
			return t(`hierarchy.entryType.${entryType}`);
		}
		if (seasonNumber !== undefined && seasonNumber > 0) {
			return `S${seasonNumber}`;
		}
		return t("hierarchy.entryType.season");
	};

	const episodic = isEpisodicType(activeType);
	const progressPct = episodic ? computeMediaProgressPercent(item) : null;

	const hasPhysicalSection =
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

		// Apply optimistic patch immediately so status/star/toggle clicks feel instantaneous
		onPatchItem?.(item.filePath, patch);

		try {
			await updateMediaFrontmatter(app, item.filePath, nextDraft);
			if (!onPatchItem) onSaved();
		} catch {
			onSaved();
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

	const handleEpisodeDelta = (delta: number): void => {
		const patch = buildEpisodeDeltaPatch(item, delta, todayIso);
		if (Object.keys(patch).length === 0) return;
		if (patch.status === "Assistido" && item.status !== "Assistido") {
			new Notice(t("series.completedNotice", { title: item.title }));
		}
		void quickSavePatch(patch);
	};

	const itemLists = useMemo(
		() => curatedLists.filter((list) => isItemInListLinks(list.itemLinks, item)),
		[curatedLists, item]
	);

	const handleToggleListMembership = async (list: CuratedList): Promise<void> => {
		const alreadyIn = isItemInListLinks(list.itemLinks, item);
		const nextEntries = alreadyIn
			? removeItemFromListEntries(list.entries, item)
			: addItemToListEntries(list.entries, item);

		await saveCuratedListNote(app, list.filePath, {
			title: list.title,
			description: list.description,
			mode: list.mode,
			itemLinks: nextEntries.map((e) => e.link),
			entries: nextEntries,
		});
		await onListsChanged?.();
		new Notice(
			alreadyIn
				? t("lists.removedFromListNotice", { title: item.title, list: list.title })
				: t("lists.addedToListNotice", { title: item.title, list: list.title })
		);
	};

	const handleCopyFilePath = (): void => {
		if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
			void navigator.clipboard.writeText(item.filePath).then(() => {
				new Notice(t("detail.pathCopied"));
			});
		}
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
			onPatchItem?.(item.filePath, finalFields);
			new Notice(t("detail.savedNotice"));
			setIsEditing(false);
			if (!onPatchItem) onSaved();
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
		setConfirmingDelete(false);
		setIsEditing(false);
	};

	const handleDeleteNote = async (): Promise<void> => {
		if (deleting || saving) return;
		if (!confirmingDelete) {
			setConfirmingDelete(true);
			return;
		}
		setDeleting(true);
		try {
			const trashed = await deleteMediaNote(app, item.filePath);
			if (trashed) {
				new Notice(t("detail.deletedNotice", { title: item.title }));
				onDeleted?.(item.filePath);
				if (!onDeleted) {
					onSaved();
					onClose();
				}
			}
		} finally {
			setDeleting(false);
			setConfirmingDelete(false);
		}
	};

	const runTmdbSearchForCurrentItem = async (): Promise<void> => {
		if (!hasTmdbKey) return;
		setTmdbLoading(true);
		setTmdbError(null);
		try {
			const query = item.originalTitle?.trim() || item.title.trim();
			const scope = episodic ? "tv" : "movie";
			let res = await searchTmdb(query, settings, scope, item.year);
			if (res.length === 0) {
				res = await searchTmdb(query, settings, "multi");
			}
			setTmdbCandidates(res.slice(0, 6));
		} catch (err) {
			setTmdbError(err instanceof Error ? err.message : String(err));
		} finally {
			setTmdbLoading(false);
		}
	};

	const handleToggleTmdbPanel = (): void => {
		if (showTmdbPanel) {
			setShowTmdbPanel(false);
			return;
		}
		setShowTmdbPanel(true);
		if (!item.tmdbId && tmdbCandidates.length === 0) {
			void runTmdbSearchForCurrentItem();
		}
	};

	const applyTmdbEnrichment = async (
		targetId: number,
		mediaKind: TmdbMediaKind
	): Promise<void> => {
		if (tmdbApplying) return;
		setTmdbApplying(true);
		setTmdbError(null);
		try {
			const details = await fetchTmdbDetails(targetId, mediaKind, settings);
			const artwork = await resolveAndDownloadTmdbArtwork(
				app,
				{
					title: item.title,
					tmdbId: details.tmdbId,
					posterPath: tmdbOverwrite || !item.poster ? details.posterPath : undefined,
					backdropPath:
						tmdbOverwrite || !item.backdrop ? details.backdropPath : undefined,
					overwrite: tmdbOverwrite,
				},
				settings
			);
			const merged = mergeTmdbIntoEditable(mediaItemToEditable(item), details, {
				localPosterPath: artwork.poster,
				localBackdropPath: artwork.backdrop,
				overwriteExisting: tmdbOverwrite,
				keepExistingType: true,
			});
			await updateMediaFrontmatter(app, item.filePath, merged);
			onPatchItem?.(item.filePath, merged);
			new Notice(t("tmdb.enrichDone"));
			setShowTmdbPanel(false);
			if (!onPatchItem) onSaved();
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			setTmdbError(t("tmdb.enrichError", { reason }));
		} finally {
			setTmdbApplying(false);
		}
	};

	const hasBackdrop = Boolean(item.backdropUrl) && !backdropFailed;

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
				<div className="cvh-studio-scroll">
				{/* Cinematic Backdrop / Sleek Studio Topbar */}
				<header
					className={`cvh-studio-hero ${hasBackdrop ? "has-backdrop" : ""}`}
					style={
						!hasBackdrop
							? {
									backgroundImage: `radial-gradient(ellipse 70% 120% at 15% 0%, ${palette.accent}1f, transparent 68%)`,
								}
							: undefined
					}
				>
					{hasBackdrop && item.backdropUrl && (
						<>
							<img
								src={item.backdropUrl}
								alt=""
								className="cvh-studio-backdrop-img"
								onError={() => setBackdropFailed(true)}
							/>
							<div className="cvh-studio-backdrop-scrim" />
						</>
					)}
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
							{!isEditing && (
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-sm"
									onClick={() => {
										onClose();
										void openObsidianLocalGraphForNote(app, item.filePath);
									}}
								>
									<NetworkIcon size={13} />
									<span>{t("graph.detailButton")}</span>
								</button>
							)}
							{hasTmdbKey && !isEditing && (
								<>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={() => setArtworkPickerTab("poster")}
									>
										<ImageIcon size={13} />
										<span>{t("artwork.button")}</span>
									</button>
									<button
										type="button"
										className={`cvh-btn-secondary cvh-btn-sm ${showTmdbPanel ? "is-active-tool" : ""}`}
										onClick={handleToggleTmdbPanel}
									>
										<SparklesIcon size={13} />
										<span>{t("tmdb.enrichButton")}</span>
									</button>
								</>
							)}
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
										className={`cvh-btn-secondary cvh-btn-sm ${confirmingDelete ? "cvh-btn-danger-confirm" : "cvh-btn-danger-soft"}`}
										onClick={() => void handleDeleteNote()}
										onBlur={() => setConfirmingDelete(false)}
										disabled={saving || deleting}
									>
										<TrashIcon size={13} />
										<span>
											{deleting
												? t("detail.deletingNote")
												: confirmingDelete
													? t("detail.confirmDeleteNote")
													: t("detail.deleteNote")}
										</span>
									</button>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={handleCancelEdit}
										disabled={saving || deleting}
									>
										{t("detail.cancel")}
									</button>
									<button
										type="button"
										className="cvh-btn-primary cvh-btn-sm"
										onClick={() => void handleSave()}
										disabled={saving || deleting}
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
					{hasTmdbKey && !isEditing && (
						<button
							type="button"
							className="cvh-studio-banner-pick-btn"
							title={t("artwork.changeBackdrop")}
							onClick={() => setArtworkPickerTab("backdrop")}
						>
							<ImageIcon size={12} />
							<span>{t("artwork.changeBackdrop")}</span>
						</button>
					)}
				</header>

				{/* 3-Column Cinema Editorial Workspace */}
				<div className="cvh-studio-body">
					{showTmdbPanel && (
						<div className="cvh-studio-tmdb-panel">
							<div className="cvh-studio-tmdb-head">
								<span className="cvh-panel-kicker">
									<SparklesIcon size={12} /> {t("tmdb.enrichTitle")}
								</span>
								<div className="cvh-studio-tmdb-controls">
									<label className="cvh-field-check">
										<input
											type="checkbox"
											checked={tmdbOverwrite}
											onChange={(e) => setTmdbOverwrite(e.target.checked)}
										/>
										<span>{t("tmdb.enrichOverwrite")}</span>
									</label>
									{item.tmdbId && (
										<button
											type="button"
											className="cvh-btn-primary cvh-btn-xs"
											disabled={tmdbApplying}
											onClick={() =>
												void applyTmdbEnrichment(
													item.tmdbId!,
													episodic ? "tv" : "movie"
												)
											}
										>
											<RefreshIcon size={12} />
											<span>
												{t("tmdb.enrichDirect", { id: item.tmdbId })}
											</span>
										</button>
									)}
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-xs"
										disabled={tmdbLoading || tmdbApplying}
										onClick={() => void runTmdbSearchForCurrentItem()}
									>
										{t("tmdb.searchBtn")}
									</button>
								</div>
							</div>

							{tmdbApplying && (
								<p className="cvh-muted">{t("tmdb.enrichApplying")}</p>
							)}
							{tmdbLoading && (
								<p className="cvh-muted">{t("tmdb.enrichSearching")}</p>
							)}
							{tmdbError && <p className="cvh-error-text">{tmdbError}</p>}

							{!tmdbLoading && tmdbCandidates.length > 0 && (
								<>
									<p className="cvh-muted">{t("tmdb.enrichPickHint")}</p>
									<div className="cvh-tmdb-results-grid">
										{tmdbCandidates.map((cand) => {
											const thumb = buildTmdbImageUrl(
												cand.posterPath,
												"w185"
											);
											return (
												<button
													key={`${cand.mediaKind}-${cand.tmdbId}`}
													type="button"
													className="cvh-tmdb-result-card"
													disabled={tmdbApplying}
													onClick={() =>
														void applyTmdbEnrichment(
															cand.tmdbId,
															cand.mediaKind
														)
													}
												>
													<div className="cvh-tmdb-result-thumb">
														{thumb ? (
															<img src={thumb} alt={cand.title} />
														) : (
															<span className="cvh-muted">?</span>
														)}
													</div>
													<div className="cvh-tmdb-result-meta">
														<span className="cvh-tmdb-result-title">
															{cand.title}
														</span>
														<span className="cvh-muted">
															{mediaTypeLabel(cand.inferredType)}
															{cand.year ? ` · ${cand.year}` : ""}
														</span>
													</div>
												</button>
											);
										})}
									</div>
								</>
							)}
						</div>
					)}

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
								{hasTmdbKey && !isEditing && (
									<button
										type="button"
										className="cvh-studio-poster-pick-btn"
										title={t("artwork.changePoster")}
										onClick={() => setArtworkPickerTab("poster")}
									>
										<ImageIcon size={12} />
										<span>{t("artwork.changePoster")}</span>
									</button>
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

								<button
									type="button"
									className={`cvh-switch-tile ${activeCinema ? "is-cinema-on" : ""}`}
									onClick={() =>
										void quickSavePatch({ seenInCinema: !activeCinema })
									}
								>
									<span className="cvh-switch-tile-left">
										<TicketIcon size={15} />
										<span>{t("cinema.toggleLabel")}</span>
									</span>
									<span
										className={`cvh-pill-switch ${activeCinema ? "is-on is-cinema" : ""}`}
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

								<button
									type="button"
									className={`cvh-switch-tile ${showListPicker ? "is-on" : ""}`}
									onClick={() => setShowListPicker((v) => !v)}
								>
									<span className="cvh-switch-tile-left">
										<ListIcon size={15} />
										<span>{t("lists.addToList")}</span>
									</span>
									<PlusIcon size={13} />
								</button>

								{showListPicker && (
									<div className="cvh-inline-list-picker">
										{curatedLists.length === 0 ? (
											<span className="cvh-muted">
												{t("lists.noListsYet")}
											</span>
										) : (
											curatedLists.map((list) => {
												const inList = isItemInListLinks(
													list.itemLinks,
													item
												);
												return (
													<button
														key={list.id}
														type="button"
														className={`cvh-inline-list-opt ${inList ? "is-member" : ""}`}
														onClick={() =>
															void handleToggleListMembership(list)
														}
													>
														<span className="cvh-inline-list-name">
															{inList && (
																<span className="cvh-inline-list-check">
																	✓
																</span>
															)}
															<span>{list.title}</span>
														</span>
														<span className="cvh-muted">
															{list.itemLinks.length}
														</span>
													</button>
												);
											})
										)}
									</div>
								)}
							</div>
						</aside>

						{/* CENTER COLUMN: Editorial Header, Status & 5-Star Rating, Progress, Physical, Related */}
						<main className="cvh-studio-center">
							{/* Editorial Title, Byline, Tagline & Synopsis */}
							<section className="cvh-editorial-header">
								{!isEditing ? (
									<>
										{isChild && (
											<div className="cvh-parent-link-bar">
												<span className="cvh-pill cvh-pill-child-entry">
													<LayersIcon size={11} />
													<span>
														{formatChildEntryBadge(
															activeEntryType,
															activeSeasonNumber
														)}
													</span>
												</span>
												{resolvedParent ? (
													<button
														type="button"
														className="cvh-parent-jump-btn"
														onClick={() => onSelectItem(resolvedParent)}
													>
														<span>
															← {t("hierarchy.partOf")}:{" "}
															<strong>{resolvedParent.title}</strong>
														</span>
													</button>
												) : item.parentMedia ? (
													<span className="cvh-muted">
														{t("hierarchy.partOf")}:{" "}
														{item.parentMedia.replace(/^\[\[|\]\]$/g, "")}
													</span>
												) : null}
											</div>
										)}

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
											{item.franchise &&
												(onExploreFranchise ? (
													<button
														type="button"
														className="cvh-byline-franchise-btn"
														title={t("franchise.viewAll")}
														onClick={() => {
															onClose();
															onExploreFranchise(item.franchise!);
														}}
													>
														<LayersIcon size={12} />
														<span>{item.franchise}</span>
													</button>
												) : (
													<span className="cvh-byline-accent">
														{item.franchise}
													</span>
												))}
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
									{!isEditing ? (
										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-xs"
											onClick={() => setShowLogSession(true)}
										>
											<CalendarIcon size={12} />
											<span>{t("diary.logButton")}</span>
										</button>
									) : (
										<span className="cvh-panel-kicker">
											{t("detail.tracking")}
										</span>
									)}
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
													<span
														className="cvh-meta-val"
														title={draft.firstWatched}
													>
														{formatIsoDate(draft.firstWatched, locale)}
													</span>
												</div>
											)}
											{draft.lastWatched && (
												<div className="cvh-meta-item">
													<span className="cvh-panel-kicker">
														{t("detail.field.lastWatched")}
													</span>
													<span
														className="cvh-meta-val"
														title={draft.lastWatched}
													>
														{formatIsoDate(draft.lastWatched, locale)}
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
											{activeCinema && (
												<div className="cvh-meta-item">
													<span className="cvh-panel-kicker">
														{t("cinema.badge")}
													</span>
													<span className="cvh-pill cvh-pill-cinema">
														<TicketIcon size={11} />
														<span>
															{[
																draft.cinemaFormat || t("cinema.badge"),
																draft.cinemaVenue,
															]
																.filter(Boolean)
																.join(" · ")}
														</span>
													</span>
												</div>
											)}
										</div>
									)
								) : (
									<div className="cvh-dates-edit-stack">
										<div className="cvh-dates-edit-grid">
											<label className="cvh-field">
												<span>{t("detail.field.firstWatched")}</span>
												<div className="cvh-input-with-btn">
													<input
														type="date"
														value={draft.firstWatched ?? ""}
														onChange={(e) =>
															updateField(
																"firstWatched",
																e.target.value
															)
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
															updateField(
																"lastWatched",
																e.target.value
															)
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

										<div className="cvh-cinema-edit-grid">
											<label className="cvh-field">
												<span>{t("cinema.formatLabel")}</span>
												<input
													type="text"
													list="cvh-cinema-formats-list"
													placeholder={t("cinema.formatPlaceholder")}
													value={draft.cinemaFormat ?? ""}
													onChange={(e) => {
														const val = e.target.value;
														setDraft((prev) => ({
															...prev,
															cinemaFormat: val,
															seenInCinema:
																val.trim().length > 0
																	? true
																	: prev.seenInCinema,
														}));
													}}
													className="cvh-input"
												/>
												<datalist id="cvh-cinema-formats-list">
													{CINEMA_FORMATS.map((fmt) => (
														<option key={fmt} value={fmt} />
													))}
												</datalist>
											</label>
											<label className="cvh-field">
												<span>{t("cinema.venueLabel")}</span>
												<input
													type="text"
													placeholder={t("cinema.venuePlaceholder")}
													value={draft.cinemaVenue ?? ""}
													onChange={(e) => {
														const val = e.target.value;
														setDraft((prev) => ({
															...prev,
															cinemaVenue: val,
															seenInCinema:
																val.trim().length > 0
																	? true
																	: prev.seenInCinema,
														}));
													}}
													className="cvh-input"
												/>
											</label>
										</div>
									</div>
								)}

								{!isEditing && item.watchLog.length > 0 && (
									<div className="cvh-mini-watchlog">
										<span className="cvh-panel-kicker">
											{t("diary.historyTitle")} ({item.watchLog.length})
										</span>
										<div className="cvh-mini-watchlog-rows">
											{[...item.watchLog]
												.reverse()
												.slice(0, 5)
												.map((entry, idx) => (
													<div
														key={`${entry.date}-${idx}`}
														className="cvh-mini-watchlog-row"
													>
														<span
															className="cvh-mini-watchlog-date"
															title={entry.date}
														>
															{formatIsoDate(entry.date, locale)}
														</span>
														{entry.rewatch && (
															<span className="cvh-pill cvh-pill-rewatch">
																<RepeatIcon size={10} />
																<span>{t("diary.rewatchTag")}</span>
															</span>
														)}
														{entry.inCinema && (
															<span className="cvh-pill cvh-pill-cinema">
																<TicketIcon size={10} />
																<span>
																	{entry.cinemaFormat ||
																		t("cinema.badge")}
																</span>
															</span>
														)}
														{entry.rating !== undefined && (
															<RatingBadge
																rating={entry.rating}
																mode={settings.ratingDisplayMode}
																compact
															/>
														)}
														{entry.note && (
															<span className="cvh-muted cvh-mini-watchlog-note">
																{entry.note}
															</span>
														)}
													</div>
												))}
										</div>
									</div>
								)}
							</section>

							{/* Series / Anime Episode Progress */}
							{episodic && (
								<section className="cvh-panel-box">
									<div className="cvh-panel-head-row">
										<span className="cvh-panel-kicker">
											{t("detail.section.progress")}
										</span>
										{!isEditing && (
											<div className="cvh-ep-stepper">
												<button
													type="button"
													className="cvh-btn-secondary cvh-btn-xs"
													disabled={(item.episodesWatched ?? 0) <= 0}
													onClick={() => handleEpisodeDelta(-1)}
												>
													{t("series.minusOneEp")}
												</button>
												<button
													type="button"
													className="cvh-btn-primary cvh-btn-xs"
													disabled={
														item.episodesTotal !== undefined &&
														(item.episodesWatched ?? 0) >=
															item.episodesTotal
													}
													onClick={() => handleEpisodeDelta(1)}
												>
													{t("series.plusOneEp")}
												</button>
											</div>
										)}
									</div>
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

							{/* Linked Child Seasons / OVAs / Specials / Tie-in Movies (View mode) */}
							{!isEditing && linkedChildren.length > 0 && (
								<section className="cvh-panel-box cvh-children-section">
									<div className="cvh-panel-head-row">
										<span className="cvh-panel-kicker">
											<LayersIcon size={12} />{" "}
											{t("hierarchy.seasonsAndExtras")} (
											{linkedChildren.length})
										</span>
										<span className="cvh-muted">
											{t("hierarchy.progressSummary", {
												watched: watchedChildrenCount,
												total: linkedChildren.length,
											})}
										</span>
									</div>

									<div className="cvh-progress-track">
										<div
											className="cvh-progress-fill"
											style={{
												width: `${Math.round((watchedChildrenCount / linkedChildren.length) * 100)}%`,
											}}
										/>
									</div>

									<div className="cvh-children-list">
										{linkedChildren.map((child) => {
											const childSlug = getStatusSlug(child.status);
											const childBadge = formatChildEntryBadge(
												child.entryType,
												child.seasonNumber
											);
											const epLabel = child.episodesTotal
												? `${child.episodesWatched ?? 0}/${child.episodesTotal} ep`
												: child.episodesWatched
													? `${child.episodesWatched} ep`
													: null;
											return (
												<button
													key={child.id}
													type="button"
													className="cvh-child-row-btn"
													onClick={() => onSelectItem(child)}
												>
													<div className="cvh-child-thumb">
														{child.posterUrl ? (
															<img
																src={child.posterUrl}
																alt={child.title}
																loading="lazy"
															/>
														) : (
															<MediaTypeIcon
																type={child.type}
																size={14}
															/>
														)}
													</div>
													<div className="cvh-child-main">
														<div className="cvh-child-title-row">
															<span className="cvh-pill cvh-pill-child-entry">
																{childBadge}
															</span>
															<span className="cvh-child-title">
																{child.title}
															</span>
															{child.favorite && (
																<HeartIcon filled size={12} />
															)}
														</div>
														<div className="cvh-child-sub">
															{child.year && (
																<span>{child.year}</span>
															)}
															{epLabel && <span>{epLabel}</span>}
															{child.lastWatched && (
																<span>
																	{formatIsoDate(
																		child.lastWatched,
																		locale
																	)}
																</span>
															)}
														</div>
													</div>
													<div className="cvh-child-right">
														<span
															className={`cvh-status-pill is-${childSlug}`}
														>
															<StatusIcon
																status={child.status}
																size={10}
															/>
															{statusLabel(child.status)}
														</span>
														{child.rating !== undefined && (
															<RatingBadge
																rating={child.rating}
																mode={settings.ratingDisplayMode}
																compact
															/>
														)}
													</div>
												</button>
											);
										})}
									</div>
								</section>
							)}

							{/* Hierarchy Editor (Edit mode) */}
							{isEditing && (
								<section className="cvh-panel-box">
									<span className="cvh-panel-kicker">
										<LayersIcon size={12} /> {t("hierarchy.sectionTitle")}
									</span>
									<div className="cvh-form-grid">
										<label className="cvh-field">
											<span>{t("hierarchy.entryTypeLabel")}</span>
											<select
												className="dropdown"
												value={draft.entryType ?? ""}
												onChange={(e) =>
													updateField(
														"entryType",
														(e.target.value || undefined) as
															| ConcreteMediaEntryType
															| undefined
													)
												}
											>
												{MEDIA_ENTRY_TYPES.map((et) => (
													<option key={et || "main"} value={et}>
														{et
															? t(`hierarchy.entryType.${et}`)
															: t("hierarchy.entryType.main")}
													</option>
												))}
											</select>
										</label>
										<label className="cvh-field">
											<span>{t("hierarchy.seasonNumberLabel")}</span>
											<input
												type="number"
												min={0}
												value={draft.seasonNumber ?? ""}
												onChange={(e) =>
													updateField(
														"seasonNumber",
														parseOptionalNumber(e.target.value)
													)
												}
												className="cvh-input"
											/>
										</label>
										<div className="cvh-field cvh-field-span2">
											<span>{t("hierarchy.parentMediaLabel")}</span>
											{draft.parentMedia ? (
												<div className="cvh-parent-selected-row">
													<div className="cvh-parent-selected-info">
														<strong>
															{resolvedParent
																? resolvedParent.title
																: draft.parentMedia.replace(
																		/^\[\[|\]\]$/g,
																		""
																	)}
														</strong>
														<span className="cvh-muted">
															{resolvedParent
																? draft.parentMedia
																: t("hierarchy.parentNotFound")}
														</span>
													</div>
													<button
														type="button"
														className="cvh-btn-secondary cvh-btn-xs"
														onClick={() => {
															updateField("parentMedia", undefined);
															setParentQuery("");
														}}
													>
														<CloseIcon size={12} />
														<span>{t("hierarchy.unlink")}</span>
													</button>
												</div>
											) : (
												<div className="cvh-parent-picker">
													<input
														type="text"
														value={parentQuery}
														placeholder={t(
															"hierarchy.parentSearchPlaceholder"
														)}
														onChange={(e) =>
															setParentQuery(e.target.value)
														}
														className="cvh-input"
													/>
													{parentCandidates.length > 0 && (
														<div className="cvh-parent-suggestions">
															{parentCandidates.map((cand) => (
																<button
																	key={cand.id}
																	type="button"
																	className="cvh-parent-suggestion-btn"
																	onClick={() => {
																		const link =
																			formatParentMediaWikilink(
																				cand
																			);
																		setDraft((prev) => ({
																			...prev,
																			parentMedia: link,
																			entryType:
																				prev.entryType ??
																				"season",
																		}));
																		setParentQuery("");
																	}}
																>
																	<span>{cand.title}</span>
																	{cand.year && (
																		<span className="cvh-muted">
																			({cand.year})
																		</span>
																	)}
																</button>
															))}
														</div>
													)}
												</div>
											)}
										</div>
									</div>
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
													<span
														className="cvh-meta-val"
														title={item.purchaseDate}
													>
														{formatIsoDate(item.purchaseDate, locale)}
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
										{onExploreFranchise && item.franchise ? (
											<button
												type="button"
												className="cvh-btn-ghost cvh-btn-xs"
												onClick={() => {
													onClose();
													onExploreFranchise(item.franchise!);
												}}
											>
												{t("franchise.viewAll")} ({relatedFranchise.length + 1})
											</button>
										) : (
											<span className="cvh-muted">
												{relatedFranchise.length}
											</span>
										)}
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
										item.letterboxdUri ||
										item.tmdbId ||
										item.imdbId ||
										item.malId ||
										item.anilistId ? (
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
												{item.malId && (
													<a
														href={`https://myanimelist.net/anime/${item.malId}`}
														target="_blank"
														rel="noopener noreferrer"
														className="cvh-source-link"
													>
														<span>MyAnimeList · {item.malId}</span>
														<ExternalLinkIcon size={12} />
													</a>
												)}
												{item.anilistId && (
													<a
														href={`https://anilist.co/anime/${item.anilistId}`}
														target="_blank"
														rel="noopener noreferrer"
														className="cvh-source-link"
													>
														<span>AniList · {item.anilistId}</span>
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

								{!isEditing && itemLists.length > 0 && (
									<div className="cvh-inspector-section">
										<span className="cvh-panel-kicker">
											{t("lists.inLists")} ({itemLists.length})
										</span>
										<div className="cvh-chip-list">
											{itemLists.map((list) => (
												<span
													key={list.id}
													className="cvh-pill cvh-pill-list-badge"
												>
													<ListIcon size={10} />
													<span>{list.title}</span>
												</span>
											))}
										</div>
									</div>
								)}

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
									<button
										type="button"
										className="cvh-file-path-btn"
										title={t("detail.copyPathTitle")}
										onClick={handleCopyFilePath}
									>
										<code>{item.filePath}</code>
									</button>
								</div>
							</div>
						</aside>
					</div>
				</div>
				</div>
			</div>

			{showLogSession && (
				<LogSessionModal
					app={app}
					settings={settings}
					allItems={allItems}
					initialItem={item}
					onClose={() => setShowLogSession(false)}
					onLogged={(filePath, patch) => {
						onPatchItem?.(filePath, patch);
						if (!onPatchItem) onSaved();
					}}
				/>
			)}

			{artworkPickerTab && (
				<TmdbArtworkPickerModal
					app={app}
					item={item}
					settings={settings}
					initialTab={artworkPickerTab}
					onClose={() => setArtworkPickerTab(null)}
					onApplied={(patch) => {
						setDraft((prev) => ({ ...prev, ...patch }));
						if (patch.backdrop !== undefined) {
							setBackdropFailed(false);
						}
						onPatchItem?.(item.filePath, patch);
						if (!onPatchItem) onSaved();
					}}
				/>
			)}
		</div>
	);
};
