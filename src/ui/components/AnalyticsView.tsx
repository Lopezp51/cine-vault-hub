import React, { useMemo, useState } from "react";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import {
	computeAnalyticsReport,
	type AnalyticsTabId,
} from "../../data/analytics";
import type { MediaFilterState } from "../../data/filterAndSort";
import { formatRating } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	BarChartIcon,
	MediaTypeIcon,
	StatusIcon,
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

function formatHours(totalMin: number): string {
	if (totalMin <= 0) return "0h";
	const h = Math.round(totalMin / 60);
	return `${h}h`;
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

	const report = useMemo(() => computeAnalyticsReport(items), [items]);

	const tabs: Array<{ id: AnalyticsTabId; label: string }> = [
		{ id: "overview", label: t("analytics.tab.overview") },
		{ id: "spending", label: t("analytics.tab.spending") },
		{ id: "watchlist", label: t("analytics.tab.watchlist") },
		{ id: "patterns", label: t("analytics.tab.patterns") },
	];

	const { overview, spending, watchlist, patterns } = report;
	const maxHist = Math.max(1, ...overview.ratingHistogram.map((b) => b.count));
	const maxDecade = Math.max(1, ...overview.byDecade.map((d) => d.count));

	return (
		<div className="cvh-analytics">
			<header className="cvh-analytics-header">
				<div>
					<div className="cvh-triage-title-row">
						<BarChartIcon size={18} className="cvh-accent-icon" />
						<h2 className="cvh-section-heading">{t("analytics.title")}</h2>
					</div>
					<p className="cvh-muted">{t("analytics.subtitle")}</p>
				</div>
				<div className="cvh-diary-header-actions">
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

			{/* TAB 1: OVERVIEW */}
			{subTab === "overview" && (
				<div className="cvh-analytics-body">
					<div className="cvh-analytics-kpi-row">
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({})}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.totalTitles")}
							</span>
							<strong className="cvh-kpi-value">{overview.totalItems}</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ status: "Assistido" })}
						>
							<span className="cvh-kpi-label">{t("analytics.overview.watched")}</span>
							<strong className="cvh-kpi-value">{overview.watchedCount}</strong>
						</button>
						<div className="cvh-analytics-kpi">
							<span className="cvh-kpi-label">
								{t("analytics.overview.watchTime")}
							</span>
							<strong className="cvh-kpi-value">
								{formatHours(overview.totalRuntimeMin)}
							</strong>
						</div>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable is-cinema-kpi"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ onlyCinema: true })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.cinemaTrips")}
							</span>
							<strong className="cvh-kpi-value">{overview.cinemaCount}</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ sortBy: "rating_desc" })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.avgRating")}
							</span>
							<strong className="cvh-kpi-value cvh-kpi-accent">
								{overview.avgRating !== null
									? formatRating(overview.avgRating, settings.ratingDisplayMode)
									: "—"}
							</strong>
						</button>
						<button
							type="button"
							className="cvh-analytics-kpi is-clickable"
							title={t("analytics.clickToFilter")}
							onClick={() => onApplyLibraryFilter({ sortBy: "rewatches" })}
						>
							<span className="cvh-kpi-label">
								{t("analytics.overview.rewatches")}
							</span>
							<strong className="cvh-kpi-value">{overview.totalRewatches}</strong>
						</button>
					</div>

					<div className="cvh-analytics-grid">
						{/* By Status */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.overview.byStatus")}
							</span>
							<div className="cvh-rank-bars">
								{overview.byStatus.map((row) => (
									<button
										key={row.status}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() =>
											onApplyLibraryFilter({ status: row.status })
										}
									>
										<div className="cvh-rank-bar-row">
											<span className="cvh-inline-icon-label">
												<StatusIcon status={row.status} size={12} />
												<span>{statusLabel(row.status)}</span>
											</span>
											<span className="cvh-muted">
												{row.count} ({row.pct}%)
											</span>
										</div>
										<div className="cvh-progress-track">
											<div
												className="cvh-progress-fill"
												style={{ width: `${Math.max(4, row.pct)}%` }}
											/>
										</div>
									</button>
								))}
							</div>
						</section>

						{/* By Media Type */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.overview.byType")}
							</span>
							<div className="cvh-rank-bars">
								{overview.byType.map((row) => (
									<button
										key={row.type}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() => onApplyLibraryFilter({ type: row.type })}
									>
										<div className="cvh-rank-bar-row">
											<span className="cvh-inline-icon-label">
												<MediaTypeIcon type={row.type} size={12} />
												<span>{mediaTypeLabel(row.type)}</span>
											</span>
											<span className="cvh-muted">
												{row.count} ({row.pct}%)
											</span>
										</div>
										<div className="cvh-progress-track">
											<div
												className="cvh-progress-fill"
												style={{ width: `${Math.max(4, row.pct)}%` }}
											/>
										</div>
									</button>
								))}
							</div>

							{/* Star Distribution */}
							<div className="cvh-analytics-subblock">
								<span className="cvh-panel-kicker">
									{t("analytics.overview.ratingDist")}
								</span>
								<div className="cvh-star-hist-bars">
									{overview.ratingHistogram.map((b) => {
										const pct = Math.round((b.count / maxHist) * 100);
										return (
											<button
												key={b.bucket}
												type="button"
												className="cvh-star-hist-col cvh-star-hist-btn"
												title={t("analytics.clickToFilter")}
												onClick={() =>
													onApplyLibraryFilter({
														minRating: b.bucket * 2 - 1,
														sortBy: "rating_desc",
													})
												}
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
											</button>
										);
									})}
								</div>
							</div>
						</section>

						{/* Top Genres */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.overview.topGenres")}
							</span>
							<div className="cvh-rank-bars">
								{overview.topGenres.map((g) => {
									const pct = Math.round(
										(g.count / Math.max(1, overview.topGenres[0]?.count ?? 1)) *
											100
									);
									return (
										<button
											key={g.name}
											type="button"
											className="cvh-rank-bar-btn"
											title={t("analytics.clickToFilter")}
											onClick={() => onApplyLibraryFilter({ genre: g.name })}
										>
											<div className="cvh-rank-bar-row">
												<span>{g.name}</span>
												<span className="cvh-muted">
													{g.count}
													{g.avgRating !== null
														? ` · ${formatRating(g.avgRating, settings.ratingDisplayMode)}`
														: ""}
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

						{/* Top Directors & Decades */}
						<section className="cvh-panel-box">
							<span className="cvh-panel-kicker">
								{t("analytics.overview.topDirectors")}
							</span>
							<div className="cvh-sidebar-list">
								{overview.topDirectors.map((d, idx) => (
									<button
										key={d.name}
										type="button"
										className="cvh-sidebar-list-row cvh-row-btn"
										title={t("analytics.clickToFilter")}
										onClick={() =>
											onApplyLibraryFilter({ searchQuery: d.name })
										}
									>
										<span className="cvh-sidebar-rank">#{idx + 1}</span>
										<span className="cvh-sidebar-name">{d.name}</span>
										<span className="cvh-muted">
											{d.avgRating !== null
												? formatRating(
														d.avgRating,
														settings.ratingDisplayMode
													)
												: ""}
										</span>
										<span className="cvh-badge">{d.count}</span>
									</button>
								))}
							</div>

							{overview.byDecade.length > 0 && (
								<div className="cvh-analytics-subblock">
									<span className="cvh-panel-kicker">
										{t("analytics.overview.byDecade")}
									</span>
									<div className="cvh-decade-bars">
										{overview.byDecade.map((dec) => {
											const pct = Math.round((dec.count / maxDecade) * 100);
											return (
												<button
													key={dec.decade}
													type="button"
													className="cvh-month-bar-btn"
													title={t("analytics.clickToFilter")}
													onClick={() =>
														onApplyLibraryFilter({
															decade: dec.decade,
														})
													}
												>
													<span className="cvh-month-bar-count">
														{dec.count}
													</span>
													<span className="cvh-month-bar-track">
														<span
															className="cvh-month-bar-fill"
															style={{
																height: `${Math.max(12, pct)}%`,
															}}
														/>
													</span>
													<span className="cvh-month-bar-label">
														{dec.decade}
													</span>
												</button>
											);
										})}
									</div>
								</div>
							)}
						</section>
					</div>
				</div>
			)}

			{/* TAB 2: SPENDING & PHYSICAL MEDIA */}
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
							onClick={() =>
								onApplyLibraryFilter({ onlyOwnedUnwatched: true })
							}
						>
							<span className="cvh-kpi-label">
								{t("analytics.spending.unwatchedOwned")}
							</span>
							<strong className="cvh-kpi-value">
								{spending.unwatchedOwnedItems.length}
							</strong>
							{spending.unwatchedOwnedValue > 0 && (
								<span className="cvh-muted">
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
								<div className="cvh-rank-bars">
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
													<span>{f.format}</span>
													<span className="cvh-muted">
														{f.count}×
														{f.totalSpent > 0
															? ` · ${formatMoney(f.totalSpent)}`
															: ""}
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
									<div className="cvh-sidebar-list">
										{spending.byStore.map((s) => (
											<button
												key={s.store}
												type="button"
												className="cvh-sidebar-list-row cvh-row-btn"
												title={t("analytics.clickToFilter")}
												onClick={() =>
													onApplyLibraryFilter({ searchQuery: s.store })
												}
											>
												<span className="cvh-sidebar-name">{s.store}</span>
												<span className="cvh-muted">
													{formatMoney(s.totalSpent)}
												</span>
												<span className="cvh-badge">{s.count}</span>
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
									<div className="cvh-sidebar-list">
										{spending.bestValueItems.map((entry, idx) => (
											<button
												key={entry.item.id}
												type="button"
												className="cvh-sidebar-list-row cvh-row-btn"
												onClick={() => onSelectItem(entry.item)}
											>
												<span className="cvh-sidebar-rank">#{idx + 1}</span>
												<span className="cvh-sidebar-name">
													{entry.item.title}
												</span>
												<span className="cvh-muted">{entry.hours}h</span>
												<span className="cvh-badge">
													{t("analytics.spending.perHour", {
														value: formatMoney(entry.costPerHour),
													})}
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
									<div className="cvh-sidebar-list">
										{spending.unwatchedOwnedItems.slice(0, 8).map((item) => (
											<button
												key={item.id}
												type="button"
												className="cvh-sidebar-list-row cvh-row-btn"
												onClick={() => onSelectItem(item)}
											>
												<span className="cvh-sidebar-name">
													{item.title}
												</span>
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
											</button>
										))}
									</div>
								</section>
							)}
						</div>
					)}
				</div>
			)}

			{/* TAB 3: WATCHLIST HEALTH */}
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
							<span className="cvh-muted">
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
								<div className="cvh-rank-bars">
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
														<span>
															{t(`analytics.bucket.${b.bucket}`)}
														</span>
														<span className="cvh-muted">
															{b.count} ({pct}%)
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
								<div className="cvh-rank-bars">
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
													<span>{g.name}</span>
													<span className="cvh-muted">{g.count}</span>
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

			{/* TAB 4: COMPLETION VS DROP & PATTERNS */}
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
							<span className="cvh-muted">
								<TicketIcon size={11} /> {patterns.cinemaSessionsCount}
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
											<span className="cvh-kpi-label">
												<TicketIcon size={12} />{" "}
												{t("analytics.patterns.inCinema")}
											</span>
											<strong className="cvh-kpi-value cvh-kpi-accent">
												{patterns.avgRatingCinema !== null
													? formatRating(
															patterns.avgRatingCinema,
															settings.ratingDisplayMode
														)
													: "—"}
											</strong>
										</button>
										<div className="cvh-compare-tile">
											<span className="cvh-kpi-label">
												{t("analytics.patterns.atHome")}
											</span>
											<strong className="cvh-kpi-value">
												{patterns.avgRatingHome !== null
													? formatRating(
															patterns.avgRatingHome,
															settings.ratingDisplayMode
														)
													: "—"}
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
							<div className="cvh-rank-bars">
								{patterns.completionByType.map((row) => (
									<button
										key={row.type}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() => onApplyLibraryFilter({ type: row.type })}
									>
										<div className="cvh-rank-bar-row">
											<span className="cvh-inline-icon-label">
												<MediaTypeIcon type={row.type} size={12} />
												<span>{mediaTypeLabel(row.type)}</span>
											</span>
											<span className="cvh-muted">
												{t("analytics.patterns.watchedVsDropped", {
													watched: row.watched,
													dropped: row.dropped,
												})}{" "}
												· <strong>{row.rate}%</strong>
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
							<div className="cvh-rank-bars">
								{patterns.completionByGenre.map((row) => (
									<button
										key={row.genre}
										type="button"
										className="cvh-rank-bar-btn"
										title={t("analytics.clickToFilter")}
										onClick={() => onApplyLibraryFilter({ genre: row.genre })}
									>
										<div className="cvh-rank-bar-row">
											<span>{row.genre}</span>
											<span className="cvh-muted">
												{t("analytics.patterns.watchedVsDropped", {
													watched: row.watched,
													dropped: row.dropped,
												})}{" "}
												· <strong>{row.rate}%</strong>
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
								<div className="cvh-rank-bars">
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
												<span>{fr.name}</span>
												<span className="cvh-muted">
													{fr.watched}/{fr.total} ({fr.pct}%)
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
