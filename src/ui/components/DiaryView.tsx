import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaEditableFields, MediaItem } from "../../types/media";
import {
	buildDeleteSessionPatch,
	buildDiaryCalendarMonth,
	buildDiaryHeatmap,
	buildDiaryTimeline,
	computeDiaryStats,
	extractDiaryYears,
	filterDiaryEntries,
	formatDiaryMonthLabel,
	getShortMonthLabels,
	getWeekdayLabels,
	groupDiaryByMonth,
	type DiaryTimelineEntry,
} from "../../data/diary";
import { formatRating, formatStarGlyphs } from "../../data/rating";
import { mediaItemToEditable } from "../../data/normalize";
import { updateMediaFrontmatter } from "../../data/mediaWriter";
import { useI18n } from "../../i18n/react";
import {
	CalendarIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	HeartIcon,
	ListIcon,
	MediaTypeIcon,
	PlusIcon,
	RepeatIcon,
	SearchIcon,
	SparklesIcon,
	TicketIcon,
	TrashIcon,
	ViewModeIcon,
} from "../icons/MediaIcons";
import { LogSessionModal } from "./LogSessionModal";

export interface DiaryViewProps {
	app: App;
	settings: CineVaultSettings;
	items: MediaItem[];
	onSelectItem: (item: MediaItem) => void;
	onPatchItem: (filePath: string, patch: Partial<MediaEditableFields>) => void;
	onOpenWrapped?: (year: number | "all") => void;
}

type DiaryDisplayMode = "timeline" | "calendar" | "posters";

function formatHoursMinutes(totalMin: number): string {
	if (totalMin <= 0) return "0h";
	const h = Math.floor(totalMin / 60);
	const m = totalMin % 60;
	if (h === 0) return `${m}m`;
	return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export const DiaryView: React.FC<DiaryViewProps> = ({
	app,
	settings,
	items,
	onSelectItem,
	onPatchItem,
	onOpenWrapped,
}) => {
	const { t, locale, mediaTypeLabel } = useI18n();
	const [displayMode, setDisplayMode] = useState<DiaryDisplayMode>("timeline");
	const [selectedYear, setSelectedYear] = useState<number | "all">("all");
	const [selectedMonth, setSelectedMonth] = useState<number | "all">("all");
	const [onlyRewatches, setOnlyRewatches] = useState(false);
	const [onlyCinema, setOnlyCinema] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [showLogModal, setShowLogModal] = useState(false);

	const allEntries = useMemo(() => buildDiaryTimeline(items), [items]);
	const availableYears = useMemo(() => extractDiaryYears(allEntries), [allEntries]);

	const defaultCalendarTarget = useMemo(() => {
		const latest = allEntries[0];
		if (latest) return { year: latest.year, month: latest.month };
		const now = new Date();
		return { year: now.getFullYear(), month: now.getMonth() + 1 };
	}, [allEntries]);

	const [calendarTarget, setCalendarTarget] = useState(defaultCalendarTarget);

	useEffect(() => {
		if (selectedYear !== "all") {
			setCalendarTarget((prev) => ({
				year: selectedYear,
				month: selectedMonth !== "all" ? selectedMonth : prev.month,
			}));
		}
	}, [selectedYear, selectedMonth]);

	const heatmapYear = useMemo(() => {
		if (selectedYear !== "all") return selectedYear;
		return availableYears[0] ?? new Date().getFullYear();
	}, [selectedYear, availableYears]);

	const heatmap = useMemo(
		() => buildDiaryHeatmap(allEntries, heatmapYear),
		[allEntries, heatmapYear]
	);

	const filteredEntries = useMemo(
		() =>
			filterDiaryEntries(allEntries, {
				year: selectedYear,
				month: selectedMonth,
				onlyRewatches,
				onlyCinema,
				searchQuery,
			}),
		[allEntries, selectedYear, selectedMonth, onlyRewatches, onlyCinema, searchQuery]
	);

	const monthGroups = useMemo(
		() => groupDiaryByMonth(filteredEntries, locale),
		[filteredEntries, locale]
	);

	const stats = useMemo(() => computeDiaryStats(filteredEntries), [filteredEntries]);
	const shortMonths = useMemo(() => getShortMonthLabels(locale), [locale]);
	const weekdays = useMemo(() => getWeekdayLabels(locale), [locale]);

	const calendarCells = useMemo(
		() => buildDiaryCalendarMonth(allEntries, calendarTarget.year, calendarTarget.month),
		[allEntries, calendarTarget.year, calendarTarget.month]
	);

	const maxHistCount = useMemo(
		() => Math.max(1, ...stats.starHistogram.map((b) => b.count)),
		[stats.starHistogram]
	);

	const handleSelectMonthBar = (monthNum: number): void => {
		if (selectedYear === heatmapYear && selectedMonth === monthNum) {
			setSelectedMonth("all");
			return;
		}
		setSelectedYear(heatmapYear);
		setSelectedMonth(monthNum);
		setCalendarTarget({ year: heatmapYear, month: monthNum });
	};

	const stepCalendarMonth = (delta: number): void => {
		setCalendarTarget((prev) => {
			const d = new Date(prev.year, prev.month - 1 + delta, 1);
			return { year: d.getFullYear(), month: d.getMonth() + 1 };
		});
	};

	const handleDeleteEntry = async (
		e: React.MouseEvent,
		entry: DiaryTimelineEntry
	): Promise<void> => {
		e.stopPropagation();
		if (entry.synthetic || entry.logIndex === undefined) return;
		const patch = buildDeleteSessionPatch(entry.item, entry.logIndex);
		if (Object.keys(patch).length === 0) return;

		onPatchItem(entry.item.filePath, patch);
		const fullFields: MediaEditableFields = {
			...mediaItemToEditable(entry.item),
			...patch,
		};
		await updateMediaFrontmatter(app, entry.item.filePath, fullFields);
		new Notice(t("diary.deletedNotice"));
	};

	const avgLabel =
		stats.avgRating !== null
			? formatRating(stats.avgRating, settings.ratingDisplayMode)
			: "—";

	const formatCountLabel = (count: number): string =>
		count === 1 ? t("diary.monthCountOne") : t("diary.monthCount", { count });

	return (
		<div className="cvh-diary">
			<header className="cvh-diary-header">
				<div>
					<h2 className="cvh-section-heading">{t("diary.title")}</h2>
					<p className="cvh-muted">{t("diary.subtitle")}</p>
				</div>
				<div className="cvh-diary-header-actions">
					{onOpenWrapped && (
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							onClick={() => onOpenWrapped(selectedYear)}
						>
							<SparklesIcon size={14} />
							<span>
								{t("cinema.openWrapped", {
									year:
										selectedYear === "all"
											? heatmapYear
											: selectedYear,
								})}
							</span>
						</button>
					)}
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => setShowLogModal(true)}
					>
						<PlusIcon size={14} />
						<span>{t("diary.logButton")}</span>
					</button>
				</div>
			</header>

			{/* Bento Overview: Annual Heatmap + Monthly Pace | KPIs + Rating Histogram */}
			<section className="cvh-diary-bento">
				<div className="cvh-bento-card cvh-bento-heatmap">
					<div className="cvh-bento-card-head">
						<div>
							<span className="cvh-panel-kicker">
								{t("diary.heatmap.title", { year: heatmap.year })}
							</span>
							<span className="cvh-muted cvh-bento-sub-inline">
								· {t("diary.heatmap.activeDays", { count: heatmap.activeDays })}
							</span>
						</div>
						<div className="cvh-heatmap-legend">
							<span className="cvh-muted">{t("diary.heatmap.less")}</span>
							{([0, 1, 2, 3, 4] as const).map((lvl) => (
								<span
									key={lvl}
									className={`cvh-heat-cell is-lvl-${lvl}`}
								/>
							))}
							<span className="cvh-muted">{t("diary.heatmap.more")}</span>
						</div>
					</div>

					<div className="cvh-heatmap-scroll">
						<div className="cvh-heatmap-grid">
							{heatmap.weeks.map((week, wIdx) => (
								<div key={wIdx} className="cvh-heatmap-col">
									{week.map((cell) => {
										const tooltip =
											cell.count > 0
												? `${cell.date}: ${cell.titles.join(", ")}`
												: cell.inYear
													? cell.date
													: "";
										return (
											<button
												key={cell.date}
												type="button"
												disabled={!cell.inYear}
												title={tooltip}
												className={`cvh-heat-cell is-lvl-${cell.level} ${!cell.inYear ? "is-outside" : ""} ${cell.count > 0 ? "is-clickable" : ""}`}
												onClick={() => {
													if (cell.count > 0) {
														handleSelectMonthBar(cell.month);
													}
												}}
											/>
										);
									})}
								</div>
							))}
						</div>
					</div>

					{/* Interactive 12-Month Pace Strip */}
					<div className="cvh-monthly-pace">
						<div className="cvh-monthly-pace-head">
							<span className="cvh-panel-kicker">{t("diary.monthlyPace")}</span>
							{selectedMonth !== "all" && (
								<button
									type="button"
									className="cvh-btn-ghost cvh-btn-xs"
									onClick={() => setSelectedMonth("all")}
								>
									{t("diary.clearMonth")}
								</button>
							)}
						</div>
						<div className="cvh-monthly-bars">
							{heatmap.monthlyCounts.map((count, idx) => {
								const monthNum = idx + 1;
								const pct = Math.round((count / heatmap.maxMonthCount) * 100);
								const active =
									selectedYear === heatmapYear && selectedMonth === monthNum;
								return (
									<button
										key={monthNum}
										type="button"
										className={`cvh-month-bar-btn ${active ? "is-active" : ""} ${count === 0 ? "is-zero" : ""}`}
										onClick={() => handleSelectMonthBar(monthNum)}
									>
										<span className="cvh-month-bar-count">
											{count > 0 ? count : ""}
										</span>
										<span className="cvh-month-bar-track">
											<span
												className="cvh-month-bar-fill"
												style={{ height: `${count > 0 ? Math.max(14, pct) : 4}%` }}
											/>
										</span>
										<span className="cvh-month-bar-label">
											{shortMonths[idx]}
										</span>
									</button>
								);
							})}
						</div>
					</div>
				</div>

				<div className="cvh-bento-card cvh-bento-metrics">
					<div className="cvh-bento-kpi-grid">
						<div className="cvh-mini-kpi">
							<span className="cvh-kpi-label">{t("diary.kpi.sessions")}</span>
							<strong className="cvh-kpi-value">{stats.totalSessions}</strong>
						</div>
						<div className="cvh-mini-kpi">
							<span className="cvh-kpi-label">{t("diary.kpi.hours")}</span>
							<strong className="cvh-kpi-value">
								{formatHoursMinutes(stats.totalRuntimeMin)}
							</strong>
						</div>
						<div className="cvh-mini-kpi">
							<span className="cvh-kpi-label">{t("diary.kpi.rewatches")}</span>
							<strong className="cvh-kpi-value">{stats.rewatches}</strong>
						</div>
						<div className="cvh-mini-kpi">
							<span className="cvh-kpi-label">{t("diary.kpi.avgRating")}</span>
							<strong className="cvh-kpi-value cvh-kpi-accent">{avgLabel}</strong>
						</div>
					</div>

					<div className="cvh-diary-cinema-strip">
						<span className="cvh-pill cvh-pill-cinema">
							<TicketIcon size={12} />
							<span>
								{t("cinema.kpiTrips")}: <strong>{stats.cinemaSessions}</strong>
							</span>
						</span>
						<span className="cvh-muted">
							{t("diary.kpi.unique")}: {stats.uniqueTitles}
						</span>
					</div>

					{/* Rating Histogram */}
					<div className="cvh-star-hist">
						<span className="cvh-panel-kicker">{t("diary.starDistribution")}</span>
						<div className="cvh-star-hist-bars">
							{stats.starHistogram.map((b) => {
								const pct = Math.round((b.count / maxHistCount) * 100);
								return (
									<div key={b.bucket} className="cvh-star-hist-col">
										<span className="cvh-star-hist-count">
											{b.count > 0 ? b.count : ""}
										</span>
										<div className="cvh-star-hist-track">
											<div
												className="cvh-star-hist-fill"
												style={{
													height: `${b.count > 0 ? Math.max(14, pct) : 4}%`,
												}}
											/>
										</div>
										<span className="cvh-star-hist-label">{b.bucket}★</span>
									</div>
								);
							})}
						</div>
					</div>
				</div>
			</section>

			{/* Filter & Display Mode Controls */}
			<div className="cvh-diary-filters">
				<div className="cvh-diary-year-pills">
					<button
						type="button"
						className={`cvh-dock-subpill ${selectedYear === "all" && selectedMonth === "all" ? "is-active" : ""}`}
						onClick={() => {
							setSelectedYear("all");
							setSelectedMonth("all");
						}}
					>
						{t("diary.allYears")}
					</button>
					{availableYears.map((yr) => (
						<button
							key={yr}
							type="button"
							className={`cvh-dock-subpill ${selectedYear === yr ? "is-active" : ""}`}
							onClick={() => {
								setSelectedYear(yr);
								setSelectedMonth("all");
							}}
						>
							{yr}
						</button>
					))}
				</div>

				<div className="cvh-diary-filter-right">
					<div className="cvh-segmented-sm" role="group">
						<button
							type="button"
							className={`cvh-seg-btn ${displayMode === "timeline" ? "is-active" : ""}`}
							onClick={() => setDisplayMode("timeline")}
						>
							<ListIcon size={13} />
							<span>{t("diary.view.timeline")}</span>
						</button>
						<button
							type="button"
							className={`cvh-seg-btn ${displayMode === "calendar" ? "is-active" : ""}`}
							onClick={() => setDisplayMode("calendar")}
						>
							<CalendarIcon size={13} />
							<span>{t("diary.view.calendar")}</span>
						</button>
						<button
							type="button"
							className={`cvh-seg-btn ${displayMode === "posters" ? "is-active" : ""}`}
							onClick={() => setDisplayMode("posters")}
						>
							<ViewModeIcon mode="poster" size={13} />
							<span>{t("diary.view.posters")}</span>
						</button>
					</div>

					<div className="cvh-search-box cvh-diary-search">
						<SearchIcon size={14} className="cvh-search-icon" />
						<input
							type="search"
							className="cvh-search-input"
							placeholder={t("diary.searchPlaceholder")}
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
						/>
					</div>

					<button
						type="button"
						className={`cvh-toggle-chip ${onlyRewatches ? "is-active" : ""}`}
						onClick={() => setOnlyRewatches((v) => !v)}
					>
						<RepeatIcon size={13} />
						<span>{t("diary.onlyRewatches")}</span>
					</button>

					<button
						type="button"
						className={`cvh-toggle-chip ${onlyCinema ? "is-cinema-active" : ""}`}
						onClick={() => setOnlyCinema((v) => !v)}
					>
						<TicketIcon size={13} />
						<span>{t("cinema.onlyCinema")}</span>
					</button>
				</div>
			</div>

			{/* Main Content Area */}
			{allEntries.length === 0 ? (
				<div className="cvh-muted-box cvh-diary-empty">
					<CalendarIcon size={26} />
					<p>{t("diary.empty")}</p>
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => setShowLogModal(true)}
					>
						<PlusIcon size={14} />
						<span>{t("diary.logButton")}</span>
					</button>
				</div>
			) : displayMode === "calendar" ? (
				/* VISUAL POSTER CALENDAR (Sun-Sat) */
				<section className="cvh-cal-shell">
					<div className="cvh-cal-nav">
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							title={t("diary.calendar.prevMonth")}
							onClick={() => stepCalendarMonth(-1)}
						>
							<ChevronLeftIcon size={14} />
						</button>
						<h3 className="cvh-cal-month-title">
							{formatDiaryMonthLabel(
								calendarTarget.year,
								calendarTarget.month,
								locale
							)}
						</h3>
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							title={t("diary.calendar.nextMonth")}
							onClick={() => stepCalendarMonth(1)}
						>
							<ChevronRightIcon size={14} />
						</button>
					</div>

					<div className="cvh-cal-weekdays">
						{weekdays.map((wd) => (
							<div key={wd} className="cvh-cal-weekday">
								{wd}
							</div>
						))}
					</div>

					<div className="cvh-cal-grid">
						{calendarCells.map((cell) => {
							const primary = cell.entries[0];
							const extraCount = cell.entries.length - 1;
							return (
								<div
									key={cell.date}
									className={`cvh-cal-cell ${!cell.inMonth ? "is-out" : ""} ${primary ? "has-entry" : ""}`}
									onClick={() => {
										if (primary) onSelectItem(primary.item);
									}}
								>
									<span className="cvh-cal-day-num">{cell.day}</span>
									{primary && (
										<div className="cvh-cal-poster-wrap">
											{primary.item.posterUrl ? (
												<img
													src={primary.item.posterUrl}
													alt={primary.item.title}
													loading="lazy"
													className="cvh-card-img"
												/>
											) : (
												<div className="cvh-cal-poster-fallback">
													<span>{primary.item.title}</span>
												</div>
											)}
											<div className="cvh-cal-poster-overlay">
												<span className="cvh-cal-poster-title">
													{primary.item.title}
												</span>
												{primary.rating !== undefined && (
													<span className="cvh-cal-poster-stars">
														{formatStarGlyphs(primary.rating)}
													</span>
												)}
											</div>
											{extraCount > 0 && (
												<span className="cvh-cal-more-badge">
													{t("diary.calendar.moreCount", {
														count: extraCount,
													})}
												</span>
											)}
										</div>
									)}
								</div>
							);
						})}
					</div>
				</section>
			) : monthGroups.length === 0 ? (
				<p className="cvh-muted-box">{t("diary.emptyFiltered")}</p>
			) : displayMode === "posters" ? (
				/* MONTHLY POSTER WALL */
				<div className="cvh-diary-groups">
					{monthGroups.map((group) => (
						<section key={group.key} className="cvh-diary-month">
							<div className="cvh-diary-month-head">
								<h3>{group.label}</h3>
								<span className="cvh-badge">
									{formatCountLabel(group.entries.length)}
								</span>
							</div>
							<div className="cvh-diary-poster-grid">
								{group.entries.map((entry) => (
									<article
										key={entry.id}
										className="cvh-card cvh-card-poster"
										role="button"
										tabIndex={0}
										onClick={() => onSelectItem(entry.item)}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												onSelectItem(entry.item);
											}
										}}
									>
										<div className="cvh-poster-frame">
											{entry.item.posterUrl ? (
												<img
													src={entry.item.posterUrl}
													alt={entry.item.title}
													loading="lazy"
													className="cvh-card-img"
												/>
											) : (
												<div className="cvh-poster-fallback">
													<span className="cvh-poster-fallback-title">
														{entry.item.title}
													</span>
												</div>
											)}
											<span className="cvh-diary-poster-day">
												{String(entry.day).padStart(2, "0")}
											</span>
											{entry.rewatch && (
												<span className="cvh-diary-poster-rewatch">
													<RepeatIcon size={11} />
												</span>
											)}
											{entry.inCinema && (
												<span
													className="cvh-diary-poster-cinema"
													title={entry.cinemaFormat || t("cinema.badge")}
												>
													<TicketIcon size={11} />
												</span>
											)}
										</div>
										<div className="cvh-poster-meta">
											<h4 className="cvh-card-title">{entry.item.title}</h4>
											<div className="cvh-poster-foot-row">
												<span className="cvh-muted">
													{entry.item.year ?? ""}
												</span>
												{entry.rating !== undefined && (
													<span className="cvh-poster-stars">
														{formatStarGlyphs(entry.rating)}
													</span>
												)}
											</div>
										</div>
									</article>
								))}
							</div>
						</section>
					))}
				</div>
			) : (
				/* 2-COLUMN EDITORIAL TIMELINE + INSIGHTS SIDEBAR (eliminates ultrawide void!) */
				<div className="cvh-diary-editorial-layout">
					<div className="cvh-diary-groups">
						{monthGroups.map((group) => (
							<section key={group.key} className="cvh-diary-month">
								<div className="cvh-diary-month-head">
									<h3>{group.label}</h3>
									<span className="cvh-badge">
										{formatCountLabel(group.entries.length)}
									</span>
								</div>

								<div className="cvh-diary-rows">
									{group.entries.map((entry) => (
										<article
											key={entry.id}
											className="cvh-diary-editorial-card"
											style={
												entry.item.backdropUrl
													? {
															backgroundImage: `linear-gradient(90deg, var(--background-secondary) 0%, color-mix(in srgb, var(--background-secondary) 90%, transparent) 62%, rgba(12, 14, 19, 0.72) 100%), url("${entry.item.backdropUrl}")`,
														}
													: undefined
											}
											role="button"
											tabIndex={0}
											onClick={() => onSelectItem(entry.item)}
											onKeyDown={(e) => {
												if (e.key === "Enter" || e.key === " ") {
													e.preventDefault();
													onSelectItem(entry.item);
												}
											}}
										>
											<div className="cvh-diary-day-block">
												<span className="cvh-diary-day">
													{String(entry.day).padStart(2, "0")}
												</span>
												<span className="cvh-diary-day-mon">
													{shortMonths[entry.month - 1]}
												</span>
											</div>

											<div className="cvh-diary-poster-lg">
												{entry.item.posterUrl ? (
													<img
														src={entry.item.posterUrl}
														alt=""
														loading="lazy"
														className="cvh-card-img"
													/>
												) : (
													<MediaTypeIcon
														type={entry.item.type}
														size={16}
													/>
												)}
											</div>

											<div className="cvh-diary-main">
												<div className="cvh-diary-title-row">
													<span className="cvh-diary-item-title">
														{entry.item.title}
													</span>
													{entry.item.year && (
														<span className="cvh-muted">
															{entry.item.year}
														</span>
													)}
													{entry.item.favorite && (
														<span className="cvh-fav-inline">
															<HeartIcon filled size={13} />
														</span>
													)}
													{entry.rewatch && (
														<span className="cvh-pill cvh-pill-rewatch">
															<RepeatIcon size={11} />
															<span>{t("diary.rewatchTag")}</span>
														</span>
													)}
													{entry.inCinema && (
														<span className="cvh-pill cvh-pill-cinema">
															<TicketIcon size={11} />
															<span>
																{[
																	entry.cinemaFormat ||
																		t("cinema.badge"),
																	entry.cinemaVenue,
																]
																	.filter(Boolean)
																	.join(" · ")}
															</span>
														</span>
													)}
												</div>

												<div className="cvh-diary-meta-line">
													<span>{mediaTypeLabel(entry.item.type)}</span>
													{entry.item.directors[0] && (
														<span>{entry.item.directors[0]}</span>
													)}
													{entry.item.runtimeMin && (
														<span>
															{t("card.runtimeMin", {
																min: entry.item.runtimeMin,
															})}
														</span>
													)}
													{entry.item.genres.slice(0, 2).map((g) => (
														<span key={g} className="cvh-genre-tag">
															{g}
														</span>
													))}
												</div>

												{entry.note && (
													<p className="cvh-diary-note">“{entry.note}”</p>
												)}
											</div>

											<div className="cvh-diary-right">
												{entry.rating !== undefined && (
													<div className="cvh-diary-stars-col">
														<span className="cvh-diary-star-glyphs">
															{formatStarGlyphs(entry.rating)}
														</span>
														<span className="cvh-muted">
															{formatRating(
																entry.rating,
																settings.ratingDisplayMode
															)}
														</span>
													</div>
												)}
												{!entry.synthetic &&
													entry.logIndex !== undefined && (
														<button
															type="button"
															className="cvh-icon-btn cvh-diary-del-btn"
															title={t("diary.deleteEntry")}
															onClick={(e) =>
																void handleDeleteEntry(e, entry)
															}
														>
															<TrashIcon size={13} />
														</button>
													)}
											</div>
										</article>
									))}
								</div>
							</section>
						))}
					</div>

					{/* Sticky Insights Sidebar */}
					<aside className="cvh-diary-sidebar">
						{stats.topGenres.length > 0 && (
							<div className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("diary.sidebar.topGenres")}
								</span>
								<div className="cvh-rank-bars">
									{stats.topGenres.map((g) => {
										const pct = Math.round(
											(g.count / stats.topGenres[0].count) * 100
										);
										return (
											<div key={g.name} className="cvh-rank-bar-item">
												<div className="cvh-rank-bar-row">
													<span>{g.name}</span>
													<span className="cvh-muted">{g.count}</span>
												</div>
												<div className="cvh-progress-track">
													<div
														className="cvh-progress-fill"
														style={{ width: `${pct}%` }}
													/>
												</div>
											</div>
										);
									})}
								</div>
							</div>
						)}

						{stats.topDirectors.length > 0 && (
							<div className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("diary.sidebar.topDirectors")}
								</span>
								<div className="cvh-sidebar-list">
									{stats.topDirectors.map((d, idx) => (
										<div key={d.name} className="cvh-sidebar-list-row">
											<span className="cvh-sidebar-rank">#{idx + 1}</span>
											<span className="cvh-sidebar-name">{d.name}</span>
											<span className="cvh-badge">{d.count}</span>
										</div>
									))}
								</div>
							</div>
						)}
					</aside>
				</div>
			)}

			{showLogModal && (
				<LogSessionModal
					app={app}
					settings={settings}
					allItems={items}
					onClose={() => setShowLogModal(false)}
					onLogged={onPatchItem}
				/>
			)}
		</div>
	);
};
