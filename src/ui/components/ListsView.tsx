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
	sortCuratedListEntries,
	updateListEntryNote,
	type CuratedList,
	type CuratedListDraft,
	type CuratedListMode,
	type CuratedListSortMode,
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
	CheckCircleIcon,
	ChevronLeftIcon,
	CloseIcon,
	ExternalLinkIcon,
	FolderIcon,
	GripIcon,
	HeartIcon,
	ListIcon,
	MediaTypeIcon,
	NotebookIcon,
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

interface CuratorNoteFieldProps {
	value: string;
	placeholder: string;
	onCommit: (nextValue: string) => void;
}

const CuratorNoteField: React.FC<CuratorNoteFieldProps> = ({
	value,
	placeholder,
	onCommit,
}) => {
	const [draft, setDraft] = useState(value);
	const focusedRef = useRef(false);

	useEffect(() => {
		if (!focusedRef.current) {
			setDraft(value);
		}
	}, [value]);

	return (
		<input
			type="text"
			className="cvh-curator-note-input"
			value={draft}
			placeholder={placeholder}
			onClick={(e) => e.stopPropagation()}
			onFocus={() => {
				focusedRef.current = true;
			}}
			onChange={(e) => setDraft(e.target.value)}
			onBlur={() => {
				focusedRef.current = false;
				onCommit(draft);
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					(e.target as HTMLInputElement).blur();
				} else if (e.key === "Escape") {
					setDraft(value);
					(e.target as HTMLInputElement).blur();
				}
			}}
		/>
	);
};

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
	const addBarRef = useRef<HTMLDivElement | null>(null);
	const addInputRef = useRef<HTMLInputElement | null>(null);
	const editingTitleRef = useRef(false);
	const editingDescRef = useRef(false);

	const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("all");
	const [gallerySearch, setGallerySearch] = useState("");
	const [showCreatorBar, setShowCreatorBar] = useState(false);
	const [newListTitle, setNewListTitle] = useState("");
	const [newListMode, setNewListMode] = useState<CuratedListMode>("ranking");

	const [detailLayout, setDetailLayout] = useState<DetailLayout>("podium");
	const [addQuery, setAddQuery] = useState("");
	const [addDropdownOpen, setAddDropdownOpen] = useState(false);
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);

	const vaultLetterboxdLists = useMemo(
		() => findLetterboxdListCsvFilesInVault(app),
		[app]
	);

	const existingListTitleSet = useMemo(() => {
		const set = new Set<string>();
		for (const l of lists) {
			set.add(l.title.trim().toLowerCase());
			set.add(l.fileName.trim().toLowerCase());
		}
		return set;
	}, [lists]);

	const activeList = useMemo(
		() => (selectedListId ? lists.find((l) => l.id === selectedListId) ?? null : null),
		[lists, selectedListId]
	);

	const [draftTitle, setDraftTitle] = useState("");
	const [draftDesc, setDraftDesc] = useState("");

	// Reset detail UI state when switching to a different list
	useEffect(() => {
		if (activeList) {
			setDraftTitle(activeList.title);
			setDraftDesc(activeList.description ?? "");
			setDetailLayout(activeList.mode === "ranking" ? "podium" : "shelf");
			setConfirmDelete(false);
			setAddQuery("");
			setAddDropdownOpen(false);
		}
	}, [activeList?.id]);

	// Sync external edits without clobbering active typing
	useEffect(() => {
		if (!activeList) return;
		if (!editingTitleRef.current) {
			setDraftTitle(activeList.title);
		}
		if (!editingDescRef.current) {
			setDraftDesc(activeList.description ?? "");
		}
	}, [activeList?.title, activeList?.description]);

	// Close Quick-Add dropdown when clicking outside
	useEffect(() => {
		if (!addDropdownOpen) return;
		const onDocMouseDown = (e: MouseEvent): void => {
			if (addBarRef.current && !addBarRef.current.contains(e.target as Node)) {
				setAddDropdownOpen(false);
			}
		};
		document.addEventListener("mousedown", onDocMouseDown);
		return () => document.removeEventListener("mousedown", onDocMouseDown);
	}, [addDropdownOpen]);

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

	const addSearchMatches = useMemo(() => {
		const q = addQuery.trim().toLowerCase();
		if (!q) return { available: [] as MediaItem[], alreadyInListCount: 0 };
		const available: MediaItem[] = [];
		let alreadyInListCount = 0;

		for (const item of allItems) {
			const hay =
				`${item.title} ${item.originalTitle ?? ""} ${item.year ?? ""} ${item.directors.join(" ")} ${item.franchise ?? ""}`.toLowerCase();
			if (!hay.includes(q)) continue;
			if (existingItemIds.has(item.id)) {
				alreadyInListCount += 1;
				continue;
			}
			available.push(item);
			if (available.length >= 8) break;
		}

		return { available, alreadyInListCount };
	}, [addQuery, allItems, existingItemIds]);

	const visibleGalleryLists = useMemo(() => {
		const q = gallerySearch.trim().toLowerCase();
		return lists.filter((l) => {
			if (galleryFilter !== "all" && l.mode !== galleryFilter) return false;
			if (!q) return true;
			const hay = `${l.title} ${l.description ?? ""} ${l.itemLinks.join(" ")}`.toLowerCase();
			return hay.includes(q);
		});
	}, [lists, galleryFilter, gallerySearch]);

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

	const handleCreateCustomList = async (e: React.FormEvent): Promise<void> => {
		e.preventDefault();
		const cleanTitle =
			newListTitle.trim() ||
			(locale === "pt-BR"
				? newListMode === "ranking"
					? "Novo Ranking"
					: "Nova Prateleira"
				: newListMode === "ranking"
					? "New Ranking"
					: "New Shelf");
		const draft: CuratedListDraft = {
			title: cleanTitle,
			description: "",
			mode: newListMode,
			itemLinks: [],
			entries: [],
		};
		const file = await createCuratedListNote(app, draft, settings);
		setShowCreatorBar(false);
		setNewListTitle("");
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
		if (cleanTitle === activeList.title && cleanDesc === (activeList.description ?? "")) {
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
		setAddDropdownOpen(false);
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
		addInputRef.current?.focus();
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

	const handleQuickSort = async (mode: CuratedListSortMode): Promise<void> => {
		if (!activeList || activeList.entries.length <= 1) return;
		const nextEntries = sortCuratedListEntries(activeList.entries, allItems, mode);
		await persistList(activeList, buildDraftFromActive(activeList, { entries: nextEntries }));
		new Notice(t("lists.sort.appliedNotice"));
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
								onBlur={() => {
									if (confirmDelete) setConfirmDelete(false);
								}}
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
							onFocus={() => {
								editingTitleRef.current = true;
							}}
							onChange={(e) => setDraftTitle(e.target.value)}
							onBlur={() => {
								editingTitleRef.current = false;
								void handleSaveMeta();
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") (e.target as HTMLInputElement).blur();
								if (e.key === "Escape") {
									setDraftTitle(activeList.title);
									(e.target as HTMLInputElement).blur();
								}
							}}
						/>
						<input
							type="text"
							className="cvh-list-hero-desc-input"
							value={draftDesc}
							placeholder={t("lists.descPlaceholder")}
							onFocus={() => {
								editingDescRef.current = true;
							}}
							onChange={(e) => setDraftDesc(e.target.value)}
							onBlur={() => {
								editingDescRef.current = false;
								void handleSaveMeta();
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") (e.target as HTMLInputElement).blur();
								if (e.key === "Escape") {
									setDraftDesc(activeList.description ?? "");
									(e.target as HTMLInputElement).blur();
								}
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

				{/* Quick Add + Sort + Layout Switcher */}
				<div className="cvh-lists-toolbar-row">
					<div className="cvh-lists-add-bar" ref={addBarRef}>
						<div className="cvh-search-box cvh-lists-add-search">
							<SearchIcon size={14} className="cvh-search-icon" />
							<input
								ref={addInputRef}
								type="text"
								className="cvh-search-input"
								placeholder={t("lists.addItemPlaceholder")}
								value={addQuery}
								onFocus={() => {
									if (addQuery.trim()) setAddDropdownOpen(true);
								}}
								onChange={(e) => {
									setAddQuery(e.target.value);
									setAddDropdownOpen(e.target.value.trim().length > 0);
								}}
								onKeyDown={(e) => {
									if (e.key === "Escape") {
										setAddDropdownOpen(false);
									} else if (
										e.key === "Enter" &&
										addSearchMatches.available.length > 0
									) {
										e.preventDefault();
										void handleAddItem(addSearchMatches.available[0]);
									}
								}}
							/>
						</div>
						<span className="cvh-muted cvh-lists-drag-hint">
							{t("lists.dragHint")}
						</span>

						{addDropdownOpen && addQuery.trim().length > 0 && (
							<div className="cvh-lists-add-dropdown">
								{addSearchMatches.available.length > 0 ? (
									addSearchMatches.available.map((cand) => (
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
											<span className="cvh-log-picker-title">
												{cand.title}
											</span>
											{cand.year && (
												<span className="cvh-muted">{cand.year}</span>
											)}
											<span className="cvh-pill cvh-pill-subtle">
												+ {t("lists.addItemBtn")}
											</span>
										</button>
									))
								) : (
									<div className="cvh-lists-add-empty">
										{addSearchMatches.alreadyInListCount > 0
											? t("lists.addAlreadyInList")
											: t("lists.addNoMatch", { query: addQuery.trim() })}
									</div>
								)}
							</div>
						)}
					</div>

					<div className="cvh-lists-toolbar-controls">
						{resolvedEntries.length > 1 && (
							<select
								className="cvh-select cvh-lists-sort-select"
								value=""
								aria-label={t("lists.sort.placeholder")}
								onChange={(e) => {
									const val = e.target.value as CuratedListSortMode | "";
									if (val) void handleQuickSort(val);
								}}
							>
								<option value="">{t("lists.sort.placeholder")}</option>
								<option value="rating_desc">{t("lists.sort.ratingDesc")}</option>
								<option value="year_desc">{t("lists.sort.yearDesc")}</option>
								<option value="year_asc">{t("lists.sort.yearAsc")}</option>
								<option value="title_asc">{t("lists.sort.titleAsc")}</option>
								<option value="reverse">{t("lists.sort.reverse")}</option>
							</select>
						)}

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
				</div>

				{/* Empty Items */}
				{resolvedEntries.length === 0 ? (
					<p className="cvh-muted-box">{t("lists.emptyItems")}</p>
				) : detailLayout === "editorial" ? (
					/* 2-COLUMN MUBI-STYLE EDITORIAL GRID WITH CONTROLLED CURATOR NOTES */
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
									key={entry.link}
									{...dragProps(idx)}
									className={`cvh-editorial-list-card ${!entry.item ? "is-missing" : ""} ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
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
														<span className="cvh-pill cvh-pill-missing">
															{t("lists.missingBadge")}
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

										<CuratorNoteField
											value={entry.note ?? ""}
											placeholder={t("lists.curatorNotePlaceholder")}
											onCommit={(val) => void handleUpdateNote(idx, val)}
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
								<div
									className={`cvh-list-podium-grid is-count-${top3.length}`}
								>
									{top3.map((entry, idx) => {
										const medalClass =
											idx === 0
												? "is-gold"
												: idx === 1
													? "is-silver"
													: "is-bronze";
										const hasBackdrop = Boolean(entry.item?.backdropUrl);
										return (
											<article
												key={entry.link}
												{...dragProps(idx)}
												className={`cvh-list-podium-card ${idx === 0 ? "is-champion" : ""} ${hasBackdrop ? "has-backdrop" : ""} ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
												style={
													hasBackdrop && entry.item?.backdropUrl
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
																			min: entry.item
																				.runtimeMin,
																		})}
																	</span>
																)}
															</>
														) : (
															<span className="cvh-pill cvh-pill-missing">
																{t("lists.missingBadge")}
															</span>
														)}
													</div>

													{entry.item?.rating !== undefined && (
														<div className="cvh-podium-rating-line">
															<span className="cvh-poster-stars">
																{formatStarGlyphs(
																	entry.item.rating
																)}
															</span>
															<span className="cvh-podium-rating-num">
																{formatRating(
																	entry.item.rating,
																	settings.ratingDisplayMode
																)}
															</span>
														</div>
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
												key={entry.link}
												{...dragProps(idx)}
												className={`cvh-shelf-card ${!entry.item ? "is-missing" : ""} ${dragOverIndex === idx && dragIndex !== idx ? "is-drag-over" : ""}`}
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
													{entry.note && (
														<span
															className="cvh-shelf-note-badge"
															title={`“${entry.note}”`}
														>
															<NotebookIcon size={11} />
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
														{entry.item ? (
															<>
																<span className="cvh-muted">
																	{entry.item.year ?? ""}
																</span>
																{entry.item.rating !==
																	undefined && (
																	<span className="cvh-poster-stars">
																		{formatStarGlyphs(
																			entry.item.rating
																		)}
																	</span>
																)}
															</>
														) : (
															<span className="cvh-pill cvh-pill-missing">
																{t("lists.missingBadge")}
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
					{lists.length > 0 && (
						<div className="cvh-search-box cvh-lists-gallery-search">
							<SearchIcon size={14} className="cvh-search-icon" />
							<input
								type="search"
								className="cvh-search-input"
								placeholder={t("lists.searchPlaceholder")}
								value={gallerySearch}
								onChange={(e) => setGallerySearch(e.target.value)}
							/>
						</div>
					)}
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
						onClick={() => setShowCreatorBar((v) => !v)}
					>
						<PlusIcon size={14} />
						<span>{t("lists.newList")}</span>
					</button>
				</div>
			</header>

			{/* Inline Quick List Creator */}
			{showCreatorBar && (
				<form
					className="cvh-lists-creator-bar"
					onSubmit={(e) => void handleCreateCustomList(e)}
				>
					<input
						type="text"
						autoFocus
						className="cvh-input cvh-lists-creator-input"
						placeholder={t("lists.createTitlePlaceholder")}
						value={newListTitle}
						onChange={(e) => setNewListTitle(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Escape") setShowCreatorBar(false);
						}}
					/>
					<div className="cvh-segmented-sm" role="group">
						<button
							type="button"
							className={`cvh-seg-btn ${newListMode === "ranking" ? "is-active" : ""}`}
							onClick={() => setNewListMode("ranking")}
						>
							<TrophyIcon size={13} />
							<span>{t("lists.mode.ranking")}</span>
						</button>
						<button
							type="button"
							className={`cvh-seg-btn ${newListMode === "shelf" ? "is-active" : ""}`}
							onClick={() => setNewListMode("shelf")}
						>
							<ListIcon size={13} />
							<span>{t("lists.mode.shelf")}</span>
						</button>
					</div>
					<button type="submit" className="cvh-btn-primary cvh-btn-sm">
						<PlusIcon size={13} />
						<span>{t("lists.createConfirm")}</span>
					</button>
					<button
						type="button"
						className="cvh-icon-btn"
						title={t("detail.cancel")}
						onClick={() => setShowCreatorBar(false)}
					>
						<CloseIcon size={14} />
					</button>
				</form>
			)}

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
					{vaultLetterboxdLists.map((lbList) => {
						const alreadyImported = existingListTitleSet.has(
							lbList.name.trim().toLowerCase()
						);
						return (
							<button
								key={lbList.path}
								type="button"
								className={`cvh-btn-secondary cvh-btn-sm ${alreadyImported ? "is-imported-tpl" : "is-active-tool"}`}
								onClick={() =>
									void handleImportVaultLetterboxdList(lbList.path, lbList.name)
								}
							>
								{alreadyImported ? (
									<CheckCircleIcon size={12} />
								) : (
									<FolderIcon size={12} />
								)}
								<span>
									{t("lists.importVaultList", { name: lbList.name })}
								</span>
								{alreadyImported && (
									<span className="cvh-pill cvh-pill-subtle">
										{t("lists.alreadyImported")}
									</span>
								)}
							</button>
						);
					})}
				</div>
			</section>

			{visibleGalleryLists.length === 0 ? (
				<p className="cvh-muted-box">
					{lists.length > 0 && gallerySearch.trim()
						? t("lists.noSearchMatch")
						: t("lists.emptyVault", { folder: settings.listsFolder || "Listas" })}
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
								<div
									className={`cvh-list-collage is-slots-${covers.length}`}
								>
									{covers.length === 0 ? (
										<div className="cvh-list-collage-placeholder">
											{list.mode === "ranking" ? (
												<TrophyIcon size={24} />
											) : (
												<ListIcon size={24} />
											)}
										</div>
									) : (
										covers.map((url, slot) => (
											<div key={slot} className="cvh-list-collage-slot">
												<img
													src={url}
													alt=""
													loading="lazy"
													className="cvh-card-img"
												/>
											</div>
										))
									)}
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
										<div className="cvh-list-card-progress-block">
											<div className="cvh-list-card-progress-meta">
												<span className="cvh-muted">
													{t("lists.progressSummary", {
														watched: st.watched,
														total: st.total,
														pct: st.completionPct,
													})}
												</span>
											</div>
											<div className="cvh-progress-track">
												<div
													className="cvh-progress-fill"
													style={{ width: `${st.completionPct}%` }}
												/>
											</div>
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
