import React from "react";
import type {
	CardBadgeVisibility,
	CardGridSizingMode,
	MediaItem,
	RatingDisplayMode,
	ViewMode,
} from "../../types/media";
import { useI18n } from "../../i18n/react";
import { MediaCard } from "./MediaCard";

export interface MediaGridProps {
	items: MediaItem[];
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

	return (
		<div className={`cvh-grid cvh-grid-${viewMode}`} style={gridStyle}>
			{items.map((item) => (
				<MediaCard
					key={item.id}
					item={item}
					viewMode={viewMode}
					ratingDisplayMode={ratingDisplayMode}
					badges={badges}
					onSelect={onSelect}
					onToggleFavorite={onToggleFavorite}
					onIncrementEpisode={onIncrementEpisode}
				/>
			))}
		</div>
	);
};

export const MediaGrid = React.memo(MediaGridInner);
