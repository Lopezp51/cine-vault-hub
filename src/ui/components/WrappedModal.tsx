import React, { useEffect, useMemo, useRef, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem, RatingDisplayMode } from "../../types/media";
import {
	computeWrappedReport,
	extractWrappedYears,
	getVisibleWrappedYears,
	renderWrappedMarkdown,
} from "../../data/wrapped";
import { createWrappedMarkdownNote } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { formatStarGlyphs } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	CalendarIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseIcon,
	DownloadIcon,
	HeartIcon,
	SparklesIcon,
	TicketIcon,
	TrophyIcon,
} from "../icons/MediaIcons";

export interface WrappedModalProps {
	app: App;
	settings: CineVaultSettings;
	items: MediaItem[];
	initialYear?: number | "all";
	onClose: () => void;
	onSelectItem: (item: MediaItem) => void;
}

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

export const WrappedModal: React.FC<WrappedModalProps> = ({
	app,
	settings,
	items,
	initialYear,
	onClose,
	onSelectItem,
}) => {
	const { t, locale, formatMoney } = useI18n();
	const yearsDesc = useMemo(() => extractWrappedYears(items), [items]);
	const yearsAsc = useMemo(() => [...yearsDesc].reverse(), [yearsDesc]);

	const [selectedYear, setSelectedYear] = useState<number | "all">(() => {
		if (initialYear !== undefined) return initialYear;
		return yearsDesc[0] ?? "all";
	});
	const [exporting, setExporting] = useState(false);
	const scrollRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = 0;
		}
	}, [selectedYear]);

	const visibleYears = useMemo(
		() => getVisibleWrappedYears(yearsAsc, selectedYear, 6),
		[yearsAsc, selectedYear]
	);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const report = useMemo(
		() => computeWrappedReport(items, selectedYear, locale),
		[items, selectedYear, locale]
	);

	// Natural chronological arrows: < goes to older/previous year, > goes to newer/next year
	const yearIdxAsc =
		typeof selectedYear === "number" ? yearsAsc.indexOf(selectedYear) : -1;
	const canStepPrev =
		selectedYear === "all" ? yearsAsc.length > 0 : yearIdxAsc > 0;
	const canStepNext =
		typeof selectedYear === "number" && yearIdxAsc >= 0 && yearIdxAsc < yearsAsc.length - 1;

	const handleStepPrev = (): void => {
		if (selectedYear === "all") {
			if (yearsAsc.length > 0) setSelectedYear(yearsAsc[yearsAsc.length - 1]);
			return;
		}
		if (yearIdxAsc > 0) setSelectedYear(yearsAsc[yearIdxAsc - 1]);
	};

	const handleStepNext = (): void => {
		if (
			typeof selectedYear === "number" &&
			yearIdxAsc >= 0 &&
			yearIdxAsc < yearsAsc.length - 1
		) {
			setSelectedYear(yearsAsc[yearIdxAsc + 1]);
		}
	};

	const handleExportMarkdown = async (): Promise<void> => {
		if (exporting) return;
		setExporting(true);
		try {
			const md = renderWrappedMarkdown(report, {
				locale,
				ratingDisplayMode: settings.ratingDisplayMode,
				formatMoney,
				generatedAtIso: getLocalTodayIso(),
			});
			const baseName =
				locale === "pt-BR"
					? `Retrospectiva Cine Vault ${report.periodLabel}`
					: `Cine Vault Wrapped ${report.periodLabel}`;
			const created = await createWrappedMarkdownNote(app, baseName, md, settings);
			new Notice(t("wrapped.exportedNotice", { path: created.path }));
		} finally {
			setExporting(false);
		}
	};

	const heroBackdrop =
		report.topRated.find((i) => i.backdropUrl)?.backdropUrl ??
		report.cinemaTrips.find((c) => c.item.backdropUrl)?.item.backdropUrl ??
		null;

	const maxMonthSessions = Math.max(
		1,
		...report.monthlyBreakdown.map((m) => m.sessions)
	);
	const maxHalfStar = Math.max(
		1,
		...report.halfStarHistogram.map((b) => b.count)
	);

	const avgRatingStr = formatPreciseAvg(
		report.avgRating,
		report.avgStars,
		settings.ratingDisplayMode
	);

	const deltaLabel = useMemo(() => {
		const rawDelta =
			settings.ratingDisplayMode === "ten"
				? report.ratingDeltaTen
				: report.ratingDeltaStars;
		if (rawDelta === null) return null;
		const suffix = settings.ratingDisplayMode === "ten" ? "" : "★";
		if (Math.abs(rawDelta) < 0.05) return t("wrapped.kpi.vsVaultEqual");
		if (rawDelta > 0) {
			return t("wrapped.kpi.vsVaultAbove", {
				delta: `${rawDelta.toFixed(2)}${suffix}`,
			});
		}
		return t("wrapped.kpi.vsVaultBelow", {
			delta: `${rawDelta.toFixed(2)}${suffix}`,
		});
	}, [report.ratingDeltaStars, report.ratingDeltaTen, settings.ratingDisplayMode, t]);

	const hasBookends =
		report.records.firstWatch !== null &&
		report.records.lastWatch !== null &&
		report.records.firstWatch.id !== report.records.lastWatch.id;

	const handleOpenItem = (item: MediaItem): void => {
		onClose();
		onSelectItem(item);
	};

	// Dynamic chapter numbering so skipped sections never leave gaps
	let chapterNum = 0;
	const nextChapter = (): string => {
		chapterNum += 1;
		return String(chapterNum).padStart(2, "0");
	};

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div className="cvh-modal cvh-wrapped-modal" onClick={(e) => e.stopPropagation()}>
				{/* Top Bar with Inline Year Switcher (< Previous | Years | Next > + All) */}
				<header className="cvh-wrapped-topbar">
					<div className="cvh-wrapped-brand">
						<TrophyIcon size={17} className="cvh-accent-icon" />
						<h2 className="cvh-modal-title">{t("wrapped.title")}</h2>
					</div>

					<div className="cvh-wrapped-year-nav" role="group">
						<button
							type="button"
							className="cvh-icon-btn"
							title={t("wrapped.prevYear")}
							disabled={!canStepPrev}
							onClick={handleStepPrev}
						>
							<ChevronLeftIcon size={14} />
						</button>

						<div className="cvh-wrapped-year-pills">
							{visibleYears.map((yr) => (
								<button
									key={yr}
									type="button"
									className={`cvh-dock-subpill ${selectedYear === yr ? "is-active" : ""}`}
									onClick={() => setSelectedYear(yr)}
								>
									{yr}
								</button>
							))}
							<button
								type="button"
								className={`cvh-dock-subpill ${selectedYear === "all" ? "is-active" : ""}`}
								onClick={() => setSelectedYear("all")}
							>
								{t("wrapped.allTime")}
							</button>
						</div>

						<button
							type="button"
							className="cvh-icon-btn"
							title={t("wrapped.nextYear")}
							disabled={!canStepNext}
							onClick={handleStepNext}
						>
							<ChevronRightIcon size={14} />
						</button>
					</div>

					<div className="cvh-wrapped-top-actions">
						<button
							type="button"
							className="cvh-btn-primary cvh-btn-sm"
							disabled={exporting || report.totalSessions === 0}
							onClick={() => void handleExportMarkdown()}
						>
							<DownloadIcon size={13} />
							<span>{t("wrapped.exportMd")}</span>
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

				<div className="cvh-wrapped-scroll" ref={scrollRef}>
					{report.totalSessions === 0 && report.cinemaTripsCount === 0 ? (
						<div className="cvh-muted-box cvh-wrapped-empty">
							<SparklesIcon size={28} />
							<p>{t("wrapped.empty")}</p>
						</div>
					) : (
						<>
							{/* Hero Banner & Crisp Single-Line KPIs */}
							<section
								className="cvh-wrapped-hero"
								style={
									heroBackdrop
										? {
												backgroundImage: `linear-gradient(125deg, rgba(14, 15, 20, 0.92) 0%, rgba(14, 15, 20, 0.78) 55%, rgba(14, 15, 20, 0.62) 100%), url("${heroBackdrop}")`,
											}
										: undefined
								}
							>
								<div className="cvh-wrapped-hero-copy">
									<span className="cvh-wrapped-period-pill">
										<SparklesIcon size={12} />
										<span>
											{t("wrapped.hero.kicker")} · {report.periodLabel}
										</span>
									</span>
									<h1 className="cvh-wrapped-persona-title">
										{report.persona.title}
									</h1>
									<p className="cvh-wrapped-persona-sub">
										{report.persona.subtitle}
									</p>
								</div>

								<div className="cvh-wrapped-kpi-grid">
									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.sessions")}
										</span>
										<strong className="cvh-kpi-value cvh-tnum">
											{report.totalSessions}
										</strong>
										<span className="cvh-kpi-sub">
											{report.uniqueTitles}{" "}
											{t("wrapped.kpi.unique").toLowerCase()}
										</span>
									</div>

									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.hours")}
										</span>
										<strong className="cvh-kpi-value cvh-tnum">
											{report.totalHours}h
										</strong>
										<span className="cvh-kpi-sub">
											{t("wrapped.daysTotal", { days: report.totalDays })}
										</span>
									</div>

									<div className="cvh-wrapped-kpi is-cinema-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.cinema")}
										</span>
										<strong className="cvh-kpi-value cvh-tnum">
											{report.cinemaTripsCount}
										</strong>
										<span className="cvh-kpi-sub cvh-inline-icon-label">
											<TicketIcon size={11} />
											<span>{t("cinema.badge")}</span>
										</span>
									</div>

									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.avgRating")}
										</span>
										<strong className="cvh-kpi-value cvh-kpi-accent cvh-tnum">
											{avgRatingStr}
										</strong>
										<span className="cvh-kpi-sub">
											{deltaLabel ??
												`${report.fiveStarCount} ${t("wrapped.kpi.fiveStars")}`}
										</span>
									</div>

									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.rewatches")}
										</span>
										<strong className="cvh-kpi-value cvh-tnum">
											{report.rewatchesCount}
										</strong>
										<span className="cvh-kpi-sub cvh-inline-icon-label">
											<HeartIcon filled size={10} />
											<span>
												{report.favoritesCount} · {report.fiveStarCount}{" "}
												5★
											</span>
										</span>
									</div>

									{report.totalSpent > 0 && (
										<div className="cvh-wrapped-kpi">
											<span className="cvh-kpi-label">
												{t("wrapped.kpi.spent")}
											</span>
											<strong className="cvh-kpi-value cvh-tnum">
												{formatMoney(report.totalSpent)}
											</strong>
											<span className="cvh-kpi-sub">
												{report.purchasesCount}×
											</span>
										</div>
									)}
								</div>
							</section>

							{/* Chapter: Top 5 Podium */}
							{report.topRated.length > 0 && (
								<section className="cvh-wrapped-row">
									<div className="cvh-wrapped-story">
										<span className="cvh-panel-kicker">{nextChapter()}</span>
										<h3>{t("wrapped.section.podium")}</h3>
										<p className="cvh-muted">
											{t("wrapped.section.podiumDesc")}
										</p>
									</div>
									<div className="cvh-wrapped-visual">
										<div className="cvh-wrapped-podium-grid">
											{report.topRated.map((item, idx) => (
												<article
													key={item.id}
													className={`cvh-wrapped-podium-card ${idx === 0 ? "is-first" : idx === 1 ? "is-second" : idx === 2 ? "is-third" : ""}`}
													role="button"
													tabIndex={0}
													onClick={() => handleOpenItem(item)}
													onKeyDown={(e) => {
														if (e.key === "Enter" || e.key === " ") {
															e.preventDefault();
															handleOpenItem(item);
														}
													}}
												>
													<span className="cvh-wrapped-rank-badge">
														#{idx + 1}
													</span>
													<div className="cvh-wrapped-podium-poster">
														{item.posterUrl ? (
															<img
																src={item.posterUrl}
																alt={item.title}
																loading="lazy"
															/>
														) : (
															<div className="cvh-poster-fallback">
																<span>{item.title}</span>
															</div>
														)}
													</div>
													<div className="cvh-wrapped-podium-meta">
														<strong>{item.title}</strong>
														<div className="cvh-wrapped-podium-sub">
															<span>{item.year ?? ""}</span>
															{item.rating !== undefined && (
																<span className="cvh-poster-stars">
																	{formatStarGlyphs(item.rating)}
																</span>
															)}
														</div>
													</div>
												</article>
											))}
										</div>
									</div>
								</section>
							)}

							{/* Chapter (Reversed): Big Screen — Wide Cinema Ticket Showcase */}
							<section className="cvh-wrapped-row is-reverse">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">{nextChapter()}</span>
									<h3>{t("wrapped.section.cinema")}</h3>
									<p className="cvh-muted">
										{report.cinemaTripsCount === 0
											? t("wrapped.section.cinemaEmpty")
											: report.cinemaTripsCount === 1
												? t("wrapped.section.cinemaDescOne")
												: t("wrapped.section.cinemaDesc", {
														count: report.cinemaTripsCount,
													})}
									</p>
								</div>
								<div className="cvh-wrapped-visual">
									{report.cinemaTrips.length === 0 ? (
										<div className="cvh-muted-box">
											<TicketIcon size={18} />
											<span>{t("wrapped.section.cinemaEmpty")}</span>
										</div>
									) : report.cinemaTrips.length <= 2 ? (
										/* Wide Editorial Cinema Ticket(s) — zero empty void! */
										<div
											className={`cvh-wrapped-cinema-wide-grid ${report.cinemaTrips.length === 1 ? "is-single" : ""}`}
										>
											{report.cinemaTrips.map((trip, idx) => (
												<button
													key={`${trip.item.id}-${trip.date}-${idx}`}
													type="button"
													className="cvh-cinema-wide-ticket"
													style={
														trip.item.backdropUrl
															? {
																	backgroundImage: `linear-gradient(95deg, rgba(19, 15, 29, 0.94) 0%, rgba(19, 15, 29, 0.84) 55%, rgba(19, 15, 29, 0.62) 100%), url("${trip.item.backdropUrl}")`,
																}
															: undefined
													}
													onClick={() => handleOpenItem(trip.item)}
												>
													<div className="cvh-cinema-wide-poster">
														{trip.item.posterUrl ? (
															<img
																src={trip.item.posterUrl}
																alt={trip.item.title}
																loading="lazy"
															/>
														) : (
															<TicketIcon size={20} />
														)}
													</div>
													<div className="cvh-cinema-wide-body">
														<div className="cvh-cinema-wide-badges">
															<span className="cvh-pill cvh-pill-cinema">
																<TicketIcon size={11} />
																<span>
																	{trip.format ||
																		t("cinema.badge")}
																</span>
															</span>
															{trip.date && (
																<span className="cvh-muted cvh-tnum">
																	{trip.date}
																</span>
															)}
															{trip.venue && (
																<span className="cvh-muted">
																	· {trip.venue}
																</span>
															)}
														</div>
														<strong className="cvh-cinema-wide-title">
															{trip.item.title}
														</strong>
														{trip.rating !== undefined && (
															<span className="cvh-poster-stars">
																{formatStarGlyphs(trip.rating)}
															</span>
														)}
														{trip.note && (
															<span className="cvh-cinema-wide-note">
																“{trip.note}”
															</span>
														)}
													</div>
													<div className="cvh-cinema-ticket-stub">
														<TicketIcon size={16} />
														<span className="cvh-tnum">
															{trip.item.year ?? ""}
														</span>
													</div>
												</button>
											))}
										</div>
									) : (
										<div className="cvh-wrapped-cinema-grid">
											{report.cinemaTrips.slice(0, 8).map((trip, idx) => (
												<button
													key={`${trip.item.id}-${trip.date}-${idx}`}
													type="button"
													className="cvh-wrapped-cinema-ticket"
													onClick={() => handleOpenItem(trip.item)}
												>
													<div className="cvh-wrapped-ticket-thumb">
														{trip.item.posterUrl ? (
															<img
																src={trip.item.posterUrl}
																alt=""
																loading="lazy"
															/>
														) : (
															<TicketIcon size={16} />
														)}
													</div>
													<div className="cvh-wrapped-ticket-body">
														<strong>{trip.item.title}</strong>
														<span className="cvh-muted">
															{[trip.date, trip.format, trip.venue]
																.filter(Boolean)
																.join(" · ") || t("cinema.badge")}
														</span>
														{trip.rating !== undefined && (
															<span className="cvh-poster-stars">
																{formatStarGlyphs(trip.rating)}
															</span>
														)}
													</div>
												</button>
											))}
										</div>
									)}
								</div>
							</section>

							{/* Chapter: Aligned 12-Month Rhythm + Cinema Dots */}
							<section className="cvh-wrapped-row">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">{nextChapter()}</span>
									<h3>{t("wrapped.section.monthly")}</h3>
									<p className="cvh-muted">
										{t("wrapped.section.monthlyDesc")}
									</p>
								</div>
								<div className="cvh-wrapped-visual">
									<div className="cvh-wrapped-monthly-chart">
										{report.monthlyBreakdown.map((m) => {
											const pct = Math.round(
												(m.sessions / maxMonthSessions) * 100
											);
											return (
												<div key={m.month} className="cvh-wrapped-month-col">
													<span className="cvh-wrapped-month-count cvh-tnum">
														{m.sessions > 0 ? m.sessions : ""}
													</span>
													<div className="cvh-wrapped-month-track">
														<div
															className={`cvh-wrapped-month-fill ${m.cinemaSessions > 0 ? "has-cinema" : ""}`}
															style={{
																height: `${m.sessions > 0 ? Math.max(12, pct) : 3}%`,
															}}
														/>
													</div>
													<span className="cvh-wrapped-month-label">
														{m.label}
														{m.cinemaSessions > 0 && (
															<span
																className="cvh-month-cinema-dot"
																title={t("cinema.badge")}
															/>
														)}
													</span>
													<div className="cvh-wrapped-month-poster-slot">
														{m.highlightItem?.posterUrl ? (
															<button
																type="button"
																className="cvh-wrapped-month-mini"
																title={m.highlightItem.title}
																onClick={() =>
																	handleOpenItem(m.highlightItem!)
																}
															>
																<img
																	src={m.highlightItem.posterUrl}
																	alt={m.highlightItem.title}
																	loading="lazy"
																/>
															</button>
														) : (
															<span className="cvh-wrapped-month-dot" />
														)}
													</div>
												</div>
											);
										})}
									</div>
								</div>
							</section>

							{/* Chapter (Reversed): Opening & Closing Bookends (Letterboxd style!) */}
							{hasBookends && (
								<section className="cvh-wrapped-row is-reverse">
									<div className="cvh-wrapped-story">
										<span className="cvh-panel-kicker">{nextChapter()}</span>
										<h3>{t("wrapped.section.bookends")}</h3>
										<p className="cvh-muted">
											{t("wrapped.section.bookendsDesc")}
										</p>
									</div>
									<div className="cvh-wrapped-visual">
										<div className="cvh-bookends-grid">
											{[
												{
													label: t("wrapped.bookends.opened"),
													entry: report.records.firstWatch!,
												},
												{
													label: t("wrapped.bookends.closed"),
													entry: report.records.lastWatch!,
												},
											].map((bk) => (
												<button
													key={bk.label}
													type="button"
													className="cvh-bookend-card"
													onClick={() => handleOpenItem(bk.entry.item)}
												>
													<div className="cvh-bookend-poster">
														{bk.entry.item.posterUrl ? (
															<img
																src={bk.entry.item.posterUrl}
																alt={bk.entry.item.title}
																loading="lazy"
															/>
														) : (
															<CalendarIcon size={18} />
														)}
													</div>
													<div className="cvh-bookend-meta">
														<span className="cvh-panel-kicker">
															{bk.label}
														</span>
														<strong>{bk.entry.item.title}</strong>
														<span className="cvh-muted cvh-tnum">
															{bk.entry.date}
															{bk.entry.item.year
																? ` · ${bk.entry.item.year}`
																: ""}
														</span>
														{bk.entry.rating !== undefined && (
															<span className="cvh-poster-stars">
																{formatStarGlyphs(bk.entry.rating)}
															</span>
														)}
													</div>
												</button>
											))}
										</div>
									</div>
								</section>
							)}

							{/* Chapter: Genre & Decade DNA */}
							<section
								className={`cvh-wrapped-row ${hasBookends ? "" : "is-reverse"}`}
							>
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">{nextChapter()}</span>
									<h3>{t("wrapped.section.taste")}</h3>
									<p className="cvh-muted">
										{t("wrapped.section.tasteDesc")}
									</p>
								</div>
								<div className="cvh-wrapped-visual cvh-wrapped-split-cards">
									<div className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("diary.sidebar.topGenres")}
										</span>
										<div className="cvh-rank-bars">
											{report.topGenres.map((g) => (
												<div key={g.name} className="cvh-rank-bar-item">
													<div className="cvh-rank-bar-row">
														<span>{g.name}</span>
														<span className="cvh-muted cvh-tnum">
															{g.count} ({g.pct}%)
														</span>
													</div>
													<div className="cvh-progress-track">
														<div
															className="cvh-progress-fill"
															style={{
																width: `${Math.max(8, Math.round((g.count / Math.max(1, report.topGenres[0]?.count ?? 1)) * 100))}%`,
															}}
														/>
													</div>
												</div>
											))}
										</div>
									</div>

									<div className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("analytics.overview.byDecade")}
										</span>
										<div className="cvh-rank-bars">
											{report.topDecades.map((d) => (
												<div key={d.name} className="cvh-rank-bar-item">
													<div className="cvh-rank-bar-row">
														<span>{d.name}</span>
														<span className="cvh-muted cvh-tnum">
															{d.count} ({d.pct}%)
														</span>
													</div>
													<div className="cvh-progress-track">
														<div
															className="cvh-progress-fill"
															style={{
																width: `${Math.max(8, Math.round((d.count / Math.max(1, report.topDecades[0]?.count ?? 1)) * 100))}%`,
															}}
														/>
													</div>
												</div>
											))}
										</div>
									</div>
								</div>
							</section>

							{/* Chapter: Directors, Cast (with mini-posters) & 10-Bar Letterboxd Histogram */}
							<section
								className={`cvh-wrapped-row ${hasBookends ? "is-reverse" : ""}`}
							>
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">{nextChapter()}</span>
									<h3>{t("wrapped.section.creators")}</h3>
									<p className="cvh-muted">
										{t("wrapped.section.creatorsDesc")}
									</p>
								</div>
								<div className="cvh-wrapped-visual cvh-wrapped-creators-stack">
									<div className="cvh-wrapped-split-cards">
										<div className="cvh-panel-box">
											<span className="cvh-panel-kicker">
												{t("diary.sidebar.topDirectors")}
											</span>
											<div className="cvh-people-list">
												{report.topDirectors.map((d, idx) => (
													<div
														key={d.name}
														className="cvh-wrapped-person-row"
													>
														<span className="cvh-person-rank cvh-tnum">
															#{idx + 1}
														</span>
														<div className="cvh-person-main">
															<span className="cvh-person-name">
																{d.name}
															</span>
															<span className="cvh-person-sub cvh-tnum">
																{d.count}×
															</span>
														</div>
														<div className="cvh-mini-poster-stack">
															{(d.sampleItems ?? []).map((sample) =>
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
													</div>
												))}
											</div>
										</div>

										<div className="cvh-panel-box">
											<span className="cvh-panel-kicker">
												{t("analytics.dna.cast")}
											</span>
											<div className="cvh-people-list">
												{report.topCast.map((actor, idx) => (
													<div
														key={actor.name}
														className="cvh-wrapped-person-row"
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
															</span>
														</div>
														<div className="cvh-mini-poster-stack">
															{(actor.sampleItems ?? []).map(
																(sample) =>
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
													</div>
												))}
											</div>
										</div>
									</div>

									{/* Full 10-bar Letterboxd half-star histogram */}
									<div className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("analytics.hist.title")}
										</span>
										<div className="cvh-lbx-hist cvh-wrapped-hist">
											{report.halfStarHistogram.map((b) => {
												const pct =
													b.count > 0
														? Math.max(
																10,
																Math.round(
																	(b.count / maxHalfStar) * 100
																)
															)
														: 3;
												return (
													<div
														key={b.stars}
														className={`cvh-lbx-hist-col cvh-wrapped-hist-col ${b.count === 0 ? "is-zero" : ""}`}
													>
														<span className="cvh-lbx-hist-count cvh-tnum">
															{b.count > 0 ? b.count : ""}
														</span>
														<span className="cvh-lbx-hist-track cvh-wrapped-hist-track">
															<span
																className="cvh-lbx-hist-bar"
																style={{ height: `${pct}%` }}
															/>
														</span>
														<span className="cvh-lbx-hist-label">
															{formatHalfStarLabel(b.stars)}
														</span>
													</div>
												);
											})}
										</div>
									</div>
								</div>
							</section>

							{/* Chapter: Records Grid (auto-fit, left-aligned, with real mini-posters) */}
							<section className="cvh-wrapped-records-section">
								<span className="cvh-panel-kicker">
									{nextChapter()} · {t("wrapped.section.records")}
								</span>
								<div className="cvh-wrapped-records-grid">
									{report.records.busiestMonth && (
										<div className="cvh-record-card">
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.busiestMonth")}
												</span>
												<strong>{report.records.busiestMonth.label}</strong>
												<span className="cvh-muted cvh-tnum">
													{t("diary.monthCount", {
														count: report.records.busiestMonth.count,
													})}
												</span>
											</div>
										</div>
									)}

									{report.records.busiestDay && (
										<div className="cvh-record-card">
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.busiestDay")}
												</span>
												<strong className="cvh-tnum">
													{report.records.busiestDay.date}
												</strong>
												<span className="cvh-muted">
													{report.records.busiestDay.count}× ·{" "}
													{report.records.busiestDay.titles
														.slice(0, 2)
														.join(", ")}
												</span>
											</div>
										</div>
									)}

									{report.records.longestStreakDays > 1 && (
										<div className="cvh-record-card">
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.streak")}
												</span>
												<strong>
													{t("wrapped.record.streakDays", {
														count: report.records.longestStreakDays,
													})}
												</strong>
											</div>
										</div>
									)}

									{report.records.oldest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.oldest!)}
										>
											{report.records.oldest.posterUrl && (
												<img
													src={report.records.oldest.posterUrl}
													alt=""
													loading="lazy"
													className="cvh-record-thumb"
												/>
											)}
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.oldest")}
												</span>
												<strong>{report.records.oldest.title}</strong>
												<span className="cvh-muted cvh-tnum">
													{report.records.oldest.year}
												</span>
											</div>
										</button>
									)}

									{report.records.newest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.newest!)}
										>
											{report.records.newest.posterUrl && (
												<img
													src={report.records.newest.posterUrl}
													alt=""
													loading="lazy"
													className="cvh-record-thumb"
												/>
											)}
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.newest")}
												</span>
												<strong>{report.records.newest.title}</strong>
												<span className="cvh-muted cvh-tnum">
													{report.records.newest.year}
												</span>
											</div>
										</button>
									)}

									{report.records.longest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.longest!)}
										>
											{report.records.longest.posterUrl && (
												<img
													src={report.records.longest.posterUrl}
													alt=""
													loading="lazy"
													className="cvh-record-thumb"
												/>
											)}
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.longest")}
												</span>
												<strong>{report.records.longest.title}</strong>
												<span className="cvh-muted cvh-tnum">
													{t("card.runtimeMin", {
														min: report.records.longest.runtimeMin ?? 0,
													})}
												</span>
											</div>
										</button>
									)}

									{report.records.mostRewatched && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() =>
												handleOpenItem(report.records.mostRewatched!.item)
											}
										>
											{report.records.mostRewatched.item.posterUrl && (
												<img
													src={report.records.mostRewatched.item.posterUrl}
													alt=""
													loading="lazy"
													className="cvh-record-thumb"
												/>
											)}
											<div className="cvh-record-body">
												<span className="cvh-kpi-label">
													{t("wrapped.record.mostRewatched")}
												</span>
												<strong>
													{report.records.mostRewatched.item.title}
												</strong>
												<span className="cvh-muted cvh-tnum">
													{report.records.mostRewatched.count}×
												</span>
											</div>
										</button>
									)}
								</div>
							</section>
						</>
					)}
				</div>
			</div>
		</div>
	);
};
