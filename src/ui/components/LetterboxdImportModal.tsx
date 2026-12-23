import React, { useEffect, useMemo, useRef, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import {
	parseLetterboxdExport,
	planLetterboxdImport,
	type LetterboxdImportOptions,
	type LetterboxdInputFile,
	type LetterboxdParseResult,
	type LetterboxdPlanAction,
	type PlannedLetterboxdItem,
} from "../../data/letterboxdParser";
import { extractTextEntriesFromZip } from "../../data/zipReader";
import {
	appendLetterboxdReviewsToNote,
	createMediaNote,
	findLetterboxdFoldersInVault,
	readLetterboxdFolderFromVault,
	updateMediaFrontmatter,
} from "../../data/mediaWriter";
import { formatRating } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	CheckCircleIcon,
	CloseIcon,
	FolderIcon,
	HeartIcon,
	SparklesIcon,
	UploadIcon,
} from "../icons/MediaIcons";

export interface LetterboxdImportModalProps {
	app: App;
	settings: CineVaultSettings;
	existingItems: MediaItem[];
	onClose: () => void;
	onCompleted: () => void;
	onOpenTmdbSync?: () => void;
}

type PreviewFilter = "all" | LetterboxdPlanAction;

const INITIAL_VISIBLE_ROWS = 150;

function getImportStatusSlug(status: string): string {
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
		default:
			return "library";
	}
}

export const LetterboxdImportModal: React.FC<LetterboxdImportModalProps> = ({
	app,
	settings,
	existingItems,
	onClose,
	onCompleted,
	onOpenTmdbSync,
}) => {
	const { t, statusLabel } = useI18n();
	const folderInputRef = useRef<HTMLInputElement | null>(null);
	const filesInputRef = useRef<HTMLInputElement | null>(null);
	const cancelRef = useRef(false);

	const vaultFolders = useMemo(() => findLetterboxdFoldersInVault(app), [app]);

	const [loadingFiles, setLoadingFiles] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [parsed, setParsed] = useState<LetterboxdParseResult | null>(null);

	const [options, setOptions] = useState<LetterboxdImportOptions>({
		includeWatchlist: true,
		markLikesAsFavorite: true,
		favoriteListNames: [],
		overwriteRatings: false,
		importReviewsToBody: true,
	});

	const [previewFilter, setPreviewFilter] = useState<PreviewFilter>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [deselectedKeys, setDeselectedKeys] = useState<Set<string>>(() => new Set());
	const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);

	const [importing, setImporting] = useState(false);
	const [progress, setProgress] = useState({ done: 0, total: 0 });
	const [summary, setSummary] = useState<{
		created: number;
		updated: number;
		skipped: number;
		cancelled: boolean;
	} | null>(null);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape" && !importing) onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [importing, onClose]);

	// Set webkitdirectory imperatively because standard React JSX types omit it.
	useEffect(() => {
		const el = folderInputRef.current;
		if (!el) return;
		el.setAttribute("webkitdirectory", "");
		el.setAttribute("directory", "");
	}, [parsed]);

	const applyParsedResult = (files: LetterboxdInputFile[]): void => {
		const result = parseLetterboxdExport(files);
		if (result.detectedFiles.length === 0 || result.films.length === 0) {
			setErrorMsg(t("letterboxd.noValidFiles"));
			setParsed(null);
			return;
		}
		setErrorMsg(null);
		setParsed(result);
		setDeselectedKeys(new Set());
		setVisibleLimit(INITIAL_VISIBLE_ROWS);
		setPreviewFilter("all");
		setSearchQuery("");
		setSummary(null);
		setOptions({
			includeWatchlist: true,
			markLikesAsFavorite: result.hasLikesFile,
			favoriteListNames: result.detectedLists
				.filter((l) => l.suggestedFavorite)
				.map((l) => l.name),
			overwriteRatings: false,
			importReviewsToBody: result.hasReviews,
		});
	};

	const handleLoadVaultFolder = async (folderPath: string): Promise<void> => {
		setLoadingFiles(true);
		setErrorMsg(null);
		try {
			const files = await readLetterboxdFolderFromVault(app, folderPath);
			applyParsedResult(files);
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setLoadingFiles(false);
		}
	};

	const handleFileList = async (fileList: FileList | null): Promise<void> => {
		if (!fileList || fileList.length === 0) return;
		setLoadingFiles(true);
		setErrorMsg(null);
		try {
			const collected: LetterboxdInputFile[] = [];
			for (const file of Array.from(fileList)) {
				const lower = file.name.toLowerCase();
				if (lower.endsWith(".zip")) {
					const buf = await file.arrayBuffer();
					const extracted = await extractTextEntriesFromZip(buf);
					collected.push(...extracted);
				} else if (lower.endsWith(".csv")) {
					const relPath =
						(file as File & { webkitRelativePath?: string }).webkitRelativePath ||
						file.name;
					const content = await file.text();
					collected.push({ path: relPath, content });
				}
			}
			applyParsedResult(collected);
		} catch (err) {
			setErrorMsg(err instanceof Error ? err.message : String(err));
		} finally {
			setLoadingFiles(false);
		}
	};

	const plan = useMemo(() => {
		if (!parsed) return null;
		return planLetterboxdImport(parsed, existingItems, options);
	}, [parsed, existingItems, options]);

	const filteredPlanItems = useMemo(() => {
		if (!plan) return [];
		const q = searchQuery.trim().toLowerCase();
		return plan.items.filter((entry) => {
			if (previewFilter !== "all" && entry.action !== previewFilter) return false;
			if (q) {
				const haystack = `${entry.film.title} ${entry.film.year ?? ""}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});
	}, [plan, previewFilter, searchQuery]);

	const selectedActionable = useMemo(() => {
		if (!plan) return [];
		return plan.items.filter(
			(entry) => entry.action !== "skip" && !deselectedKeys.has(entry.key)
		);
	}, [plan, deselectedKeys]);

	const toggleRowSelection = (key: string): void => {
		setDeselectedKeys((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	};

	const selectAllVisible = (select: boolean): void => {
		setDeselectedKeys((prev) => {
			const next = new Set(prev);
			for (const entry of filteredPlanItems) {
				if (entry.action === "skip") continue;
				if (select) next.delete(entry.key);
				else next.add(entry.key);
			}
			return next;
		});
	};

	const toggleFavoriteList = (listName: string): void => {
		setOptions((prev) => {
			const exists = prev.favoriteListNames.includes(listName);
			return {
				...prev,
				favoriteListNames: exists
					? prev.favoriteListNames.filter((n) => n !== listName)
					: [...prev.favoriteListNames, listName],
			};
		});
	};

	const runImport = async (): Promise<void> => {
		if (!plan || selectedActionable.length === 0 || importing) return;
		cancelRef.current = false;
		setImporting(true);
		setProgress({ done: 0, total: selectedActionable.length });

		let created = 0;
		let updated = 0;
		let skipped = plan.counts.skip;

		for (let i = 0; i < selectedActionable.length; i += 1) {
			if (cancelRef.current) break;
			const entry: PlannedLetterboxdItem = selectedActionable[i];
			try {
				if (entry.action === "create") {
					const createdFile = await createMediaNote(app, entry.fields, settings);
					if (entry.reviewsToAppend.length > 0) {
						await appendLetterboxdReviewsToNote(
							app,
							createdFile.path,
							entry.reviewsToAppend
						);
					}
					created += 1;
				} else if (entry.action === "update" && entry.existingItem) {
					await updateMediaFrontmatter(app, entry.existingItem.filePath, entry.fields);
					if (entry.reviewsToAppend.length > 0) {
						await appendLetterboxdReviewsToNote(
							app,
							entry.existingItem.filePath,
							entry.reviewsToAppend
						);
					}
					updated += 1;
				} else {
					skipped += 1;
				}
			} catch {
				skipped += 1;
			}
			setProgress({ done: i + 1, total: selectedActionable.length });
			if (i % 15 === 14) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
			}
		}

		const wasCancelled = cancelRef.current;
		setImporting(false);
		setSummary({ created, updated, skipped, cancelled: wasCancelled });
		onCompleted();
		new Notice(
			wasCancelled
				? t("letterboxd.doneCancelled", { created, updated })
				: t("letterboxd.doneSummary", { created, updated, skipped })
		);
	};

	const hasTmdbKey = settings.tmdbApiKey.trim().length > 0;
	const visibleRows = filteredPlanItems.slice(0, visibleLimit);
	const currentStep = summary ? 3 : parsed ? 2 : 1;

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={() => {
				if (!importing) onClose();
			}}
		>
			<div
				className="cvh-modal cvh-import-modal"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="cvh-modal-header cvh-import-header">
					<div>
						<h2 className="cvh-modal-title">{t("letterboxd.title")}</h2>
						<p className="cvh-modal-subtitle">{t("letterboxd.subtitle")}</p>
					</div>
					<div className="cvh-import-header-right">
						<div className="cvh-import-stepper" aria-hidden="true">
							<span className={`cvh-step-pill ${currentStep === 1 ? "is-active" : currentStep > 1 ? "is-done" : ""}`}>
								{t("letterboxd.step.source")}
							</span>
							<span className={`cvh-step-pill ${currentStep === 2 ? "is-active" : currentStep > 2 ? "is-done" : ""}`}>
								{t("letterboxd.step.preview")}
							</span>
							<span className={`cvh-step-pill ${currentStep === 3 ? "is-active" : ""}`}>
								{t("letterboxd.step.done")}
							</span>
						</div>
						<button
							type="button"
							className="cvh-icon-btn"
							onClick={onClose}
							disabled={importing}
						>
							<CloseIcon size={16} />
						</button>
					</div>
				</div>

				{/* STEP 1: Choose Source */}
				{!parsed && !summary && (
					<div className="cvh-import-source-step">
						<input
							ref={folderInputRef}
							type="file"
							multiple
							className="cvh-hidden-input"
							onChange={(e) => {
								void handleFileList(e.target.files);
								e.target.value = "";
							}}
						/>
						<input
							ref={filesInputRef}
							type="file"
							multiple
							accept=".zip,.csv"
							className="cvh-hidden-input"
							onChange={(e) => {
								void handleFileList(e.target.files);
								e.target.value = "";
							}}
						/>

						{vaultFolders.length > 0 && (
							<div className="cvh-import-vault-detect">
								<span className="cvh-panel-kicker">
									{t("letterboxd.detectedInVault")}
								</span>
								<div className="cvh-import-vault-list">
									{vaultFolders.map((folderPath) => (
										<button
											key={folderPath}
											type="button"
											className="cvh-btn-primary"
											disabled={loadingFiles}
											onClick={() => void handleLoadVaultFolder(folderPath)}
										>
											<FolderIcon size={15} />
											<span>
												{t("letterboxd.loadVaultFolder", {
													name: folderPath,
												})}
											</span>
										</button>
									))}
								</div>
							</div>
						)}

						<div className="cvh-import-dropzone">
							<UploadIcon size={28} />
							<div className="cvh-import-drop-actions">
								<button
									type="button"
									className="cvh-btn-secondary"
									disabled={loadingFiles}
									onClick={() => folderInputRef.current?.click()}
								>
									<FolderIcon size={14} />
									<span>{t("letterboxd.pickFolder")}</span>
								</button>
								<button
									type="button"
									className="cvh-btn-secondary"
									disabled={loadingFiles}
									onClick={() => filesInputRef.current?.click()}
								>
									<UploadIcon size={14} />
									<span>{t("letterboxd.pickFiles")}</span>
								</button>
							</div>
							{loadingFiles && (
								<p className="cvh-muted">{t("letterboxd.loading")}</p>
							)}
						</div>

						{errorMsg && <p className="cvh-error-text">{errorMsg}</p>}
					</div>
				)}

				{/* STEP 2: Preview & Options */}
				{parsed && plan && !summary && (
					<div className="cvh-import-preview-step">
						<div className="cvh-import-summary-bar">
							<div className="cvh-chip-list">
								<span className="cvh-pill cvh-pill-create">
									{t("letterboxd.summary.new", { count: plan.counts.create })}
								</span>
								<span className="cvh-pill cvh-pill-update">
									{t("letterboxd.summary.update", {
										count: plan.counts.update,
									})}
								</span>
								<span className="cvh-pill cvh-pill-subtle">
									{t("letterboxd.summary.skip", { count: plan.counts.skip })}
								</span>
							</div>
							<div className="cvh-import-files-chip">
								<span className="cvh-muted">
									{t("letterboxd.filesFound")}: {parsed.detectedFiles.join(", ")}
								</span>
							</div>
						</div>

						{/* Import Options */}
						<div className="cvh-import-options">
							{parsed.hasWatchlist && (
								<label className="cvh-field-check">
									<input
										type="checkbox"
										checked={options.includeWatchlist}
										onChange={(e) =>
											setOptions((prev) => ({
												...prev,
												includeWatchlist: e.target.checked,
											}))
										}
									/>
									<span>{t("letterboxd.option.includeWatchlist")}</span>
								</label>
							)}

							{parsed.hasLikesFile && (
								<label className="cvh-field-check">
									<input
										type="checkbox"
										checked={options.markLikesAsFavorite}
										onChange={(e) =>
											setOptions((prev) => ({
												...prev,
												markLikesAsFavorite: e.target.checked,
											}))
										}
									/>
									<span>{t("letterboxd.option.likesAsFavorite")}</span>
								</label>
							)}

							<label className="cvh-field-check">
								<input
									type="checkbox"
									checked={options.overwriteRatings}
									onChange={(e) =>
										setOptions((prev) => ({
											...prev,
											overwriteRatings: e.target.checked,
										}))
									}
								/>
								<span>{t("letterboxd.option.overwriteRatings")}</span>
							</label>

							{parsed.hasReviews && (
								<label className="cvh-field-check">
									<input
										type="checkbox"
										checked={options.importReviewsToBody}
										onChange={(e) =>
											setOptions((prev) => ({
												...prev,
												importReviewsToBody: e.target.checked,
											}))
										}
									/>
									<span>{t("letterboxd.option.importReviews")}</span>
								</label>
							)}

							{parsed.detectedLists.length > 0 && (
								<div className="cvh-import-fav-lists">
									<span className="cvh-muted">
										{t("letterboxd.option.favoriteLists")}
									</span>
									<div className="cvh-chip-list">
										{parsed.detectedLists.map((list) => {
											const active = options.favoriteListNames.includes(
												list.name
											);
											return (
												<button
													key={list.id}
													type="button"
													className={`cvh-filter-pill ${active ? "is-active" : ""}`}
													onClick={() => toggleFavoriteList(list.name)}
												>
													<HeartIcon filled={active} size={12} />
													<span>
														{list.name} ({list.count})
													</span>
												</button>
											);
										})}
									</div>
								</div>
							)}
						</div>

						{/* Filter & Search Bar */}
						<div className="cvh-import-controls">
							<div className="cvh-segmented-sm">
								{(["all", "create", "update", "skip"] as PreviewFilter[]).map(
									(f) => {
										const count =
											f === "all"
												? plan.counts.total
												: plan.counts[f];
										return (
											<button
												key={f}
												type="button"
												className={`cvh-seg-btn ${previewFilter === f ? "is-active" : ""}`}
												onClick={() => {
													setPreviewFilter(f);
													setVisibleLimit(INITIAL_VISIBLE_ROWS);
												}}
											>
												{t(`letterboxd.filter.${f}`, { count })}
											</button>
										);
									}
								)}
							</div>

							<input
								type="search"
								className="cvh-input cvh-import-search"
								placeholder={t("letterboxd.searchPlaceholder")}
								value={searchQuery}
								onChange={(e) => {
									setSearchQuery(e.target.value);
									setVisibleLimit(INITIAL_VISIBLE_ROWS);
								}}
							/>

							<div className="cvh-import-bulk-select">
								<button
									type="button"
									className="cvh-btn-ghost cvh-btn-xs"
									onClick={() => selectAllVisible(true)}
								>
									{t("letterboxd.selectAll")}
								</button>
								<button
									type="button"
									className="cvh-btn-ghost cvh-btn-xs"
									onClick={() => selectAllVisible(false)}
								>
									{t("letterboxd.deselectAll")}
								</button>
							</div>
						</div>

						{/* Preview Table */}
						<div className="cvh-import-table-wrap">
							<table className="cvh-import-table">
								<thead>
									<tr>
										<th className="cvh-col-check" />
										<th>{t("letterboxd.col.title")}</th>
										<th>{t("letterboxd.col.status")}</th>
										<th>{t("letterboxd.col.rating")}</th>
										<th>{t("letterboxd.col.action")}</th>
									</tr>
								</thead>
								<tbody>
									{visibleRows.map((entry) => {
										const isSkipped = entry.action === "skip";
										const checked =
											!isSkipped && !deselectedKeys.has(entry.key);
										const ratingStr = formatRating(
											entry.fields.rating,
											settings.ratingDisplayMode
										);
										return (
											<tr
												key={entry.key}
												className={`${isSkipped ? "is-dimmed" : "is-clickable"} ${checked ? "is-selected" : ""}`}
												onClick={(e) => {
													if (isSkipped || importing) return;
													if ((e.target as HTMLElement).closest("input")) {
														return;
													}
													toggleRowSelection(entry.key);
												}}
											>
												<td className="cvh-col-check">
													<input
														type="checkbox"
														disabled={isSkipped || importing}
														checked={checked}
														onChange={() =>
															toggleRowSelection(entry.key)
														}
													/>
												</td>
												<td>
													<div className="cvh-import-title-cell">
														<span className="cvh-import-film-title">
															{entry.film.title}
														</span>
														{entry.film.year && (
															<span className="cvh-muted">
																({entry.film.year})
															</span>
														)}
														{entry.fields.favorite && (
															<span className="cvh-fav-inline">
																<HeartIcon filled size={12} />
															</span>
														)}
													</div>
													{entry.action === "update" &&
														entry.changeSummary.length > 0 && (
															<span className="cvh-import-changes">
																+{entry.changeSummary.join(", ")}
															</span>
														)}
												</td>
												<td>
													<span
														className={`cvh-pill cvh-pill-status is-${getImportStatusSlug(entry.fields.status)}`}
													>
														{statusLabel(entry.fields.status)}
													</span>
												</td>
												<td>{ratingStr || "—"}</td>
												<td>
													<span
														className={`cvh-action-badge is-${entry.action}`}
													>
														{t(`letterboxd.action.${entry.action}`)}
													</span>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
							{filteredPlanItems.length > visibleLimit && (
								<div className="cvh-batch-table-footer">
									<span className="cvh-muted">
										{t("letterboxd.showingCount", {
											shown: visibleRows.length,
											total: filteredPlanItems.length,
										})}
									</span>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-xs"
										onClick={() =>
											setVisibleLimit((prev) => prev + INITIAL_VISIBLE_ROWS)
										}
									>
										{t("letterboxd.loadMore", {
											count: Math.min(
												INITIAL_VISIBLE_ROWS,
												filteredPlanItems.length - visibleLimit
											),
										})}
									</button>
								</div>
							)}
						</div>

						{/* Live Import Progress */}
						{importing && (
							<div className="cvh-import-progress">
								<div className="cvh-progress-track">
									<div
										className="cvh-progress-fill"
										style={{
											width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
										}}
									/>
								</div>
								<span className="cvh-muted">
									{t("letterboxd.importing", {
										done: progress.done,
										total: progress.total,
									})}
								</span>
							</div>
						)}

						<div className="cvh-modal-footer cvh-import-footer">
							<button
								type="button"
								className="cvh-btn-secondary"
								disabled={importing}
								onClick={() => setParsed(null)}
							>
								{t("letterboxd.changeSource")}
							</button>
							<div className="cvh-footer-right-actions">
								{importing ? (
									<button
										type="button"
										className="cvh-btn-secondary"
										onClick={() => {
											cancelRef.current = true;
										}}
									>
										{t("letterboxd.cancelImport")}
									</button>
								) : (
									<button
										type="button"
										className="cvh-btn-primary"
										disabled={selectedActionable.length === 0}
										onClick={() => void runImport()}
									>
										{t("letterboxd.startImport", {
											count: selectedActionable.length,
										})}
									</button>
								)}
							</div>
						</div>
					</div>
				)}

				{/* STEP 3: Completion Summary */}
				{summary && (
					<div className="cvh-import-done-step">
						<div className="cvh-import-done-icon">
							<CheckCircleIcon size={34} />
						</div>
						<h3 className="cvh-modal-title">{t("letterboxd.doneHeading")}</h3>
						<p className="cvh-muted">
							{summary.cancelled
								? t("letterboxd.doneCancelled", {
										created: summary.created,
										updated: summary.updated,
									})
								: t("letterboxd.doneSummary", {
										created: summary.created,
										updated: summary.updated,
										skipped: summary.skipped,
									})}
						</p>
						<div className="cvh-import-done-actions">
							{hasTmdbKey && onOpenTmdbSync && (
								<button
									type="button"
									className="cvh-btn-primary"
									onClick={() => {
										onClose();
										onOpenTmdbSync();
									}}
								>
									<SparklesIcon size={14} />
									<span>{t("letterboxd.enrichNow")}</span>
								</button>
							)}
							<button
								type="button"
								className={hasTmdbKey ? "cvh-btn-secondary" : "cvh-btn-primary"}
								onClick={onClose}
							>
								{t("letterboxd.closeAndView")}
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
};
