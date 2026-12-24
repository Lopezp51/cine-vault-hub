import React from "react";
import {
	isEpisodicType,
	type CardBadgeVisibility,
	type MediaItem,
	type RatingDisplayMode,
	type ViewMode,
} from "../../types/media";
import { computeMediaProgressPercent } from "../../data/showcase";
import { CATEGORY_THEME_PALETTES } from "../../data/categoryTheme";
import { formatStarGlyphs, toStars } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	DiscIcon,
	HeartIcon,
	LayersIcon,
	MediaTypeIcon,
	StatusIcon,
	TicketIcon,
} from "../icons/MediaIcons";
import { RatingBadge } from "./RatingControl";

export interface MediaCardProps {
	item: MediaItem;
	childCount?: number;
	viewMode: ViewMode;
	ratingDisplayMode: RatingDisplayMode;
	badges: CardBadgeVisibility;
	onSelect: (item: MediaItem) => void;
	onToggleFavorite?: (item: MediaItem) => void;
	onIncrementEpisode?: (item: MediaItem) => void;
}

function getStatusSlug(status: MediaItem["status"]): string {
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
		case "Biblioteca":
			return "library";
	}
}

const MediaCardInner: React.FC<MediaCardProps> = ({
	item,
	childCount = 0,
	viewMode,
	ratingDisplayMode,
	badges,
	onSelect,
	onToggleFavorite,
	onIncrementEpisode,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const entryTypeBadge = item.entryType
		? item.entryType === "season" && item.seasonNumber !== undefined && item.seasonNumber > 0
			? `S${item.seasonNumber}`
			: t(`hierarchy.entryType.${item.entryType}`)
		: null;
	const statusSlug = getStatusSlug(item.status);
	const palette = CATEGORY_THEME_PALETTES[item.type];
	const episodic = isEpisodicType(item.type);
	const canIncrementEp =
		episodic &&
		Boolean(onIncrementEpisode) &&
		(item.episodesTotal === undefined ||
			(item.episodesWatched ?? 0) < item.episodesTotal);
	const progressPct = episodic ? computeMediaProgressPercent(item) : null;
	const progressLabel =
		episodic && item.episodesTotal
			? t("card.epProgress", {
					watched: item.episodesWatched ?? 0,
					total: item.episodesTotal,
				})
			: episodic && item.episodesWatched
				? t("card.epWatchedOnly", { watched: item.episodesWatched })
				: null;

	const handleFavoriteClick = (e: React.MouseEvent): void => {
		e.stopPropagation();
		onToggleFavorite?.(item);
	};

	const handlePlusOneClick = (e: React.MouseEvent): void => {
		e.stopPropagation();
		onIncrementEpisode?.(item);
	};

	const posterArt = item.posterUrl ? (
		<img
			src={item.posterUrl}
			alt={item.title}
			loading="lazy"
			decoding="async"
			className="cvh-card-img"
		/>
	) : (
		<div
			className="cvh-poster-fallback"
			style={{
				background: `radial-gradient(circle at 30% 18%, ${palette.accent}2e 0%, transparent 62%), linear-gradient(165deg, var(--background-secondary) 0%, #111216 100%)`,
			}}
		>
			<div className="cvh-poster-fallback-frame">
				<span className="cvh-poster-fallback-kicker">
					<MediaTypeIcon type={item.type} size={13} />
					<span>{mediaTypeLabel(item.type)}</span>
				</span>
				<span className="cvh-poster-fallback-title">{item.title}</span>
				<span className="cvh-poster-fallback-foot">
					{item.directors[0] ? item.directors[0] : item.year ?? ""}
				</span>
			</div>
		</div>
	);

	if (viewMode === "compact") {
		return (
			<article
				className="cvh-card cvh-card-compact"
				role="button"
				tabIndex={0}
				onClick={() => onSelect(item)}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						onSelect(item);
					}
				}}
			>
				<div className="cvh-compact-thumb">
					{item.posterUrl ? (
						<img
							src={item.posterUrl}
							alt=""
							loading="lazy"
							decoding="async"
							className="cvh-card-img"
						/>
					) : (
						<MediaTypeIcon type={item.type} size={14} />
					)}
				</div>

				<div className="cvh-compact-main">
					<span className="cvh-compact-title">{item.title}</span>
					{badges.showYear && item.year && (
						<span className="cvh-compact-year">{item.year}</span>
					)}
				</div>

				<div className="cvh-compact-meta">
					{badges.showType && (
						<span className="cvh-pill cvh-pill-subtle">
							<MediaTypeIcon type={item.type} size={12} />
							{mediaTypeLabel(item.type)}
						</span>
					)}
					{entryTypeBadge && (
						<span className="cvh-pill cvh-pill-child-entry">
							<LayersIcon size={11} />
							{entryTypeBadge}
						</span>
					)}
					{childCount > 0 && (
						<span className="cvh-pill cvh-pill-child-count">
							<LayersIcon size={11} />
							{t("hierarchy.childBadge", { count: childCount })}
						</span>
					)}
					{badges.showProgress && progressLabel && (
						<span className="cvh-pill cvh-pill-subtle">{progressLabel}</span>
					)}
					{canIncrementEp && (
						<button
							type="button"
							className="cvh-ep-plus-btn"
							onClick={handlePlusOneClick}
						>
							{t("series.plusOneEp")}
						</button>
					)}
					{item.seenInCinema && (
						<span className="cvh-pill cvh-pill-cinema" title={t("cinema.badge")}>
							<TicketIcon size={11} />
							{item.cinemaFormat || t("cinema.badge")}
						</span>
					)}
					{badges.showOwnedFormat && item.mediaFormat && item.mediaFormat !== "Streaming" && (
						<span className="cvh-pill cvh-pill-owned">
							<DiscIcon size={11} />
							{item.mediaFormat}
						</span>
					)}
					{badges.showStatus && (
						<span className={`cvh-status-pill is-${statusSlug}`}>
							<StatusIcon status={item.status} size={11} />
							{statusLabel(item.status)}
						</span>
					)}
					{badges.showRating && (
						<RatingBadge rating={item.rating} mode={ratingDisplayMode} compact />
					)}
					{badges.showFavorite && (
						<button
							type="button"
							className={`cvh-fav-btn ${item.favorite ? "is-fav" : ""}`}
							title={item.favorite ? t("detail.unfavorite") : t("detail.favorite")}
							onClick={handleFavoriteClick}
						>
							<HeartIcon filled={item.favorite} size={14} />
						</button>
					)}
				</div>
			</article>
		);
	}

	if (viewMode === "wide") {
		return (
			<article
				className="cvh-card cvh-card-wide"
				role="button"
				tabIndex={0}
				onClick={() => onSelect(item)}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						onSelect(item);
					}
				}}
			>
				<div className="cvh-wide-poster">{posterArt}</div>
				<div className="cvh-wide-body">
					<div className="cvh-wide-header">
						<div className="cvh-wide-titles">
							<h3 className="cvh-card-title">{item.title}</h3>
							<div className="cvh-card-sub">
								{badges.showYear && item.year && <span>{item.year}</span>}
								{badges.showType && <span>{mediaTypeLabel(item.type)}</span>}
								{item.runtimeMin && (
									<span>{t("card.runtimeMin", { min: item.runtimeMin })}</span>
								)}
								{item.directors.length > 0 && (
									<span className="cvh-wide-director">
										{item.directors[0]}
									</span>
								)}
							</div>
						</div>
						{badges.showFavorite && (
							<button
								type="button"
								className={`cvh-fav-btn ${item.favorite ? "is-fav" : ""}`}
								title={item.favorite ? t("detail.unfavorite") : t("detail.favorite")}
								onClick={handleFavoriteClick}
							>
								<HeartIcon filled={item.favorite} size={15} />
							</button>
						)}
					</div>

					{item.genres.length > 0 && (
						<div className="cvh-wide-genres">
							{item.genres.slice(0, 3).map((g) => (
								<span key={g} className="cvh-genre-tag">
									{g}
								</span>
							))}
						</div>
					)}

					<div className="cvh-wide-footer">
						{badges.showStatus && (
							<span className={`cvh-status-pill is-${statusSlug}`}>
								<StatusIcon status={item.status} size={11} />
								{statusLabel(item.status)}
							</span>
						)}
						{badges.showRating && (
							<RatingBadge rating={item.rating} mode={ratingDisplayMode} compact />
						)}
						{item.seenInCinema && (
							<span className="cvh-pill cvh-pill-cinema" title={t("cinema.badge")}>
								<TicketIcon size={11} />
								{item.cinemaFormat || t("cinema.badge")}
							</span>
						)}
						{badges.showOwnedFormat && item.mediaFormat && item.mediaFormat !== "Streaming" && (
							<span className="cvh-pill cvh-pill-owned">
								<DiscIcon size={11} />
								{item.mediaFormat}
							</span>
						)}
						{item.watchCount > 1 && (
							<span className="cvh-pill cvh-pill-subtle">
								{t("card.rewatchBadge", { count: item.watchCount })}
							</span>
						)}
						{entryTypeBadge && (
							<span className="cvh-pill cvh-pill-child-entry">
								<LayersIcon size={11} />
								{entryTypeBadge}
							</span>
						)}
						{childCount > 0 && (
							<span className="cvh-pill cvh-pill-child-count">
								<LayersIcon size={11} />
								{t("hierarchy.childBadge", { count: childCount })}
							</span>
						)}
					</div>

					{badges.showProgress && (progressLabel || canIncrementEp) && (
						<div className="cvh-card-progress">
							<div className="cvh-progress-label">
								<span>{progressLabel ?? t("card.epWatchedOnly", { watched: item.episodesWatched ?? 0 })}</span>
								<div className="cvh-progress-label-right">
									{progressPct !== null && <span>{progressPct}%</span>}
									{canIncrementEp && (
										<button
											type="button"
											className="cvh-ep-plus-btn"
											onClick={handlePlusOneClick}
										>
											{t("series.plusOneEp")}
										</button>
									)}
								</div>
							</div>
							{progressPct !== null && (
								<div className="cvh-progress-track">
									<div
										className="cvh-progress-fill"
										style={{ width: `${progressPct}%` }}
									/>
								</div>
							)}
						</div>
					)}
				</div>
			</article>
		);
	}

	// Default: Letterboxd-inspired clean 2:3 Poster Wall card
	const starGlyphs = item.rating !== undefined ? formatStarGlyphs(item.rating) : "";
	const starsNum = toStars(item.rating);

	return (
		<article
			className="cvh-card cvh-card-poster"
			role="button"
			tabIndex={0}
			onClick={() => onSelect(item)}
			onKeyDown={(e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onSelect(item);
				}
			}}
		>
			<div className="cvh-poster-frame">
				{posterArt}

				{/* Minimal unobtrusive overlays — keep poster art clean */}
				<div className="cvh-poster-top-badges">
					{badges.showStatus && (
						<span
							className={`cvh-poster-status-dot is-${statusSlug}`}
							title={statusLabel(item.status)}
						>
							<StatusIcon status={item.status} size={11} />
						</span>
					)}
					{badges.showFavorite && (
						<button
							type="button"
							className={`cvh-fav-btn cvh-fav-overlay ${item.favorite ? "is-fav" : "is-hover-only"}`}
							title={item.favorite ? t("detail.unfavorite") : t("detail.favorite")}
							onClick={handleFavoriteClick}
						>
							<HeartIcon filled={item.favorite} size={13} />
						</button>
					)}
				</div>

				{canIncrementEp && (
					<button
						type="button"
						className="cvh-poster-ep-btn"
						onClick={handlePlusOneClick}
					>
						{t("series.plusOneEp")}
					</button>
				)}

				{(item.seenInCinema ||
					item.watchCount > 1 ||
					entryTypeBadge !== null ||
					childCount > 0 ||
					(badges.showOwnedFormat &&
						item.mediaFormat &&
						item.mediaFormat !== "Streaming")) && (
					<div className="cvh-poster-bottom-badges">
						{entryTypeBadge && (
							<span className="cvh-pill cvh-pill-child-entry">
								<LayersIcon size={10} />
								{entryTypeBadge}
							</span>
						)}
						{childCount > 0 && (
							<span className="cvh-pill cvh-pill-child-count">
								<LayersIcon size={10} />
								{t("hierarchy.childBadge", { count: childCount })}
							</span>
						)}
						{item.watchCount > 1 && (
							<span className="cvh-pill cvh-pill-owned">
								{t("card.rewatchBadge", { count: item.watchCount })}
							</span>
						)}
						{item.seenInCinema && (
							<span
								className="cvh-pill cvh-pill-cinema"
								title={item.cinemaFormat || t("cinema.badge")}
							>
								<TicketIcon size={10} />
								{item.cinemaFormat || t("cinema.badge")}
							</span>
						)}
						{badges.showOwnedFormat &&
							item.mediaFormat &&
							item.mediaFormat !== "Streaming" && (
								<span className="cvh-pill cvh-pill-owned">{item.mediaFormat}</span>
							)}
					</div>
				)}

				{badges.showProgress && progressPct !== null && (
					<div className="cvh-poster-progress-bar" title={progressLabel ?? undefined}>
						<div
							className="cvh-poster-progress-fill"
							style={{ width: `${progressPct}%` }}
						/>
					</div>
				)}
			</div>

			{/* Clean Letterboxd-style footer below poster */}
			<div className="cvh-poster-meta">
				<h3 className="cvh-card-title" title={item.title}>
					{item.title}
				</h3>
				<div className="cvh-poster-foot-row">
					<div className="cvh-card-sub">
						{badges.showYear && item.year && <span>{item.year}</span>}
						{badges.showType && !badges.showProgress && (
							<span>{mediaTypeLabel(item.type)}</span>
						)}
						{badges.showProgress && progressLabel && <span>{progressLabel}</span>}
					</div>
					{badges.showRating && item.rating !== undefined && (
						<span
							className="cvh-poster-stars"
							title={starsNum ? `${starsNum}★` : undefined}
						>
							{ratingDisplayMode === "ten"
								? `${item.rating}/10`
								: starGlyphs}
						</span>
					)}
				</div>
			</div>
		</article>
	);
};

export const MediaCard = React.memo(MediaCardInner);
