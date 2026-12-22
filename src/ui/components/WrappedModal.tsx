import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import {
	computeWrappedReport,
	extractWrappedYears,
	renderWrappedMarkdown,
} from "../../data/wrapped";
import { createWrappedMarkdownNote } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { formatRating, formatStarGlyphs } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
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
		if (typeof selectedYear === "number" && yearIdxAsc >= 0 && yearIdxAsc < yearsAsc.length - 1) {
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
	const maxHist = Math.max(1, ...report.ratingHistogram.map((b) => b.count));

	const avgRatingStr =
		report.avgRating !== null
			? formatRating(report.avgRating, settings.ratingDisplayMode)
			: "—";

	const handleOpenItem = (item: MediaItem): void => {
		onClose();
		onSelectItem(item);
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
							{yearsAsc.slice(-6).map((yr) => (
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

				<div className="cvh-wrapped-scroll">
					{report.totalSessions === 0 && report.cinemaTripsCount === 0 ? (
						<div className="cvh-muted-box cvh-wrapped-empty">
							<SparklesIcon size={28} />
							<p>{t("wrapped.empty")}</p>
						</div>
					) : (
						<>
							{/* Hero Banner & KPI Strip */}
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
										<strong className="cvh-kpi-value">
											{report.totalSessions}
										</strong>
										<span className="cvh-muted">
											{report.uniqueTitles} {t("wrapped.kpi.unique").toLowerCase()}
										</span>
									</div>
									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.hours")}
										</span>
										<strong className="cvh-kpi-value">
											{report.totalHours}h
										</strong>
										<span className="cvh-muted">
											{t("wrapped.daysTotal", { days: report.totalDays })}
										</span>
									</div>
									<div className="cvh-wrapped-kpi is-cinema-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.cinema")}
										</span>
										<strong className="cvh-kpi-value">
											{report.cinemaTripsCount}
										</strong>
										<span className="cvh-muted">
											<TicketIcon size={11} /> {t("cinema.badge")}
										</span>
									</div>
									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.avgRating")}
										</span>
										<strong className="cvh-kpi-value cvh-kpi-accent">
											{avgRatingStr}
										</strong>
										<span className="cvh-muted">
											{report.fiveStarCount} {t("wrapped.kpi.fiveStars")}
										</span>
									</div>
									<div className="cvh-wrapped-kpi">
										<span className="cvh-kpi-label">
											{t("wrapped.kpi.rewatches")}
										</span>
										<strong className="cvh-kpi-value">
											{report.rewatchesCount}
										</strong>
										<span className="cvh-muted">
											{report.favoritesCount} <HeartIcon filled size={10} />
										</span>
									</div>
									{report.totalSpent > 0 && (
										<div className="cvh-wrapped-kpi">
											<span className="cvh-kpi-label">
												{t("wrapped.kpi.spent")}
											</span>
											<strong className="cvh-kpi-value">
												{formatMoney(report.totalSpent)}
											</strong>
											<span className="cvh-muted">
												{report.purchasesCount}×
											</span>
										</div>
									)}
								</div>
							</section>

							{/* Row 1 (Left Narrative / Right Visual): Top 5 Podium */}
							{report.topRated.length > 0 && (
								<section className="cvh-wrapped-row">
									<div className="cvh-wrapped-story">
										<span className="cvh-panel-kicker">01</span>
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
													className={`cvh-wrapped-podium-card ${idx === 0 ? "is-first" : ""}`}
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

							{/* Row 2 (Reversed — Visual Left / Story Right): Theater Trips */}
							<section className="cvh-wrapped-row is-reverse">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">02</span>
									<h3>{t("wrapped.section.cinema")}</h3>
									<p className="cvh-muted">
										{report.cinemaTripsCount > 0
											? t("wrapped.section.cinemaDesc", {
													count: report.cinemaTripsCount,
												})
											: t("wrapped.section.cinemaEmpty")}
									</p>
								</div>
								<div className="cvh-wrapped-visual">
									{report.cinemaTrips.length === 0 ? (
										<div className="cvh-muted-box">
											<TicketIcon size={18} />
											<span>{t("wrapped.section.cinemaEmpty")}</span>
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

							{/* Row 3 (Left Story / Right Visual): Monthly Timeline */}
							<section className="cvh-wrapped-row">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">03</span>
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
													<span className="cvh-wrapped-month-count">
														{m.sessions > 0 ? m.sessions : ""}
													</span>
													<div className="cvh-wrapped-month-track">
														<div
															className="cvh-wrapped-month-fill"
															style={{
																height: `${m.sessions > 0 ? Math.max(12, pct) : 3}%`,
															}}
														/>
													</div>
													<span className="cvh-wrapped-month-label">
														{m.label}
													</span>
													{m.highlightItem?.posterUrl && (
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
													)}
												</div>
											);
										})}
									</div>
								</div>
							</section>

							{/* Row 4 (Reversed): Genre & Decade DNA */}
							<section className="cvh-wrapped-row is-reverse">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">04</span>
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
														<span className="cvh-muted">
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
														<span className="cvh-muted">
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

							{/* Row 5: Directors, Cast & Star Distribution */}
							<section className="cvh-wrapped-row">
								<div className="cvh-wrapped-story">
									<span className="cvh-panel-kicker">05</span>
									<h3>{t("wrapped.section.creators")}</h3>
									<p className="cvh-muted">
										{t("wrapped.section.creatorsDesc")}
									</p>
								</div>
								<div className="cvh-wrapped-visual cvh-wrapped-split-cards">
									<div className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("diary.sidebar.topDirectors")}
										</span>
										<div className="cvh-sidebar-list">
											{report.topDirectors.map((d, idx) => (
												<div
													key={d.name}
													className="cvh-sidebar-list-row"
												>
													<span className="cvh-sidebar-rank">
														#{idx + 1}
													</span>
													<span className="cvh-sidebar-name">
														{d.name}
													</span>
													<span className="cvh-badge">{d.count}</span>
												</div>
											))}
										</div>
										{report.topCast.length > 0 && (
											<div className="cvh-chip-list cvh-wrapped-cast-chips">
												{report.topCast.map((c) => (
													<span key={c.name} className="cvh-genre-tag">
														{c.name} ({c.count})
													</span>
												))}
											</div>
										)}
									</div>

									<div className="cvh-panel-box">
										<span className="cvh-panel-kicker">
											{t("diary.starDistribution")}
										</span>
										<div className="cvh-star-hist-bars">
											{report.ratingHistogram.map((b) => {
												const pct = Math.round((b.count / maxHist) * 100);
												return (
													<div
														key={b.bucket}
														className="cvh-star-hist-col"
													>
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
														<span className="cvh-star-hist-label">
															{b.bucket}★
														</span>
													</div>
												);
											})}
										</div>
									</div>
								</div>
							</section>

							{/* Row 6: Records Grid */}
							<section className="cvh-wrapped-records-section">
								<span className="cvh-panel-kicker">
									06 · {t("wrapped.section.records")}
								</span>
								<div className="cvh-wrapped-records-grid">
									{report.records.busiestMonth && (
										<div className="cvh-record-card">
											<span className="cvh-kpi-label">
												{t("wrapped.record.busiestMonth")}
											</span>
											<strong>{report.records.busiestMonth.label}</strong>
											<span className="cvh-muted">
												{t("diary.monthCount", {
													count: report.records.busiestMonth.count,
												})}
											</span>
										</div>
									)}
									{report.records.busiestDay && (
										<div className="cvh-record-card">
											<span className="cvh-kpi-label">
												{t("wrapped.record.busiestDay")}
											</span>
											<strong>{report.records.busiestDay.date}</strong>
											<span className="cvh-muted">
												{report.records.busiestDay.count}× ·{" "}
												{report.records.busiestDay.titles
													.slice(0, 2)
													.join(", ")}
											</span>
										</div>
									)}
									{report.records.longestStreakDays > 1 && (
										<div className="cvh-record-card">
											<span className="cvh-kpi-label">
												{t("wrapped.record.streak")}
											</span>
											<strong>
												{t("wrapped.record.streakDays", {
													count: report.records.longestStreakDays,
												})}
											</strong>
										</div>
									)}
									{report.records.oldest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.oldest!)}
										>
											<span className="cvh-kpi-label">
												{t("wrapped.record.oldest")}
											</span>
											<strong>{report.records.oldest.title}</strong>
											<span className="cvh-muted">
												{report.records.oldest.year}
											</span>
										</button>
									)}
									{report.records.newest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.newest!)}
										>
											<span className="cvh-kpi-label">
												{t("wrapped.record.newest")}
											</span>
											<strong>{report.records.newest.title}</strong>
											<span className="cvh-muted">
												{report.records.newest.year}
											</span>
										</button>
									)}
									{report.records.longest && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() => handleOpenItem(report.records.longest!)}
										>
											<span className="cvh-kpi-label">
												{t("wrapped.record.longest")}
											</span>
											<strong>{report.records.longest.title}</strong>
											<span className="cvh-muted">
												{t("card.runtimeMin", {
													min: report.records.longest.runtimeMin ?? 0,
												})}
											</span>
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
											<span className="cvh-kpi-label">
												{t("wrapped.record.mostRewatched")}
											</span>
											<strong>
												{report.records.mostRewatched.item.title}
											</strong>
											<span className="cvh-muted">
												{report.records.mostRewatched.count}×
											</span>
										</button>
									)}
									{report.records.firstWatch && (
										<button
											type="button"
											className="cvh-record-card is-clickable"
											onClick={() =>
												handleOpenItem(report.records.firstWatch!.item)
											}
										>
											<span className="cvh-kpi-label">
												{t("wrapped.record.firstWatch")}
											</span>
											<strong>
												{report.records.firstWatch.item.title}
											</strong>
											<span className="cvh-muted">
												{report.records.firstWatch.date}
											</span>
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
