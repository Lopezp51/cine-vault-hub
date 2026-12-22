import React, { useEffect, useMemo, useRef, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import {
	addItemToListEntries,
	buildCuratedListFromLetterboxdCsv,
	buildCuratedListFromTemplate,
	computeCuratedListStats,
	reorderListEntries,
	resolveCuratedListEntries,
	updateListEntryNote,
	type CuratedList,
	type CuratedListDraft,
	type CuratedListMode,
	type CuratedListTemplateId,
	type ResolvedListEntry,
} from "../../data/curatedLists";
import {
	createCuratedListNote,
	deleteCuratedListNote,
	findLetterboxdListCsvFilesInVault,
	openMediaNoteInObsidian,
	readVaultTextFile,
	saveCuratedListNote,
} from "../../data/mediaWriter";
import { formatRating, formatStarGlyphs } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	ChevronLeftIcon,
	ExternalLinkIcon,
	FolderIcon,
	GripIcon,
	HeartIcon,
	ListIcon,
	MediaTypeIcon,
	PlusIcon,
	SearchIcon,
	SparklesIcon,
	TrashIcon,
	TrophyIcon,
	UploadIcon,
	ViewModeIcon,
} from "../icons/MediaIcons";

export interface ListsViewProps {
	app: App;
	settings: CineVaultSettings;
	allItems: MediaItem[];
	lists: CuratedList[];
	selectedListId: string | null;
	onSelectListId: (id: string | null) => void;
	onRefreshLists: () => Promise<void>;
	onSelectItem: (item: MediaItem) => void;
}

type GalleryFilter = "all" | CuratedListMode;
type DetailLayout = "podium" | "shelf" | "editorial";

const TEMPLATES: Array<Exclude<CuratedListTemplateId, "custom">> = [
	"top10",
	"bestOfYear",
	"weekend",
	"rewatchClassics",
];

function formatDuration(totalMin: number): string {
	if (totalMin <= 0) return "";
	const h = Math.floor(totalMin / 60);
	const m = totalMin % 60;
	if (h === 0) return `${m}m`;
	return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export const ListsView: React.FC<ListsViewProps> = ({
	app,
	settings,
	allItems,
	lists,
	selectedListId,
	onSelectListId,
	onRefreshLists,
	onSelectItem,
}) => {
	const { t, locale } = useI18n();
	const csvInputRef = useRef<HTMLInputElement | null>(null);
	const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("all");
	const [detailLayout, setDetailLayout] = useState<DetailLayout>("podium");
	const [addQuery, setAddQuery] = useState("");
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);

	const vaultLetterboxdLists = useMemo(
		() => findLetterboxdListCsvFilesInVault(app),
		[app]
	);

	const activeList = useMemo(
		() => (selectedListId ? lists.find((l) => l.id === selectedListId) ?? null : null),
		[lists, selectedListId]
	);

	const [draftTitle, setDraftTitle] = useState("");
	const [draftDesc, setDraftDesc] = useState("");

	useEffect(() => {
		if (activeList) {
			setDraftTitle(activeList.title);
			setDraftDesc(activeList.description ?? "");
			setDetailLayout(activeList.mode === "ranking" ? "podium" : "shelf");
			setConfirmDelete(false);
			setAddQuery("");
		}
	}, [activeList?.id]);

	useEffect(() => {
		if (activeList) {
			setDraftTitle(activeList.title);
			setDraftDesc(activeList.description ?? "");
		}
	}, [activeList]);

	const resolvedEntries = useMemo(
		() => (activeList ? resolveCuratedListEntries(activeList, allItems) : []),
		[activeList, allItems]
	);

	const listStats = useMemo(
		() => computeCuratedListStats(resolvedEntries),
		[resolvedEntries]
	);

	const existingItemIds = useMemo(() => {
		const set = new Set<string>();
		for (const entry of resolvedEntries) {
			if (entry.item) set.add(entry.item.id);
		}
		return set;
	}, [resolvedEntries]);

	const addCandidates = useMemo(() => {
		const q = addQuery.trim().toLowerCase();
		if (!q) return [];
		return allItems
			.filter((item) => {
				if (existingItemIds.has(item.id)) return false;
				const hay = `${item.title} ${item.originalTitle ?? ""} ${item.year ?? ""}`.toLowerCase();
				return hay.includes(q);
			})
			.slice(0, 7);
	}, [addQuery, allItems, existingItemIds]);

	const visibleGalleryLists = useMemo(() => {
		if (galleryFilter === "all") return lists;
		return lists.filter((l) => l.mode === galleryFilter);
	}, [lists, galleryFilter]);

	const persistList = async (list: CuratedList, nextDraft: CuratedListDraft): Promise<void> => {
		await saveCuratedListNote(app, list.filePath, nextDraft);
		await onRefreshLists();
	};

	const buildDraftFromActive = (
		list: CuratedList,
		overrides: Partial<CuratedListDraft> = {}
	): CuratedListDraft => {
		const entries = overrides.entries ?? list.entries;
		return {
			title: overrides.title ?? (draftTitle.trim() || list.title),
			description:
				overrides.description !== undefined
					? overrides.description
					: draftDesc.trim() || undefined,
			mode: overrides.mode ?? list.mode,
			entries,
			itemLinks: entries.map((e) => e.link),
		};
	};

	const handleCreateFromTemplate = async (templateId: CuratedListTemplateId): Promise<void> => {
		const draft = buildCuratedListFromTemplate(templateId, allItems, locale);
		const file = await createCuratedListNote(app, draft, settings);
		await onRefreshLists();
		onSelectListId(file.path);
		new Notice(t("lists.createdNotice", { title: draft.title, path: file.path }));
	};

	const handleImportLetterboxdCsvContent = async (
		csvText: string,
		fallbackName: string
	): Promise<void> => {
		const draft = buildCuratedListFromLetterboxdCsv(csvText, fallbackName, allItems);
		const file = await createCuratedListNote(app, draft, settings);
		await onRefreshLists();
		onSelectListId(file.path);
		new Notice(t("lists.createdNotice", { title: draft.title, path: file.path }));
	};

	const handleImportVaultLetterboxdList = async (
		filePath: string,
		name: string
	): Promise<void> => {
		const content = await readVaultTextFile(app, filePath);
		if (!content) return;
		await handleImportLetterboxdCsvContent(content, name);
	};

	const handleImportCsvUpload = async (files: FileList | null): Promise<void> => {
		if (!files || files.length === 0) return;
		const file = files[0];
		const text = await file.text();
		await handleImportLetterboxdCsvContent(text, file.name);
	};

	const handleSaveMeta = async (): Promise<void> => {
		if (!activeList) return;
		const cleanTitle = draftTitle.trim() || activeList.title;
		const cleanDesc = draftDesc.trim();
		if (
			cleanTitle === activeList.title &&
			cleanDesc === (activeList.description ?? "")
		) {
			return;
		}
		await persistList(
			activeList,
			buildDraftFromActive(activeList, {
				title: cleanTitle,
				description: cleanDesc || undefined,
			})
		);
	};

	const handleChangeMode = async (mode: CuratedListMode): Promise<void> => {
		if (!activeList || activeList.mode === mode) return;
		setDetailLayout(mode === "ranking" ? "podium" : "shelf");
		await persistList(activeList, buildDraftFromActive(activeList, { mode }));
	};

	const handleAddItem = async (item: MediaItem): Promise<void> => {
		if (!activeList) return;
		const nextEntries = addItemToListEntries(activeList.entries, item);
		if (nextEntries.length === activeList.entries.length) return;
		setAddQuery("");
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
	};

	const handleRemoveAt = async (index: number): Promise<void> => {
		if (!activeList) return;
		const nextEntries = activeList.entries.filter((_, i) => i !== index);
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
	};

	const handleReorder = async (fromIdx: number, toIdx: number): Promise<void> => {
		if (!activeList) return;
		const nextEntries = reorderListEntries(activeList.entries, fromIdx, toIdx);
		if (nextEntries === activeList.entries) return;
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
	};

	const handleUpdateNote = async (index: number, note: string): Promise<void> => {
		if (!activeList) return;
		if ((activeList.entries[index]?.note ?? "") === note.trim()) return;
		const nextEntries = updateListEntryNote(activeList.entries, index, note);
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
	};

	const handleDeleteActiveList = async (): Promise<void> => {
		if (!activeList) return;
		if (!confirmDelete) {
			setConfirmDelete(true);
			return;
		}
		await deleteCuratedListNote(app, activeList.filePath);
		setConfirmDelete(false);
		onSelectListId(null);
		await onRefreshLists();
		new Notice(t("lists.deletedNotice"));
	};

	const formatItemCount = (count: number): string =>
		count === 1 ? t("lists.itemsCountOne") : t("lists.itemsCount", { count });

	const dragProps = (idx: number) => ({
		draggable: true,
		onDragStart: () => setDragIndex(idx),
		onDragOver: (e: React.DragEvent) => {
			e.preventDefault();
			if (dragOverIndex !== idx) setDragOverIndex(idx);
		},
		onDrop: (e: React.DragEvent) => {
			e.preventDefault();
			if (dragIndex !== null && dragIndex !== idx) {
				void handleReorder(dragIndex, idx);
			}
			setDragIndex(null);
			setDragOverIndex(null);
		},
		onDragEnd: () => {
			setDragIndex(null);
			setDragOverIndex(null);
		},
	});

	// =========================================================================
	// DETAIL VIEW OF A CURATED LIST (Hero Backdrop + Metrics + Top 3 Podium)
	// =========================================================================
	if (activeList) {
		const isRanking = activeList.mode === "ranking";
		const top3: ResolvedListEntry[] =
			isRanking && detailLayout === "podium" ? resolvedEntries.slice(0, 3) : [];
		const restEntries: Array<{ entry: ResolvedListEntry; index: number }> =
			isRanking && detailLayout === "podium"
				? resolvedEntries.slice(3).map((entry, i) => ({ entry, index: i + 3 }))
				: resolvedEntries.map((entry, i) => ({ entry, index: i }));

		const durationStr = formatDuration(listStats.totalRuntimeMin);
		const avgStr =
			listStats.avgRating !== null
				? formatRating(listStats.avgRating, settings.ratingDisplayMode)
				: null;

		return (
			<div className="cvh-lists-detail">
				{/* Cinematic Editorial Hero Banner */}
				<header
					className={`cvh-list-hero ${listStats.heroBackdropUrl ? "has-backdrop" : ""}`}
					style={
						listStats.heroBackdropUrl
							? {
									backgroundImage: `linear-gradient(180deg, rgba(12, 14, 19, 0.56) 0%, rgba(12, 14, 19, 0.78) 65%, var(--background-primary) 100%), url("${listStats.heroBackdropUrl}")`,
								}
							: undefined
					}
				>
					<div className="cvh-lists-detail-top">
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							onClick={() => onSelectListId(null)}
						>
							<ChevronLeftIcon size={14} />
							<span>{t("lists.backToGallery")}</span>
						</button>

						<div className="cvh-lists-detail-actions">
							<div className="cvh-segmented-sm" role="group">
								<button
									type="button"
									className={`cvh-seg-btn ${isRanking ? "is-active" : ""}`}
									onClick={() => void handleChangeMode("ranking")}
								>
									<TrophyIcon size={13} />
									<span>{t("lists.mode.ranking")}</span>
								</button>
								<button
									type="button"
									className={`cvh-seg-btn ${!isRanking ? "is-active" : ""}`}
									onClick={() => void handleChangeMode("shelf")}
								>
									<ListIcon size={13} />
									<span>{t("lists.mode.shelf")}</span>
								</button>
							</div>

							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								onClick={() =>
									void openMediaNoteInObsidian(app, activeList.filePath)
								}
							>
								<ExternalLinkIcon size={13} />
								<span>{t("lists.openNote")}</span>
							</button>

							<button
								type="button"
								className={`cvh-btn-secondary cvh-btn-sm ${confirmDelete ? "is-danger-confirm" : ""}`}
								onClick={() => void handleDeleteActiveList()}
							>
								<TrashIcon size={13} />
								<span>
									{confirmDelete
										? t("lists.deleteConfirm")
										: t("lists.deleteList")}
								</span>
							</button>
						</div>
					</div>

					<div className="cvh-list-hero-content">
						<input
							type="text"
							className="cvh-list-hero-title-input"
							value={draftTitle}
							placeholder={t("lists.titlePlaceholder")}
							onChange={(e) => setDraftTitle(e.target.value)}
							onBlur={() => void handleSaveMeta()}
							onKeyDown={(e) => {
								if (e.key === "Enter") (e.target as HTMLInputElement).blur();
							}}
						/>
						<input
							type="text"
							className="cvh-list-hero-desc-input"
							value={draftDesc}
							placeholder={t("lists.descPlaceholder")}
							onChange={(e) => setDraftDesc(e.target.value)}
							onBlur={() => void handleSaveMeta()}
							onKeyDown={(e) => {
								if (e.key === "Enter") (e.target as HTMLInputElement).blur();
							}}
						/>

						{/* Curation Metrics Strip */}
						<div className="cvh-list-hero-metrics">
							<span className="cvh-pill cvh-pill-subtle">
								{formatItemCount(listStats.total)}
							</span>
							{listStats.total > 0 && (
								<span className="cvh-pill cvh-pill-subtle">
									{t("lists.progressSummary", {
										watched: listStats.watched,
										total: listStats.total,
										pct: listStats.completionPct,
									})}
								</span>
							)}
							{durationStr && (
								<span className="cvh-pill cvh-pill-subtle">{durationStr}</span>
							)}
							{avgStr && (
								<span className="cvh-pill cvh-pill-gold">★ {avgStr}</span>
							)}
							{listStats.topGenres.map((g) => (
								<span key={g.name} className="cvh-genre-tag">
									{g.name}
								</span>
							))}
						</div>

						{listStats.total > 0 && (
							<div className="cvh-progress-track cvh-list-hero-progress">
								<div
									className="cvh-progress-fill"
									style={{ width: `${listStats.completionPct}%` }}
								/>
							</div>
						)}
					</div>
				</header>

				{/* Quick Add + Layout Switcher */}
				<div className="cvh-lists-toolbar-row">
					<div className="cvh-lists-add-bar">
						<div className="cvh-search-box cvh-lists-add-search">
							<SearchIcon size={14} className="cvh-search-icon" />
							<input
								type="text"
								className="cvh-search-input"
								placeholder={t("lists.addItemPlaceholder")}
								value={addQuery}
								onChange={(e) => setAddQuery(e.target.value)}
							/>
						</div>
						<span className="cvh-muted">{t("lists.dragHint")}</span>

						{addCandidates.length > 0 && (
							<div className="cvh-lists-add-dropdown">
								{addCandidates.map((cand) => (
									<button
										key={cand.id}
										type="button"
										className="cvh-log-picker-item"
										onClick={() => void handleAddItem(cand)}
									>
										<div className="cvh-log-picker-thumb">
											{cand.posterUrl ? (
												<img src={cand.posterUrl} alt="" />
											) : (
												<MediaTypeIcon type={cand.type} size={12} />
											)}
										</div>
										<span className="cvh-log-picker-title">{cand.title}</span>
										{cand.year && (
											<span className="cvh-muted">{cand.year}</span>
										)}
										<span className="cvh-pill cvh-pill-subtle">
											+ {t("lists.addItemBtn")}
										</span>
									</button>
								))}
							</div>
						)}
					</div>

					<div className="cvh-segmented-sm" role="group">
						{isRanking && (
							<button
								type="button"
								className={`cvh-seg-btn ${detailLayout === "podium" ? "is-active" : ""}`}
								onClick={() => setDetailLayout("podium")}
							>
								<TrophyIcon size={13} />
								<span>{t("lists.layout.podium")}</span>
							</button>
						)}
						<button
							type="button"
							className={`cvh-seg-btn ${detailLayout === "shelf" ? "is-active" : ""}`}
							onClick={() => setDetailLayout("shelf")}
						>
							<ViewModeIcon mode="poster" size={13} />
							<span>{t("lists.layout.shelf")}</span>
						</button>
						<button
							type="button"
							className={`cvh-seg-btn ${detailLayout === "editorial" ? "is-active" : ""}`}
							onClick={() => setDetailLayout("editorial")}
						>
							<ViewModeIcon mode="wide" size={13} />
							<span>{t("lists.layout.editorial")}</span>
						</button>
					</div>
				</div>

				{/* Empty Items */}
				{resolvedEntries.length === 0 ? (
					<p className="cvh-muted-box">{t("lists.emptyItems")}</p>
				) : detailLayout === "editorial" ? (
					/* 2-COLUMN MUBI-STYLE EDITORIAL GRID WITH CURATOR NOTES */
					<div className="cvh-editorial-list-grid">
						{resolvedEntries.map((entry, idx) => {
							const medalClass =
								entry.rank === 1
									? "is-gold"
									: entry.rank === 2
										? "is-silver"
										: entry.rank === 3
											? "is-bronze"
											: "";
							return (
								<article
									key={`${entry.link}-${idx}`}
									{...dragProps(idx)}
									className={`cvh-editorial-list-card ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
									onClick={() => {
										if (entry.item) onSelectItem(entry.item);
									}}
								>
									<div className="cvh-editorial-list-poster">
										{entry.item?.posterUrl ? (
											<img
												src={entry.item.posterUrl}
												alt={entry.item.title}
												loading="lazy"
												className="cvh-card-img"
											/>
										) : (
											<div className="cvh-poster-fallback">
												<MediaTypeIcon
													type={entry.item?.type ?? "filme"}
													size={18}
												/>
											</div>
										)}
										{isRanking && (
											<span className={`cvh-poster-rank-badge ${medalClass}`}>
												#{entry.rank}
											</span>
										)}
									</div>

									<div className="cvh-editorial-list-body">
										<div className="cvh-editorial-list-head">
											<div className="cvh-editorial-list-titles">
												<h4 className="cvh-editorial-list-title">
													{entry.item?.title ?? entry.link}
												</h4>
												<div className="cvh-card-sub">
													{entry.item ? (
														<>
															{entry.item.year && (
																<span>{entry.item.year}</span>
															)}
															{entry.item.directors[0] && (
																<span>
																	{entry.item.directors[0]}
																</span>
															)}
															{entry.item.runtimeMin && (
																<span>
																	{t("card.runtimeMin", {
																		min: entry.item.runtimeMin,
																	})}
																</span>
															)}
														</>
													) : (
														<span className="cvh-muted">
															{t("lists.missingNote")}
														</span>
													)}
												</div>
											</div>

											<div
												className="cvh-ranking-controls"
												onClick={(e) => e.stopPropagation()}
											>
												<span className="cvh-drag-handle">
													<GripIcon size={13} />
												</span>
												<button
													type="button"
													className="cvh-icon-btn"
													title={t("lists.moveUp")}
													disabled={idx === 0}
													onClick={() => void handleReorder(idx, idx - 1)}
												>
													<ArrowUpIcon size={13} />
												</button>
												<button
													type="button"
													className="cvh-icon-btn"
													title={t("lists.moveDown")}
													disabled={idx === resolvedEntries.length - 1}
													onClick={() => void handleReorder(idx, idx + 1)}
												>
													<ArrowDownIcon size={13} />
												</button>
												<button
													type="button"
													className="cvh-icon-btn"
													title={t("lists.removeItem")}
													onClick={() => void handleRemoveAt(idx)}
												>
													<TrashIcon size={13} />
												</button>
											</div>
										</div>

										<div className="cvh-editorial-list-rating-row">
											{entry.item?.rating !== undefined && (
												<span className="cvh-poster-stars">
													{formatStarGlyphs(entry.item.rating)}
												</span>
											)}
											{entry.item?.favorite && (
												<span className="cvh-fav-inline">
													<HeartIcon filled size={12} />
												</span>
											)}
											{entry.item?.genres.slice(0, 3).map((g) => (
												<span key={g} className="cvh-genre-tag">
													{g}
												</span>
											))}
										</div>

										{entry.item?.overview && (
											<p className="cvh-editorial-list-synopsis">
												{entry.item.overview}
											</p>
										)}

										<input
											type="text"
											className="cvh-curator-note-input"
											defaultValue={entry.note ?? ""}
											placeholder={t("lists.curatorNotePlaceholder")}
											onClick={(e) => e.stopPropagation()}
											onBlur={(e) =>
												void handleUpdateNote(idx, e.target.value)
											}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													(e.target as HTMLInputElement).blur();
												}
											}}
										/>
									</div>
								</article>
							);
						})}
					</div>
				) : (
					/* PODIUM + RANKED POSTER WALL OR PURE SHELF POSTER WALL */
					<>
						{top3.length > 0 && (
							<section className="cvh-list-podium-section">
								<span className="cvh-panel-kicker">
									<TrophyIcon size={12} /> {t("lists.podiumHeading")}
								</span>
								<div className="cvh-list-podium-grid">
									{top3.map((entry, idx) => {
										const medalClass =
											idx === 0
												? "is-gold"
												: idx === 1
													? "is-silver"
													: "is-bronze";
										return (
											<article
												key={`${entry.link}-${idx}`}
												{...dragProps(idx)}
												className={`cvh-list-podium-card ${idx === 0 ? "is-champion" : ""} ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
												style={
													entry.item?.backdropUrl
														? {
																backgroundImage: `linear-gradient(110deg, rgba(12, 14, 19, 0.92) 0%, rgba(12, 14, 19, 0.72) 56%, rgba(12, 14, 19, 0.35) 100%), url("${entry.item.backdropUrl}")`,
															}
														: undefined
												}
												onClick={() => {
													if (entry.item) onSelectItem(entry.item);
												}}
											>
												<div className="cvh-podium-poster-col">
													{entry.item?.posterUrl ? (
														<img
															src={entry.item.posterUrl}
															alt={entry.item.title}
															loading="lazy"
															className="cvh-card-img"
														/>
													) : (
														<div className="cvh-poster-fallback">
															<MediaTypeIcon
																type={entry.item?.type ?? "filme"}
																size={18}
															/>
														</div>
													)}
												</div>

												<div className="cvh-podium-info-col">
													<div className="cvh-podium-top-line">
														<span
															className={`cvh-rank-medal ${medalClass}`}
														>
															#{entry.rank}
														</span>
														<div
															className="cvh-podium-quick-actions"
															onClick={(e) => e.stopPropagation()}
														>
															<button
																type="button"
																className="cvh-shelf-mini-btn is-neutral"
																title={t("lists.moveUp")}
																disabled={idx === 0}
																onClick={() =>
																	void handleReorder(idx, idx - 1)
																}
															>
																<ArrowUpIcon size={12} />
															</button>
															<button
																type="button"
																className="cvh-shelf-mini-btn is-neutral"
																title={t("lists.moveDown")}
																disabled={
																	idx ===
																	resolvedEntries.length - 1
																}
																onClick={() =>
																	void handleReorder(idx, idx + 1)
																}
															>
																<ArrowDownIcon size={12} />
															</button>
															<button
																type="button"
																className="cvh-shelf-mini-btn"
																title={t("lists.removeItem")}
																onClick={() =>
																	void handleRemoveAt(idx)
																}
															>
																<TrashIcon size={12} />
															</button>
														</div>
													</div>

													<h3 className="cvh-podium-card-title">
														{entry.item?.title ?? entry.link}
													</h3>

													<div className="cvh-podium-card-sub">
														{entry.item?.year && (
															<span>{entry.item.year}</span>
														)}
														{entry.item?.directors[0] && (
															<span>{entry.item.directors[0]}</span>
														)}
														{entry.item?.runtimeMin && (
															<span>
																{t("card.runtimeMin", {
																	min: entry.item.runtimeMin,
																})}
															</span>
														)}
													</div>

													{entry.item?.rating !== undefined && (
														<span className="cvh-poster-stars">
															{formatStarGlyphs(entry.item.rating)}
														</span>
													)}

													{entry.note ? (
														<p className="cvh-podium-curator-note">
															“{entry.note}”
														</p>
													) : (
														idx === 0 &&
														entry.item?.tagline && (
															<p className="cvh-podium-curator-note">
																“{entry.item.tagline}”
															</p>
														)
													)}
												</div>
											</article>
										);
									})}
								</div>
							</section>
						)}

						{restEntries.length > 0 && (
							<section className="cvh-list-rest-section">
								{top3.length > 0 && (
									<span className="cvh-panel-kicker">
										{t("lists.restHeading")}
									</span>
								)}
								<div className="cvh-shelf-grid">
									{restEntries.map(({ entry, index: idx }) => {
										const medalClass =
											entry.rank === 1
												? "is-gold"
												: entry.rank === 2
													? "is-silver"
													: entry.rank === 3
														? "is-bronze"
														: "";
										return (
											<div
												key={`${entry.link}-${idx}`}
												{...dragProps(idx)}
												className={`cvh-shelf-card ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
												onClick={() => {
													if (entry.item) onSelectItem(entry.item);
												}}
											>
												<div className="cvh-poster-frame">
													{entry.item?.posterUrl ? (
														<img
															src={entry.item.posterUrl}
															alt={entry.item.title}
															loading="lazy"
															className="cvh-card-img"
														/>
													) : (
														<div className="cvh-poster-fallback">
															<span className="cvh-poster-fallback-title">
																{entry.item?.title ?? entry.link}
															</span>
														</div>
													)}
													{isRanking && (
														<span
															className={`cvh-poster-rank-badge ${medalClass}`}
														>
															#{entry.rank}
														</span>
													)}
													<div
														className="cvh-shelf-card-actions"
														onClick={(e) => e.stopPropagation()}
													>
														<button
															type="button"
															className="cvh-shelf-mini-btn is-neutral"
															title={t("lists.moveUp")}
															disabled={idx === 0}
															onClick={() =>
																void handleReorder(idx, idx - 1)
															}
														>
															<ArrowUpIcon size={11} />
														</button>
														<button
															type="button"
															className="cvh-shelf-mini-btn is-neutral"
															title={t("lists.moveDown")}
															disabled={
																idx === resolvedEntries.length - 1
															}
															onClick={() =>
																void handleReorder(idx, idx + 1)
															}
														>
															<ArrowDownIcon size={11} />
														</button>
														<button
															type="button"
															className="cvh-shelf-mini-btn"
															title={t("lists.removeItem")}
															onClick={() => void handleRemoveAt(idx)}
														>
															<TrashIcon size={11} />
														</button>
													</div>
												</div>
												<div className="cvh-poster-meta">
													<span className="cvh-card-title">
														{entry.item?.title ?? entry.link}
													</span>
													<div className="cvh-poster-foot-row">
														<span className="cvh-muted">
															{entry.item?.year ?? ""}
														</span>
														{entry.item?.rating !== undefined && (
															<span className="cvh-poster-stars">
																{formatStarGlyphs(
																	entry.item.rating
																)}
															</span>
														)}
													</div>
												</div>
											</div>
										);
									})}
								</div>
							</section>
						)}
					</>
				)}
			</div>
		);
	}

	// =========================================================================
	// GALLERY VIEW OF ALL CURATED LISTS
	// =========================================================================
	return (
		<div className="cvh-lists-gallery">
			<input
				ref={csvInputRef}
				type="file"
				accept=".csv"
				className="cvh-hidden-input"
				onChange={(e) => {
					void handleImportCsvUpload(e.target.files);
					e.target.value = "";
				}}
			/>

			<header className="cvh-diary-header">
				<div>
					<h2 className="cvh-section-heading">{t("lists.title")}</h2>
					<p className="cvh-muted">
						{t("lists.subtitle", { folder: settings.listsFolder || "Listas" })}
					</p>
				</div>
				<div className="cvh-lists-gallery-cta">
					<div className="cvh-segmented-sm" role="group">
						{(["all", "ranking", "shelf"] as GalleryFilter[]).map((f) => (
							<button
								key={f}
								type="button"
								className={`cvh-seg-btn ${galleryFilter === f ? "is-active" : ""}`}
								onClick={() => setGalleryFilter(f)}
							>
								{t(`lists.filter.${f}`)}
							</button>
						))}
					</div>
					<button
						type="button"
						className="cvh-btn-secondary cvh-btn-sm"
						onClick={() => csvInputRef.current?.click()}
					>
						<UploadIcon size={14} />
						<span>{t("lists.importCsv")}</span>
					</button>
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => void handleCreateFromTemplate("custom")}
					>
						<PlusIcon size={14} />
						<span>{t("lists.newList")}</span>
					</button>
				</div>
			</header>

			{/* 1-Click Templates + Detected Letterboxd Vault Lists */}
			<section className="cvh-lists-templates">
				<span className="cvh-panel-kicker">
					<SparklesIcon size={12} /> {t("lists.templates")}
				</span>
				<div className="cvh-chip-list">
					{TEMPLATES.map((tpl) => (
						<button
							key={tpl}
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							onClick={() => void handleCreateFromTemplate(tpl)}
						>
							<PlusIcon size={12} />
							<span>{t(`lists.template.${tpl}`)}</span>
						</button>
					))}
					{vaultLetterboxdLists.map((lbList) => (
						<button
							key={lbList.path}
							type="button"
							className="cvh-btn-secondary cvh-btn-sm is-active-tool"
							onClick={() =>
								void handleImportVaultLetterboxdList(lbList.path, lbList.name)
							}
						>
							<FolderIcon size={12} />
							<span>{t("lists.importVaultList", { name: lbList.name })}</span>
						</button>
					))}
				</div>
			</section>

			{visibleGalleryLists.length === 0 ? (
				<p className="cvh-muted-box">
					{t("lists.emptyVault", { folder: settings.listsFolder || "Listas" })}
				</p>
			) : (
				<div className="cvh-lists-cards-grid">
					{visibleGalleryLists.map((list) => {
						const entries = resolveCuratedListEntries(list, allItems);
						const st = computeCuratedListStats(entries);
						const covers = entries
							.map((e) => e.item?.posterUrl)
							.filter((u): u is string => Boolean(u))
							.slice(0, 4);
						const durStr = formatDuration(st.totalRuntimeMin);

						return (
							<article
								key={list.id}
								className="cvh-list-gallery-card"
								role="button"
								tabIndex={0}
								onClick={() => onSelectListId(list.id)}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										onSelectListId(list.id);
									}
								}}
							>
								<div className="cvh-list-collage">
									{[0, 1, 2, 3].map((slot) => (
										<div key={slot} className="cvh-list-collage-slot">
											{covers[slot] ? (
												<img
													src={covers[slot]}
													alt=""
													loading="lazy"
													className="cvh-card-img"
												/>
											) : (
												<div className="cvh-list-collage-empty" />
											)}
										</div>
									))}
								</div>
								<div className="cvh-list-card-body">
									<div className="cvh-list-card-head">
										<h3 className="cvh-list-card-title">{list.title}</h3>
										<span className="cvh-pill cvh-pill-subtle">
											{list.mode === "ranking" ? (
												<TrophyIcon size={11} />
											) : (
												<ListIcon size={11} />
											)}
											<span>{t(`lists.mode.${list.mode}`)}</span>
										</span>
									</div>
									{list.description && (
										<p className="cvh-list-card-desc">{list.description}</p>
									)}
									<div className="cvh-list-card-stats">
										<span>{formatItemCount(st.total)}</span>
										{durStr && <span>· {durStr}</span>}
										{st.avgRating !== null && (
											<span className="cvh-poster-stars">
												· ★{" "}
												{formatRating(
													st.avgRating,
													settings.ratingDisplayMode
												)}
											</span>
										)}
									</div>
									{st.total > 0 && (
										<div className="cvh-progress-track">
											<div
												className="cvh-progress-fill"
												style={{ width: `${st.completionPct}%` }}
											/>
										</div>
									)}
								</div>
							</article>
						);
					})}
				</div>
			)}
		</div>
	);
};
