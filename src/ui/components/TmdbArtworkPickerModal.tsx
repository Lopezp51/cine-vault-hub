import React, { useCallback, useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import {
	isEpisodicType,
	type CineVaultSettings,
	type MediaEditableFields,
	type MediaItem,
} from "../../types/media";
import { mediaItemToEditable } from "../../data/normalize";
import { updateMediaFrontmatter } from "../../data/mediaWriter";
import { replaceMediaArtworkFromTmdb } from "../../data/posterDownloader";
import {
	buildTmdbImageUrl,
	filterAndSortTmdbImages,
	summarizeTmdbImageLangs,
	type TmdbImageAsset,
	type TmdbImageKind,
	type TmdbImageLangFilter,
	type TmdbImageSort,
	type TmdbImagesResponse,
	type TmdbMediaKind,
	type TmdbSearchResult,
} from "../../data/tmdbNormalize";
import { fetchTmdbImages, searchTmdb } from "../../providers/tmdbProvider";
import { useI18n } from "../../i18n/react";
import {
	CheckCircleIcon,
	CloseIcon,
	ImageIcon,
	RefreshIcon,
	SparklesIcon,
} from "../icons/MediaIcons";

export interface TmdbArtworkPickerModalProps {
	app: App;
	item: MediaItem;
	settings: CineVaultSettings;
	initialTab: TmdbImageKind;
	onClose: () => void;
	onApplied: (patch: Partial<MediaEditableFields>) => void;
}

const PAGE_SIZE = 24;

function formatLangBadge(iso: string | null, textlessLabel: string): string {
	if (!iso) return textlessLabel;
	return iso.toUpperCase();
}

export const TmdbArtworkPickerModal: React.FC<TmdbArtworkPickerModalProps> = ({
	app,
	item,
	settings,
	initialTab,
	onClose,
	onApplied,
}) => {
	const { t, mediaTypeLabel } = useI18n();
	const defaultMediaKind: TmdbMediaKind = isEpisodicType(item.type) ? "tv" : "movie";

	const [activeTab, setActiveTab] = useState<TmdbImageKind>(initialTab);
	const [langFilter, setLangFilter] = useState<TmdbImageLangFilter>("all");
	const [sortBy, setSortBy] = useState<TmdbImageSort>("recommended");
	const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

	const [resolvedTmdbId, setResolvedTmdbId] = useState<number | undefined>(item.tmdbId);
	const [resolvedMediaKind, setResolvedMediaKind] = useState<TmdbMediaKind>(defaultMediaKind);
	const [showMatchPicker, setShowMatchPicker] = useState<boolean>(!item.tmdbId);

	const [candidates, setCandidates] = useState<TmdbSearchResult[]>([]);
	const [searchingCandidates, setSearchingCandidates] = useState<boolean>(false);

	const [imagesData, setImagesData] = useState<TmdbImagesResponse | null>(null);
	const [loading, setLoading] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	const [selectedByKind, setSelectedByKind] = useState<Partial<Record<TmdbImageKind, TmdbImageAsset>>>(
		{}
	);
	const [appliedPathByKind, setAppliedPathByKind] = useState<
		Partial<Record<TmdbImageKind, string>>
	>({});
	const [applying, setApplying] = useState<boolean>(false);
	const [applyError, setApplyError] = useState<string | null>(null);

	const hasAppliedAnything = Boolean(appliedPathByKind.poster || appliedPathByKind.backdrop);

	const loadImages = useCallback(
		async (targetId: number, kind: TmdbMediaKind) => {
			setLoading(true);
			setError(null);
			try {
				const res = await fetchTmdbImages(targetId, kind, settings);
				setImagesData(res);
				setResolvedMediaKind(res.mediaKind);
			} catch (err) {
				const reason = err instanceof Error ? err.message : String(err);
				setError(t("artwork.fetchError", { reason }));
			} finally {
				setLoading(false);
			}
		},
		[settings, t]
	);

	const runCandidateSearch = useCallback(async () => {
		setSearchingCandidates(true);
		setError(null);
		try {
			const query = item.originalTitle?.trim() || item.title.trim();
			const scope = defaultMediaKind;
			let res = await searchTmdb(query, settings, scope, item.year);
			if (res.length === 0) {
				res = await searchTmdb(query, settings, "multi");
			}
			setCandidates(res.slice(0, 8));
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			setError(t("artwork.fetchError", { reason }));
		} finally {
			setSearchingCandidates(false);
		}
	}, [defaultMediaKind, item.originalTitle, item.title, item.year, settings]);

	useEffect(() => {
		if (resolvedTmdbId && !showMatchPicker) {
			void loadImages(resolvedTmdbId, resolvedMediaKind);
		} else if (showMatchPicker && candidates.length === 0) {
			void runCandidateSearch();
		}
	}, [resolvedTmdbId, resolvedMediaKind, showMatchPicker, loadImages, runCandidateSearch, candidates.length]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [onClose]);

	const handleSwitchTab = (nextTab: TmdbImageKind): void => {
		setActiveTab(nextTab);
		setLangFilter("all");
		setVisibleCount(PAGE_SIZE);
		setApplyError(null);
	};

	const rawTabImages = useMemo(() => {
		if (!imagesData) return [];
		return activeTab === "poster" ? imagesData.posters : imagesData.backdrops;
	}, [imagesData, activeTab]);

	const langCounts = useMemo(() => summarizeTmdbImageLangs(rawTabImages), [rawTabImages]);

	const filteredImages = useMemo(
		() =>
			filterAndSortTmdbImages(rawTabImages, {
				kind: activeTab,
				langFilter,
				preferredLang: settings.tmdbLanguage || "pt-BR",
				sortBy,
			}),
		[rawTabImages, activeTab, langFilter, settings.tmdbLanguage, sortBy]
	);

	const visibleImages = useMemo(
		() => filteredImages.slice(0, visibleCount),
		[filteredImages, visibleCount]
	);

	const selectedAsset = selectedByKind[activeTab];
	const appliedPath = appliedPathByKind[activeTab];

	const handlePickCandidate = (cand: TmdbSearchResult): void => {
		setResolvedTmdbId(cand.tmdbId);
		setResolvedMediaKind(cand.mediaKind);
		setShowMatchPicker(false);
		setSelectedByKind({});
		setLangFilter("all");
		setVisibleCount(PAGE_SIZE);
	};

	const handleApplyAsset = async (asset: TmdbImageAsset): Promise<void> => {
		if (applying) return;
		setApplying(true);
		setApplyError(null);
		try {
			const nextStoredPath = await replaceMediaArtworkFromTmdb(
				app,
				{
					title: item.title,
					tmdbId: resolvedTmdbId ?? item.tmdbId,
					imagePath: asset.filePath,
					kind: activeTab,
				},
				settings
			);

			if (!nextStoredPath) {
				setApplyError(t("artwork.applyError"));
				return;
			}

			const patch: Partial<MediaEditableFields> =
				activeTab === "poster"
					? { poster: nextStoredPath }
					: { backdrop: nextStoredPath };

			if (!item.tmdbId && resolvedTmdbId) {
				patch.tmdbId = resolvedTmdbId;
			}

			const nextFields: MediaEditableFields = {
				...mediaItemToEditable(item),
				...patch,
			};

			await updateMediaFrontmatter(app, item.filePath, nextFields);
			onApplied(patch);
			setAppliedPathByKind((prev) => ({ ...prev, [activeTab]: asset.filePath }));
			setSelectedByKind((prev) => ({ ...prev, [activeTab]: asset }));

			new Notice(
				activeTab === "poster"
					? t("artwork.appliedPosterNotice", { title: item.title })
					: t("artwork.appliedBackdropNotice", { title: item.title })
			);
		} catch {
			setApplyError(t("artwork.applyError"));
		} finally {
			setApplying(false);
		}
	};

	const cleanAssets = settings.assetsFolder.trim().replace(/^\/+|\/+$/g, "") || "assets";
	const targetSubFolder = `${cleanAssets}/${activeTab === "poster" ? "posters" : "backdrops"}`;

	const allFilterPills: Array<{ id: TmdbImageLangFilter; label: string; count: number }> = [
		{ id: "all", label: t("artwork.filter.all"), count: langCounts.all },
		{ id: "textless", label: t("artwork.filter.textless"), count: langCounts.textless },
		{ id: "pt", label: t("artwork.filter.pt"), count: langCounts.pt },
		{ id: "en", label: t("artwork.filter.en"), count: langCounts.en },
		{ id: "other", label: t("artwork.filter.other"), count: langCounts.other },
	];
	const filterPills = allFilterPills.filter((pill) => pill.id === "all" || pill.count > 0);

	const canApplySelected =
		Boolean(selectedAsset) && !applying && selectedAsset?.filePath !== appliedPath;

	return (
		<div
			className="cvh-modal-backdrop cvh-artwork-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={(e) => {
				e.stopPropagation();
				onClose();
			}}
		>
			<div
				className="cvh-modal cvh-artwork-modal"
				onClick={(e) => e.stopPropagation()}
			>
				{/* Header */}
				<header className="cvh-artwork-header">
					<div className="cvh-artwork-title-group">
						<span className="cvh-artwork-icon-badge">
							<ImageIcon size={16} />
						</span>
						<div className="cvh-artwork-heading">
							<h3>{t("artwork.modalTitle")}</h3>
							<div className="cvh-artwork-subtitle">
								<span>{item.title}</span>
								{item.year && <span className="cvh-muted">({item.year})</span>}
								{resolvedTmdbId && (
									<span className="cvh-artwork-id-chip">
										TMDB #{resolvedTmdbId}
									</span>
								)}
							</div>
						</div>
					</div>

					<div className="cvh-artwork-header-actions">
						{resolvedTmdbId && (
							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-xs"
								onClick={() => {
									const next = !showMatchPicker;
									setShowMatchPicker(next);
									if (next && candidates.length === 0) {
										void runCandidateSearch();
									}
								}}
							>
								<SparklesIcon size={12} />
								<span>
									{showMatchPicker
										? t("artwork.backToGallery")
										: t("artwork.changeMatch")}
								</span>
							</button>
						)}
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

				{/* Tab & Filter Toolbar (hidden during match picker) */}
				{!showMatchPicker && (
					<div className="cvh-artwork-toolbar">
						<div className="cvh-artwork-tabs" role="tablist">
							<button
								type="button"
								role="tab"
								aria-selected={activeTab === "poster"}
								className={`cvh-artwork-tab ${activeTab === "poster" ? "is-active" : ""}`}
								onClick={() => handleSwitchTab("poster")}
							>
								<span>{t("artwork.tab.posters")}</span>
								<span className="cvh-artwork-tab-count">
									{imagesData?.posters.length ?? 0}
								</span>
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={activeTab === "backdrop"}
								className={`cvh-artwork-tab ${activeTab === "backdrop" ? "is-active" : ""}`}
								onClick={() => handleSwitchTab("backdrop")}
							>
								<span>{t("artwork.tab.backdrops")}</span>
								<span className="cvh-artwork-tab-count">
									{imagesData?.backdrops.length ?? 0}
								</span>
							</button>
						</div>

						<div className="cvh-artwork-filters-row">
							<div className="cvh-artwork-lang-pills">
								{filterPills.map((pill) => (
									<button
										key={pill.id}
										type="button"
										className={`cvh-artwork-filter-pill ${langFilter === pill.id ? "is-active" : ""}`}
										onClick={() => {
											setLangFilter(pill.id);
											setVisibleCount(PAGE_SIZE);
										}}
									>
										<span>{pill.label}</span>
										<span className="cvh-artwork-pill-count">{pill.count}</span>
									</button>
								))}
							</div>

							<div className="cvh-artwork-sort-group">
								<button
									type="button"
									className={`cvh-artwork-sort-btn ${sortBy === "recommended" ? "is-active" : ""}`}
									onClick={() => setSortBy("recommended")}
								>
									{t("artwork.sort.recommended")}
								</button>
								<button
									type="button"
									className={`cvh-artwork-sort-btn ${sortBy === "resolution" ? "is-active" : ""}`}
									onClick={() => setSortBy("resolution")}
								>
									{t("artwork.sort.resolution")}
								</button>
							</div>
						</div>
					</div>
				)}

				{/* Body */}
				<div className="cvh-artwork-body">
					{applyError && <div className="cvh-artwork-banner-error">{applyError}</div>}

					{showMatchPicker ? (
						<div className="cvh-artwork-match-stage">
							<p className="cvh-muted">{t("artwork.noTmdbIdHint")}</p>
							{searchingCandidates ? (
								<div className="cvh-artwork-state-box">
									<p className="cvh-muted">{t("artwork.searchingTmdb")}</p>
								</div>
							) : error ? (
								<div className="cvh-artwork-state-box">
									<p className="cvh-error-text">{error}</p>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={() => void runCandidateSearch()}
									>
										<RefreshIcon size={13} />
										<span>{t("artwork.retry")}</span>
									</button>
								</div>
							) : candidates.length === 0 ? (
								<div className="cvh-artwork-state-box">
									<p className="cvh-muted">{t("artwork.noTmdbMatches")}</p>
								</div>
							) : (
								<div className="cvh-tmdb-results-grid">
									{candidates.map((cand) => {
										const thumb = buildTmdbImageUrl(cand.posterPath, "w185");
										return (
											<button
												key={`${cand.mediaKind}-${cand.tmdbId}`}
												type="button"
												className="cvh-tmdb-result-card"
												onClick={() => handlePickCandidate(cand)}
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
							)}
						</div>
					) : loading ? (
						<div className="cvh-artwork-state-box">
							<p className="cvh-muted">{t("artwork.loading")}</p>
						</div>
					) : error ? (
						<div className="cvh-artwork-state-box">
							<p className="cvh-error-text">{error}</p>
							{resolvedTmdbId && (
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-sm"
									onClick={() => void loadImages(resolvedTmdbId, resolvedMediaKind)}
								>
									<RefreshIcon size={13} />
									<span>{t("artwork.retry")}</span>
								</button>
							)}
						</div>
					) : filteredImages.length === 0 ? (
						<div className="cvh-artwork-state-box">
							<p className="cvh-muted">{t("artwork.emptyTab")}</p>
						</div>
					) : (
						<>
							<div
								className={`cvh-artwork-grid ${activeTab === "backdrop" ? "is-backdrops" : "is-posters"}`}
							>
								{visibleImages.map((asset) => {
									const thumbUrl = buildTmdbImageUrl(
										asset.filePath,
										activeTab === "poster" ? "w342" : "w780"
									);
									const isSelected = selectedAsset?.filePath === asset.filePath;
									const isApplied = appliedPath === asset.filePath;
									const langLabel = formatLangBadge(
										asset.iso6391,
										t("artwork.filter.textless")
									);

									return (
										<button
											key={asset.filePath}
											type="button"
											className={`cvh-artwork-card ${activeTab === "backdrop" ? "is-backdrop" : "is-poster"} ${isSelected ? "is-selected" : ""} ${isApplied ? "is-applied" : ""}`}
											onClick={() => {
												setApplyError(null);
												setSelectedByKind((prev) => ({
													...prev,
													[activeTab]: asset,
												}));
											}}
											onDoubleClick={() => void handleApplyAsset(asset)}
										>
											<div className="cvh-artwork-thumb">
												{thumbUrl && (
													<img
														src={thumbUrl}
														alt=""
														decoding="async"
														className="cvh-artwork-img"
													/>
												)}
												<span
													className={`cvh-artwork-lang-badge ${asset.iso6391 === null ? "is-textless" : ""}`}
												>
													{langLabel}
												</span>
												{(isSelected || isApplied) && (
													<span
														className={`cvh-artwork-check-badge ${isApplied ? "is-applied" : ""}`}
													>
														<CheckCircleIcon size={13} />
														{isApplied && (
															<span>{t("artwork.appliedBadge")}</span>
														)}
													</span>
												)}
												<div className="cvh-artwork-card-foot">
													<span className="cvh-artwork-res">
														{asset.width > 0 && asset.height > 0
															? `${asset.width}×${asset.height}`
															: "—"}
													</span>
													{asset.voteCount > 0 && (
														<span className="cvh-artwork-votes">
															★ {asset.voteAverage.toFixed(1)} ·{" "}
															{asset.voteCount}
														</span>
													)}
												</div>
											</div>
										</button>
									);
								})}
							</div>

							{filteredImages.length > visibleCount && (
								<div className="cvh-artwork-loadmore-row">
									<span className="cvh-muted">
										{t("artwork.showingCount", {
											shown: visibleImages.length,
											total: filteredImages.length,
										})}
									</span>
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-sm"
										onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
									>
										{t("artwork.loadMore", {
											count: Math.min(
												PAGE_SIZE,
												filteredImages.length - visibleCount
											),
										})}
									</button>
								</div>
							)}
						</>
					)}
				</div>

				{/* Sticky Footer */}
				{!showMatchPicker && (
					<footer className="cvh-artwork-footer">
						<div className="cvh-artwork-footer-info">
							{selectedAsset ? (
								<>
									<span className="cvh-artwork-selected-meta">
										<strong>
											{selectedAsset.width}×{selectedAsset.height}
										</strong>
										<span>·</span>
										<span>
											{formatLangBadge(
												selectedAsset.iso6391,
												t("artwork.filter.textless")
											)}
										</span>
										{selectedAsset.voteCount > 0 && (
											<>
												<span>·</span>
												<span>
													{t("artwork.votes", {
														count: selectedAsset.voteCount,
													})}
												</span>
											</>
										)}
									</span>
									<span className="cvh-artwork-storage-note">
										{settings.downloadAssetsLocally
											? t("artwork.storageLocal", {
													folder: targetSubFolder,
												})
											: t("artwork.storageRemote")}
									</span>
								</>
							) : (
								<span className="cvh-muted">{t("artwork.selectHint")}</span>
							)}
						</div>

						<div className="cvh-artwork-footer-actions">
							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								onClick={onClose}
								disabled={applying}
							>
								{hasAppliedAnything ? t("artwork.done") : t("detail.cancel")}
							</button>
							<button
								type="button"
								className="cvh-btn-primary cvh-btn-sm"
								disabled={!canApplySelected}
								onClick={() => {
									if (selectedAsset) void handleApplyAsset(selectedAsset);
								}}
							>
								<ImageIcon size={13} />
								<span>
									{applying
										? t("artwork.applying")
										: activeTab === "poster"
											? t("artwork.applyPoster")
											: t("artwork.applyBackdrop")}
								</span>
							</button>
						</div>
					</footer>
				)}
			</div>
		</div>
	);
};
