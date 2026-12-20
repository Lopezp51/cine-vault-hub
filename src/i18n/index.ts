import type { MediaFormat, MediaTypeId, WatchStatus } from "../types/media";
import type {
	CurrencyPreference,
	LanguagePreference,
	ResolvedCurrency,
	ResolvedLocale,
	TranslationParams,
} from "./types";
import { ptBR, type TranslationKey } from "./locales/pt-BR";
import { en } from "./locales/en";

export type {
	CurrencyPreference,
	LanguagePreference,
	ResolvedCurrency,
	ResolvedLocale,
	TranslationParams,
} from "./types";
export type { TranslationKey } from "./locales/pt-BR";
export { ptBR, en };

const DICTIONARIES: Record<ResolvedLocale, Record<TranslationKey, string>> = {
	"pt-BR": ptBR,
	en,
};

let currentLocale: ResolvedLocale = "pt-BR";
let currentCurrency: ResolvedCurrency = "BRL";
let currentSystemLanguage = "en";

export function resolveLocale(
	pref: LanguagePreference | undefined,
	systemLang?: string
): ResolvedLocale {
	if (pref === "pt-BR" || pref === "en") return pref;
	const raw = (systemLang ?? currentSystemLanguage ?? "en").trim().toLowerCase();
	if (raw === "pt" || raw.startsWith("pt-") || raw.startsWith("pt_")) {
		return "pt-BR";
	}
	return "en";
}

export function resolveCurrency(
	pref: CurrencyPreference | undefined,
	locale: ResolvedLocale
): ResolvedCurrency {
	if (pref === "BRL" || pref === "USD" || pref === "EUR") return pref;
	return locale === "pt-BR" ? "BRL" : "USD";
}

export function getCurrencySymbol(currency: ResolvedCurrency): string {
	if (currency === "BRL") return "R$";
	if (currency === "EUR") return "€";
	return "$";
}

export function setSystemLanguage(lang: string | undefined | null): void {
	if (typeof lang === "string" && lang.trim()) {
		currentSystemLanguage = lang.trim();
	}
}

export function configureI18n(
	languagePref: LanguagePreference | undefined,
	currencyPref: CurrencyPreference | undefined,
	systemLang?: string
): { locale: ResolvedLocale; currency: ResolvedCurrency } {
	if (systemLang !== undefined) {
		setSystemLanguage(systemLang);
	}
	currentLocale = resolveLocale(languagePref, currentSystemLanguage);
	currentCurrency = resolveCurrency(currencyPref, currentLocale);
	return { locale: currentLocale, currency: currentCurrency };
}

export function getActiveLocale(): ResolvedLocale {
	return currentLocale;
}

export function getActiveCurrency(): ResolvedCurrency {
	return currentCurrency;
}

export function getIntlLocale(locale: ResolvedLocale = currentLocale): string {
	return locale === "pt-BR" ? "pt-BR" : "en-US";
}

export function t(
	key: TranslationKey,
	params?: TranslationParams,
	locale: ResolvedLocale = currentLocale
): string {
	const dict = DICTIONARIES[locale] ?? DICTIONARIES.en;
	let text = dict[key] ?? DICTIONARIES["pt-BR"][key] ?? key;
	if (params) {
		for (const [k, v] of Object.entries(params)) {
			text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
		}
	}
	return text;
}

export function formatCurrency(
	value: number,
	currency: ResolvedCurrency = currentCurrency,
	locale: ResolvedLocale = currentLocale
): string {
	const safe = Number.isFinite(value) ? value : 0;
	try {
		return new Intl.NumberFormat(getIntlLocale(locale), {
			style: "currency",
			currency,
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		}).format(safe);
	} catch {
		return `${getCurrencySymbol(currency)} ${safe.toFixed(2)}`;
	}
}

export function getMediaTypeLabel(
	id: MediaTypeId,
	locale: ResolvedLocale = currentLocale
): string {
	const pt = locale === "pt-BR";
	switch (id) {
		case "all":
			return pt ? "Todos" : "All";
		case "filme":
			return pt ? "Filmes" : "Movies";
		case "serie":
			return pt ? "Séries" : "TV Shows";
		case "anime":
			return "Animes";
		case "minisserie":
			return pt ? "Minisséries" : "Miniseries";
		case "documentario":
			return pt ? "Documentários" : "Documentaries";
		case "curta":
			return pt ? "Curtas" : "Shorts";
	}
}

export function getWatchStatusLabel(
	status: WatchStatus | string,
	locale: ResolvedLocale = currentLocale
): string {
	if (locale === "pt-BR") return status;
	switch (status) {
		case "Assistindo":
			return "Watching";
		case "Assistido":
			return "Watched";
		case "Watchlist":
			return "Watchlist";
		case "Em Dia":
			return "Caught Up";
		case "Pausado":
			return "Paused";
		case "Abandonado":
			return "Dropped";
		case "Biblioteca":
			return "Library";
		default:
			return status;
	}
}

export function getMediaFormatLabel(
	format: MediaFormat | string,
	locale: ResolvedLocale = currentLocale
): string {
	if (locale === "pt-BR") return format;
	return format;
}
