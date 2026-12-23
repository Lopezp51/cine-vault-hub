import React, { useState } from "react";
import type { RatingDisplayMode } from "../../types/media";
import { clampRating, formatRating, fromStars, toStars } from "../../data/rating";
import { useI18n } from "../../i18n/react";
import { StarGlyphIcon } from "../icons/MediaIcons";

const QUICK_STAR_SHORTCUTS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const;
const QUICK_TEN_SHORTCUTS = [1, 2, 3, 4, 5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

export interface RatingDisplayProps {
	rating?: number;
	mode: RatingDisplayMode;
	compact?: boolean;
}

export const RatingBadge: React.FC<RatingDisplayProps> = ({
	rating,
	mode,
	compact = false,
}) => {
	const safe = clampRating(rating);
	if (safe === undefined) return null;

	const stars = toStars(safe) ?? 0;
	const starText = Number.isInteger(stars) ? `${stars}` : stars.toFixed(1);
	const tenText = Number.isInteger(safe) ? `${safe}` : safe.toFixed(1);

	if (compact) {
		return (
			<span className="cvh-rating-badge" title={formatRating(safe, mode)}>
				{mode !== "ten" && (
					<span className="cvh-rating-star-inline">★ {starText}</span>
				)}
				{mode === "both" && <span className="cvh-rating-sep">·</span>}
				{mode !== "stars" && <span className="cvh-rating-ten-inline">{tenText}/10</span>}
			</span>
		);
	}

	return (
		<span className="cvh-rating-display" title={formatRating(safe, mode)}>
			{mode !== "ten" && (
				<span className="cvh-stars-row">
					{[1, 2, 3, 4, 5].map((idx) => {
						const state = stars >= idx ? "full" : stars >= idx - 0.5 ? "half" : "empty";
						return <StarGlyphIcon key={idx} fillState={state} size={15} />;
					})}
				</span>
			)}
			{mode === "stars" && <span className="cvh-rating-ten-pill">{starText}★</span>}
			{mode !== "stars" && <span className="cvh-rating-ten-pill">{tenText}/10</span>}
		</span>
	);
};

export interface RatingEditorProps {
	value?: number;
	mode: RatingDisplayMode;
	onChange?: (next: number | undefined) => void;
	readOnly?: boolean;
	showShortcuts?: boolean;
	compact?: boolean;
}

export const RatingEditor: React.FC<RatingEditorProps> = ({
	value,
	mode,
	onChange,
	readOnly = false,
	showShortcuts = true,
	compact = false,
}) => {
	const { t } = useI18n();
	const [hoverStars, setHoverStars] = useState<number | null>(null);
	const safe = clampRating(value);
	const currentStars = toStars(safe) ?? 0;
	const displayStars = !readOnly && hoverStars !== null ? hoverStars : currentStars;
	const isStarOnly = mode === "stars";
	const fillPct = Math.min(100, Math.max(0, (displayStars / 5) * 100));

	const handleStarClick = (starIndex: number, half: boolean): void => {
		if (readOnly || !onChange) return;
		const targetStars = half ? starIndex - 0.5 : starIndex;
		const nextTen = fromStars(targetStars);
		onChange(nextTen === safe ? undefined : nextTen);
	};

	const readoutText =
		displayStars > 0
			? isStarOnly
				? `${displayStars.toFixed(1)} / 5.0`
				: mode === "ten"
					? `${(displayStars * 2).toFixed(1)} / 10`
					: `${displayStars.toFixed(1)} / 5.0 · ${(displayStars * 2).toFixed(1)}/10`
			: isStarOnly
				? "— / 5.0"
				: "—";

	return (
		<div
			className={`cvh-rating-studio ${readOnly ? "is-readonly" : ""} ${compact ? "is-compact" : ""}`}
		>
			{!compact && (
				<div className="cvh-rating-studio-head">
					<span className="cvh-panel-kicker">{t("detail.field.rating")}</span>
					{!readOnly && (
						<span className="cvh-muted cvh-rating-hint">
							{t("detail.clickStarsHint")}
						</span>
					)}
				</div>
			)}

			<div className="cvh-rating-main-row">
				<div
					className="cvh-star-boxes"
					role="group"
					onMouseLeave={() => setHoverStars(null)}
				>
					{[1, 2, 3, 4, 5].map((idx) => {
						const state =
							displayStars >= idx
								? "full"
								: displayStars >= idx - 0.5
									? "half"
									: "empty";
						return (
							<span key={idx} className={`cvh-star-box is-${state}`}>
								{!readOnly && (
									<>
										<button
											type="button"
											className="cvh-star-hit cvh-star-hit-left"
											title={`${idx - 0.5}★`}
											onMouseEnter={() => setHoverStars(idx - 0.5)}
											onClick={() => handleStarClick(idx, true)}
										/>
										<button
											type="button"
											className="cvh-star-hit cvh-star-hit-right"
											title={`${idx}★`}
											onMouseEnter={() => setHoverStars(idx)}
											onClick={() => handleStarClick(idx, false)}
										/>
									</>
								)}
								<span className="cvh-star-visual">
									<StarGlyphIcon fillState={state} size={compact ? 18 : 20} />
								</span>
							</span>
						);
					})}
				</div>

				<div className="cvh-rating-readout-group">
					<strong
						className={`cvh-rating-score-readout ${displayStars > 0 ? "has-score" : ""}`}
					>
						{readoutText}
					</strong>
					{!readOnly && safe !== undefined && onChange && (
						<button
							type="button"
							className="cvh-btn-ghost cvh-btn-xs"
							onClick={() => onChange(undefined)}
						>
							{t("detail.clearRating")}
						</button>
					)}
				</div>
			</div>

			{!compact && (
				<div className="cvh-rating-bar-track">
					<div className="cvh-rating-bar-fill" style={{ width: `${fillPct}%` }} />
				</div>
			)}

			{!readOnly && showShortcuts && onChange && (
				<div className="cvh-rating-shortcuts">
					{isStarOnly
						? QUICK_STAR_SHORTCUTS.map((st) => {
								const canonical = fromStars(st);
								return (
									<button
										key={st}
										type="button"
										className={`cvh-chip-btn ${currentStars === st ? "is-active" : ""}`}
										onClick={() =>
											onChange(currentStars === st ? undefined : canonical)
										}
									>
										{st}★
									</button>
								);
							})
						: QUICK_TEN_SHORTCUTS.map((score) => (
								<button
									key={score}
									type="button"
									className={`cvh-chip-btn ${safe === score ? "is-active" : ""}`}
									onClick={() => onChange(safe === score ? undefined : score)}
								>
									{score}
								</button>
							))}
				</div>
			)}
		</div>
	);
};
