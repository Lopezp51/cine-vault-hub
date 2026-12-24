import type { ConcreteMediaType, HubTab, MediaTypeId } from "../types/media";
import { getMediaTypeLabel, type ResolvedLocale } from "../i18n";

export interface CategoryThemePalette {
	accent: string;
	secondary: string;
}

export interface ResolvedCategoryTheme {
	active: boolean;
	accent: string;
	accentFg: "#161412" | "#ffffff";
	secondary: string;
	typeId: MediaTypeId;
	label: string | null;
}

export interface CategoryThemePreviewItem {
	id: ConcreteMediaType;
	accent: string;
	secondary: string;
}

const DEFAULT_ACCENT = "#e5a94c";
const DEFAULT_SECONDARY = "#f59e0b";

/**
 * Curated atmospheric palettes per media type.
 * Balanced to stay legible across Obsidian Dark & Light themes without colliding
 * with protected semantic colors (Favorite coral #f43f5e, status badges).
 */
export const CATEGORY_THEME_PALETTES: Record<ConcreteMediaType, CategoryThemePalette> = {
	filme: { accent: "#e5a94c", secondary: "#f59e0b" },
	serie: { accent: "#38bdf8", secondary: "#0ea5e9" },
	anime: { accent: "#a78bfa", secondary: "#c084fc" },
	minisserie: { accent: "#818cf8", secondary: "#6366f1" },
	documentario: { accent: "#34d399", secondary: "#10b981" },
	curta: { accent: "#fb923c", secondary: "#f97316" },
};

export const CATEGORY_THEME_PREVIEW_ITEMS: CategoryThemePreviewItem[] = [
	{ id: "filme", ...CATEGORY_THEME_PALETTES.filme },
	{ id: "serie", ...CATEGORY_THEME_PALETTES.serie },
	{ id: "anime", ...CATEGORY_THEME_PALETTES.anime },
	{ id: "minisserie", ...CATEGORY_THEME_PALETTES.minisserie },
	{ id: "documentario", ...CATEGORY_THEME_PALETTES.documentario },
	{ id: "curta", ...CATEGORY_THEME_PALETTES.curta },
];

function sanitizeHex(hex: string | undefined | null): string {
	const cleaned = (hex ?? "").trim();
	if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toLowerCase();
	return DEFAULT_ACCENT;
}

/**
 * Computes an accessible foreground text color (#161412 dark vs #ffffff light)
 * for filled buttons/badges rendered on top of the given hex accent color,
 * using WCAG 2.1 relative luminance.
 */
export function computeAccentForeground(hex: string): "#161412" | "#ffffff" {
	const clean = sanitizeHex(hex).slice(1);
	const r = parseInt(clean.slice(0, 2), 16) / 255;
	const g = parseInt(clean.slice(2, 4), 16) / 255;
	const b = parseInt(clean.slice(4, 6), 16) / 255;

	const linearize = (c: number): number =>
		c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

	const luminance = 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
	return luminance > 0.36 ? "#161412" : "#ffffff";
}

export interface ResolveCategoryThemeOptions {
	enabled: boolean;
	activeTab?: HubTab;
	selectedType?: MediaTypeId;
	itemType?: ConcreteMediaType;
	locale?: ResolvedLocale;
}

export function resolveCategoryTheme(options: ResolveCategoryThemeOptions): ResolvedCategoryTheme {
	const { enabled, activeTab, selectedType = "all", itemType, locale } = options;

	if (!enabled) {
		return {
			active: false,
			accent: DEFAULT_ACCENT,
			accentFg: computeAccentForeground(DEFAULT_ACCENT),
			secondary: DEFAULT_SECONDARY,
			typeId: "all",
			label: null,
		};
	}

	if (itemType) {
		const palette = CATEGORY_THEME_PALETTES[itemType];
		return {
			active: true,
			accent: palette.accent,
			accentFg: computeAccentForeground(palette.accent),
			secondary: palette.secondary,
			typeId: itemType,
			label: getMediaTypeLabel(itemType, locale),
		};
	}

	if (
		activeTab === "lists" ||
		activeTab === "diary" ||
		activeTab === "connections" ||
		selectedType === "all"
	) {
		return {
			active: false,
			accent: DEFAULT_ACCENT,
			accentFg: computeAccentForeground(DEFAULT_ACCENT),
			secondary: DEFAULT_SECONDARY,
			typeId: "all",
			label: null,
		};
	}

	const palette = CATEGORY_THEME_PALETTES[selectedType];
	return {
		active: true,
		accent: palette.accent,
		accentFg: computeAccentForeground(palette.accent),
		secondary: palette.secondary,
		typeId: selectedType,
		label: getMediaTypeLabel(selectedType, locale),
	};
}
