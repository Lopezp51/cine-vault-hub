import React, { useMemo, useState } from "react";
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
import { CATEGORY_THEME_PALETTES } from "../../data/categoryTheme";
import { formatAverageRating, formatStarGlyphs } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import {
	HeartIcon,
	MediaTypeIcon,
	ShuffleIcon,
	StatusIcon,
} from "../icons/MediaIcons";
import { RatingBadge } from "./RatingControl";

export interface ShowcaseViewProps {
	items: MediaItem[];
	ratingDisplayMode: RatingDisplayMode;
	onSelectItem: (item: MediaItem) => void;
	onExploreGenre: (genre: string) => void;
}

export const ShowcaseView: React.FC<ShowcaseViewProps> = ({
	items,
	ratingDisplayMode,
	onSelectItem,
	onExploreGenre,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const [heroIndex, setHeroIndex] = useState(0);
	const [podiumMode, setPodiumMode] = useState<PodiumMode>("top_rated");
	const [pickerType, setPickerType] = useState<MediaTypeId>("all");
	const [pickedItem, setPickedItem] = useState<MediaItem | null>(null);

	const initialData = useMemo(
		() => buildShowcaseData(items, podiumMode),
		[items, podiumMode]
	);

	const safeHeroIdx =
		initialData.heroCandidates.length > 0
			? heroIndex % initialData.heroCandidates.length
			: 0;
	const heroItem = initialData.heroCandidates[safeHeroIdx] ?? null;

	const data = useMemo(
		() => buildShowcaseData(items, podiumMode, heroItem?.id),
		[items, podiumMode, heroItem?.id]
	);

	const handleRollPicker = (): void => {
		const next = pickWatchlistSuggestion(items, pickerType, pickedItem?.id);
		setPickedItem(next);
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

	return (
		<div className="cvh-showcase">
			{/* 1. Hero / Spotlight + KPIs */}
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
						<div className="cvh-kpi-card">
							<span className="cvh-kpi-label">{t("showcase.kpi.total")}</span>
							<strong className="cvh-kpi-value">{data.kpis.total}</strong>
						</div>
						<div className="cvh-kpi-card">
							<span className="cvh-kpi-label">{t("showcase.kpi.watched")}</span>
							<strong className="cvh-kpi-value">{data.kpis.watched}</strong>
						</div>
						<div className="cvh-kpi-card">
							<span className="cvh-kpi-label">{t("showcase.kpi.watchlist")}</span>
							<strong className="cvh-kpi-value">{data.kpis.watchlist}</strong>
						</div>
						<div className="cvh-kpi-card">
							<span className="cvh-kpi-label">{t("showcase.kpi.avgRating")}</span>
							<strong className="cvh-kpi-value">
								{formatAverageRating(data.kpis.avgRating, ratingDisplayMode)}
							</strong>
						</div>
					</aside>
				</section>
			)}

			{/* 2. In Progress widescreen 16:9 capsules */}
			{data.inProgress.length > 0 && (
				<section className="cvh-section">
					<div className="cvh-section-header">
						<h3 className="cvh-section-title">{t("showcase.inProgress.title")}</h3>
						<span className="cvh-section-count">{data.inProgress.length}</span>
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

			{/* 3. Podium Top 5 Bento Grid + #6-#10 */}
			<section className="cvh-section">
				<div className="cvh-section-header">
					<h3 className="cvh-section-title">{t("showcase.podium.title")}</h3>
					<div className="cvh-segmented-sm" role="tablist">
						<button
							type="button"
							role="tab"
							aria-selected={podiumMode === "top_rated"}
							className={`cvh-seg-btn ${podiumMode === "top_rated" ? "is-active" : ""}`}
							onClick={() => setPodiumMode("top_rated")}
						>
							{t("showcase.podium.topRated")}
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={podiumMode === "most_rewatched"}
							className={`cvh-seg-btn ${podiumMode === "most_rewatched" ? "is-active" : ""}`}
							onClick={() => setPodiumMode("most_rewatched")}
						>
							{t("showcase.podium.mostRewatched")}
						</button>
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
												? `linear-gradient(180deg, rgba(14,14,18,0.18) 0%, rgba(14,14,18,0.92) 100%), url("${art}")`
												: `radial-gradient(circle at 85% 20%, ${pal.accent}32 0%, transparent 62%), linear-gradient(155deg, var(--background-secondary) 0%, #121318 100%)`,
										}}
									>
										<div className="cvh-podium-head">
											<span className="cvh-rank-badge">#{rank}</span>
											{item.favorite && (
												<span className="cvh-fav-indicator">
													<HeartIcon filled size={14} />
												</span>
											)}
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
											<span className="cvh-mini-title">{item.title}</span>
											{podiumMode === "most_rewatched" ? (
												<span className="cvh-muted">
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

			{/* 4. Dual Editorial Panel: Recently Watched + On Radar */}
			<section className="cvh-dual-panel">
				<div className="cvh-editorial-card">
					<div className="cvh-section-header">
						<h3 className="cvh-section-title">{t("showcase.recent.title")}</h3>
					</div>
					{data.recentWatched.length === 0 ? (
						<p className="cvh-muted">{t("showcase.recent.empty")}</p>
					) : (
						<ul className="cvh-editorial-list">
							{data.recentWatched.map((item) => (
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
												<MediaTypeIcon type={item.type} size={14} />
											)}
										</div>
										<div className="cvh-editorial-info">
											<span className="cvh-editorial-title">{item.title}</span>
											<span className="cvh-editorial-sub">
												{item.lastWatched ?? item.year ?? mediaTypeLabel(item.type)}
												{item.watchCount > 1
													? ` · ${t("card.rewatchBadge", { count: item.watchCount })}`
													: ""}
											</span>
										</div>
										<div className="cvh-editorial-right">
											{renderCompactStars(item.rating)}
										</div>
									</button>
								</li>
							))}
						</ul>
					)}
				</div>

				<div className="cvh-editorial-card">
					<div className="cvh-section-header">
						<h3 className="cvh-section-title">{t("showcase.radar.title")}</h3>
						<span className="cvh-muted">{t("showcase.radar.subtitle")}</span>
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
												<MediaTypeIcon type={item.type} size={14} />
											)}
										</div>
										<div className="cvh-editorial-info">
											<span className="cvh-editorial-title">{item.title}</span>
											<span className="cvh-editorial-sub">
												{mediaTypeLabel(item.type)}
												{item.year ? ` · ${item.year}` : ""}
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
			</section>

			{/* 5. Discovery: Watchlist Picker + Genre Tiles + Hall of Fame Poster Wall */}
			<section className="cvh-section">
				<div className="cvh-section-header">
					<h3 className="cvh-section-title">{t("showcase.discovery.title")}</h3>
				</div>

				<div className="cvh-discovery-top">
					<div className="cvh-picker-card">
						<div className="cvh-picker-head">
							<h4>{t("showcase.picker.title")}</h4>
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
							<>
								{pickedItem && (
									<button
										type="button"
										className="cvh-picked-result"
										onClick={() => onSelectItem(pickedItem)}
									>
										<div className="cvh-editorial-thumb">
											{pickedItem.posterUrl ? (
												<img
													src={pickedItem.posterUrl}
													alt=""
													className="cvh-card-img"
												/>
											) : (
												<MediaTypeIcon type={pickedItem.type} size={15} />
											)}
										</div>
										<div className="cvh-editorial-info">
											<strong className="cvh-editorial-title">
												{pickedItem.title}
											</strong>
											<span className="cvh-editorial-sub">
												{mediaTypeLabel(pickedItem.type)}
												{pickedItem.year ? ` · ${pickedItem.year}` : ""}
												{pickedItem.runtimeMin
													? ` · ${t("card.runtimeMin", { min: pickedItem.runtimeMin })}`
													: ""}
											</span>
										</div>
									</button>
								)}
								<button
									type="button"
									className="cvh-btn-primary"
									onClick={handleRollPicker}
								>
									<ShuffleIcon size={14} />
									<span>
										{pickedItem
											? t("showcase.picker.reroll")
											: t("showcase.picker.roll")}
									</span>
								</button>
							</>
						)}
					</div>

					{data.genreTiles.length > 0 && (
						<div className="cvh-genres-panel">
							<h4 className="cvh-sub-heading">{t("showcase.genres.title")}</h4>
							<div className="cvh-genre-tiles">
								{data.genreTiles.map((tile) => {
									const bg = tile.backdropUrl ?? tile.posterUrl;
									const pal = CATEGORY_THEME_PALETTES[tile.sampleType];
									return (
										<button
											key={tile.genre}
											type="button"
											className="cvh-genre-tile"
											onClick={() => onExploreGenre(tile.genre)}
											style={{
												backgroundImage: bg
													? `linear-gradient(180deg, rgba(14,14,18,0.28) 0%, rgba(14,14,18,0.88) 100%), url("${bg}")`
													: `radial-gradient(circle at 80% 20%, ${pal.accent}35 0%, transparent 65%), linear-gradient(160deg, var(--background-primary) 0%, #121318 100%)`,
											}}
										>
											<span className="cvh-genre-tile-name">{tile.genre}</span>
											<span className="cvh-genre-tile-count">{tile.count}</span>
										</button>
									);
								})}
							</div>
						</div>
					)}
				</div>

				{/* Hall of Fame — Clean Letterboxd Poster Wall */}
				<div className="cvh-hall-block">
					<h4 className="cvh-sub-heading">{t("showcase.hall.title")}</h4>
					{data.hallOfFame.length === 0 ? (
						<p className="cvh-muted-box">{t("showcase.hall.empty")}</p>
					) : (
						<div className="cvh-hall-grid">
							{data.hallOfFame.map((item) => {
								const pal = CATEGORY_THEME_PALETTES[item.type];
								return (
									<button
										key={item.id}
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
					)}
				</div>
			</section>
		</div>
	);
};
