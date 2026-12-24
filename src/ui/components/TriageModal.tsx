import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App, Notice } from "obsidian";
import {
	WATCH_STATUSES,
	type CineVaultSettings,
	type MediaEditableFields,
	type MediaItem,
	type WatchStatus,
} from "../../types/media";
import {
	buildReversibleTriageChanges,
	buildTriageQueue,
	computeShiftRangeSelection,
	computeTriageStats,
	getItemMissingMetadataFields,
	pickInitialTriagePreset,
	popUndoEntry,
	pushUndoEntry,
	type TriageAction,
	type TriagePresetId,
	type TriageUndoEntry,
} from "../../data/triage";
import { mediaItemToEditable } from "../../data/normalize";
import { updateMediaFrontmatter } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { formatRating } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseIcon,
	DiscIcon,
	ExternalLinkIcon,
	HeartIcon,
	MediaTypeIcon,
	SearchIcon,
	StatusIcon,
	TicketIcon,
	UndoIcon,
	ZapIcon,
} from "../icons/MediaIcons";
import { RatingBadge, RatingEditor } from "./RatingControl";

export interface TriageModalProps {
	app: App;
	settings: CineVaultSettings;
	items: MediaItem[];
	onClose: () => void;
	onPatchItem: (filePath: string, patch: Partial<MediaEditableFields>) => void;
	onSelectItem: (item: MediaItem) => void;
}

type TriageMode = "flashcard" | "batch";

const BATCH_PAGE_SIZE = 300;

function getTriageStatusSlug(status: WatchStatus): string {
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

const QUICK_RATING_OPTIONS: Array<{ value: number; stars: string; ten: string }> = [
	{ value: 10, stars: "5★", ten: "10" },
	{ value: 9, stars: "4.5★", ten: "9" },
	{ value: 8, stars: "4★", ten: "8" },
	{ value: 7, stars: "3.5★", ten: "7" },
	{ value: 6, stars: "3★", ten: "6" },
	{ value: 5, stars: "2.5★", ten: "5" },
	{ value: 4, stars: "2★", ten: "4" },
	{ value: 2, stars: "1★", ten: "2" },
];

export const TriageModal: React.FC<TriageModalProps> = ({
	app,
	settings,
	items,
	onClose,
	onPatchItem,
	onSelectItem,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const [mode, setMode] = useState<TriageMode>("flashcard");
	const [preset, setPreset] = useState<TriagePresetId>(() =>
		pickInitialTriagePreset(computeTriageStats(items))
	);
	const [searchQuery, setSearchQuery] = useState("");
	const [cursor, setCursor] = useState(0);
	const [autoAdvance, setAutoAdvance] = useState(true);
	const [undoStack, setUndoStack] = useState<TriageUndoEntry[]>([]);
	const [busy, setBusy] = useState(false);
	const [backdropFailedId, setBackdropFailedId] = useState<string | null>(null);

	// Batch table state
	const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
	const [anchorId, setAnchorId] = useState<string | null>(null);
	const [tagInput, setTagInput] = useState("");
	const [genreInput, setGenreInput] = useState("");
	const [visibleLimit, setVisibleLimit] = useState(BATCH_PAGE_SIZE);

	// Keep a fresh lookup of items by filePath for persistence & undo
	const itemsByPathRef = useRef<Map<string, MediaItem>>(new Map());
	useEffect(() => {
		const map = new Map<string, MediaItem>();
		for (const item of items) map.set(item.filePath, item);
		itemsByPathRef.current = map;
	}, [items]);

	const stats = useMemo(() => computeTriageStats(items), [items]);
	const queue = useMemo(
		() => buildTriageQueue(items, preset, searchQuery),
		[items, preset, searchQuery]
	);

	// Clamp cursor whenever queue length changes
	useEffect(() => {
		if (queue.length === 0) {
			setCursor(0);
		} else if (cursor >= queue.length) {
			setCursor(queue.length - 1);
		}
	}, [queue.length, cursor]);

	// Prune selection when preset/search narrows the queue
	useEffect(() => {
		const visibleSet = new Set(queue.map((i) => i.id));
		setSelectedIds((prev) => {
			let changed = false;
			const next = new Set<string>();
			for (const id of prev) {
				if (visibleSet.has(id)) next.add(id);
				else changed = true;
			}
			return changed ? next : prev;
		});
	}, [queue]);

	const currentItem = queue[cursor] ?? null;

	const persistChanges = useCallback(
		async (
			pairs: Array<{ filePath: string; patch: Partial<MediaEditableFields> }>
		): Promise<void> => {
			setBusy(true);
			try {
				for (const { filePath, patch } of pairs) {
					const base = itemsByPathRef.current.get(filePath);
					if (!base) continue;
					onPatchItem(filePath, patch);
					const fullFields: MediaEditableFields = {
						...mediaItemToEditable(base),
						...patch,
					};
					await updateMediaFrontmatter(app, filePath, fullFields);
				}
			} finally {
				setBusy(false);
			}
		},
		[app, onPatchItem]
	);

	const applyAction = useCallback(
		async (
			targets: MediaItem[],
			action: TriageAction,
			label: string,
			options: { advanceFlashcard?: boolean; notifyBatch?: boolean } = {}
		): Promise<void> => {
			if (targets.length === 0 || busy) return;
			const changes = buildReversibleTriageChanges(targets, action);
			if (changes.length === 0) {
				if (options.advanceFlashcard && autoAdvance && cursor + 1 < queue.length) {
					setCursor((c) => Math.min(queue.length - 1, c + 1));
				}
				return;
			}

			const entry: TriageUndoEntry = {
				id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
				label,
				changes,
				timestamp: Date.now(),
			};
			setUndoStack((prev) => pushUndoEntry(prev, entry));

			// Check if the single flashcard item will naturally leave the current preset
			const singleItemLeavesPreset =
				options.advanceFlashcard &&
				targets.length === 1 &&
				((preset === "unrated" &&
					(action.kind === "setRating" ||
						(action.kind === "setStatus" && action.status !== "Assistido"))) ||
					(preset === "watchlist" &&
						action.kind === "setStatus" &&
						action.status !== "Watchlist") ||
					(preset === "no_genres" && action.kind === "addGenre"));

			await persistChanges(changes.map((c) => ({ filePath: c.filePath, patch: c.after })));

			if (options.advanceFlashcard && autoAdvance && !singleItemLeavesPreset) {
				setCursor((c) => (c + 1 < queue.length ? c + 1 : c));
			}

			if (options.notifyBatch) {
				new Notice(t("triage.batch.appliedNotice", { count: changes.length, label }));
			}
		},
		[autoAdvance, busy, cursor, persistChanges, preset, queue.length, t]
	);

	const handleUndo = useCallback(async (): Promise<void> => {
		if (busy) return;
		const { entry, rest } = popUndoEntry(undoStack);
		if (!entry) return;
		setUndoStack(rest);
		await persistChanges(
			entry.changes.map((c) => ({ filePath: c.filePath, patch: c.before }))
		);
		new Notice(t("triage.undoNotice", { label: entry.label }));
	}, [busy, persistChanges, t, undoStack]);

	// Global keyboard shortcuts: Escape, Ctrl+Z, and Flashcard 1–9 / F / O / Arrows
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent): void => {
			if (e.key === "Escape") {
				e.preventDefault();
				onClose();
				return;
			}

			const target = e.target as HTMLElement | null;
			const isInputFocused =
				target !== null &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable);

			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
				if (!isInputFocused) {
					e.preventDefault();
					void handleUndo();
				}
				return;
			}

			if (isInputFocused || mode !== "flashcard" || !currentItem || busy) return;
			if (e.ctrlKey || e.metaKey || e.altKey) return;

			const todayIso = getLocalTodayIso();
			const key = e.key.toLowerCase();

			if (key >= "1" && key <= "5") {
				e.preventDefault();
				const stars = Number(key);
				const ratingVal = stars * 2;
				void applyAction(
					[currentItem],
					{ kind: "setRating", rating: ratingVal },
					`${currentItem.title} → ${stars}★`,
					{ advanceFlashcard: true }
				);
				return;
			}

			if (key === "6") {
				e.preventDefault();
				void applyAction(
					[currentItem],
					{ kind: "setStatus", status: "Assistido", todayIso },
					`${currentItem.title} → ${statusLabel("Assistido")}`,
					{ advanceFlashcard: true }
				);
				return;
			}

			if (key === "7") {
				e.preventDefault();
				void applyAction(
					[currentItem],
					{ kind: "setStatus", status: "Watchlist", todayIso },
					`${currentItem.title} → ${statusLabel("Watchlist")}`,
					{ advanceFlashcard: true }
				);
				return;
			}

			if (key === "8") {
				e.preventDefault();
				void applyAction(
					[currentItem],
					{ kind: "setStatus", status: "Abandonado", todayIso },
					`${currentItem.title} → ${statusLabel("Abandonado")}`,
					{ advanceFlashcard: true }
				);
				return;
			}

			if (key === "9") {
				e.preventDefault();
				const nextCinema = !currentItem.seenInCinema;
				void applyAction(
					[currentItem],
					{ kind: "setCinema", seenInCinema: nextCinema },
					`${currentItem.title} → ${t("cinema.badge")}`,
					{ advanceFlashcard: false }
				);
				return;
			}

			if (key === "f") {
				e.preventDefault();
				void applyAction(
					[currentItem],
					{ kind: "setFavorite", favorite: !currentItem.favorite },
					`${currentItem.title} → ${t("detail.favorite")}`,
					{ advanceFlashcard: false }
				);
				return;
			}

			if (key === "o") {
				e.preventDefault();
				void applyAction(
					[currentItem],
					{ kind: "setOwned", owned: !currentItem.owned },
					`${currentItem.title} → ${t("filters.ownedOnly")}`,
					{ advanceFlashcard: false }
				);
				return;
			}

			if (e.key === "ArrowRight" || e.key === " ") {
				e.preventDefault();
				setCursor((c) => Math.min(queue.length - 1, c + 1));
				return;
			}

			if (e.key === "ArrowLeft") {
				e.preventDefault();
				setCursor((c) => Math.max(0, c - 1));
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		applyAction,
		busy,
		currentItem,
		handleUndo,
		mode,
		onClose,
		queue.length,
		statusLabel,
		t,
	]);

	const orderedIds = useMemo(() => queue.map((i) => i.id), [queue]);
	const selectedItems = useMemo(
		() => queue.filter((i) => selectedIds.has(i.id)),
		[queue, selectedIds]
	);

	const handleToggleRow = (itemId: string, shiftKey: boolean): void => {
		setSelectedIds((prev) =>
			computeShiftRangeSelection(orderedIds, anchorId, itemId, prev, shiftKey)
		);
		setAnchorId(itemId);
	};

	const presets: Array<{ id: TriagePresetId; label: string; count: number }> = [
		{ id: "unrated", label: t("triage.presetLabel.unrated"), count: stats.unrated },
		{ id: "watchlist", label: t("triage.presetLabel.watchlist"), count: stats.watchlist },
		{ id: "no_genres", label: t("triage.presetLabel.no_genres"), count: stats.noGenres },
		{ id: "incomplete", label: t("triage.presetLabel.incomplete"), count: stats.incomplete },
		{ id: "all", label: t("triage.presetLabel.all"), count: stats.all },
	];

	const currentMissingFields = useMemo(
		() => (currentItem ? getItemMissingMetadataFields(currentItem) : []),
		[currentItem]
	);

	const visibleBatchItems = useMemo(
		() => queue.slice(0, visibleLimit),
		[queue, visibleLimit]
	);

	const visibleBatchIds = useMemo(
		() => visibleBatchItems.map((i) => i.id),
		[visibleBatchItems]
	);

	const progressPct =
		queue.length > 0 ? Math.min(100, Math.round(((cursor + 1) / queue.length) * 100)) : 0;

	const todayIso = getLocalTodayIso();

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div className="cvh-modal cvh-triage-modal" onClick={(e) => e.stopPropagation()}>
				<header className="cvh-modal-header cvh-triage-header">
					<div className="cvh-triage-title-block">
						<div className="cvh-triage-title-row">
							<ZapIcon size={17} className="cvh-accent-icon" />
							<h2 className="cvh-modal-title">{t("triage.title")}</h2>
						</div>
						<p className="cvh-muted">{t("triage.subtitle")}</p>
					</div>

					<div className="cvh-triage-header-right">
						<div className="cvh-segmented-sm" role="group">
							<button
								type="button"
								className={`cvh-seg-btn ${mode === "flashcard" ? "is-active" : ""}`}
								onClick={() => setMode("flashcard")}
							>
								<span>{t("triage.mode.flashcard")}</span>
							</button>
							<button
								type="button"
								className={`cvh-seg-btn ${mode === "batch" ? "is-active" : ""}`}
								onClick={() => setMode("batch")}
							>
								<span>{t("triage.mode.batch")}</span>
							</button>
						</div>

						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							disabled={undoStack.length === 0 || busy}
							title={t("triage.shortcut.undo")}
							onClick={() => void handleUndo()}
						>
							<UndoIcon size={13} />
							<span>
								{undoStack.length > 0
									? t("triage.undoWithCount", { count: undoStack.length })
									: t("triage.undo")}
							</span>
						</button>

						<button
							type="button"
							className="cvh-icon-btn"
							title={t("detail.close")}
							onClick={onClose}
						>
							<CloseIcon size={16} />
						</button>
					</div>
				</header>

				{/* Queue Presets & Search */}
				<div className="cvh-triage-toolbar">
					<div className="cvh-triage-presets">
						{presets.map((p) => (
							<button
								key={p.id}
								type="button"
								className={`cvh-triage-preset-btn ${preset === p.id ? "is-active" : ""} ${p.count === 0 ? "is-empty" : ""}`}
								onClick={() => {
									setPreset(p.id);
									setCursor(0);
									setVisibleLimit(BATCH_PAGE_SIZE);
								}}
							>
								<span>{p.label}</span>
								<span className="cvh-triage-preset-count">{p.count}</span>
							</button>
						))}
					</div>

					<div className="cvh-search-box cvh-triage-search">
						<SearchIcon size={14} className="cvh-search-icon" />
						<input
							type="search"
							className="cvh-search-input"
							placeholder={t("triage.batch.searchPlaceholder")}
							value={searchQuery}
							onChange={(e) => {
								setSearchQuery(e.target.value);
								setCursor(0);
								setVisibleLimit(BATCH_PAGE_SIZE);
							}}
						/>
					</div>
				</div>

				{/* Body */}
				<div className="cvh-triage-body">
					{queue.length === 0 ? (
						<div className="cvh-muted-box cvh-triage-empty">
							<ZapIcon size={26} />
							<p>{t("triage.emptyQueue")}</p>
						</div>
					) : mode === "flashcard" && currentItem ? (
						<div className="cvh-flashcard-stage">
							<div className="cvh-flashcard-hero">
								{currentItem.backdropUrl && backdropFailedId !== currentItem.id && (
									<>
										<img
											src={currentItem.backdropUrl}
											alt=""
											className="cvh-flashcard-backdrop-img"
											onError={() => setBackdropFailedId(currentItem.id)}
										/>
										<div className="cvh-flashcard-backdrop-scrim" />
									</>
								)}

								<div className="cvh-flashcard-poster">
									{currentItem.posterUrl ? (
										<img
											src={currentItem.posterUrl}
											alt={currentItem.title}
											className="cvh-card-img"
										/>
									) : (
										<div className="cvh-poster-fallback">
											<span className="cvh-poster-fallback-title">
												{currentItem.title}
											</span>
										</div>
									)}
								</div>

								<div className="cvh-flashcard-info">
									<div className="cvh-flashcard-topmeta">
										<span className="cvh-pill cvh-pill-subtle">
											<MediaTypeIcon type={currentItem.type} size={12} />
											<span>{mediaTypeLabel(currentItem.type)}</span>
										</span>
										<span
											className={`cvh-pill cvh-pill-status is-${getTriageStatusSlug(currentItem.status)}`}
										>
											<StatusIcon status={currentItem.status} size={12} />
											<span>{statusLabel(currentItem.status)}</span>
										</span>
										{currentItem.rating !== undefined && (
											<RatingBadge
												rating={currentItem.rating}
												mode={settings.ratingDisplayMode}
												compact
											/>
										)}
										{currentItem.seenInCinema && (
											<span className="cvh-pill cvh-pill-cinema">
												<TicketIcon size={11} />
												<span>
													{currentItem.cinemaFormat || t("cinema.badge")}
												</span>
											</span>
										)}
									</div>

									<h3 className="cvh-flashcard-title">
										{currentItem.title}
										{currentItem.year && (
											<span className="cvh-editorial-year">
												{" "}
												{currentItem.year}
											</span>
										)}
									</h3>

									<div className="cvh-flashcard-subline">
										{currentItem.directors.length > 0 && (
											<span>{currentItem.directors.join(", ")}</span>
										)}
										{currentItem.runtimeMin && (
											<span>
												{t("card.runtimeMin", {
													min: currentItem.runtimeMin,
												})}
											</span>
										)}
										{currentItem.franchise && (
											<span className="cvh-byline-accent">
												{currentItem.franchise}
											</span>
										)}
									</div>

									{currentMissingFields.length > 0 && (
										<div className="cvh-triage-missing-row">
											<span className="cvh-triage-missing-label">
												{t("triage.missingPrefix")}
											</span>
											{currentMissingFields.map((field) => (
												<span key={field} className="cvh-triage-missing-pill">
													{t(`triage.missing.${field}`)}
												</span>
											))}
										</div>
									)}

									{currentItem.genres.length > 0 && (
										<div className="cvh-chip-list">
											{currentItem.genres.slice(0, 5).map((g) => (
												<span key={g} className="cvh-genre-tag">
													{g}
												</span>
											))}
										</div>
									)}

									{currentItem.overview && (
										<p className="cvh-flashcard-overview">
											{currentItem.overview}
										</p>
									)}

									{/* Compact Interactive Half-Star Editor (no redundant 10-chip strip) */}
									<div className="cvh-flashcard-rating-row">
										<RatingEditor
											value={currentItem.rating}
											mode={settings.ratingDisplayMode}
											showShortcuts={false}
											compact
											onChange={(val) =>
												void applyAction(
													[currentItem],
													{ kind: "setRating", rating: val },
													`${currentItem.title} → ${val !== undefined ? formatRating(val, settings.ratingDisplayMode) : "—"}`,
													{ advanceFlashcard: true }
												)
											}
										/>
									</div>

									{/* Grouped Keyboard Action Deck */}
									<div className="cvh-flashcard-action-deck">
										<div className="cvh-triage-action-group">
											<span className="cvh-triage-group-label">
												{t("triage.group.rating")}
											</span>
											<div className="cvh-triage-group-btns">
												{[1, 2, 3, 4, 5].map((star) => (
													<button
														key={star}
														type="button"
														className={`cvh-triage-key-btn ${currentItem.rating === star * 2 ? "is-active" : ""}`}
														onClick={() =>
															void applyAction(
																[currentItem],
																{
																	kind: "setRating",
																	rating: star * 2,
																},
																`${currentItem.title} → ${star}★`,
																{ advanceFlashcard: true }
															)
														}
													>
														<kbd>{star}</kbd>
														<span>{star}★</span>
													</button>
												))}
											</div>
										</div>

										<div className="cvh-triage-action-group">
											<span className="cvh-triage-group-label">
												{t("triage.group.status")}
											</span>
											<div className="cvh-triage-group-btns">
												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.status === "Assistido" ? "is-watched-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setStatus",
																status: "Assistido",
																todayIso,
															},
															`${currentItem.title} → ${statusLabel("Assistido")}`,
															{ advanceFlashcard: true }
														)
													}
												>
													<kbd>6</kbd>
													<span>{statusLabel("Assistido")}</span>
												</button>

												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.status === "Watchlist" ? "is-watchlist-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setStatus",
																status: "Watchlist",
																todayIso,
															},
															`${currentItem.title} → ${statusLabel("Watchlist")}`,
															{ advanceFlashcard: true }
														)
													}
												>
													<kbd>7</kbd>
													<span>{statusLabel("Watchlist")}</span>
												</button>

												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.status === "Abandonado" ? "is-dropped-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setStatus",
																status: "Abandonado",
																todayIso,
															},
															`${currentItem.title} → ${statusLabel("Abandonado")}`,
															{ advanceFlashcard: true }
														)
													}
												>
													<kbd>8</kbd>
													<span>{statusLabel("Abandonado")}</span>
												</button>
											</div>
										</div>

										<div className="cvh-triage-action-group">
											<span className="cvh-triage-group-label">
												{t("triage.group.flags")}
											</span>
											<div className="cvh-triage-group-btns">
												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.seenInCinema ? "is-cinema-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setCinema",
																seenInCinema:
																	!currentItem.seenInCinema,
															},
															`${currentItem.title} → ${t("cinema.badge")}`,
															{ advanceFlashcard: false }
														)
													}
												>
													<kbd>9</kbd>
													<TicketIcon size={12} />
													<span>{t("cinema.badge")}</span>
												</button>

												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.favorite ? "is-fav-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setFavorite",
																favorite: !currentItem.favorite,
															},
															`${currentItem.title} → ${t("detail.favorite")}`,
															{ advanceFlashcard: false }
														)
													}
												>
													<kbd>F</kbd>
													<HeartIcon
														filled={currentItem.favorite}
														size={12}
													/>
													<span>{t("detail.favorite")}</span>
												</button>

												<button
													type="button"
													className={`cvh-triage-key-btn ${currentItem.owned ? "is-owned-active" : ""}`}
													onClick={() =>
														void applyAction(
															[currentItem],
															{
																kind: "setOwned",
																owned: !currentItem.owned,
															},
															`${currentItem.title} → ${t("filters.ownedOnly")}`,
															{ advanceFlashcard: false }
														)
													}
												>
													<kbd>O</kbd>
													<DiscIcon size={12} />
													<span>{t("filters.ownedOnly")}</span>
												</button>
											</div>
										</div>
									</div>
								</div>
							</div>

							{/* Flashcard Navigation Footer + Progress Bar */}
							<div className="cvh-flashcard-footer">
								<div className="cvh-flashcard-nav-left">
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										disabled={cursor <= 0}
										onClick={() => setCursor((c) => Math.max(0, c - 1))}
									>
										<ChevronLeftIcon size={14} />
										<span>{t("triage.prev")}</span>
									</button>
									<div className="cvh-flashcard-progress-pill">
										<span className="cvh-flashcard-progress-text">
											{t("triage.progress", {
												current: cursor + 1,
												total: queue.length,
											})}
										</span>
										<div className="cvh-flashcard-progress-track">
											<div
												className="cvh-flashcard-progress-fill"
												style={{ width: `${progressPct}%` }}
											/>
										</div>
									</div>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										disabled={cursor >= queue.length - 1}
										onClick={() =>
											setCursor((c) => Math.min(queue.length - 1, c + 1))
										}
									>
										<span>{t("triage.skip")}</span>
										<ChevronRightIcon size={14} />
									</button>
								</div>

								<div className="cvh-flashcard-nav-right">
									<label className="cvh-field-check">
										<input
											type="checkbox"
											checked={autoAdvance}
											onChange={(e) => setAutoAdvance(e.target.checked)}
										/>
										<span>{t("triage.autoAdvance")}</span>
									</label>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={() => {
											onClose();
											onSelectItem(currentItem);
										}}
									>
										<ExternalLinkIcon size={13} />
										<span>{t("triage.openDetail")}</span>
									</button>
								</div>
							</div>

							{/* Compact Shortcuts Legend with Crisp Keycaps */}
							<div className="cvh-triage-shortcuts-bar">
								<span className="cvh-shortcut-chip">
									<kbd>1–5</kbd>
									<span>{t("triage.group.rating")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>6</kbd>
									<span>{statusLabel("Assistido")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>7</kbd>
									<span>{statusLabel("Watchlist")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>8</kbd>
									<span>{statusLabel("Abandonado")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>9</kbd>
									<span>{t("cinema.badge")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>F</kbd>
									<span>{t("detail.favorite")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>O</kbd>
									<span>{t("filters.ownedOnly")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>←/→</kbd>
									<span>{t("triage.skip")}</span>
								</span>
								<span className="cvh-shortcut-chip">
									<kbd>Ctrl+Z</kbd>
									<span>{t("triage.undo")}</span>
								</span>
							</div>
						</div>
					) : (
						/* BATCH TABLE MODE (Shift+Click + Undo) */
						<div className="cvh-batch-stage">
							<div className="cvh-batch-action-bar">
								<div className="cvh-batch-sel-controls">
									<span className="cvh-badge">
										{t("triage.batch.selected", { count: selectedIds.size })}
									</span>
									<button
										type="button"
										className="cvh-btn-ghost cvh-btn-xs"
										onClick={() => setSelectedIds(new Set(visibleBatchIds))}
									>
										{t("triage.batch.selectAll")}
									</button>
									{selectedIds.size > 0 && (
										<button
											type="button"
											className="cvh-btn-ghost cvh-btn-xs"
											onClick={() => setSelectedIds(new Set())}
										>
											{t("triage.batch.clearSelection")}
										</button>
									)}
									<span className="cvh-muted cvh-batch-shift-hint">
										{t("triage.batch.shiftHint")}
									</span>
								</div>

								{selectedItems.length > 0 && (
									<div className="cvh-batch-ops">
										<select
											className="dropdown cvh-select"
											value=""
											disabled={busy}
											onChange={(e) => {
												const val = e.target.value as WatchStatus;
												if (!val) return;
												void applyAction(
													selectedItems,
													{ kind: "setStatus", status: val, todayIso },
													statusLabel(val),
													{ notifyBatch: true }
												);
											}}
										>
											<option value="">{t("triage.batch.applyStatus")}</option>
											{WATCH_STATUSES.map((st) => (
												<option key={st} value={st}>
													{statusLabel(st)}
												</option>
											))}
										</select>

										<select
											className="dropdown cvh-select"
											value=""
											disabled={busy}
											onChange={(e) => {
												if (!e.target.value) return;
												const val =
													e.target.value === "clear"
														? undefined
														: Number(e.target.value);
												void applyAction(
													selectedItems,
													{ kind: "setRating", rating: val },
													val !== undefined
														? formatRating(
																val,
																settings.ratingDisplayMode
															)
														: t("detail.clearRating"),
													{ notifyBatch: true }
												);
											}}
										>
											<option value="">{t("triage.batch.applyRating")}</option>
											{QUICK_RATING_OPTIONS.map((opt) => (
												<option key={opt.value} value={opt.value}>
													{settings.ratingDisplayMode === "ten"
														? opt.ten
														: opt.stars}
												</option>
											))}
											<option value="clear">{t("detail.clearRating")}</option>
										</select>

										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-xs"
											disabled={busy}
											onClick={() =>
												void applyAction(
													selectedItems,
													{ kind: "setFavorite", favorite: true },
													t("triage.batch.markFavorite"),
													{ notifyBatch: true }
												)
											}
										>
											<HeartIcon filled size={12} />
											<span>{t("triage.batch.markFavorite")}</span>
										</button>

										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-xs"
											disabled={busy}
											onClick={() =>
												void applyAction(
													selectedItems,
													{ kind: "setCinema", seenInCinema: true },
													t("triage.batch.markCinema"),
													{ notifyBatch: true }
												)
											}
										>
											<TicketIcon size={12} />
											<span>{t("triage.batch.markCinema")}</span>
										</button>

										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-xs"
											disabled={busy}
											onClick={() =>
												void applyAction(
													selectedItems,
													{ kind: "setOwned", owned: true },
													t("triage.batch.markOwned"),
													{ notifyBatch: true }
												)
											}
										>
											<DiscIcon size={12} />
											<span>{t("triage.batch.markOwned")}</span>
										</button>

										<form
											className="cvh-batch-inline-form"
											onSubmit={(e) => {
												e.preventDefault();
												if (!tagInput.trim()) return;
												const tg = tagInput.trim();
												setTagInput("");
												void applyAction(
													selectedItems,
													{ kind: "addTag", tag: tg },
													`#${tg}`,
													{ notifyBatch: true }
												);
											}}
										>
											<input
												type="text"
												className="cvh-input cvh-input-xs"
												placeholder={t("triage.batch.addTagPlaceholder")}
												value={tagInput}
												onChange={(e) => setTagInput(e.target.value)}
											/>
											<button
												type="submit"
												className="cvh-btn-secondary cvh-btn-xs"
												disabled={!tagInput.trim() || busy}
											>
												+
											</button>
										</form>

										<form
											className="cvh-batch-inline-form"
											onSubmit={(e) => {
												e.preventDefault();
												if (!genreInput.trim()) return;
												const g = genreInput.trim();
												setGenreInput("");
												void applyAction(
													selectedItems,
													{ kind: "addGenre", genre: g },
													g,
													{ notifyBatch: true }
												);
											}}
										>
											<input
												type="text"
												className="cvh-input cvh-input-xs"
												placeholder={t("triage.batch.addGenrePlaceholder")}
												value={genreInput}
												onChange={(e) => setGenreInput(e.target.value)}
											/>
											<button
												type="submit"
												className="cvh-btn-secondary cvh-btn-xs"
												disabled={!genreInput.trim() || busy}
											>
												+
											</button>
										</form>
									</div>
								)}
							</div>

							<div className="cvh-batch-table-wrap">
								<table className="cvh-batch-table">
									<thead>
										<tr>
											<th className="cvh-col-check">
												<input
													type="checkbox"
													checked={
														visibleBatchIds.length > 0 &&
														visibleBatchIds.every((id) =>
															selectedIds.has(id)
														)
													}
													onChange={(e) =>
														setSelectedIds(
															e.target.checked
																? new Set(visibleBatchIds)
																: new Set()
														)
													}
												/>
											</th>
											<th>{t("triage.col.title")}</th>
											<th>{t("triage.col.status")}</th>
											<th>{t("triage.col.rating")}</th>
											<th>{t("triage.col.flags")}</th>
											<th className="cvh-col-action" />
										</tr>
									</thead>
									<tbody>
										{visibleBatchItems.map((item) => {
											const checked = selectedIds.has(item.id);
											return (
												<tr
													key={item.id}
													className={checked ? "is-selected" : ""}
													onClick={(e) => {
														if (
															(e.target as HTMLElement).closest(
																"button, input, select"
															)
														) {
															return;
														}
														handleToggleRow(item.id, e.shiftKey);
													}}
												>
													<td className="cvh-col-check">
														<input
															type="checkbox"
															checked={checked}
															onChange={() => undefined}
															onClick={(e) => {
																e.stopPropagation();
																handleToggleRow(
																	item.id,
																	e.shiftKey
																);
															}}
														/>
													</td>
													<td>
														<div className="cvh-batch-title-cell">
															<div className="cvh-batch-thumb">
																{item.posterUrl ? (
																	<img
																		src={item.posterUrl}
																		alt=""
																		loading="lazy"
																	/>
																) : (
																	<MediaTypeIcon
																		type={item.type}
																		size={13}
																	/>
																)}
															</div>
															<div className="cvh-batch-title-meta">
																<span className="cvh-batch-title">
																	{item.title}
																</span>
																<span className="cvh-muted">
																	{[
																		item.year,
																		item.genres
																			.slice(0, 2)
																			.join(", "),
																	]
																		.filter(Boolean)
																		.join(" · ")}
																</span>
															</div>
														</div>
													</td>
													<td>
														<span
															className={`cvh-pill cvh-pill-status is-${getTriageStatusSlug(item.status)}`}
														>
															<StatusIcon
																status={item.status}
																size={11}
															/>
															<span>{statusLabel(item.status)}</span>
														</span>
													</td>
													<td>
														<RatingBadge
															rating={item.rating}
															mode={settings.ratingDisplayMode}
															compact
														/>
													</td>
													<td>
														<div className="cvh-batch-flags">
															{item.favorite && (
																<span className="cvh-fav-inline">
																	<HeartIcon filled size={13} />
																</span>
															)}
															{item.seenInCinema && (
																<span className="cvh-pill cvh-pill-cinema">
																	<TicketIcon size={10} />
																	<span>
																		{item.cinemaFormat ||
																			t("cinema.badge")}
																	</span>
																</span>
															)}
															{item.owned && (
																<span className="cvh-pill cvh-pill-owned">
																	<DiscIcon size={10} />
																</span>
															)}
														</div>
													</td>
													<td className="cvh-col-action">
														<button
															type="button"
															className="cvh-batch-open-btn"
															title={t("triage.batch.openDetail")}
															onClick={(e) => {
																e.stopPropagation();
																onClose();
																onSelectItem(item);
															}}
														>
															<ExternalLinkIcon size={13} />
														</button>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
								{queue.length > visibleLimit && (
									<div className="cvh-batch-table-footer">
										<span className="cvh-muted">
											{t("triage.batch.showingCount", {
												shown: visibleBatchItems.length,
												total: queue.length,
											})}
										</span>
										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-xs"
											onClick={() =>
												setVisibleLimit((n) => n + BATCH_PAGE_SIZE)
											}
										>
											{t("triage.batch.loadMore", {
												count: Math.min(
													BATCH_PAGE_SIZE,
													queue.length - visibleLimit
												),
											})}
										</button>
									</div>
								)}
							</div>
						</div>
					)}
				</div>
			</div>
		</div>
	);
};
