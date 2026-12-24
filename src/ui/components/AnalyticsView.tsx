import React, { useMemo, useState } from "react";
import type {
	CineVaultSettings,
	ConcreteMediaType,
	MediaItem,
	RatingDisplayMode,
	WatchStatus,
} from "../../types/media";
import {
	computeAnalyticsReport,
	type AnalyticsScope,
	type AnalyticsTabId,
} from "../../data/analytics";
import type { MediaFilterState } from "../../data/filterAndSort";
import { useI18n } from "../../i18n/react";
import {
	BarChartIcon,
	CalendarIcon,
	HeartIcon,
	MediaTypeIcon,
	SparklesIcon,
	TicketIcon,
	TrophyIcon,
	ZapIcon,
} from "../icons/MediaIcons";

export interface AnalyticsViewProps {
	items: MediaItem[];
	settings: CineVaultSettings;
	onApplyLibraryFilter: (patch: Partial<MediaFilterState>) => void;
	onSelectItem: (item: MediaItem) => void;
	onOpenWrapped: () => void;
	onOpenTriage: () => void;
}

type TimelineMode = "decades" | "years";
type RankSortMode = "count" | "rating";

const STATUS_SEGMENT_COLORS: Record<WatchStatus, string> = {
	Assistido: "#34d399",
	Watchlist: "#60a5fa",
	Assistindo: "#e5a94c",
	"Em Dia": "#38bdf8",
	Pausado: "#fbbf24",
	Abandonado: "#f87171",
	Biblioteca: "#a78bfa",
};

const TYPE_SEGMENT_COLORS: Record<ConcreteMediaType, string> = {
	filme: "#e5a94c",
	serie: "#38bdf8",
	anime: "#f472b6",
	minisserie: "#a78bfa",
	documentario: "#34d399",
	curta: "#fb923c",
};

function formatPreciseAvg(
	avgRating: number | null,
	avgStars: number | null,
	mode: RatingDisplayMode
): string {
	if (avgRating === null || avgStars === null) return "—";
	if (mode === "ten") return `${avgRating.toFixed(2)}/10`;
	if (mode === "both") return `${avgStars.toFixed(2)}★ (${avgRating.toFixed(1)})`;
	return `${avgStars.toFixed(2)}★`;
}

function formatHalfStarLabel(stars: number): string {
	if (stars === 0.5) return "½";
	if (Number.isInteger(stars)) return `${stars}★`;
	return `${Math.floor(stars)}½`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
	items,
	settings,
	onApplyLibraryFilter,
	onSelectItem,
	onOpenWrapped,
	onOpenTriage,
}) => {
	const { t, formatMoney, mediaTypeLabel, statusLabel } = useI18n();
	const [subTab, setSubTab] = useState<AnalyticsTabId>("overview");
	const [scope, setScope] = useState<AnalyticsScope>(() =>
		items.some((i) => i.status === "Assistido") ? "watched" : "all"
	);
	const [timelineMode, setTimelineMode] = useState<TimelineMode>("decades");
	const [genreSort, setGenreSort] = useState<RankSortMode>("count");
	const [directorSort, setDirectorSort] = useState<RankSortMode>("count");
	const [castSort, setCastSort] = useState<RankSortMode>("count");

	const report = useMemo(() => computeAnalyticsReport(items, scope), [items, scope]);
	const { overview, spending, watchlist, patterns } = report;

	const scopePatch: Partial<MediaFilterState> =
		scope === "watched" ? { status: "Assistido" } : {};

	const tabs: Array<{ id: AnalyticsTabId; label: string }> = [
		{ id: "overview", label: t("analytics.tab.overview") },
		{ id: "spending", label: t("analytics.tab.spending") },
		{ id: "watchlist", label: t("analytics.tab.watchlist") },
		{ id: "patterns", label: t("analytics.tab.patterns") },
	];

	const maxHalfStar = Math.max(1, ...overview.halfStarHistogram.map((b) => b.count));
	const maxDecade = Math.max(1, ...overview.byDecade.map((d) => d.count));
	const maxYear = Math.max(1, ...overview.byReleaseYear.map((y) => y.count));

	const visibleGenres =
		genreSort === "rating" && overview.topGenresByRating.length > 0
			? overview.topGenresByRating
			: overview.topGenres;
	const visibleDirectors =
		directorSort === "rating" && overview.topDirectorsByRating.length > 0
			? overview.topDirectorsByRating
			: overview.topDirectors;
	const visibleCast =
		castSort === "rating" && overview.topCastByRating.length > 0
			? overview.topCastByRating
			: overview.topCast;

	const watchedPctOfVault =
		overview.vaultTotalItems > 0
			? Math.round((overview.vaultWatchedCount / overview.vaultTotalItems) * 100)
			: 0;

	return (
		<div className="cvh-analytics">
			{/* Header with Global Scope Switcher + Triage / Wrapped CTAs */}
			<header className="cvh-analytics-header">
				<div>
					<div className="cvh-triage-title-row">
						<BarChartIcon size={18} className="cvh-accent-icon" />
						<h2 className="cvh-section-heading">{t("analytics.title")}</h2>
					</div>
					<p className="cvh-muted">{t("analytics.subtitle")}</p>
				</div>

				<div className="cvh-diary-header-actions">
					{subTab === "overview" && (
						<div className="cvh-segmented-sm" role="group">
							<button
								type="button"
								className={`cvh-seg-btn ${scope === "watched" ? "is-active" : ""}`}
								onClick={() => setScope("watched")}
							>
								{t("analytics.scope.watched", {
									count: overview.vaultWatchedCount,
								})}
							</button>
							<button
								type="button"
								className={`cvh-seg-btn ${scope === "all" ? "is-active" : ""}`}
								onClick={() => setScope("all")}
							>
								{t("analytics.scope.all", {
									count: overview.vaultTotalItems,
								})}
							</button>
						</div>
					)}

					<button
						type="button"
						className="cvh-btn-secondary cvh-btn-sm"
						onClick={onOpenTriage}
					>
						<ZapIcon size={14} />
						<span>{t("analytics.openTriage")}</span>
					</button>
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={onOpenWrapped}
					>
						<TrophyIcon size={14} />
						<span>{t("analytics.openWrapped")}</span>
					</button>
				</div>
			</header>

			{/* 4 Sub-tabs */}
			<nav className="cvh-analytics-tabs" role="tablist">
				{tabs.map((tb) => (
					<button
						key={tb.id}
						type="button"
						role="tab"
						aria-selected={subTab === tb.id}
						className={`cvh-analytics-tab ${subTab === tb.id ? "is-active" : ""}`}
						onClick={() => setSubTab(tb.id)}
					>
						{tb.label}
					</button>
				))}
			</nav>

			{/* =================================================================
			    TAB 1: OVERVIEW (Letterboxd / Trakt Bento Editorial)
			    ================================================================= */}
			{subTab === "overview" && (
				<div className="cvh-analytics-body">
					{/* 6 Consistent Left-Aligned KPI Cards */}
					<div className="cvh-analytics-kpi-row">
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() =>
								onApplyLibraryFilter(
									scope === "watched" ? { status: "Assistido" } : {}
								)
							}
						>
							<span className="cvh-kpi-label">
								{scope === "watched"
									? t("analytics.overview.watched")
									: t("analytics.overview.totalTitles")}
							</span>
							<strong className="cvh-kpi-value">{overview.totalItems}</strong>
							<span className="cvh-kpi-sub">
								{t("analytics.kpi.pctOfVault", { pct: watchedPctOfVault })}
							</span>
						</button>

						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.overview.watchTime")}
							</span>
							<strong className="cvh-kpi-value">
								{overview.totalHours.toLocaleString()}h
							</strong>
							<span className="cvh-kpi-sub">
								{overview.avgRuntimeMin !== null
									? t("analytics.kpi.daysAndAvg", {
											days: overview.totalDays,
											avg: overview.avgRuntimeMin,
										})
									: t("analytics.kpi.daysOnly", { days: overview.totalDays })}
							</span>
						</div>

						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() =>
								onApplyLibraryFilter({ ...scopePatch, sortBy: "rating_desc" })
							}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.avgRating")}
							</span>
							<strong className="cvh-kpi-value cvh-kpi-accent">
								{formatPreciseAvg(
									overview.avgRating,
									overview.avgStars,
									settings.ratingDisplayMode
								)}
							</strong>
							<span className="cvh-kpi-sub">
								{t("analytics.kpi.ratedAndFive", {
									rated: overview.ratedCount,
									five: overview.fiveStarCount,
								})}
							</span>
						</button>

						<button
							type="button"
							className="cvh-analytics-kpi is-clickable is-cinema-kpi"
							title={t("analytics.clickToFilter")}
							onClick={() =>
								onApplyLibraryFilter({ ...scopePatch, onlyCinema: true })
							}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.cinemaTrips")}
							</span>
							<strong className="cvh-kpi-value">{overview.cinemaCount}</strong>
							<span className="cvh-kpi-sub cvh-inline-icon-label">
								<TicketIcon size={11} />
								<span>{t("cinema.badge")}</span>
							</span>
						</button>

						<button
							type="button"
							className="cvh-analytics-kpi is-clickable is-fav-kpi"
							title={t("analytics.clickToFilter")}
							onClick={() =>
								onApplyLibraryFilter({ ...scopePatch, onlyFavorites: true })
							}
						>
							<span className="cvh-kpi-label">{t("analytics.kpi.favorites")}</span>
							<strong className="cvh-kpi-value">{overview.favoritesCount}</strong>
							<span className="cvh-kpi-sub cvh-inline-icon-label">
								<HeartIcon filled size={11} />
								<span>
									{overview.totalItems > 0
										? `${Math.round((overview.favoritesCount / overview.totalItems) * 100)}%`
										: "0%"}
								</span>
							</span>
						</button>

						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() =>
								onApplyLibraryFilter({ ...scopePatch, sortBy: "rewatches" })
							}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.rewatches")}
							</span>
							<strong className="cvh-kpi-value">{overview.totalRewatches}</strong>
							<span className="cvh-kpi-sub">
								{t("analytics.kpi.sessionsTotal", {
									count: overview.totalWatchSessions,
								})}
							</span>
						</button>
					</div>

					{/* Compact 2-Column Stacked Composition Bars (eliminates vertical dead space) */}
					<div className="cvh-comp-strip">
						<section className="cvh-panel-box cvh-comp-card">
							<span className="cvh-panel-kicker">
								{t("analytics.composition.status")}
							</span>
							<div className="cvh-stacked-bar">
								{overview.byStatus.map((row) => (
									<button
										key={row.status}
										type="button"
										className="cvh-stacked-seg"
										style={{
											flexGrow: Math.max(0.5, row.count),
											backgroundColor: STATUS_SEGMENT_COLORS[row.status],
										}}
										title={`${statusLabel(row.status)}: ${row.count} (${row.pct}%)`}
										onClick={() =>
											onApplyLibraryFilter({ status: row.status })
										}
									/>
								))}
							</div>
							<div className="cvh-comp-legend">
								{overview.byStatus.map((row) => (
									<button
										key={row.status}
										type="button"
										className="cvh-comp-legend-btn"
										onClick={() =>
											onApplyLibraryFilter({ status: row.status })
										}
									>
										<span
											className="cvh-legend-dot"
											style={{
												backgroundColor: STATUS_SEGMENT_COLORS[row.status],
											}}
										/>
										<span className="cvh-legend-name">
											{statusLabel(row.status)}
										</span>
										<strong className="cvh-tnum">{row.count}</strong>
										<span className="cvh-muted cvh-tnum">({row.pct}%)</span>
									</button>
								))}
							</div>
						</section>

						<section className="cvh-panel-box cvh-comp-card">
							<span className="cvh-panel-kicker">
								{t("analytics.composition.types")}
							</span>
							<div className="cvh-stacked-bar">
								{overview.byType.map((row) => (
									<button
										key={row.type}
										type="button"
										className="cvh-stacked-seg"
										style={{
											flexGrow: Math.max(0.4, row.count),
											backgroundColor: TYPE_SEGMENT_COLORS[row.type],
										}}
										title={`${mediaTypeLabel(row.type)}: ${row.count} (${row.pct}%)`}
										onClick={() => onApplyLibraryFilter({ type: row.type })}
									/>
								))}
							</div>
							<div className="cvh-comp-legend">
								{overview.byType.map((row) => (
									<button
										key={row.type}
										type="button"
										className="cvh-comp-legend-btn"
										onClick={() => onApplyLibraryFilter({ type: row.type })}
									>
										<span
											className="cvh-legend-dot"
											style={{
												backgroundColor: TYPE_SEGMENT_COLORS[row.type],
											}}
										/>
										<span className="cvh-legend-name">
											{mediaTypeLabel(row.type)}
										</span>
										<strong className="cvh-tnum">{row.count}</strong>
										<span className="cvh-muted cvh-tnum">({row.pct}%)</span>
									</button>
								))}
							</div>
						</section>
					</div>

					{/* Star Feature Row: 10-Bar Letterboxd Histogram (5fr) + Release Timeline (7fr) */}
					<div className="cvh-analytics-charts-row">
						<section className="cvh-panel-box cvh-chart-panel">
							<div className="cvh-chart-head">
								<span className="cvh-panel-kicker">
									{t("analytics.hist.title")}
								</span>
								<div className="cvh-chart-pills">
									{overview.modeStars && (
										<span className="cvh-chart-insight-pill">
											{t("analytics.hist.mode", {
												stars: overview.modeStars.stars,
												count: overview.modeStars.count,
											})}
										</span>
									)}
									{overview.fourPlusShare !== null && (
										<span className="cvh-chart-insight-pill is-accent">
											{t("analytics.hist.fourPlus", {
												pct: overview.fourPlusShare,
											})}
										</span>
									)}
								</div>
							</div>

							<div className="cvh-lbx-hist">
								{overview.halfStarHistogram.map((b) => {
									const heightPct =
										b.count > 0
											? Math.max(8, Math.round((b.count / maxHalfStar) * 100))
											: 2;
									const isMode = overview.modeStars?.stars === b.stars;
									return (
										<button
											key={b.stars}
											type="button"
											className={`cvh-lbx-hist-col ${isMode ? "is-peak" : ""} ${b.count === 0 ? "is-zero" : ""}`}
											title={`${b.stars}★: ${b.count} (${b.pct}%) — ${t("analytics.clickToFilter")}`}
											onClick={() =>
												onApplyLibraryFilter({
													...scopePatch,
													exactRating: b.ratingValue,
													sortBy: "rating_desc",
												})
											}
										>
											<span className="cvh-lbx-hist-count cvh-tnum">
												{b.count > 0 ? b.count : ""}
											</span>
											<span className="cvh-lbx-hist-track">
												<span
													className="cvh-lbx-hist-bar"
													style={{ height: `${heightPct}%` }}
												/>
											</span>
											<span className="cvh-lbx-hist-label">
												{formatHalfStarLabel(b.stars)}
											</span>
										</button>
									);
								})}
							</div>
						</section>

						<section className="cvh-panel-box cvh-chart-panel">
							<div className="cvh-chart-head">
								<div className="cvh-chart-head-left">
									<span className="cvh-panel-kicker">
										{t("analytics.timeline.title")}
									</span>
									<div className="cvh-chart-pills">
										{overview.peakDecade && (
											<span className="cvh-chart-insight-pill">
												{t("analytics.timeline.peak", {
													label: overview.peakDecade.decade,
													count: overview.peakDecade.count,
												})}
											</span>
										)}
										{overview.milestones.goldenDecade && (
											<span className="cvh-chart-insight-pill is-accent">
												{t("analytics.timeline.golden", {
													label: overview.milestones.goldenDecade.decade,
													rating: formatPreciseAvg(
														overview.milestones.goldenDecade.avgRating,
														overview.milestones.goldenDecade.avgStars,
														settings.ratingDisplayMode
													),
												})}
											</span>
										)}
									</div>
								</div>

								<div className="cvh-segmented-xs" role="group">
									<button
										type="button"
										className={`cvh-seg-xs-btn ${timelineMode === "decades" ? "is-active" : ""}`}
										onClick={() => setTimelineMode("decades")}
									>
										{t("analytics.timeline.decades")}
									</button>
									<button
										type="button"
										className={`cvh-seg-xs-btn ${timelineMode === "years" ? "is-active" : ""}`}
										onClick={() => setTimelineMode("years")}
									>
										{t("analytics.timeline.years")}
									</button>
								</div>
							</div>

							{timelineMode === "decades" ? (
								<div className="cvh-timeline-cols">
									{overview.byDecade.map((dec) => {
										const pct = Math.max(
											6,
											Math.round((dec.count / maxDecade) * 100)
										);
										const isPeak = overview.peakDecade?.decade === dec.decade;
										return (
											<button
												key={dec.decade}
												type="button"
												className={`cvh-timeline-col-btn ${isPeak ? "is-peak" : ""}`}
												title={`${dec.decade}: ${dec.count} · ${formatPreciseAvg(dec.avgRating, dec.avgStars, settings.ratingDisplayMode)}`}
												onClick={() =>
													onApplyLibraryFilter({
														...scopePatch,
														decade: dec.decade,
													})
												}
											>
												<span className="cvh-timeline-count cvh-tnum">
													{dec.count}
												</span>
												<span className="cvh-timeline-track">
													<span
														className="cvh-timeline-bar"
														style={{ height: `${pct}%` }}
													/>
												</span>
												<span className="cvh-timeline-label">
													{dec.decade}
												</span>
												<span className="cvh-timeline-avg cvh-tnum">
													{dec.avgStars !== null
														? settings.ratingDisplayMode === "ten" &&
															dec.avgRating !== null
															? dec.avgRating.toFixed(1)
															: `${dec.avgStars.toFixed(1)}★`
														: "—"}
												</span>
											</button>
										);
									})}
								</div>
							) : (
								<div className="cvh-timeline-cols is-dense-years">
									{overview.byReleaseYear.map((yr) => {
										const pct =
											yr.count > 0
												? Math.max(
														8,
														Math.round((yr.count / maxYear) * 100)
													)
												: 2;
										return (
											<button
												key={yr.year}
												type="button"
												className={`cvh-timeline-col-btn ${yr.count === 0 ? "is-zero" : ""}`}
												title={`${yr.year}: ${yr.count} · ${formatPreciseAvg(yr.avgRating, yr.avgStars, settings.ratingDisplayMode)}`}
												onClick={() =>
													onApplyLibraryFilter({
														...scopePatch,
														releaseYear: yr.year,
													})
												}
											>
												<span className="cvh-timeline-count cvh-tnum">
													{yr.count > 0 ? yr.count : ""}
												</span>
												<span className="cvh-timeline-track">
													<span
														className="cvh-timeline-bar"
														style={{ height: `${pct}%` }}
													/>
												</span>
												<span className="cvh-timeline-label">
													{String(yr.year).slice(-2)}
												</span>
											</button>
										);
									})}
								</div>
							)}
						</section>
					</div>

					{/* DNA Cinéfilo: 3 Dual-Mode Columns (Genres | Directors | Cast) */}
					<div className="cvh-analytics-dna-grid">
						{/* Top Genres */}
						<section className="cvh-panel-box">
							<div className="cvh-card-head-row">
								<span className="cvh-panel-kicker">
									{t("analytics.dna.genres")}
								</span>
								<div className="cvh-segmented-xs" role="group">
									<button
										type="button"
										className={`cvh-seg-xs-btn ${genreSort === "count" ? "is-active" : ""}`}
										onClick={() => setGenreSort("count")}
									>
										{t("analytics.dna.mostWatched")}
									</button>
									<button
										type="button"
										className={`cvh-seg-xs-btn ${genreSort === "rating" ? "is-active" : ""}`}
										title={t("analytics.dna.minThreeHint")}
										onClick={() => setGenreSort("rating")}
									>
										{t("analytics.dna.highestRated")}
									</button>
								</div>
							</div>

							<div className="cvh-dna-list">
								{visibleGenres.map((g) => {
									const maxVal =
										genreSort === "rating"
											? 10
											: Math.max(1, visibleGenres[0]?.count ?? 1);
									const curVal =
										genreSort === "rating" ? (g.avgRating ?? 0) : g.count;
									const pct = Math.max(6, Math.round((curVal / maxVal) * 100));
									return (
										<button
											key={g.name}
											type="button"
											className="cvh-rank-bar-btn"
											title={t("analytics.clickToFilter")}
											onClick={() =>
												onApplyLibraryFilter({
													...scopePatch,
													genre: g.name,
												})
											}
										>
											<div className="cvh-rank-bar-row">
												<span className="cvh-rank-bar-label">{g.name}</span>
												<span className="cvh-rank-bar-metrics cvh-tnum">
													<strong>{g.count}</strong>
													{g.avgRating !== null && (
														<span className="cvh-metric-star">
															{formatPreciseAvg(
																g.avgRating,
																g.avgStars,
																settings.ratingDisplayMode
															)}
														</span>
													)}
												</span>
											</div>
											<div className="cvh-progress-track">
												<div
													className="cvh-progress-fill"
													style={{ width: `${pct}%` }}
												/>
											</div>
										</button>
									);
								})}
							</div>
						</section>

						{/* Top Directors with Mini-Posters */}
						<section className="cvh-panel-box">
							<div className="cvh-card-head-row">
								<span className="cvh-panel-kicker">
									{t("analytics.dna.directors")}
								</span>
								<div className="cvh-segmented-xs" role="group">
									<button
										type="button"
										className={`cvh-seg-xs-btn ${directorSort === "count" ? "is-active" : ""}`}
										onClick={() => setDirectorSort("count")}
									>
										{t("analytics.dna.mostWatched")}
									</button>
									<button
										type="button"
										className={`cvh-seg-xs-btn ${directorSort === "rating" ? "is-active" : ""}`}
										title={t("analytics.dna.minThreeHint")}
										onClick={() => setDirectorSort("rating")}
									>
										{t("analytics.dna.highestRated")}
									</button>
								</div>
							</div>

							<div className="cvh-people-list">
								{visibleDirectors.map((d, idx) => (
									<button
										key={d.name}
										type="button"
										className="cvh-person-row-btn"
										title={t("analytics.clickToFilter")}
										onClick={() =>
											onApplyLibraryFilter({
												...scopePatch,
												searchQuery: d.name,
											})
										}
									>
										<span className="cvh-person-rank cvh-tnum">
											#{idx + 1}
										</span>
										<div className="cvh-person-main">
											<span className="cvh-person-name">{d.name}</span>
											<span className="cvh-person-sub cvh-tnum">
												{d.count}×
												{d.avgRating !== null
													? ` · ${formatPreciseAvg(
															d.avgRating,
															d.avgStars,
															settings.ratingDisplayMode
														)}`
													: ""}
											</span>
										</div>
										<div className="cvh-mini-poster-stack">
											{d.sampleItems.map((sample) =>
												sample.posterUrl ? (
													<img
														key={sample.id}
														src={sample.posterUrl}
														alt={sample.title}
														title={sample.title}
														loading="lazy"
														className="cvh-mini-poster-chip"
													/>
												) : null
											)}
										</div>
									</button>
								))}
							</div>
						</section>

						{/* Top Cast / Actors with Mini-Posters */}
						<section className="cvh-panel-box">
							<div className="cvh-card-head-row">
								<span className="cvh-panel-kicker">
									{t("analytics.dna.cast")}
								</span>
								<div className="cvh-segmented-xs" role="group">
									<button
										type="button"
										className={`cvh-seg-xs-btn ${castSort === "count" ? "is-active" : ""}`}
										onClick={() => setCastSort("count")}
									>
										{t("analytics.dna.mostWatched")}
									</button>
									<button
										type="button"
										className={`cvh-seg-xs-btn ${castSort === "rating" ? "is-active" : ""}`}
										title={t("analytics.dna.minThreeHint")}
										onClick={() => setCastSort("rating")}
									>
										{t("analytics.dna.highestRated")}
									</button>
								</div>
							</div>

							{visibleCast.length === 0 ? (
								<p className="cvh-muted">{t("analytics.dna.noCastYet")}</p>
							) : (
								<div className="cvh-people-list">
									{visibleCast.map((actor, idx) => (
										<button
											key={actor.name}
											type="button"
											className="cvh-person-row-btn"
											title={t("analytics.clickToFilter")}
											onClick={() =>
												onApplyLibraryFilter({
													...scopePatch,
													searchQuery: actor.name,
												})
											}
										>
											<span className="cvh-person-rank cvh-tnum">
												#{idx + 1}
											</span>
											<div className="cvh-person-main">
												<span className="cvh-person-name">
													{actor.name}
												</span>
												<span className="cvh-person-sub cvh-tnum">
													{actor.count}×
													{actor.avgRating !== null
														? ` · ${formatPreciseAvg(
																actor.avgRating,
																actor.avgStars,
																settings.ratingDisplayMode
															)}`
														: ""}
												</span>
											</div>
											<div className="cvh-mini-poster-stack">
												{actor.sampleItems.map((sample) =>
													sample.posterUrl ? (
														<img
															key={sample.id}
															src={sample.posterUrl}
															alt={sample.title}
															title={sample.title}
															loading="lazy"
															className="cvh-mini-poster-chip"
														/>
													) : null
												)}
											</div>
										</button>
									))}
								</div>
							)}
						</section>
					</div>

					{/* Milestones & Highlights Strip */}
					<section className="cvh-panel-box">
						<span className="cvh-panel-kicker">
							{t("analytics.milestones.title")}
						</span>
						<div className="cvh-milestones-grid">
							{overview.milestones.oldest && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() => onSelectItem(overview.milestones.oldest!)}
								>
									{overview.milestones.oldest.posterUrl && (
										<img
											src={overview.milestones.oldest.posterUrl}
											alt=""
											loading="lazy"
											className="cvh-milestone-thumb"
										/>
									)}
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.oldest")}
										</span>
										<strong>{overview.milestones.oldest.title}</strong>
										<span className="cvh-muted cvh-tnum">
											{overview.milestones.oldest.year}
										</span>
									</div>
								</button>
							)}

							{overview.milestones.longest && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() => onSelectItem(overview.milestones.longest!)}
								>
									{overview.milestones.longest.posterUrl && (
										<img
											src={overview.milestones.longest.posterUrl}
											alt=""
											loading="lazy"
											className="cvh-milestone-thumb"
										/>
									)}
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.longest")}
										</span>
										<strong>{overview.milestones.longest.title}</strong>
										<span className="cvh-muted cvh-tnum">
											{t("card.runtimeMin", {
												min: overview.milestones.longest.runtimeMin ?? 0,
											})}
										</span>
									</div>
								</button>
							)}

							{overview.milestones.shortest && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() => onSelectItem(overview.milestones.shortest!)}
								>
									{overview.milestones.shortest.posterUrl && (
										<img
											src={overview.milestones.shortest.posterUrl}
											alt=""
											loading="lazy"
											className="cvh-milestone-thumb"
										/>
									)}
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.shortest")}
										</span>
										<strong>{overview.milestones.shortest.title}</strong>
										<span className="cvh-muted cvh-tnum">
											{t("card.runtimeMin", {
												min: overview.milestones.shortest.runtimeMin ?? 0,
											})}
										</span>
									</div>
								</button>
							)}

							{overview.milestones.mostRewatched && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() =>
										onSelectItem(overview.milestones.mostRewatched!.item)
									}
								>
									{overview.milestones.mostRewatched.item.posterUrl && (
										<img
											src={overview.milestones.mostRewatched.item.posterUrl}
											alt=""
											loading="lazy"
											className="cvh-milestone-thumb"
										/>
									)}
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.mostRewatched")}
										</span>
										<strong>
											{overview.milestones.mostRewatched.item.title}
										</strong>
										<span className="cvh-muted cvh-tnum">
											{overview.milestones.mostRewatched.count}×
										</span>
									</div>
								</button>
							)}

							{overview.milestones.topRatedGenre && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() =>
										onApplyLibraryFilter({
											...scopePatch,
											genre: overview.milestones.topRatedGenre!.name,
											sortBy: "rating_desc",
										})
									}
								>
									<div className="cvh-milestone-icon-box">
										<SparklesIcon size={18} />
									</div>
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.topGenre")}
										</span>
										<strong>{overview.milestones.topRatedGenre.name}</strong>
										<span className="cvh-metric-star cvh-tnum">
											{formatPreciseAvg(
												overview.milestones.topRatedGenre.avgRating,
												overview.milestones.topRatedGenre.avgStars,
												settings.ratingDisplayMode
											)}{" "}
											({overview.milestones.topRatedGenre.count})
										</span>
									</div>
								</button>
							)}

							{overview.milestones.goldenDecade && (
								<button
									type="button"
									className="cvh-milestone-card"
									onClick={() =>
										onApplyLibraryFilter({
											...scopePatch,
											decade: overview.milestones.goldenDecade!.decade,
											sortBy: "rating_desc",
										})
									}
								>
									<div className="cvh-milestone-icon-box">
										<CalendarIcon size={18} />
									</div>
									<div className="cvh-milestone-meta">
										<span className="cvh-kpi-label">
											{t("analytics.milestones.goldenDecade")}
										</span>
										<strong>
											{overview.milestones.goldenDecade.decade}
										</strong>
										<span className="cvh-metric-star cvh-tnum">
											{formatPreciseAvg(
												overview.milestones.goldenDecade.avgRating,
												overview.milestones.goldenDecade.avgStars,
												settings.ratingDisplayMode
											)}{" "}
											({overview.milestones.goldenDecade.count})
										</span>
									</div>
								</button>
							)}
						</div>
					</section>
				</div>
			)}

			{/* =================================================================
			    TAB 2: SPENDING & PHYSICAL MEDIA
			    ================================================================= */}
			{subTab === "spending" && (
				<div className="cvh-analytics-body">
					<div className="cvh-analytics-kpi-row">
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.spending.totalSpent")}
							</span>
							<strong className="cvh-kpi-value cvh-kpi-accent">
								{formatMoney(spending.totalSpent)}
							</strong>
						</div>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">{t("analytics.spending.savings")}</span>
							<strong className="cvh-kpi-value cvh-text-positive">
								{formatMoney(spending.totalSavings)}
							</strong>
						</div>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ onlyOwned: true })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.spending.ownedCount")}
							</span>
							<strong className="cvh-kpi-value">{spending.ownedCount}</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ onlyOwnedUnwatched: true })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.spending.unwatchedOwned")}
							</span>
							<strong className="cvh-kpi-value">
								{spending.unwatchedOwnedItems.length}
							</strong>
							{spending.unwatchedOwnedValue > 0 && (
								<span className="cvh-kpi-sub">
									{formatMoney(spending.unwatchedOwnedValue)}
								</span>
							)}
						</button>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.spending.avgPrice")}
							</span>
							<strong className="cvh-kpi-value">
								{spending.avgPricePerItem !== null
									? formatMoney(spending.avgPricePerItem)
									: "—"}
							</strong>
						</div>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.spending.costPerHour")}
							</span>
							<strong className="cvh-kpi-value">
								{spending.costPerHour !== null
									? t("analytics.spending.perHour", {
											value: formatMoney(spending.costPerHour),
										})
									: "—"}
							</strong>
						</div>
					</div>

					{spending.ownedCount === 0 && spending.pricedCount === 0 ? (
						<p className="cvh-muted-box">{t("analytics.spending.empty")}</p>
					) : (
						<div className="cvh-analytics-grid">
							<section className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("analytics.spending.byFormat")}
								</span>
								<div className="cvh-dna-list">
									{spending.byFormat.map((f) => {
										const pct = Math.round(
											(f.count /
												Math.max(1, spending.byFormat[0]?.count ?? 1)) *
												100
										);
										return (
											<button
												key={f.format}
												type="button"
												className="cvh-rank-bar-btn"
												title={t("analytics.clickToFilter")}
												onClick={() =>
													onApplyLibraryFilter({
														source: `format:${f.format.toLowerCase()}`,
													})
												}
											>
												<div className="cvh-rank-bar-row">
													<span className="cvh-rank-bar-label">
														{f.format}
													</span>
													<span className="cvh-rank-bar-metrics cvh-tnum">
														<strong>{f.count}×</strong>
														{f.totalSpent > 0 && (
															<span className="cvh-muted">
																{formatMoney(f.totalSpent)}
															</span>
														)}
													</span>
												</div>
												<div className="cvh-progress-track">
													<div
														className="cvh-progress-fill"
														style={{ width: `${Math.max(6, pct)}%` }}
													/>
												</div>
											</button>
										);
									})}
								</div>
							</section>

							<section className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("analytics.spending.byStore")}
								</span>
								{spending.byStore.length === 0 ? (
									<p className="cvh-muted">—</p>
								) : (
									<div className="cvh-people-list">
										{spending.byStore.map((s) => (
											<button
												key={s.store}
												type="button"
												className="cvh-row-btn"
												title={t("analytics.clickToFilter")}
												onClick={() =>
													onApplyLibraryFilter({ searchQuery: s.store })
												}
											>
												<span className="cvh-row-btn-name">{s.store}</span>
												<span className="cvh-row-btn-right cvh-tnum">
													<span className="cvh-muted">
														{formatMoney(s.totalSpent)}
													</span>
													<span className="cvh-badge">{s.count}</span>
												</span>
											</button>
										))}
									</div>
								)}
							</section>

							{spending.bestValueItems.length > 0 && (
								<section className="cvh-panel-box">
									<span className="cvh-panel-kicker">
										{t("analytics.spending.bestValue")}
									</span>
									<div className="cvh-people-list">
										{spending.bestValueItems.map((entry, idx) => (
											<button
												key={entry.item.id}
												type="button"
												className="cvh-row-btn"
												onClick={() => onSelectItem(entry.item)}
											>
												<span className="cvh-row-btn-left">
													<span className="cvh-person-rank cvh-tnum">
														#{idx + 1}
													</span>
													<span className="cvh-row-btn-name">
														{entry.item.title}
													</span>
												</span>
												<span className="cvh-row-btn-right cvh-tnum">
													<span className="cvh-muted">
														{entry.hours}h
													</span>
													<span className="cvh-badge">
														{t("analytics.spending.perHour", {
															value: formatMoney(entry.costPerHour),
														})}
													</span>
												</span>
											</button>
										))}
									</div>
								</section>
							)}

							{spending.unwatchedOwnedItems.length > 0 && (
								<section className="cvh-panel-box">
									<span className="cvh-panel-kicker">
										{t("analytics.spending.unwatchedList")}
									</span>
									<div className="cvh-people-list">
										{spending.unwatchedOwnedItems.slice(0, 8).map((item) => (
											<button
												key={item.id}
												type="button"
												className="cvh-row-btn"
												onClick={() => onSelectItem(item)}
											>
												<span className="cvh-row-btn-name">
													{item.title}
												</span>
												<span className="cvh-row-btn-right cvh-tnum">
													{item.mediaFormat && (
														<span className="cvh-pill cvh-pill-owned">
															{item.mediaFormat}
														</span>
													)}
													{item.pricePaid !== undefined && (
														<span className="cvh-muted">
															{formatMoney(item.pricePaid)}
														</span>
													)}
												</span>
											</button>
										))}
									</div>
								</section>
							)}
						</div>
					)}
				</div>
			)}

			{/* =================================================================
			    TAB 3: WATCHLIST HEALTH
			    ================================================================= */}
			{subTab === "watchlist" && (
				<div className="cvh-analytics-body">
					<div className="cvh-analytics-kpi-row">
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ status: "Watchlist" })}
						>
							<span className="cvh-kpi-label">{t("analytics.watchlist.total")}</span>
							<strong className="cvh-kpi-value">{watchlist.totalWatchlist}</strong>
						</button>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.watchlist.totalHours")}
							</span>
							<strong className="cvh-kpi-value">{watchlist.estimatedHours}h</strong>
							<span className="cvh-kpi-sub">
								{t("analytics.watchlist.knownRuntime", {
									known: watchlist.knownRuntimeCount,
									total: watchlist.totalWatchlist,
								})}
							</span>
						</div>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.watchlist.avgYear")}
							</span>
							<strong className="cvh-kpi-value">
								{watchlist.avgReleaseYear ?? "—"}
							</strong>
						</div>
					</div>

					{watchlist.totalWatchlist === 0 ? (
						<p className="cvh-muted-box">{t("analytics.watchlist.empty")}</p>
					) : (
						<div className="cvh-analytics-grid">
							<section className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("analytics.watchlist.byDuration")}
								</span>
								<div className="cvh-dna-list">
									{watchlist.byRuntimeBucket
										.filter((b) => b.count > 0)
										.map((b) => {
											const pct = Math.round(
												(b.count / Math.max(1, watchlist.totalWatchlist)) *
													100
											);
											return (
												<button
													key={b.bucket}
													type="button"
													className="cvh-rank-bar-btn"
													title={t("analytics.clickToFilter")}
													onClick={() =>
														onApplyLibraryFilter({
															status: "Watchlist",
															runtimeBucket: b.bucket,
														})
													}
												>
													<div className="cvh-rank-bar-row">
														<span className="cvh-rank-bar-label">
															{t(`analytics.bucket.${b.bucket}`)}
														</span>
														<span className="cvh-rank-bar-metrics cvh-tnum">
															<strong>{b.count}</strong>
															<span className="cvh-muted">
																({pct}%)
															</span>
														</span>
													</div>
													<div className="cvh-progress-track">
														<div
															className="cvh-progress-fill"
															style={{ width: `${Math.max(5, pct)}%` }}
														/>
													</div>
												</button>
											);
										})}
								</div>
							</section>

							<section className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("analytics.watchlist.topGenres")}
								</span>
								<div className="cvh-dna-list">
									{watchlist.topGenres.map((g) => {
										const pct = Math.round(
											(g.count /
												Math.max(1, watchlist.topGenres[0]?.count ?? 1)) *
												100
										);
										return (
											<button
												key={g.name}
												type="button"
												className="cvh-rank-bar-btn"
												title={t("analytics.clickToFilter")}
												onClick={() =>
													onApplyLibraryFilter({
														status: "Watchlist",
														genre: g.name,
													})
												}
											>
												<div className="cvh-rank-bar-row">
													<span className="cvh-rank-bar-label">
														{g.name}
													</span>
													<span className="cvh-rank-bar-metrics cvh-tnum">
														<strong>{g.count}</strong>
													</span>
												</div>
												<div className="cvh-progress-track">
													<div
														className="cvh-progress-fill"
														style={{ width: `${Math.max(6, pct)}%` }}
													/>
												</div>
											</button>
										);
									})}
								</div>
							</section>

							{watchlist.quickWins.length > 0 && (
								<section className="cvh-panel-box cvh-analytics-span2">
									<span className="cvh-panel-kicker">
										{t("analytics.watchlist.quickWins")}
									</span>
									<div className="cvh-quick-wins-grid">
										{watchlist.quickWins.map((item) => (
											<button
												key={item.id}
												type="button"
												className="cvh-quick-win-card"
												onClick={() => onSelectItem(item)}
											>
												<div className="cvh-quick-win-thumb">
													{item.posterUrl ? (
														<img
															src={item.posterUrl}
															alt=""
															loading="lazy"
														/>
													) : (
														<MediaTypeIcon
															type={item.type}
															size={15}
														/>
													)}
												</div>
												<div className="cvh-quick-win-meta">
													<strong>{item.title}</strong>
													<span className="cvh-muted">
														{[
															item.year,
															item.runtimeMin
																? t("card.runtimeMin", {
																		min: item.runtimeMin,
																	})
																: null,
														]
															.filter(Boolean)
															.join(" · ")}
													</span>
												</div>
											</button>
										))}
									</div>
								</section>
							)}
						</div>
					)}
				</div>
			)}

			{/* =================================================================
			    TAB 4: COMPLETION VS DROP & PATTERNS
			    ================================================================= */}
			{subTab === "patterns" && (
				<div className="cvh-analytics-body">
					<div className="cvh-analytics-kpi-row">
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ status: "Assistido" })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.patterns.completionRate")}
							</span>
							<strong className="cvh-kpi-value cvh-text-positive">
								{patterns.completionRate !== null
									? `${patterns.completionRate}%`
									: "—"}
							</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ status: "Abandonado" })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.patterns.dropRate")}
							</span>
							<strong className="cvh-kpi-value">
								{patterns.dropRate !== null ? `${patterns.dropRate}%` : "—"}
							</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ sortBy: "rewatches" })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.patterns.rewatchRate")}
							</span>
							<strong className="cvh-kpi-value">
								{patterns.rewatchRate !== null ? `${patterns.rewatchRate}%` : "—"}
							</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable is-cinema-kpi"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ onlyCinema: true })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.patterns.cinemaShare")}
							</span>
							<strong className="cvh-kpi-value">
								{patterns.cinemaShare !== null ? `${patterns.cinemaShare}%` : "—"}
							</strong>
							<span className="cvh-kpi-sub cvh-inline-icon-label">
								<TicketIcon size={11} />
								<span>{patterns.cinemaSessionsCount}</span>
							</span>
						</button>
					</div>

					<div className="cvh-analytics-grid">
						{/* Cinema vs Home Rating Comparison & Formats */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.patterns.cinemaVsHome")}
							</span>
							{patterns.cinemaSessionsCount === 0 ? (
								<p className="cvh-muted">{t("analytics.patterns.noCinemaYet")}</p>
							) : (
								<>
									<div className="cvh-cinema-compare">
										<button
											type="button"
											className="cvh-compare-tile is-cinema-kpi"
											onClick={() =>
												onApplyLibraryFilter({ onlyCinema: true })
											}
										>
											<span className="cvh-kpi-label cvh-inline-icon-label">
												<TicketIcon size={12} />
												<span>{t("analytics.patterns.inCinema")}</span>
											</span>
											<strong className="cvh-kpi-value cvh-kpi-accent">
												{formatPreciseAvg(
													patterns.avgRatingCinema,
													patterns.avgStarsCinema,
													settings.ratingDisplayMode
												)}
											</strong>
										</button>
										<div className="cvh-compare-tile">
											<span className="cvh-kpi-label">
												{t("analytics.patterns.atHome")}
											</span>
											<strong className="cvh-kpi-value">
												{formatPreciseAvg(
													patterns.avgRatingHome,
													patterns.avgStarsHome,
													settings.ratingDisplayMode
												)}
											</strong>
										</div>
									</div>

									{patterns.cinemaFormats.length > 0 && (
										<div className="cvh-analytics-subblock">
											<span className="cvh-panel-kicker">
												{t("analytics.patterns.cinemaFormats")}
											</span>
											<div className="cvh-chip-list">
												{patterns.cinemaFormats.map((cf) => (
													<span
														key={cf.format}
														className="cvh-pill cvh-pill-cinema"
													>
														<TicketIcon size={11} />
														<span>
															{cf.format} ({cf.count})
														</span>
													</span>
												))}
											</div>
										</div>
									)}
								</>
							)}
						</section>

						{/* Completion by Type */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.patterns.completionByType")}
							</span>
							<div className="cvh-dna-list">
								{patterns.completionByType.map((row) => (
									<button
										key={row.type}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() => onApplyLibraryFilter({ type: row.type })}
									>
										<div className="cvh-rank-bar-row">
											<span className="cvh-inline-icon-label cvh-rank-bar-label">
												<MediaTypeIcon type={row.type} size={12} />
												<span>{mediaTypeLabel(row.type)}</span>
											</span>
											<span className="cvh-rank-bar-metrics cvh-tnum">
												<span className="cvh-muted">
													{t("analytics.patterns.watchedVsDropped", {
														watched: row.watched,
														dropped: row.dropped,
													})}
												</span>
												<strong>{row.rate}%</strong>
											</span>
										</div>
										<div className="cvh-progress-track">
											<div
												className="cvh-progress-fill"
												style={{ width: `${row.rate}%` }}
											/>
										</div>
									</button>
								))}
							</div>
						</section>

						{/* Completion by Genre */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.patterns.completionByGenre")}
							</span>
							<div className="cvh-dna-list">
								{patterns.completionByGenre.map((row) => (
									<button
										key={row.genre}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() => onApplyLibraryFilter({ genre: row.genre })}
									>
										<div className="cvh-rank-bar-row">
											<span className="cvh-rank-bar-label">{row.genre}</span>
											<span className="cvh-rank-bar-metrics cvh-tnum">
												<span className="cvh-muted">
													{t("analytics.patterns.watchedVsDropped", {
														watched: row.watched,
														dropped: row.dropped,
													})}
												</span>
												<strong>{row.rate}%</strong>
											</span>
										</div>
										<div className="cvh-progress-track">
											<div
												className="cvh-progress-fill"
												style={{ width: `${row.rate}%` }}
											/>
										</div>
									</button>
								))}
							</div>
						</section>

						{/* Top Franchises */}
						{patterns.topFranchises.length > 0 && (
							<section className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("analytics.patterns.franchises")}
								</span>
								<div className="cvh-dna-list">
									{patterns.topFranchises.map((fr) => (
										<button
											key={fr.name}
											type="button"
											className="cvh-rank-bar-btn"
											title={t("analytics.clickToFilter")}
											onClick={() =>
												onApplyLibraryFilter({
													franchise: fr.name,
													sortBy: "year_asc",
												})
											}
										>
											<div className="cvh-rank-bar-row">
												<span className="cvh-rank-bar-label">
													{fr.name}
												</span>
												<span className="cvh-rank-bar-metrics cvh-tnum">
													<span className="cvh-muted">
														{fr.watched}/{fr.total}
													</span>
													<strong>{fr.pct}%</strong>
												</span>
											</div>
											<div className="cvh-progress-track">
												<div
													className="cvh-progress-fill"
													style={{ width: `${fr.pct}%` }}
												/>
											</div>
										</button>
									))}
								</div>
							</section>
						)}
					</div>
				</div>
			)}
		</div>
	);
};
