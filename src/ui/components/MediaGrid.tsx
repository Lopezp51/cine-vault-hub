import React, { useEffect, useRef, useState } from "react";
import type {
	CardBadgeVisibility,
	CardGridSizingMode,
	MediaItem,
	RatingDisplayMode,
	ViewMode,
} from "../../types/media";
import { useI18n } from "../../i18n/react";
import { ArrowUpIcon } from "../icons/MediaIcons";
import { MediaCard } from "./MediaCard";

const INITIAL_BATCH_SIZE = 84;
const BATCH_INCREMENT = 84;

export interface MediaGridProps {
	items: MediaItem[];
	childCountByParentId?: Map<string, number>;
	viewMode: ViewMode;
	sizingMode: CardGridSizingMode;
	cardWidthPx: number;
	gridColumns: number;
	ratingDisplayMode: RatingDisplayMode;
	badges: CardBadgeVisibility;
	onSelect: (item: MediaItem) => void;
	onToggleFavorite?: (item: MediaItem) => void;
	onIncrementEpisode?: (item: MediaItem) => void;
	onClearFilters?: () => void;
}

const MediaGridInner: React.FC<MediaGridProps> = ({
	items,
	childCountByParentId,
	viewMode,
	sizingMode,
	cardWidthPx,
	gridColumns,
	ratingDisplayMode,
	badges,
	onSelect,
	onToggleFavorite,
	onIncrementEpisode,
	onClearFilters,
}) => {
	const { t } = useI18n();
	const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH_SIZE);
	const gridRef = useRef<HTMLDivElement | null>(null);
	const sentinelRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		setVisibleCount(INITIAL_BATCH_SIZE);
	}, [items, viewMode]);

	const safeVisibleCount = Math.min(items.length, visibleCount);
	const hasMore = safeVisibleCount < items.length;

	// Progressive infinite load as user approaches bottom of current batch
	useEffect(() => {
		if (!hasMore) return;
		const sentinel = sentinelRef.current;
		if (!sentinel || typeof IntersectionObserver === "undefined") return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setVisibleCount((prev) => Math.min(items.length, prev + BATCH_INCREMENT));
				}
			},
			{ rootMargin: "420px 0px" }
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [hasMore, items.length, safeVisibleCount]);

	const handleScrollToTop = (): void => {
		const el = gridRef.current;
		const scroller = el?.closest(".view-content");
		if (scroller instanceof HTMLElement) {
			scroller.scrollTo({ top: 0, behavior: "smooth" });
		}
	};

	if (items.length === 0) {
		return (
			<div className="cvh-no-results">
				<p>{t("filters.noResults")}</p>
				{onClearFilters && (
					<button type="button" className="cvh-btn-secondary" onClick={onClearFilters}>
						{t("filters.clearAll")}
					</button>
				)}
			</div>
		);
	}

	const gridStyle: React.CSSProperties | undefined =
		viewMode === "poster"
			? {
					gridTemplateColumns:
						sizingMode === "columns"
							? `repeat(${Math.max(2, Math.min(10, gridColumns))}, minmax(0, 1fr))`
							: `repeat(auto-fill, minmax(${Math.max(130, Math.min(280, cardWidthPx))}px, 1fr))`,
				}
			: undefined;

	const visibleItems = hasMore ? items.slice(0, safeVisibleCount) : items;
	const remaining = items.length - safeVisibleCount;
	const nextStep = Math.min(BATCH_INCREMENT, remaining);

	return (
		<div className="cvh-grid-wrap" ref={gridRef}>
			<div className={`cvh-grid cvh-grid-${viewMode}`} style={gridStyle}>
				{visibleItems.map((item) => (
					<MediaCard
						key={item.id}
						item={item}
						childCount={childCountByParentId?.get(item.id) ?? 0}
						viewMode={viewMode}
						ratingDisplayMode={ratingDisplayMode}
						badges={badges}
						onSelect={onSelect}
						onToggleFavorite={onToggleFavorite}
						onIncrementEpisode={onIncrementEpisode}
					/>
				))}
			</div>

			{items.length > INITIAL_BATCH_SIZE && (
				<div className="cvh-grid-footer">
					<div ref={sentinelRef} className="cvh-grid-sentinel" aria-hidden="true" />
					<span className="cvh-muted">
						{t("library.showingCount", {
							shown: safeVisibleCount,
							total: items.length,
						})}
					</span>
					<div className="cvh-grid-footer-actions">
						{hasMore && (
							<>
								<button
									type="button"
									className="cvh-showcase-action-btn"
									onClick={() =>
										setVisibleCount((prev) =>
											Math.min(items.length, prev + BATCH_INCREMENT)
										)
									}
								>
									{t("library.loadMore", { count: nextStep })}
								</button>
								<button
									type="button"
									className="cvh-showcase-action-btn"
									onClick={() => setVisibleCount(items.length)}
								>
									{t("library.showAll", { total: items.length })}
								</button>
							</>
						)}
						<button
							type="button"
							className="cvh-showcase-action-btn"
							onClick={handleScrollToTop}
						>
							<ArrowUpIcon size={13} />
							<span>{t("library.backToTop")}</span>
						</button>
					</div>
				</div>
			)}
		</div>
	);
};

export const MediaGrid = React.memo(MediaGridInner);
