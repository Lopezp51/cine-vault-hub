import React, { useMemo, useState } from "react";
import {
	WATCH_STATUSES,
	type MediaItem,
	type MediaSortKey,
	type MediaTypeId,
	type RatingDisplayMode,
	type ViewMode,
	type WatchStatus,
} from "../../types/media";
import {
	buildDockLevel1,
	buildDockLevel2,
	extractAvailableGenres,
	hasActiveFilters,
	type DockSourceEntry,
	type MediaFilterState,
} from "../../data/filterAndSort";
import { formatRating } from "../../data/rating";
import {
	extractAvailableFranchises,
	isChildEntry,
	matchesChildVisibility,
} from "../../data/seriesTracker";
import { useI18n } from "../../i18n/react";
import {
	CloseIcon,
	DiscIcon,
	HeartIcon,
	LayersIcon,
	MediaTypeIcon,
	SearchIcon,
	TicketIcon,
	ViewModeIcon,
} from "../icons/MediaIcons";

const MAX_COLLAPSED_STREAMINGS = 10;

export interface FilterBarProps {
	allItems: MediaItem[];
	filteredCount: number;
	filters: MediaFilterState;
	hideChildrenFromLibrary: boolean;
	viewMode: ViewMode;
	ratingDisplayMode: RatingDisplayMode;
	onChangeFilters: (next: MediaFilterState) => void;
	onResetFilters: () => void;
	onChangeViewMode: (next: ViewMode) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
	allItems,
	filteredCount,
	filters,
	hideChildrenFromLibrary,
	viewMode,
	ratingDisplayMode,
	onChangeFilters,
	onResetFilters,
	onChangeViewMode,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const [showEmptyTypes, setShowEmptyTypes] = useState(false);
	const [showAllSources, setShowAllSources] = useState(false);

	const totalChildCount = useMemo(
		() => allItems.filter((item) => isChildEntry(item)).length,
		[allItems]
	);
	const visibleBaseItems = useMemo(
		() =>
			allItems.filter((item) =>
				matchesChildVisibility(item, filters.childFilter, hideChildrenFromLibrary)
			),
		[allItems, filters.childFilter, hideChildrenFromLibrary]
	);

	const level1 = useMemo(() => buildDockLevel1(visibleBaseItems), [visibleBaseItems]);
	const level2 = useMemo(
		() => buildDockLevel2(visibleBaseItems, filters.type),
		[visibleBaseItems, filters.type]
	);
	const genres = useMemo(() => extractAvailableGenres(visibleBaseItems), [visibleBaseItems]);
	const franchises = useMemo(
		() =>
			extractAvailableFranchises(
				allItems,
				hideChildrenFromLibrary && (filters.childFilter ?? "default") === "default"
			).filter((f) => f.count >= 2),
		[allItems, hideChildrenFromLibrary, filters.childFilter]
	);
	const active = hasActiveFilters(filters);

	const visibleTypes = showEmptyTypes ? level1.all : level1.nonEmpty;

	const { collapsedSources, hiddenSourcesCount, activeSourceLabel } = useMemo(() => {
		const streamings = level2.nonEmpty.filter((s) => s.kind === "streaming");
		const formats = level2.nonEmpty.filter((s) => s.kind === "format");

		const topStreamings = streamings.slice(0, MAX_COLLAPSED_STREAMINGS);
		const pickedKeys = new Set(topStreamings.map((s) => s.key));

		// Always keep the currently selected source visible even when collapsed
		if (filters.source && !pickedKeys.has(filters.source)) {
			const activeMatch =
				level2.nonEmpty.find((s) => s.key === filters.source) ??
				level2.empty.find((s) => s.key === filters.source);
			if (activeMatch && activeMatch.kind === "streaming") {
				topStreamings.push(activeMatch);
				pickedKeys.add(activeMatch.key);
			}
		}

		const collapsed: DockSourceEntry[] = [...topStreamings, ...formats];
		const totalAvailable = level2.nonEmpty.length + level2.empty.length;
		const hidden = Math.max(0, totalAvailable - collapsed.length);
		const sourceMatch = filters.source
			? [...level2.nonEmpty, ...level2.empty].find((s) => s.key === filters.source)
			: undefined;

		return {
			collapsedSources: collapsed,
			hiddenSourcesCount: hidden,
			activeSourceLabel: sourceMatch?.label ?? filters.source?.split(":")[1] ?? "",
		};
	}, [level2, filters.source]);

	const visibleSources = showAllSources
		? [...level2.nonEmpty, ...level2.empty]
		: collapsedSources;

	const streamingSources = visibleSources.filter((s) => s.kind === "streaming");
	const formatSources = visibleSources.filter((s) => s.kind === "format");

	const update = <K extends keyof MediaFilterState>(key: K, value: MediaFilterState[K]): void => {
		onChangeFilters({ ...filters, [key]: value });
	};

	const selectType = (nextType: MediaTypeId): void => {
		onChangeFilters({
			...filters,
			type: nextType,
			source: null,
		});
	};

	const formatMinRatingChip = (minRating: number): string => {
		if (ratingDisplayMode === "ten") return `${minRating}`;
		const stars = minRating / 2;
		const starText = Number.isInteger(stars) ? `${stars}★` : `${stars.toFixed(1)}★`;
		return ratingDisplayMode === "both" ? `${starText} (${minRating})` : starText;
	};

	return (
		<section className="cvh-filter-shell">
			{/* Level 1 Dock: Media Types */}
			<div className="cvh-dock-row cvh-dock-level1" role="group">
				<button
					type="button"
					className={`cvh-dock-pill ${filters.type === "all" ? "is-active" : ""}`}
					onClick={() => selectType("all")}
				>
					<MediaTypeIcon type="all" size={14} />
					<span>{mediaTypeLabel("all")}</span>
					<span className="cvh-dock-count">{level1.total}</span>
				</button>

				{visibleTypes.map((entry) => (
					<button
						key={entry.id}
						type="button"
						className={`cvh-dock-pill ${filters.type === entry.id ? "is-active" : ""} ${entry.count === 0 ? "is-empty" : ""}`}
						onClick={() => selectType(entry.id)}
					>
						<MediaTypeIcon type={entry.id} size={14} />
						<span>{mediaTypeLabel(entry.id)}</span>
						<span className="cvh-dock-count">{entry.count}</span>
					</button>
				))}

				{level1.empty.length > 0 && (
					<button
						type="button"
						className="cvh-dock-reveal"
						onClick={() => setShowEmptyTypes((v) => !v)}
					>
						{showEmptyTypes
							? t("dock.hideEmpty")
							: t("dock.revealMore", { count: level1.empty.length })}
					</button>
				)}
			</div>

			{/* Level 2 Dock: Compact Top Streaming Services & Physical Media */}
			{(visibleSources.length > 0 || hiddenSourcesCount > 0) && (
				<div className="cvh-dock-row cvh-dock-level2">
					<button
						type="button"
						className={`cvh-dock-subpill ${filters.source === null ? "is-active" : ""}`}
						onClick={() => update("source", null)}
					>
						{t("dock.allSources")}
					</button>

					{streamingSources.map((src) => (
						<button
							key={src.key}
							type="button"
							className={`cvh-dock-subpill ${filters.source === src.key ? "is-active" : ""} ${src.count === 0 ? "is-empty" : ""}`}
							onClick={() =>
								update("source", filters.source === src.key ? null : src.key)
							}
						>
							<span>{src.label}</span>
							<span className="cvh-dock-count">{src.count}</span>
						</button>
					))}

					{streamingSources.length > 0 && formatSources.length > 0 && (
						<span className="cvh-dock-sep" aria-hidden="true" />
					)}

					{formatSources.map((src) => (
						<button
							key={src.key}
							type="button"
							className={`cvh-dock-subpill ${filters.source === src.key ? "is-active" : ""} ${src.count === 0 ? "is-empty" : ""}`}
							onClick={() =>
								update("source", filters.source === src.key ? null : src.key)
							}
						>
							<DiscIcon size={12} />
							<span>{src.label}</span>
							<span className="cvh-dock-count">{src.count}</span>
						</button>
					))}

					{hiddenSourcesCount > 0 && (
						<button
							type="button"
							className="cvh-dock-reveal"
							onClick={() => setShowAllSources((v) => !v)}
						>
							{showAllSources
								? t("dock.collapseSources")
								: t("dock.revealMoreSources", { count: hiddenSourcesCount })}
						</button>
					)}
				</div>
			)}

			{/* Controls row: search, filters, sort, live count, view modes */}
			<div className="cvh-controls-row">
				<div className="cvh-search-box">
					<SearchIcon size={14} className="cvh-search-icon" />
					<input
						type="text"
						value={filters.searchQuery}
						placeholder={t("filters.searchPlaceholder")}
						onChange={(e) => update("searchQuery", e.target.value)}
						className="cvh-search-input"
					/>
					{filters.searchQuery.length > 0 && (
						<button
							type="button"
							className="cvh-search-clear"
							title={t("filters.clearSearch")}
							aria-label={t("filters.clearSearch")}
							onClick={() => update("searchQuery", "")}
						>
							<CloseIcon size={13} />
						</button>
					)}
				</div>

				<div className="cvh-filter-selects">
					<select
						className="dropdown cvh-select"
						value={filters.status}
						onChange={(e) =>
							update("status", e.target.value as WatchStatus | "all")
						}
					>
						<option value="all">{t("filters.allStatuses")}</option>
						{WATCH_STATUSES.map((st) => (
							<option key={st} value={st}>
								{statusLabel(st)}
							</option>
						))}
					</select>

					{genres.length > 0 && (
						<select
							className="dropdown cvh-select"
							value={filters.genre}
							onChange={(e) => update("genre", e.target.value)}
						>
							<option value="all">{t("filters.allGenres")}</option>
							{genres.map((g) => (
								<option key={g} value={g}>
									{g}
								</option>
							))}
						</select>
					)}

					{franchises.length > 0 && (
						<select
							className="dropdown cvh-select"
							value={filters.franchise}
							onChange={(e) => update("franchise", e.target.value)}
						>
							<option value="all">{t("filters.allFranchises")}</option>
							{franchises.map((f) => (
								<option key={f.name} value={f.name}>
									{f.name} ({f.count})
								</option>
							))}
						</select>
					)}

					<select
						className="dropdown cvh-select"
						value={filters.minRating}
						onChange={(e) => update("minRating", Number(e.target.value))}
					>
						<option value={0}>{t("filters.anyRating")}</option>
						{ratingDisplayMode === "stars" ? (
							<>
								<option value={9}>4.5★+</option>
								<option value={8}>4★+</option>
								<option value={7}>3.5★+</option>
								<option value={6}>3★+</option>
							</>
						) : ratingDisplayMode === "ten" ? (
							<>
								<option value={9}>9+</option>
								<option value={8}>8+</option>
								<option value={7}>7+</option>
								<option value={6}>6+</option>
							</>
						) : (
							<>
								<option value={9}>4.5★+ (9+)</option>
								<option value={8}>4★+ (8+)</option>
								<option value={7}>3.5★+ (7+)</option>
								<option value={6}>3★+ (6+)</option>
							</>
						)}
					</select>

					<button
						type="button"
						className={`cvh-toggle-chip ${filters.onlyFavorites ? "is-fav-active" : ""}`}
						onClick={() => update("onlyFavorites", !filters.onlyFavorites)}
					>
						<HeartIcon filled={filters.onlyFavorites} size={13} />
						<span>{t("filters.favoritesOnly")}</span>
					</button>

					<button
						type="button"
						className={`cvh-toggle-chip ${filters.onlyOwned ? "is-active" : ""}`}
						onClick={() => update("onlyOwned", !filters.onlyOwned)}
					>
						<DiscIcon size={13} />
						<span>{t("filters.ownedOnly")}</span>
					</button>

					<button
						type="button"
						className={`cvh-toggle-chip ${filters.onlyCinema ? "is-cinema-active" : ""}`}
						onClick={() => update("onlyCinema", !filters.onlyCinema)}
					>
						<TicketIcon size={13} />
						<span>{t("filters.cinemaOnly")}</span>
					</button>

					{totalChildCount > 0 && hideChildrenFromLibrary && (
						<button
							type="button"
							className={`cvh-toggle-chip ${filters.childFilter === "include" ? "is-active" : ""}`}
							onClick={() =>
								update(
									"childFilter",
									filters.childFilter === "include" ? "default" : "include"
								)
							}
						>
							<LayersIcon size={13} />
							<span>{t("hierarchy.includeChildren")}</span>
						</button>
					)}

					{totalChildCount > 0 && (
						<button
							type="button"
							className={`cvh-toggle-chip ${filters.childFilter === "only" ? "is-active" : ""}`}
							onClick={() =>
								update(
									"childFilter",
									filters.childFilter === "only" ? "default" : "only"
								)
							}
						>
							<LayersIcon size={13} />
							<span>{t("hierarchy.onlyChildren")}</span>
						</button>
					)}
				</div>

				<div className="cvh-controls-right">
					<span className="cvh-live-count">
						{active
							? t("toolbar.filteredItems", {
									shown: filteredCount,
									total: visibleBaseItems.length,
								})
							: t("toolbar.totalItems", { count: visibleBaseItems.length })}
					</span>

					<select
						className="dropdown cvh-select"
						aria-label={t("sort.label")}
						value={filters.sortBy}
						onChange={(e) => update("sortBy", e.target.value as MediaSortKey)}
					>
						<option value="recent">{t("sort.recent")}</option>
						<option value="title">{t("sort.title")}</option>
						<option value="year_desc">{t("sort.year_desc")}</option>
						<option value="year_asc">{t("sort.year_asc")}</option>
						<option value="rating_desc">{t("sort.rating_desc")}</option>
						<option value="last_watched">{t("sort.last_watched")}</option>
						<option value="rewatches">{t("sort.rewatches")}</option>
					</select>

					<div className="cvh-view-switcher" role="group">
						{(["poster", "wide", "compact"] as const).map((mode) => (
							<button
								key={mode}
								type="button"
								className={`cvh-icon-btn ${viewMode === mode ? "is-active" : ""}`}
								title={t(`view.${mode}`)}
								onClick={() => onChangeViewMode(mode)}
							>
								<ViewModeIcon mode={mode} size={15} />
							</button>
						))}
					</div>
				</div>
			</div>

			{/* Universal Active Filter Bar */}
			{active && (
				<div className="cvh-active-bar">
					<div className="cvh-active-chips">
						{filters.type !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => selectType("all")}
							>
								{mediaTypeLabel(filters.type)} ×
							</button>
						)}
						{filters.source !== null && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("source", null)}
							>
								{activeSourceLabel} ×
							</button>
						)}
						{filters.status !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("status", "all")}
							>
								{statusLabel(filters.status)} ×
							</button>
						)}
						{filters.genre !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("genre", "all")}
							>
								{filters.genre} ×
							</button>
						)}
						{filters.franchise !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("franchise", "all")}
							>
								{filters.franchise} ×
							</button>
						)}
						{filters.minRating > 0 && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("minRating", 0)}
							>
								{t("filters.minRatingChip", {
									rating: formatMinRatingChip(filters.minRating),
								})}{" "}
								×
							</button>
						)}
						{filters.onlyFavorites && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("onlyFavorites", false)}
							>
								{t("filters.favoritesOnly")} ×
							</button>
						)}
						{filters.onlyOwned && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("onlyOwned", false)}
							>
								{t("filters.ownedOnly")} ×
							</button>
						)}
						{filters.onlyCinema && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("onlyCinema", false)}
							>
								{t("filters.cinemaOnly")} ×
							</button>
						)}
						{filters.searchQuery.trim().length > 0 && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("searchQuery", "")}
							>
								{t("filters.searchChip", { query: filters.searchQuery.trim() })} ×
							</button>
						)}
						{filters.decade !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("decade", "all")}
							>
								{t("filters.decadeChip", { decade: filters.decade })} ×
							</button>
						)}
						{filters.releaseYear !== null && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("releaseYear", null)}
							>
								{t("filters.releaseYearChip", { year: filters.releaseYear })} ×
							</button>
						)}
						{filters.exactRating !== null && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("exactRating", null)}
							>
								{t("filters.exactRatingChip", {
									rating: formatRating(
										filters.exactRating,
										ratingDisplayMode
									),
								})}{" "}
								×
							</button>
						)}
						{filters.runtimeBucket !== "all" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("runtimeBucket", "all")}
							>
								{t("filters.runtimeChip", {
									bucket: t(`analytics.bucket.${filters.runtimeBucket}`),
								})}{" "}
								×
							</button>
						)}
						{filters.onlyOwnedUnwatched && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("onlyOwnedUnwatched", false)}
							>
								{t("filters.ownedUnwatchedChip")} ×
							</button>
						)}
						{filters.childFilter && filters.childFilter !== "default" && (
							<button
								type="button"
								className="cvh-filter-chip-dismiss"
								onClick={() => update("childFilter", "default")}
							>
								{filters.childFilter === "only"
									? t("hierarchy.onlyChildren")
									: t("hierarchy.includeChildren")}{" "}
								×
							</button>
						)}
					</div>
					<button
						type="button"
						className="cvh-btn-ghost cvh-btn-xs"
						onClick={onResetFilters}
					>
						{t("filters.clearAll")}
					</button>
				</div>
			)}
		</section>
	);
};
