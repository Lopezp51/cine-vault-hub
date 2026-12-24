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
	findLatestActiveMonthForYear,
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
	CloseIcon,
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

function formatDayBadgeDate(iso: string, locale: "pt-BR" | "en"): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
	if (!match) return iso;
	const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
	try {
		return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
			day: "2-digit",
			month: "short",
			year: "numeric",
		}).format(d);
	} catch {
		return iso;
	}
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
	const [selectedDay, setSelectedDay] = useState<string | null>(null);
	const [selectedRating, setSelectedRating] = useState<number | null>(null);
	const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
	const [selectedDirector, setSelectedDirector] = useState<string | null>(null);
	const [onlyRewatches, setOnlyRewatches] = useState(false);
	const [onlyCinema, setOnlyCinema] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
	const [calendarSelectedDay, setCalendarSelectedDay] = useState<string | null>(null);
	const [showLogModal, setShowLogModal] = useState(false);
	const [logModalDate, setLogModalDate] = useState<string | undefined>(undefined);

	const allEntries = useMemo(() => buildDiaryTimeline(items), [items]);
	const availableYears = useMemo(() => extractDiaryYears(allEntries), [allEntries]);

	// Entries filtered by secondary attributes (used for Heatmap, Monthly Pace, and Calendar)
	const scopeEntries = useMemo(
		() =>
			filterDiaryEntries(allEntries, {
				onlyRewatches,
				onlyCinema,
				exactRating: selectedRating,
				genre: selectedGenre,
				director: selectedDirector,
				searchQuery,
			}),
		[
			allEntries,
			onlyRewatches,
			onlyCinema,
			selectedRating,
			selectedGenre,
			selectedDirector,
			searchQuery,
		]
	);

	const latestActiveTarget = useMemo(() => {
		const latest = scopeEntries[0] ?? allEntries[0];
		if (latest) return { year: latest.year, month: latest.month };
		const now = new Date();
		return { year: now.getFullYear(), month: now.getMonth() + 1 };
	}, [scopeEntries, allEntries]);

	const [calendarTarget, setCalendarTarget] = useState(latestActiveTarget);

	// Keep calendar synced when user selects a concrete year or month
	useEffect(() => {
		if (selectedYear !== "all") {
			if (selectedMonth !== "all") {
				setCalendarTarget({ year: selectedYear, month: selectedMonth });
			} else {
				const bestMonth = findLatestActiveMonthForYear(scopeEntries, selectedYear);
				setCalendarTarget((prev) => ({
					year: selectedYear,
					month: bestMonth ?? prev.month,
				}));
			}
			setCalendarSelectedDay(null);
		}
	}, [selectedYear, selectedMonth, scopeEntries]);

	const heatmapYear = useMemo(() => {
		if (selectedYear !== "all") return selectedYear;
		return availableYears[0] ?? new Date().getFullYear();
	}, [selectedYear, availableYears]);

	const heatmap = useMemo(
		() => buildDiaryHeatmap(scopeEntries, heatmapYear),
		[scopeEntries, heatmapYear]
	);

	const filteredEntries = useMemo(
		() =>
			filterDiaryEntries(scopeEntries, {
				year: selectedYear,
				month: selectedMonth,
				day: selectedDay,
			}),
		[scopeEntries, selectedYear, selectedMonth, selectedDay]
	);

	const monthGroups = useMemo(
		() => groupDiaryByMonth(filteredEntries, locale),
		[filteredEntries, locale]
	);

	const stats = useMemo(() => computeDiaryStats(filteredEntries), [filteredEntries]);
	const shortMonths = useMemo(() => getShortMonthLabels(locale), [locale]);
	const weekdays = useMemo(() => getWeekdayLabels(locale), [locale]);

	const calendarCells = useMemo(
		() => buildDiaryCalendarMonth(scopeEntries, calendarTarget.year, calendarTarget.month),
		[scopeEntries, calendarTarget.year, calendarTarget.month]
	);

	const calendarMonthCount = useMemo(
		() => calendarCells.reduce((acc, cell) => acc + (cell.inMonth ? cell.entries.length : 0), 0),
		[calendarCells]
	);

	const selectedCalendarCell = useMemo(
		() =>
			calendarSelectedDay
				? calendarCells.find((c) => c.date === calendarSelectedDay) ?? null
				: null,
		[calendarCells, calendarSelectedDay]
	);

	const maxHalfHistCount = useMemo(
		() => Math.max(1, ...stats.halfStarHistogram.map((b) => b.count)),
		[stats.halfStarHistogram]
	);

	const hasActiveSecondaryFilters = Boolean(
		selectedMonth !== "all" ||
			selectedDay ||
			selectedRating !== null ||
			selectedGenre ||
			selectedDirector ||
			onlyRewatches ||
			onlyCinema ||
			searchQuery.trim()
	);

	const handleClearAllFilters = (): void => {
		setSelectedYear("all");
		setSelectedMonth("all");
		setSelectedDay(null);
		setSelectedRating(null);
		setSelectedGenre(null);
		setSelectedDirector(null);
		setOnlyRewatches(false);
		setOnlyCinema(false);
		setSearchQuery("");
	};

	const handleSelectMonthBar = (monthNum: number): void => {
		setSelectedDay(null);
		if (selectedYear === heatmapYear && selectedMonth === monthNum) {
			setSelectedMonth("all");
			return;
		}
		setSelectedYear(heatmapYear);
		setSelectedMonth(monthNum);
		setCalendarTarget({ year: heatmapYear, month: monthNum });
	};

	const handleSelectHeatmapDay = (dateIso: string, monthNum: number): void => {
		if (displayMode === "calendar") {
			setCalendarTarget({ year: heatmapYear, month: monthNum });
			setCalendarSelectedDay(dateIso);
			return;
		}
		if (selectedDay === dateIso) {
			setSelectedDay(null);
			return;
		}
		setSelectedYear(heatmapYear);
		setSelectedMonth(monthNum);
		setSelectedDay(dateIso);
	};

	const stepCalendarMonth = (delta: number): void => {
		setCalendarSelectedDay(null);
		setCalendarTarget((prev) => {
			const d = new Date(prev.year, prev.month - 1 + delta, 1);
			return { year: d.getFullYear(), month: d.getMonth() + 1 };
		});
	};

	const openLogModal = (dateIso?: string): void => {
		setLogModalDate(dateIso);
		setShowLogModal(true);
	};

	const handleDeleteEntry = async (
		e: React.MouseEvent,
		entry: DiaryTimelineEntry
	): Promise<void> => {
		e.stopPropagation();
		if (entry.synthetic || entry.logIndex === undefined) return;
		if (confirmDeleteId !== entry.id) {
			setConfirmDeleteId(entry.id);
			return;
		}
		setConfirmDeleteId(null);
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

	// Keep year pills sleek when vault spans many years
	const visiblePillYears = availableYears.length > 7 ? availableYears.slice(0, 5) : availableYears;
	const overflowYears = availableYears.length > 7 ? availableYears.slice(5) : [];

	const heatmapLabelByWeek = useMemo(() => {
		const map = new Map<number, string>();
		for (const item of heatmap.monthLabels) {
			map.set(item.weekIndex, shortMonths[item.month - 1] ?? "");
		}
		return map;
	}, [heatmap.monthLabels, shortMonths]);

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
									year: selectedYear === "all" ? heatmapYear : selectedYear,
								})}
							</span>
						</button>
					)}
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => openLogModal(undefined)}
					>
						<PlusIcon size={14} />
						<span>{t("diary.logButton")}</span>
					</button>
				</div>
			</header>

			{/* Bento Overview: Annual Heatmap + Monthly Pace | KPIs + 10-Bar Half-Star Histogram */}
			<section className="cvh-diary-bento">
				<div className="cvh-bento-card cvh-bento-heatmap">
					<div className="cvh-bento-card-head">
						<div className="cvh-bento-head-left">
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
									className={`cvh-heat-cell-swatch is-lvl-${lvl}`}
								/>
							))}
							<span className="cvh-muted">{t("diary.heatmap.more")}</span>
						</div>
					</div>

					<div className="cvh-heatmap-scroll">
						<div className="cvh-heatmap-canvas">
							<div className="cvh-heatmap-weekdays" aria-hidden="true">
								<span className="cvh-heatmap-wd-spacer" />
								<span className="cvh-heatmap-wd" />
								<span className="cvh-heatmap-wd">{weekdays[1]}</span>
								<span className="cvh-heatmap-wd" />
								<span className="cvh-heatmap-wd">{weekdays[3]}</span>
								<span className="cvh-heatmap-wd" />
								<span className="cvh-heatmap-wd">{weekdays[5]}</span>
								<span className="cvh-heatmap-wd" />
							</div>

							<div className="cvh-heatmap-columns-wrap">
								<div className="cvh-heatmap-month-row">
									{heatmap.weeks.map((_, wIdx) => (
										<span key={wIdx} className="cvh-heatmap-month-cell">
											{heatmapLabelByWeek.get(wIdx) ?? ""}
										</span>
									))}
								</div>
								<div className="cvh-heatmap-grid">
									{heatmap.weeks.map((week, wIdx) => (
										<div key={wIdx} className="cvh-heatmap-col">
											{week.map((cell) => {
												const tooltip =
													cell.count > 0
														? `${formatDayBadgeDate(cell.date, locale)}: ${cell.titles.join(", ")}`
														: cell.inYear
															? formatDayBadgeDate(cell.date, locale)
															: "";
												const isSelectedDay = selectedDay === cell.date;
												return (
													<button
														key={cell.date}
														type="button"
														disabled={!cell.inYear || cell.count === 0}
														title={tooltip}
														className={`cvh-heat-cell is-lvl-${cell.level} ${!cell.inYear ? "is-outside" : ""} ${cell.count > 0 ? "is-clickable" : ""} ${isSelectedDay ? "is-selected" : ""}`}
														onClick={() => {
															if (cell.count > 0) {
																handleSelectHeatmapDay(
																	cell.date,
																	cell.month
																);
															}
														}}
													/>
												);
											})}
										</div>
									))}
								</div>
							</div>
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
									onClick={() => {
										setSelectedMonth("all");
										setSelectedDay(null);
									}}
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
												style={{
													height: `${count > 0 ? Math.max(14, pct) : 4}%`,
												}}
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
						<button
							type="button"
							className={`cvh-pill cvh-pill-cinema cvh-pill-clickable ${onlyCinema ? "is-active" : ""}`}
							onClick={() => setOnlyCinema((v) => !v)}
						>
							<TicketIcon size={12} />
							<span>
								{t("cinema.kpiTrips")}: <strong>{stats.cinemaSessions}</strong>
							</span>
						</button>
						<div className="cvh-diary-strip-meta">
							{stats.longestStreakDays >= 2 && (
								<span className="cvh-pill cvh-pill-subtle">
									{t("diary.streakDays", { count: stats.longestStreakDays })}
								</span>
							)}
							<span className="cvh-muted">
								{t("diary.kpi.unique")}: <strong>{stats.uniqueTitles}</strong>
							</span>
						</div>
					</div>

					{/* 10-Bar Letterboxd Half-Star Interactive Histogram */}
					<div className="cvh-star-hist">
						<div className="cvh-monthly-pace-head">
							<span className="cvh-panel-kicker">{t("diary.starDistribution")}</span>
							{selectedRating !== null && (
								<button
									type="button"
									className="cvh-btn-ghost cvh-btn-xs"
									onClick={() => setSelectedRating(null)}
								>
									× {formatRating(selectedRating, settings.ratingDisplayMode)}
								</button>
							)}
						</div>
						<div className="cvh-diary-half-hist">
							{stats.halfStarHistogram.map((b) => {
								const pct = Math.round((b.count / maxHalfHistCount) * 100);
								const isActive = selectedRating === b.rating;
								const isPeak = b.count > 0 && b.count === maxHalfHistCount;
								return (
									<button
										key={b.rating}
										type="button"
										disabled={b.count === 0 && !isActive}
										className={`cvh-diary-half-col ${isActive ? "is-active" : ""} ${isPeak ? "is-peak" : ""} ${b.count === 0 ? "is-zero" : ""}`}
										title={`${b.label}: ${formatCountLabel(b.count)}`}
										onClick={() =>
											setSelectedRating((prev) =>
												prev === b.rating ? null : b.rating
											)
										}
									>
										<span className="cvh-diary-half-count">
											{b.count > 0 ? b.count : ""}
										</span>
										<span className="cvh-diary-half-track">
											<span
												className="cvh-diary-half-fill"
												style={{
													height: `${b.count > 0 ? Math.max(14, pct) : 4}%`,
												}}
											/>
										</span>
										<span className="cvh-diary-half-label">{b.label}</span>
									</button>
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
						className={`cvh-dock-subpill ${selectedYear === "all" && selectedMonth === "all" && !selectedDay ? "is-active" : ""}`}
						onClick={() => {
							setSelectedYear("all");
							setSelectedMonth("all");
							setSelectedDay(null);
						}}
					>
						{t("diary.allYears")}
					</button>
					{visiblePillYears.map((yr) => (
						<button
							key={yr}
							type="button"
							className={`cvh-dock-subpill ${selectedYear === yr ? "is-active" : ""}`}
							onClick={() => {
								setSelectedYear(yr);
								setSelectedMonth("all");
								setSelectedDay(null);
							}}
						>
							{yr}
						</button>
					))}
					{overflowYears.length > 0 && (
						<select
							className={`cvh-select cvh-diary-year-select ${typeof selectedYear === "number" && overflowYears.includes(selectedYear) ? "is-active" : ""}`}
							value={
								typeof selectedYear === "number" &&
								overflowYears.includes(selectedYear)
									? String(selectedYear)
									: ""
							}
							onChange={(e) => {
								const val = Number(e.target.value);
								if (Number.isFinite(val) && val > 0) {
									setSelectedYear(val);
									setSelectedMonth("all");
									setSelectedDay(null);
								}
							}}
						>
							<option value="">{t("diary.moreYears")}</option>
							{overflowYears.map((yr) => (
								<option key={yr} value={String(yr)}>
									{yr}
								</option>
							))}
						</select>
					)}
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

			{/* Active Secondary Filter Chips */}
			{hasActiveSecondaryFilters && (
				<div className="cvh-diary-active-chips">
					{selectedMonth !== "all" && selectedYear !== "all" && (
						<button
							type="button"
							className="cvh-active-filter-chip"
							onClick={() => {
								setSelectedMonth("all");
								setSelectedDay(null);
							}}
						>
							<span>{formatDiaryMonthLabel(selectedYear, selectedMonth, locale)}</span>
							<CloseIcon size={11} />
						</button>
					)}
					{selectedDay && (
						<button
							type="button"
							className="cvh-active-filter-chip"
							onClick={() => setSelectedDay(null)}
						>
							<span>{formatDayBadgeDate(selectedDay, locale)}</span>
							<CloseIcon size={11} />
						</button>
					)}
					{selectedRating !== null && (
						<button
							type="button"
							className="cvh-active-filter-chip"
							onClick={() => setSelectedRating(null)}
						>
							<span>★ {formatRating(selectedRating, settings.ratingDisplayMode)}</span>
							<CloseIcon size={11} />
						</button>
					)}
					{selectedGenre && (
						<button
							type="button"
							className="cvh-active-filter-chip"
							onClick={() => setSelectedGenre(null)}
						>
							<span>{selectedGenre}</span>
							<CloseIcon size={11} />
						</button>
					)}
					{selectedDirector && (
						<button
							type="button"
							className="cvh-active-filter-chip"
							onClick={() => setSelectedDirector(null)}
						>
							<span>{selectedDirector}</span>
							<CloseIcon size={11} />
						</button>
					)}
					<button
						type="button"
						className="cvh-btn-ghost cvh-btn-xs"
						onClick={handleClearAllFilters}
					>
						{t("diary.clearFilters")}
					</button>
				</div>
			)}

			{/* Main Content Area */}
			{allEntries.length === 0 ? (
				<div className="cvh-muted-box cvh-diary-empty">
					<CalendarIcon size={26} />
					<p>{t("diary.empty")}</p>
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => openLogModal(undefined)}
					>
						<PlusIcon size={14} />
						<span>{t("diary.logButton")}</span>
					</button>
				</div>
			) : displayMode === "calendar" ? (
				/* VISUAL POSTER CALENDAR (Sun-Sat) WITH MULTI-SESSION DAY DRAWER */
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
						<div className="cvh-cal-nav-center">
							<h3 className="cvh-cal-month-title">
								{formatDiaryMonthLabel(
									calendarTarget.year,
									calendarTarget.month,
									locale
								)}
							</h3>
							<span className="cvh-badge">
								{formatCountLabel(calendarMonthCount)}
							</span>
							{calendarMonthCount === 0 &&
								(calendarTarget.year !== latestActiveTarget.year ||
									calendarTarget.month !== latestActiveTarget.month) && (
									<button
										type="button"
										className="cvh-btn-ghost cvh-btn-xs"
										onClick={() => {
											setCalendarTarget(latestActiveTarget);
											setCalendarSelectedDay(null);
										}}
									>
										{t("diary.calendar.jumpLatest")}
									</button>
								)}
						</div>
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							title={t("diary.calendar.nextMonth")}
							onClick={() => stepCalendarMonth(1)}
						>
							<ChevronRightIcon size={14} />
						</button>
					</div>

					{/* Expanded Day Strip when user clicks a day with multiple sessions */}
					{selectedCalendarCell && selectedCalendarCell.entries.length > 0 && (
						<div className="cvh-cal-day-drawer">
							<div className="cvh-cal-day-drawer-head">
								<span className="cvh-panel-kicker">
									{t("diary.calendar.daySessions", {
										count: selectedCalendarCell.entries.length,
										date: formatDayBadgeDate(selectedCalendarCell.date, locale),
									})}
								</span>
								<div className="cvh-cal-day-drawer-actions">
									<button
										type="button"
										className="cvh-btn-secondary cvh-btn-xs"
										onClick={() => openLogModal(selectedCalendarCell.date)}
									>
										<PlusIcon size={12} />
										<span>{t("diary.calendar.logOnDay")}</span>
									</button>
									<button
										type="button"
										className="cvh-btn-ghost cvh-btn-xs"
										onClick={() => setCalendarSelectedDay(null)}
									>
										{t("diary.calendar.closeDay")}
									</button>
								</div>
							</div>
							<div className="cvh-cal-day-drawer-grid">
								{selectedCalendarCell.entries.map((entry) => (
									<button
										key={entry.id}
										type="button"
										className="cvh-cal-drawer-item"
										onClick={() => onSelectItem(entry.item)}
									>
										<div className="cvh-cal-drawer-thumb">
											{entry.item.posterUrl ? (
												<img
													src={entry.item.posterUrl}
													alt={entry.item.title}
												/>
											) : (
												<MediaTypeIcon type={entry.item.type} size={14} />
											)}
										</div>
										<div className="cvh-cal-drawer-meta">
											<strong>{entry.item.title}</strong>
											<div className="cvh-cal-drawer-sub">
												{entry.rating !== undefined && (
													<span className="cvh-poster-stars">
														{formatStarGlyphs(entry.rating)}
													</span>
												)}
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
															{entry.cinemaFormat || t("cinema.badge")}
														</span>
													</span>
												)}
											</div>
											{entry.note && (
												<span className="cvh-cal-drawer-note">
													“{entry.note}”
												</span>
											)}
										</div>
									</button>
								))}
							</div>
						</div>
					)}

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
							const isExpanded = calendarSelectedDay === cell.date;
							return (
								<div
									key={cell.date}
									className={`cvh-cal-cell ${!cell.inMonth ? "is-out" : ""} ${primary ? "has-entry" : ""} ${isExpanded ? "is-selected" : ""}`}
									onClick={() => {
										if (!primary) return;
										if (extraCount > 0) {
											setCalendarSelectedDay((prev) =>
												prev === cell.date ? null : cell.date
											);
										} else {
											onSelectItem(primary.item);
										}
									}}
								>
									<span className="cvh-cal-day-num">{cell.day}</span>
									{cell.inMonth && !primary && (
										<button
											type="button"
											className="cvh-cal-empty-add"
											title={t("diary.calendar.logOnDay")}
											onClick={(e) => {
												e.stopPropagation();
												openLogModal(cell.date);
											}}
										>
											<PlusIcon size={13} />
										</button>
									)}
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
											<div className="cvh-cal-top-right">
												{primary.inCinema && (
													<span
														className="cvh-cal-micro-badge is-cinema"
														title={
															primary.cinemaFormat ||
															t("cinema.badge")
														}
													>
														<TicketIcon size={10} />
													</span>
												)}
												{primary.rewatch && (
													<span
														className="cvh-cal-micro-badge is-rewatch"
														title={t("diary.rewatchTag")}
													>
														<RepeatIcon size={10} />
													</span>
												)}
												{extraCount > 0 && (
													<span className="cvh-cal-more-badge">
														{t("diary.calendar.moreCount", {
															count: extraCount,
														})}
													</span>
												)}
											</div>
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
										</div>
									)}
								</div>
							);
						})}
					</div>
				</section>
			) : monthGroups.length === 0 ? (
				<div className="cvh-muted-box cvh-diary-empty">
					<p>{t("diary.emptyFiltered")}</p>
					{hasActiveSecondaryFilters && (
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-sm"
							onClick={handleClearAllFilters}
						>
							{t("diary.clearFilters")}
						</button>
					)}
				</div>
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
											{(entry.rewatch || entry.inCinema) && (
												<div className="cvh-diary-poster-badges">
													{entry.rewatch && (
														<span
															className="cvh-diary-poster-rewatch"
															title={t("diary.rewatchTag")}
														>
															<RepeatIcon size={11} />
														</span>
													)}
													{entry.inCinema && (
														<span
															className="cvh-diary-poster-cinema"
															title={
																entry.cinemaFormat ||
																t("cinema.badge")
															}
														>
															<TicketIcon size={11} />
														</span>
													)}
												</div>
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
				/* 2-COLUMN EDITORIAL TIMELINE + INTERACTIVE INSIGHTS SIDEBAR */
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
									{group.entries.map((entry) => {
										const isConfirming = confirmDeleteId === entry.id;
										return (
											<article
												key={entry.id}
												className={`cvh-diary-editorial-card ${entry.item.backdropUrl ? "has-backdrop" : ""}`}
												style={
													entry.item.backdropUrl
														? {
																backgroundImage: `linear-gradient(90deg, var(--background-secondary) 0%, color-mix(in srgb, var(--background-secondary) 92%, transparent) 60%, color-mix(in srgb, var(--background-secondary) 72%, transparent) 100%), url("${entry.item.backdropUrl}")`,
															}
														: undefined
												}
												role="button"
												tabIndex={0}
												onClick={() => {
													setConfirmDeleteId(null);
													onSelectItem(entry.item);
												}}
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
														<span>
															{mediaTypeLabel(entry.item.type)}
														</span>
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
															<span
																key={g}
																className="cvh-genre-tag"
															>
																{g}
															</span>
														))}
													</div>

													{entry.note && (
														<p className="cvh-diary-note">
															“{entry.note}”
														</p>
													)}
												</div>

												<div className="cvh-diary-right">
													{entry.rating !== undefined && (
														<div className="cvh-diary-stars-col">
															<span className="cvh-diary-star-glyphs">
																{formatStarGlyphs(entry.rating)}
															</span>
															<span className="cvh-diary-star-num">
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
																className={`cvh-diary-del-btn ${isConfirming ? "is-confirming" : "cvh-icon-btn"}`}
																title={t("diary.deleteEntry")}
																onClick={(e) =>
																	void handleDeleteEntry(e, entry)
																}
																onBlur={() => {
																	if (isConfirming) {
																		setConfirmDeleteId(null);
																	}
																}}
															>
																<TrashIcon size={13} />
																{isConfirming && (
																	<span>
																		{t("diary.confirmDelete")}
																	</span>
																)}
															</button>
														)}
												</div>
											</article>
										);
									})}
								</div>
							</section>
						))}
					</div>

					{/* Sticky Interactive Insights Sidebar */}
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
										const isActive =
											selectedGenre?.toLowerCase() === g.name.toLowerCase();
										return (
											<button
												key={g.name}
												type="button"
												className={`cvh-rank-bar-btn ${isActive ? "is-active" : ""}`}
												onClick={() =>
													setSelectedGenre((prev) =>
														prev?.toLowerCase() === g.name.toLowerCase()
															? null
															: g.name
													)
												}
											>
												<div className="cvh-rank-bar-row">
													<span className="cvh-rank-bar-label">
														{g.name}
													</span>
													<span className="cvh-muted">{g.count}</span>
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
							</div>
						)}

						{stats.topDirectors.length > 0 && (
							<div className="cvh-panel-box">
								<span className="cvh-panel-kicker">
									{t("diary.sidebar.topDirectors")}
								</span>
								<div className="cvh-sidebar-list">
									{stats.topDirectors.map((d, idx) => {
										const isActive =
											selectedDirector?.toLowerCase() ===
											d.name.toLowerCase();
										return (
											<button
												key={d.name}
												type="button"
												className={`cvh-sidebar-list-btn ${isActive ? "is-active" : ""}`}
												onClick={() =>
													setSelectedDirector((prev) =>
														prev?.toLowerCase() === d.name.toLowerCase()
															? null
															: d.name
													)
												}
											>
												<span className="cvh-sidebar-rank">#{idx + 1}</span>
												<span className="cvh-sidebar-name">{d.name}</span>
												<span className="cvh-badge">{d.count}</span>
											</button>
										);
									})}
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
					initialDate={logModalDate}
					onClose={() => {
						setShowLogModal(false);
						setLogModalDate(undefined);
					}}
					onLogged={onPatchItem}
				/>
			)}
		</div>
	);
};
