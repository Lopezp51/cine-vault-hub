import React, { createContext, useContext, useMemo } from "react";
import type { MediaFormat, MediaTypeId, WatchStatus } from "../types/media";
import type {
	CurrencyPreference,
	LanguagePreference,
	ResolvedCurrency,
	ResolvedLocale,
	TranslationKey,
	TranslationParams,
} from "./index";
import {
	configureI18n,
	formatCurrency,
	getCurrencySymbol,
	getMediaFormatLabel,
	getMediaTypeLabel,
	getWatchStatusLabel,
	t,
} from "./index";

export interface I18nContextValue {
	locale: ResolvedLocale;
	currency: ResolvedCurrency;
	currencySymbol: string;
	isPt: boolean;
	t: (key: TranslationKey, params?: TranslationParams) => string;
	formatCurrency: (value: number) => string;
	formatMoney: (value: number) => string;
	getMediaTypeLabel: (id: MediaTypeId) => string;
	mediaTypeLabel: (id: MediaTypeId) => string;
	getWatchStatusLabel: (status: WatchStatus | string) => string;
	statusLabel: (status: WatchStatus | string) => string;
	getMediaFormatLabel: (format: MediaFormat | string) => string;
}

function buildContextValue(
	locale: ResolvedLocale,
	currency: ResolvedCurrency
): I18nContextValue {
	const fmtMoney = (val: number) => formatCurrency(val, currency, locale);
	const fmtType = (id: MediaTypeId) => getMediaTypeLabel(id, locale);
	const fmtStatus = (s: WatchStatus | string) => getWatchStatusLabel(s, locale);
	return {
		locale,
		currency,
		currencySymbol: getCurrencySymbol(currency),
		isPt: locale === "pt-BR",
		t: (key, params) => t(key, params, locale),
		formatCurrency: fmtMoney,
		formatMoney: fmtMoney,
		getMediaTypeLabel: fmtType,
		mediaTypeLabel: fmtType,
		getWatchStatusLabel: fmtStatus,
		statusLabel: fmtStatus,
		getMediaFormatLabel: (f) => getMediaFormatLabel(f, locale),
	};
}

const I18nContext = createContext<I18nContextValue>(buildContextValue("pt-BR", "BRL"));

export interface I18nProviderProps {
	language: LanguagePreference;
	currency: CurrencyPreference;
	systemLanguage?: string;
	children?: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
	language,
	currency,
	systemLanguage,
	children,
}) => {
	const value = useMemo(() => {
		const resolved = configureI18n(language, currency, systemLanguage);
		return buildContextValue(resolved.locale, resolved.currency);
	}, [language, currency, systemLanguage]);

	return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
	return useContext(I18nContext);
}
