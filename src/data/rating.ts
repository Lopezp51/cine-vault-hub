import type { RatingDisplayMode } from "../types/media";

/**
 * Clamps a canonical 0..10 rating and rounds it to the nearest 0.5 step.
 * Returns undefined for invalid or non-positive values.
 */
export function clampRating(value: number | undefined | null): number | undefined {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	const clamped = Math.min(10, Math.max(0.5, value));
	return Math.round(clamped * 2) / 2;
}

/**
 * Converts a canonical 0..10 rating to a 0.5..5 star scale (Letterboxd style).
 */
export function toStars(ratingTen: number | undefined | null): number | undefined {
	const safe = clampRating(ratingTen);
	if (safe === undefined) return undefined;
	return Math.round((safe / 2) * 2) / 2;
}

/**
 * Converts a 0.5..5 star rating (e.g. Letterboxd CSV) to canonical 0..10.
 */
export function fromStars(stars: number | undefined | null): number | undefined {
	if (typeof stars !== "number" || !Number.isFinite(stars) || stars <= 0) {
		return undefined;
	}
	return clampRating(stars * 2);
}

/**
 * Renders a visual star glyph string such as "★★★★½" for a canonical 0..10 rating.
 */
export function formatStarGlyphs(ratingTen: number | undefined | null): string {
	const stars = toStars(ratingTen);
	if (stars === undefined) return "";
	const full = Math.floor(stars);
	const half = stars - full >= 0.5 ? 1 : 0;
	return `${"★".repeat(full)}${half ? "½" : ""}`;
}

/**
 * Formats a canonical 0..10 rating according to the user's RatingDisplayMode.
 */
export function formatRating(
	ratingTen: number | undefined | null,
	mode: RatingDisplayMode = "both"
): string {
	const safe = clampRating(ratingTen);
	if (safe === undefined) return "";
	const tenLabel = Number.isInteger(safe) ? `${safe}/10` : `${safe.toFixed(1)}/10`;
	const stars = toStars(safe);
	const starNum = stars !== undefined ? (Number.isInteger(stars) ? `${stars}` : stars.toFixed(1)) : "";
	const starLabel = `${formatStarGlyphs(safe)} (${starNum}★)`;

	if (mode === "ten") return tenLabel;
	if (mode === "stars") return starLabel;
	return `${formatStarGlyphs(safe)} · ${tenLabel}`;
}

/**
 * Formats an average canonical 0..10 rating with configurable decimal precision (without snapping to 0.5).
 */
export function formatAverageRating(
	avgTen: number | undefined | null,
	mode: RatingDisplayMode = "stars",
	decimals = 1
): string {
	if (typeof avgTen !== "number" || !Number.isFinite(avgTen) || avgTen <= 0) return "—";
	const safeDecimals = Math.max(0, Math.min(2, Math.round(decimals)));
	const factor = 10 ** safeDecimals;
	const clampedTen = Math.min(10, Math.max(0, avgTen));
	const avgStars = Math.round((clampedTen / 2) * factor) / factor;
	const tenFixed = Math.round(clampedTen * factor) / factor;
	const starText = `★ ${avgStars.toFixed(safeDecimals)}`;
	const tenText = `${tenFixed.toFixed(safeDecimals)}/10`;

	if (mode === "ten") return tenText;
	if (mode === "stars") return starText;
	return `${starText} · ${tenText}`;
}
