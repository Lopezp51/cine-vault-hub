import React, { useEffect, useMemo, useRef, useState } from "react";
import {
	CONCRETE_MEDIA_TYPES,
	isEpisodicType,
	type MediaItem,
	type MediaTypeId,
	type RatingDisplayMode,
} from "../../types/media";
import {
	buildShowcaseData,
	computeMediaProgressPercent,
	pickWatchlistSuggestion,
	type PodiumMode,
} from "../../data/showcase";
import type { MediaFilterState } from "../../data/filterAndSort";
import { CATEGORY_THEME_PALETTES } from "../../data/categoryTheme";
import { formatAverageRating, formatStarGlyphs } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	HeartIcon,
	MediaTypeIcon,
	RefreshIcon,
	ShuffleIcon,
	StatusIcon,
	TicketIcon,
} from "../icons/MediaIcons";
import { RatingBadge } from "./RatingControl";

export interface ShowcaseViewProps {
	items: MediaItem[];
	ratingDisplayMode: RatingDisplayMode;
	onSelectItem: (item: MediaItem) => void;
	onExploreGenre: (genre: string) => void;
	onOpenLibraryFilter?: (patch: Partial<MediaFilterState>) => void;
	onOpenDiary?: () => void;
	onOpenAnalytics?: () => void;
}

function formatShortDate(iso: string | undefined, locale: string): string {
	if (!iso) return "";
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
	if (!m) return iso;
	const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
	try {
		return new Intl.DateTimeFormat(locale, {
			day: "2-digit",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		}).format(dt);
	} catch {
		return iso.slice(0, 10);
	}
}

function createInitialSessionSeed(): number {
	return (Math.floor(Date.now() / 1000) % 99991) + 1;
}

export const ShowcaseView: React.FC<ShowcaseViewProps> = ({
	items,
	ratingDisplayMode,
	onSelectItem,
	onExploreGenre,
	onOpenLibraryFilter,
	onOpenDiary,
	onOpenAnalytics,
}) => {
	const { t, locale, mediaTypeLabel, statusLabel } = useI18n();
	const [heroIndex, setHeroIndex] = useState(0);
	const [podiumMode, setPodiumMode] = useState<PodiumMode>("recent_top");
	const [podiumSeed, setPodiumSeed] = useState(0);
	const [hallSeed, setHallSeed] = useState<number>(createInitialSessionSeed);
	const [hallAutoScroll, setHallAutoScroll] = useState<boolean>(() => {
		if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
			return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		}
		return true;
	});
	const [pickerType, setPickerType] = useState<MediaTypeId>("all");
	const [pickedItem, setPickedItem] = useState<MediaItem | null>(null);

	const recentTrackRef = useRef<HTMLDivElement | null>(null);
	const hallTrackRef = useRef<HTMLDivElement | null>(null);
	const hallPausedRef = useRef(false);

	const initialData = useMemo(
		() => buildShowcaseData(items, podiumMode, undefined, { podiumSeed, hallSeed }),
		[items, podiumMode, podiumSeed, hallSeed]
	);

	const safeHeroIdx =
		initialData.heroCandidates.length > 0
			? ((heroIndex % initialData.heroCandidates.length) +
					initialData.heroCandidates.length) %
				initialData.heroCandidates.length
			: 0;
	const heroItem = initialData.heroCandidates[safeHeroIdx] ?? null;

	const data = useMemo(
		() => buildShowcaseData(items, podiumMode, heroItem?.id, { podiumSeed, hallSeed }),
		[items, podiumMode, heroItem?.id, podiumSeed, hallSeed]
	);

	const hallLoopEnabled = data.hallOfFame.length >= 6;
	const hallRenderItems = useMemo(
		() => (hallLoopEnabled ? [...data.hallOfFame, ...data.hallOfFame] : data.hallOfFame),
		[data.hallOfFame, hallLoopEnabled]
	);

	// Smooth auto-scroll carousel for Hall of Fame (pauses immediately on hover/focus)
	useEffect(() => {
		const track = hallTrackRef.current;
		if (!track || !hallAutoScroll || data.hallOfFame.length < 4) return;

		let rafId = 0;
		let lastTs = 0;
		let carry = 0;
		const pxPerSec = 30;

		const tick = (ts: number): void => {
			if (!lastTs) lastTs = ts;
			const dt = Math.min(64, ts - lastTs);
			lastTs = ts;

			if (!hallPausedRef.current) {
				const maxScroll = track.scrollWidth - track.clientWidth;
				if (maxScroll > 4) {
					carry += (pxPerSec * dt) / 1000;
					if (carry >= 1) {
						const step = Math.floor(carry);
						carry -= step;
						const nextLeft = track.scrollLeft + step;
						if (hallLoopEnabled) {
							const half = track.scrollWidth / 2;
							track.scrollLeft = nextLeft >= half ? nextLeft - half : nextLeft;
						} else {
							track.scrollLeft = nextLeft >= maxScroll ? 0 : nextLeft;
						}
					}
				}
			}

			rafId = window.requestAnimationFrame(tick);
		};

		rafId = window.requestAnimationFrame(tick);
		return () => window.cancelAnimationFrame(rafId);
	}, [hallAutoScroll, hallLoopEnabled, data.hallOfFame.length, hallSeed]);

	const scrollTrackBy = (
		ref: React.RefObject<HTMLDivElement | null>,
		direction: -1 | 1
	): void => {
		const el = ref.current;
		if (!el) return;
		const delta = Math.max(260, Math.round(el.clientWidth * 0.65)) * direction;
		el.scrollBy({ left: delta, behavior: "smooth" });
	};

	const handleRollPicker = (): void => {
		const next = pickWatchlistSuggestion(items, pickerType, pickedItem?.id);
		setPickedItem(next);
	};

	const handleShufflePodium = (): void => {
		setPodiumSeed((prev) => (prev === 0 ? createInitialSessionSeed() : prev + 7919));
	};

	const handleShuffleHall = (): void => {
		setHallSeed((prev) => prev + 104729);
		if (hallTrackRef.current) {
			hallTrackRef.current.scrollLeft = 0;
		}
	};

	const watchlistCountForPicker = useMemo(
		() =>
			items.filter(
				(i) =>
					i.status === "Watchlist" &&
					(pickerType === "all" || i.type === pickerType)
			).length,
		[items, pickerType]
	);

	const heroBackdrop = heroItem?.backdropUrl ?? heroItem?.posterUrl ?? null;
	const heroPalette = heroItem
		? CATEGORY_THEME_PALETTES[heroItem.type]
		: CATEGORY_THEME_PALETTES.filme;

	const renderCompactStars = (rating?: number): React.ReactNode => {
		if (rating === undefined) return null;
		if (ratingDisplayMode === "ten") {
			return <span className="cvh-poster-stars">{rating}/10</span>;
		}
		return <span className="cvh-poster-stars">{formatStarGlyphs(rating)}</span>;
	};

	const podiumWindowLabel =
		data.podiumRecentWindow === "6m"
			? t("showcase.podium.window6m")
			: data.podiumRecentWindow === "12m"
				? t("showcase.podium.window12m")
				: t("showcase.podium.windowRecent");

	return (
		<div className="cvh-showcase">
			{/* 1. Hero / Spotlight + Interactive KPIs */}
			{heroItem && (
				<section className="cvh-hero-layout">
					<div
						className="cvh-hero-card"
						style={{
							backgroundImage: heroBackdrop
								? `linear-gradient(95deg, rgba(13,14,19,0.95) 0%, rgba(13,14,19,0.78) 54%, rgba(13,14,19,0.34) 100%), url("${heroBackdrop}")`
								: `radial-gradient(circle at 82% 28%, ${heroPalette.accent}33 0%, transparent 58%), linear-gradient(125deg, #16171d 0%, var(--background-secondary) 72%)`,
						}}
					>
						<div className="cvh-hero-content">
							<div className="cvh-hero-eyebrow">
								<span className="cvh-hero-tag">{t("showcase.hero.spotlight")}</span>
								<span className="cvh-hero-meta-chip">
									<MediaTypeIcon type={heroItem.type} size={13} />
									{mediaTypeLabel(heroItem.type)}
								</span>
								{heroItem.year && (
									<span className="cvh-hero-meta-chip">{heroItem.year}</span>
								)}
								{heroItem.runtimeMin && (
									<span className="cvh-hero-meta-chip">
										{t("card.runtimeMin", { min: heroItem.runtimeMin })}
									</span>
								)}
							</div>

							<h2 className="cvh-hero-title">{heroItem.title}</h2>

							{heroItem.tagline && (
								<p className="cvh-hero-tagline">“{heroItem.tagline}”</p>
							)}
							{heroItem.overview && (
								<p className="cvh-hero-overview">{heroItem.overview}</p>
							)}

							<div className="cvh-hero-meta-row">
								<span className="cvh-hero-status">
									<StatusIcon status={heroItem.status} size={12} />
									{statusLabel(heroItem.status)}
								</span>
								{heroItem.rating !== undefined && (
									<RatingBadge
										rating={heroItem.rating}
										mode={ratingDisplayMode}
										compact
									/>
								)}
								{heroItem.seenInCinema && (
									<span className="cvh-pill cvh-pill-cinema">
										<TicketIcon size={11} />
										{heroItem.cinemaFormat || t("cinema.badge")}
									</span>
								)}
								{heroItem.directors.length > 0 && (
									<span className="cvh-hero-director">
										{t("detail.directedBy", {
											names: heroItem.directors.slice(0, 2).join(", "),
										})}
									</span>
								)}
							</div>

							{heroItem.genres.length > 0 && (
								<div className="cvh-hero-genres">
									{heroItem.genres.slice(0, 4).map((g) => (
										<span key={g} className="cvh-hero-genre-chip">
											{g}
										</span>
									))}
								</div>
							)}

							<div className="cvh-hero-actions">
								<button
									type="button"
									className="cvh-btn-primary"
									onClick={() => onSelectItem(heroItem)}
								>
									{t("showcase.hero.open")}
								</button>

								{data.heroCandidates.length > 1 && (
									<div className="cvh-hero-nav" role="group">
										<button
											type="button"
											className="cvh-hero-arrow"
											aria-label={t("toolbar.back")}
											onClick={() => setHeroIndex((prev) => prev - 1)}
										>
											<ChevronLeftIcon size={13} />
										</button>
										<div className="cvh-hero-dots" role="tablist">
											{data.heroCandidates.map((cand, idx) => (
												<button
													key={cand.id}
													type="button"
													className={`cvh-hero-dot ${idx === safeHeroIdx ? "is-active" : ""}`}
													title={cand.title}
													onClick={() => setHeroIndex(idx)}
												/>
											))}
										</div>
										<button
											type="button"
											className="cvh-hero-arrow"
											aria-label={t("toolbar.forward")}
											onClick={() => setHeroIndex((prev) => prev + 1)}
										>
											<ChevronRightIcon size={13} />
										</button>
									</div>
								)}
							</div>
						</div>

						<div
							className="cvh-hero-poster"
							onClick={() => onSelectItem(heroItem)}
						>
							{heroItem.posterUrl ? (
								<img
									src={heroItem.posterUrl}
									alt={heroItem.title}
									className="cvh-card-img"
								/>
							) : (
								<div
									className="cvh-poster-fallback"
									style={{
										background: `radial-gradient(circle at 30% 18%, ${heroPalette.accent}38 0%, transparent 62%), linear-gradient(165deg, #1b1c22 0%, #101116 100%)`,
									}}
								>
									<div className="cvh-poster-fallback-frame">
										<span className="cvh-poster-fallback-kicker">
											<MediaTypeIcon type={heroItem.type} size={12} />
											<span>{mediaTypeLabel(heroItem.type)}</span>
										</span>
										<span className="cvh-poster-fallback-title">
											{heroItem.title}
										</span>
										<span className="cvh-poster-fallback-foot">
											{heroItem.year ?? ""}
										</span>
									</div>
								</div>
							)}
						</div>
					</div>

					<aside className="cvh-kpi-stack">
						<button
							type="button"
							className="cvh-kpi-card"
							onClick={() => onOpenLibraryFilter?.({})}
						>
							<span className="cvh-kpi-label">{t("showcase.kpi.total")}</span>
							<strong className="cvh-kpi-value">{data.kpis.total}</strong>
						</button>
						<button
							type="button"
							className="cvh-kpi-card"
							onClick={() => onOpenLibraryFilter?.({ status: "Assistido" })}
						>
							<span className="cvh-kpi-label">{t("showcase.kpi.watched")}</span>
							<strong className="cvh-kpi-value">{data.kpis.watched}</strong>
						</button>
						<button
							type="button"
							className="cvh-kpi-card"
							onClick={() => onOpenLibraryFilter?.({ status: "Watchlist" })}
						>
							<span className="cvh-kpi-label">{t("showcase.kpi.watchlist")}</span>
							<strong className="cvh-kpi-value">{data.kpis.watchlist}</strong>
						</button>
						<button
							type="button"
							className="cvh-kpi-card"
							onClick={() => onOpenAnalytics?.()}
						>
							<span className="cvh-kpi-label">{t("showcase.kpi.avgRating")}</span>
							<strong className="cvh-kpi-value">
								{formatAverageRating(data.kpis.avgRating, ratingDisplayMode, 2)}
							</strong>
						</button>
					</aside>
				</section>
			)}

			{/* 2. In Progress widescreen 16:9 capsules */}
			{data.inProgress.length > 0 && (
				<section className="cvh-section">
					<div className="cvh-section-header">
						<div className="cvh-section-title-group">
							<h3 className="cvh-section-title">{t("showcase.inProgress.title")}</h3>
							<span className="cvh-section-count">{data.inProgress.length}</span>
						</div>
					</div>
					<div className="cvh-capsules-grid">
						{data.inProgress.map((item) => {
							const pct = isEpisodicType(item.type)
								? computeMediaProgressPercent(item)
								: null;
							const art = item.backdropUrl ?? item.posterUrl;
							const pal = CATEGORY_THEME_PALETTES[item.type];
							return (
								<article
									key={item.id}
									className="cvh-capsule"
									role="button"
									tabIndex={0}
									onClick={() => onSelectItem(item)}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											onSelectItem(item);
										}
									}}
									style={{
										backgroundImage: art
											? `linear-gradient(180deg, rgba(14,14,18,0.18) 0%, rgba(14,14,18,0.9) 100%), url("${art}")`
											: `linear-gradient(135deg, ${pal.accent}44 0%, var(--background-secondary) 100%)`,
									}}
								>
									<div className="cvh-capsule-top">
										<span className="cvh-capsule-type">
											<MediaTypeIcon type={item.type} size={12} />
											{mediaTypeLabel(item.type)}
										</span>
										{item.episodesTotal ? (
											<span className="cvh-capsule-ep">
												{t("card.epProgress", {
													watched: item.episodesWatched ?? 0,
													total: item.episodesTotal,
												})}
											</span>
										) : null}
									</div>
									<div className="cvh-capsule-bottom">
										<strong className="cvh-capsule-title">{item.title}</strong>
										{pct !== null && (
											<div className="cvh-progress-track">
												<div
													className="cvh-progress-fill"
													style={{ width: `${pct}%` }}
												/>
											</div>
										)}
									</div>
								</article>
							);
						})}
					</div>
				</section>
			)}

			{/* 3. Dynamic Podium Top 5 Bento + Full-width #6-#10 with Mini-Posters */}
			<section className="cvh-section">
				<div className="cvh-section-header">
					<div className="cvh-section-title-group">
						<h3 className="cvh-section-title">{t("showcase.podium.title")}</h3>
						{podiumMode === "recent_top" && data.podiumTop5.length > 0 && (
							<span className="cvh-section-pill">{podiumWindowLabel}</span>
						)}
					</div>

					<div className="cvh-section-controls">
						{data.podiumHasTies && (
							<button
								type="button"
								className="cvh-showcase-action-btn"
								title={t("showcase.podium.shuffleTip")}
								onClick={handleShufflePodium}
							>
								<RefreshIcon size={13} />
								<span>{t("showcase.podium.shuffle")}</span>
							</button>
						)}
						<div className="cvh-segmented-sm" role="tablist">
							<button
								type="button"
								role="tab"
								aria-selected={podiumMode === "recent_top"}
								className={`cvh-seg-btn ${podiumMode === "recent_top" ? "is-active" : ""}`}
								onClick={() => {
									setPodiumMode("recent_top");
									setPodiumSeed(0);
								}}
							>
								{t("showcase.podium.recentTop")}
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={podiumMode === "top_rated"}
								className={`cvh-seg-btn ${podiumMode === "top_rated" ? "is-active" : ""}`}
								onClick={() => {
									setPodiumMode("top_rated");
									setPodiumSeed(0);
								}}
							>
								{t("showcase.podium.topRated")}
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={podiumMode === "most_rewatched"}
								className={`cvh-seg-btn ${podiumMode === "most_rewatched" ? "is-active" : ""}`}
								onClick={() => {
									setPodiumMode("most_rewatched");
									setPodiumSeed(0);
								}}
							>
								{t("showcase.podium.mostRewatched")}
							</button>
						</div>
					</div>
				</div>

				{data.podiumTop5.length === 0 ? (
					<p className="cvh-muted-box">{t("showcase.podium.empty")}</p>
				) : (
					<>
						<div className="cvh-podium-bento">
							{data.podiumTop5.map((item, index) => {
								const rank = index + 1;
								const art = item.backdropUrl ?? item.posterUrl;
								const isPosterFallback = !item.backdropUrl && Boolean(item.posterUrl);
								const pal = CATEGORY_THEME_PALETTES[item.type];
								return (
									<article
										key={item.id}
										className={`cvh-podium-card ${rank === 1 ? "is-first" : ""}`}
										role="button"
										tabIndex={0}
										onClick={() => onSelectItem(item)}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												onSelectItem(item);
											}
										}}
										style={{
											backgroundImage: art
												? `linear-gradient(180deg, rgba(14,14,18,0.16) 0%, rgba(14,14,18,0.92) 100%), url("${art}")`
												: `radial-gradient(circle at 85% 20%, ${pal.accent}36 0%, transparent 62%), linear-gradient(155deg, var(--background-secondary) 0%, #121318 100%)`,
											backgroundPosition: isPosterFallback
												? "center 22%"
												: "center center",
										}}
									>
										<div className="cvh-podium-head">
											<span
												className={`cvh-rank-badge ${rank <= 3 ? `is-medal-${rank}` : ""}`}
											>
												#{rank}
											</span>
											<div className="cvh-podium-head-right">
												{item.seenInCinema && (
													<span
														className="cvh-pill cvh-pill-cinema"
														title={item.cinemaFormat || t("cinema.badge")}
													>
														<TicketIcon size={10} />
													</span>
												)}
												{item.favorite && (
													<span className="cvh-fav-indicator">
														<HeartIcon filled size={14} />
													</span>
												)}
											</div>
										</div>
										<div className="cvh-podium-foot">
											<strong className="cvh-podium-title">{item.title}</strong>
											{rank === 1 && item.directors.length > 0 && (
												<span className="cvh-podium-director">
													{item.directors.slice(0, 2).join(", ")}
												</span>
											)}
											<div className="cvh-podium-meta">
												{item.year && <span>{item.year}</span>}
												<span>{mediaTypeLabel(item.type)}</span>
												{podiumMode === "recent_top" && item.lastWatched && (
													<span className="cvh-podium-date">
														{formatShortDate(item.lastWatched, locale)}
													</span>
												)}
												{podiumMode === "most_rewatched" ? (
													<span className="cvh-poster-stars">
														{t("card.rewatchBadge", {
															count: item.watchCount,
														})}
													</span>
												) : (
													renderCompactStars(item.rating)
												)}
											</div>
										</div>
									</article>
								);
							})}
						</div>

						{data.podiumExtra.length > 0 && (
							<div className="cvh-podium-extra">
								<span className="cvh-extra-label">
									{t("showcase.podium.alsoGreat")}
								</span>
								<div className="cvh-podium-strip">
									{data.podiumExtra.map((item, idx) => (
										<button
											key={item.id}
											type="button"
											className="cvh-podium-mini"
											onClick={() => onSelectItem(item)}
										>
											<span className="cvh-mini-rank">#{idx + 6}</span>
											<span className="cvh-mini-thumb">
												{item.posterUrl ? (
													<img
														src={item.posterUrl}
														alt=""
														loading="lazy"
														className="cvh-card-img"
													/>
												) : (
													<MediaTypeIcon type={item.type} size={12} />
												)}
											</span>
											<span className="cvh-mini-body">
												<span className="cvh-mini-title">{item.title}</span>
												<span className="cvh-mini-sub">
													{item.year ?? mediaTypeLabel(item.type)}
												</span>
											</span>
											{podiumMode === "most_rewatched" ? (
												<span className="cvh-poster-stars">
													{t("card.rewatchBadge", {
														count: item.watchCount,
													})}
												</span>
											) : (
												renderCompactStars(item.rating)
											)}
										</button>
									))}
								</div>
							</div>
						)}
					</>
				)}
			</section>

			{/* 4. Recently Watched — Full-Width Rich Poster Strip */}
			<section className="cvh-section">
				<div className="cvh-section-header">
					<div className="cvh-section-title-group">
						<h3 className="cvh-section-title">{t("showcase.recent.title")}</h3>
						{data.recentWatched.length > 0 && (
							<span className="cvh-section-count">
								{data.recentWatched.length}
							</span>
						)}
					</div>
					<div className="cvh-section-controls">
						{data.recentWatched.length > 4 && (
							<div className="cvh-carousel-arrows" role="group">
								<button
									type="button"
									className="cvh-carousel-arrow"
									aria-label={t("toolbar.back")}
									onClick={() => scrollTrackBy(recentTrackRef, -1)}
								>
									<ChevronLeftIcon size={14} />
								</button>
								<button
									type="button"
									className="cvh-carousel-arrow"
									aria-label={t("toolbar.forward")}
									onClick={() => scrollTrackBy(recentTrackRef, 1)}
								>
									<ChevronRightIcon size={14} />
								</button>
							</div>
						)}
						{onOpenDiary && (
							<button
								type="button"
								className="cvh-showcase-action-btn"
								onClick={onOpenDiary}
							>
								<span>{t("showcase.recent.openDiary")}</span>
								<ChevronRightIcon size={13} />
							</button>
						)}
					</div>
				</div>

				{data.recentWatched.length === 0 ? (
					<p className="cvh-muted-box">{t("showcase.recent.empty")}</p>
				) : (
					<div className="cvh-recent-strip" ref={recentTrackRef}>
						{data.recentWatched.map((item) => {
							const pal = CATEGORY_THEME_PALETTES[item.type];
							return (
								<button
									key={item.id}
									type="button"
									className="cvh-recent-card"
									onClick={() => onSelectItem(item)}
								>
									<div className="cvh-recent-poster">
										{item.posterUrl ? (
											<img
												src={item.posterUrl}
												alt={item.title}
												loading="lazy"
												className="cvh-card-img"
											/>
										) : (
											<div
												className="cvh-poster-fallback"
												style={{
													background: `radial-gradient(circle at 30% 18%, ${pal.accent}30 0%, transparent 62%), linear-gradient(165deg, var(--background-secondary) 0%, #111216 100%)`,
												}}
											>
												<div className="cvh-poster-fallback-frame">
													<span className="cvh-poster-fallback-kicker">
														<MediaTypeIcon type={item.type} size={12} />
														<span>{mediaTypeLabel(item.type)}</span>
													</span>
													<span className="cvh-poster-fallback-title">
														{item.title}
													</span>
													<span className="cvh-poster-fallback-foot">
														{item.year ?? ""}
													</span>
												</div>
											</div>
										)}

										{item.lastWatched && (
											<span className="cvh-recent-date-chip">
												{formatShortDate(item.lastWatched, locale)}
											</span>
										)}
										{item.favorite && (
											<span className="cvh-hall-fav">
												<HeartIcon filled size={12} />
											</span>
										)}
										{(item.seenInCinema || item.watchCount > 1) && (
											<div className="cvh-poster-bottom-badges">
												{item.watchCount > 1 && (
													<span className="cvh-pill cvh-pill-owned">
														{t("card.rewatchBadge", {
															count: item.watchCount,
														})}
													</span>
												)}
												{item.seenInCinema && (
													<span className="cvh-pill cvh-pill-cinema">
														<TicketIcon size={10} />
														{item.cinemaFormat || t("cinema.badge")}
													</span>
												)}
											</div>
										)}
									</div>
									<div className="cvh-hall-meta">
										<span className="cvh-hall-title" title={item.title}>
											{item.title}
										</span>
										<div className="cvh-poster-foot-row">
											<span className="cvh-card-sub">
												{item.year ?? mediaTypeLabel(item.type)}
											</span>
											{renderCompactStars(item.rating)}
										</div>
									</div>
								</button>
							);
						})}
					</div>
				)}
			</section>

			{/* 5. Explore by Genre — Full-Width Cinematic 4x2 Gallery (100% unique backdrops) */}
			{data.genreTiles.length > 0 && (
				<section className="cvh-section">
					<div className="cvh-section-header">
						<div className="cvh-section-title-group">
							<h3 className="cvh-section-title">{t("showcase.genres.title")}</h3>
							<span className="cvh-section-count">{data.genreTiles.length}</span>
						</div>
					</div>
					<div className="cvh-genre-gallery">
						{data.genreTiles.map((tile) => {
							const bg = tile.backdropUrl ?? tile.posterUrl;
							const isPosterOnly = !tile.backdropUrl && Boolean(tile.posterUrl);
							const pal = CATEGORY_THEME_PALETTES[tile.sampleType];
							return (
								<button
									key={tile.genre}
									type="button"
									className="cvh-genre-tile"
									onClick={() => onExploreGenre(tile.genre)}
								>
									<span
										className="cvh-genre-tile-bg"
										style={{
											backgroundImage: bg
												? `url("${bg}")`
												: `radial-gradient(circle at 80% 20%, ${pal.accent}42 0%, transparent 65%), linear-gradient(155deg, var(--background-secondary) 0%, #101116 100%)`,
											backgroundPosition: isPosterOnly
												? "center 22%"
												: "center 30%",
										}}
									/>
									<span className="cvh-genre-tile-scrim" />
									<span className="cvh-genre-tile-top">
										{tile.avgRating !== null && (
											<span className="cvh-genre-tile-avg">
												{formatAverageRating(
													tile.avgRating,
													ratingDisplayMode,
													2
												)}
											</span>
										)}
									</span>
									<span className="cvh-genre-tile-bottom">
										<span className="cvh-genre-tile-name">{tile.genre}</span>
										<span className="cvh-genre-tile-count">
											{t("showcase.genres.itemsCount", { count: tile.count })}
										</span>
									</span>
								</button>
							);
						})}
					</div>
				</section>
			)}

			{/* 6. Balanced Utility Row: On Radar + Watchlist Roulette */}
			<section className="cvh-utility-panel">
				<div className="cvh-editorial-card">
					<div className="cvh-section-header">
						<div className="cvh-section-title-group">
							<h3 className="cvh-section-title">{t("showcase.radar.title")}</h3>
							<span className="cvh-muted">{t("showcase.radar.subtitle")}</span>
						</div>
						{onOpenLibraryFilter && (
							<button
								type="button"
								className="cvh-showcase-action-btn"
								onClick={() => onOpenLibraryFilter({ status: "Watchlist" })}
							>
								<span>{t("showcase.radar.openWatchlist")}</span>
								<ChevronRightIcon size={13} />
							</button>
						)}
					</div>
					{data.onRadar.length === 0 ? (
						<p className="cvh-muted">{t("showcase.radar.empty")}</p>
					) : (
						<ul className="cvh-editorial-list">
							{data.onRadar.map((item) => (
								<li key={item.id}>
									<button
										type="button"
										className="cvh-editorial-row"
										onClick={() => onSelectItem(item)}
									>
										<div className="cvh-editorial-thumb">
											{item.posterUrl ? (
												<img
													src={item.posterUrl}
													alt=""
													loading="lazy"
													className="cvh-card-img"
												/>
											) : (
												<MediaTypeIcon type={item.type} size={15} />
											)}
										</div>
										<div className="cvh-editorial-info">
											<span className="cvh-editorial-title">{item.title}</span>
											<span className="cvh-editorial-sub">
												{mediaTypeLabel(item.type)}
												{item.year ? ` · ${item.year}` : ""}
												{item.runtimeMin
													? ` · ${t("card.runtimeMin", { min: item.runtimeMin })}`
													: ""}
											</span>
										</div>
										<span className="cvh-pill cvh-pill-subtle">
											{statusLabel(item.status)}
										</span>
									</button>
								</li>
							))}
						</ul>
					)}
				</div>

				<div className="cvh-picker-card">
					<div className="cvh-picker-head">
						<div className="cvh-section-title-group">
							<h3 className="cvh-section-title">{t("showcase.picker.title")}</h3>
							<span className="cvh-section-pill">
								{t("showcase.picker.queueCount", { count: watchlistCountForPicker })}
							</span>
						</div>
						<select
							className="dropdown cvh-select"
							value={pickerType}
							onChange={(e) => {
								setPickerType(e.target.value as MediaTypeId);
								setPickedItem(null);
							}}
						>
							<option value="all">{mediaTypeLabel("all")}</option>
							{CONCRETE_MEDIA_TYPES.map((tp) => (
								<option key={tp} value={tp}>
									{mediaTypeLabel(tp)}
								</option>
							))}
						</select>
					</div>

					{watchlistCountForPicker === 0 ? (
						<p className="cvh-muted">{t("showcase.picker.empty")}</p>
					) : (
						<div className="cvh-picker-body">
							{pickedItem ? (
								<button
									type="button"
									className="cvh-picked-result"
									onClick={() => onSelectItem(pickedItem)}
								>
									<div className="cvh-picked-poster">
										{pickedItem.posterUrl ? (
											<img
												src={pickedItem.posterUrl}
												alt={pickedItem.title}
												className="cvh-card-img"
											/>
										) : (
											<MediaTypeIcon type={pickedItem.type} size={22} />
										)}
									</div>
									<div className="cvh-picked-info">
										<strong className="cvh-picked-title">
											{pickedItem.title}
										</strong>
										<span className="cvh-editorial-sub">
											{mediaTypeLabel(pickedItem.type)}
											{pickedItem.year ? ` · ${pickedItem.year}` : ""}
											{pickedItem.runtimeMin
												? ` · ${t("card.runtimeMin", { min: pickedItem.runtimeMin })}`
												: ""}
										</span>
										{pickedItem.genres.length > 0 && (
											<div className="cvh-picked-genres">
												{pickedItem.genres.slice(0, 3).map((g) => (
													<span key={g} className="cvh-genre-tag">
														{g}
													</span>
												))}
											</div>
										)}
										{pickedItem.overview && (
											<p className="cvh-picked-overview">
												{pickedItem.overview}
											</p>
										)}
									</div>
								</button>
							) : (
								<div className="cvh-picker-empty-stage">
									<ShuffleIcon size={24} className="cvh-picker-stage-icon" />
									<p className="cvh-muted">{t("showcase.picker.roll")}</p>
								</div>
							)}

							<button
								type="button"
								className="cvh-btn-primary cvh-picker-cta"
								onClick={handleRollPicker}
							>
								<ShuffleIcon size={14} />
								<span>
									{pickedItem
										? t("showcase.picker.reroll")
										: t("showcase.picker.roll")}
								</span>
							</button>
						</div>
					)}
				</div>
			</section>

			{/* 7. Hall of Fame — Auto-Scrolling Showcase Carousel with Variety Controls */}
			<section className="cvh-section cvh-hall-block">
				<div className="cvh-section-header">
					<div className="cvh-section-title-group">
						<h3 className="cvh-section-title">{t("showcase.hall.title")}</h3>
						{data.hallOfFameTotal > 0 && (
							<span className="cvh-section-pill">
								{t("showcase.hall.poolCount", { count: data.hallOfFameTotal })}
							</span>
						)}
					</div>

					{data.hallOfFame.length > 0 && (
						<div className="cvh-section-controls">
							<div className="cvh-carousel-arrows" role="group">
								<button
									type="button"
									className="cvh-carousel-arrow"
									aria-label={t("toolbar.back")}
									onClick={() => scrollTrackBy(hallTrackRef, -1)}
								>
									<ChevronLeftIcon size={14} />
								</button>
								<button
									type="button"
									className="cvh-carousel-arrow"
									aria-label={t("toolbar.forward")}
									onClick={() => scrollTrackBy(hallTrackRef, 1)}
								>
									<ChevronRightIcon size={14} />
								</button>
							</div>
							<button
								type="button"
								className={`cvh-showcase-action-btn ${hallAutoScroll ? "is-active" : ""}`}
								onClick={() => setHallAutoScroll((prev) => !prev)}
							>
								<span>
									{hallAutoScroll
										? t("showcase.hall.pause")
										: t("showcase.hall.autoPlay")}
								</span>
							</button>
							<button
								type="button"
								className="cvh-showcase-action-btn"
								onClick={handleShuffleHall}
							>
								<ShuffleIcon size={13} />
								<span>{t("showcase.hall.shuffle")}</span>
							</button>
							{onOpenLibraryFilter && (
								<button
									type="button"
									className="cvh-showcase-action-btn"
									onClick={() =>
										onOpenLibraryFilter({ minRating: 9, sortBy: "rating_desc" })
									}
								>
									<span>{t("showcase.hall.viewAll")}</span>
									<ChevronRightIcon size={13} />
								</button>
							)}
						</div>
					)}
				</div>

				{data.hallOfFame.length === 0 ? (
					<p className="cvh-muted-box">{t("showcase.hall.empty")}</p>
				) : (
					<div
						className="cvh-hall-carousel-wrap"
						onMouseEnter={() => {
							hallPausedRef.current = true;
						}}
						onMouseLeave={() => {
							hallPausedRef.current = false;
						}}
						onFocusCapture={() => {
							hallPausedRef.current = true;
						}}
						onBlurCapture={() => {
							hallPausedRef.current = false;
						}}
					>
						<div className="cvh-hall-carousel" ref={hallTrackRef}>
							{hallRenderItems.map((item, idx) => {
								const pal = CATEGORY_THEME_PALETTES[item.type];
								return (
									<button
										key={`${item.id}-${idx}`}
										type="button"
										className="cvh-hall-card"
										onClick={() => onSelectItem(item)}
									>
										<div className="cvh-hall-poster">
											{item.posterUrl ? (
												<img
													src={item.posterUrl}
													alt={item.title}
													loading="lazy"
													className="cvh-card-img"
												/>
											) : (
												<div
													className="cvh-poster-fallback"
													style={{
														background: `radial-gradient(circle at 30% 18%, ${pal.accent}30 0%, transparent 62%), linear-gradient(165deg, var(--background-secondary) 0%, #111216 100%)`,
													}}
												>
													<div className="cvh-poster-fallback-frame">
														<span className="cvh-poster-fallback-kicker">
															<MediaTypeIcon type={item.type} size={12} />
															<span>{mediaTypeLabel(item.type)}</span>
														</span>
														<span className="cvh-poster-fallback-title">
															{item.title}
														</span>
														<span className="cvh-poster-fallback-foot">
															{item.year ?? ""}
														</span>
													</div>
												</div>
											)}
											{item.favorite && (
												<span className="cvh-hall-fav">
													<HeartIcon filled size={12} />
												</span>
											)}
										</div>
										<div className="cvh-hall-meta">
											<span className="cvh-hall-title" title={item.title}>
												{item.title}
											</span>
											<div className="cvh-poster-foot-row">
												<span className="cvh-card-sub">
													{item.year ?? mediaTypeLabel(item.type)}
												</span>
												{renderCompactStars(item.rating)}
											</div>
										</div>
									</button>
								);
							})}
						</div>
					</div>
				)}
			</section>
		</div>
	);
};
