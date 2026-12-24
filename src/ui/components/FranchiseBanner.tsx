import React from "react";
import type { MediaSortKey, RatingDisplayMode } from "../../types/media";
import type { FranchiseSummary } from "../../data/seriesTracker";
import { formatRating } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import { CloseIcon, LayersIcon } from "../icons/MediaIcons";

export interface FranchiseBannerProps {
	summary: FranchiseSummary;
	ratingDisplayMode: RatingDisplayMode;
	currentSort: MediaSortKey;
	includingChildren?: boolean;
	onToggleIncludeChildren?: () => void;
	onToggleChronological: () => void;
	onClearFranchise: () => void;
}

export const FranchiseBanner: React.FC<FranchiseBannerProps> = ({
	summary,
	ratingDisplayMode,
	currentSort,
	includingChildren = false,
	onToggleIncludeChildren,
	onToggleChronological,
	onClearFranchise,
}) => {
	const { t } = useI18n();
	const isChronological = currentSort === "year_asc";
	const avgStr =
		summary.avgRating !== null
			? formatRating(summary.avgRating, ratingDisplayMode)
			: null;
	const hours = Math.floor(summary.totalRuntimeMin / 60);
	const mins = summary.totalRuntimeMin % 60;

	return (
		<section className="cvh-franchise-banner">
			<div className="cvh-franchise-banner-top">
				<div className="cvh-franchise-banner-info">
					<span className="cvh-panel-kicker">
						<LayersIcon size={12} /> {t("franchise.banner.kicker")}
					</span>
					<h3 className="cvh-franchise-banner-title">{summary.name}</h3>
					<div className="cvh-franchise-banner-meta">
						<span>
							{t("franchise.banner.progress", {
								watched: summary.watched,
								total: summary.total,
								pct: summary.completionPct,
							})}
						</span>
						{avgStr && (
							<span>{t("franchise.banner.avgRating", { rating: avgStr })}</span>
						)}
						{summary.totalRuntimeMin > 0 && (
							<span>{t("franchise.banner.runtime", { hours, mins })}</span>
						)}
					</div>
				</div>

				<div className="cvh-franchise-banner-actions">
					{summary.childCount > 0 && onToggleIncludeChildren && (
						<button
							type="button"
							className={`cvh-btn-secondary cvh-btn-sm ${includingChildren ? "is-active-tool" : ""}`}
							onClick={onToggleIncludeChildren}
						>
							{includingChildren
								? t("hierarchy.hideChildrenBanner")
								: t("hierarchy.showChildrenBanner", {
										count: summary.childCount,
									})}
						</button>
					)}
					<button
						type="button"
						className={`cvh-btn-secondary cvh-btn-sm ${isChronological ? "is-active-tool" : ""}`}
						onClick={onToggleChronological}
					>
						{t("franchise.banner.chronological")}
					</button>
					<button
						type="button"
						className="cvh-btn-ghost cvh-btn-sm"
						onClick={onClearFranchise}
					>
						<CloseIcon size={13} />
						<span>{t("franchise.banner.clear")}</span>
					</button>
				</div>
			</div>

			<div className="cvh-progress-track">
				<div
					className="cvh-progress-fill"
					style={{ width: `${summary.completionPct}%` }}
				/>
			</div>
		</section>
	);
};
