import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { App } from "obsidian";
import type {
	CineVaultSettings,
	ConcreteMediaType,
	HubTab,
	MediaItem,
	ViewMode,
} from "../types/media";
import { indexVaultMedia } from "../data/vaultIndex";
import { toggleMediaFavorite } from "../data/mediaWriter";
import {
	DEFAULT_FILTER_STATE,
	filterAndSortMedia,
	type MediaFilterState,
} from "../data/filterAndSort";
import { resolveCategoryTheme } from "../data/categoryTheme";
import { I18nProvider, useI18n } from "../i18n/react";
import { PlusIcon } from "./icons/MediaIcons";
import { FilterBar } from "./components/FilterBar";
import { MediaGrid } from "./components/MediaGrid";
import { ShowcaseView } from "./components/ShowcaseView";
import { MediaDetailModal } from "./components/MediaDetailModal";
import { AddMediaModal } from "./components/AddMediaModal";

export interface CineHubAppProps {
	app: App;
	settings: CineVaultSettings;
	systemLanguage?: string;
	initialOpenAddModal?: boolean;
	onConsumeOpenAddModal?: () => void;
}

const CineHubInner: React.FC<CineHubAppProps> = ({
	app,
	settings,
	initialOpenAddModal = false,
	onConsumeOpenAddModal,
}) => {
	const { t, locale } = useI18n();

	const [items, setItems] = useState<MediaItem[]>(() => indexVaultMedia(app, settings));
	const [activeTab, setActiveTab] = useState<HubTab>("showcase");
	const [filters, setFilters] = useState<MediaFilterState>(DEFAULT_FILTER_STATE);
	const [viewMode, setViewMode] = useState<ViewMode>(settings.defaultViewMode);
	const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
	const [showAddModal, setShowAddModal] = useState<boolean>(initialOpenAddModal);

	useEffect(() => {
		setViewMode(settings.defaultViewMode);
	}, [settings.defaultViewMode]);

	useEffect(() => {
		if (initialOpenAddModal) {
			setShowAddModal(true);
			onConsumeOpenAddModal?.();
		}
	}, [initialOpenAddModal, onConsumeOpenAddModal]);

	const refreshIndex = useCallback(() => {
		setItems(indexVaultMedia(app, settings));
	}, [app, settings]);

	useEffect(() => {
		refreshIndex();

		let timer: number | null = null;
		const scheduleRefresh = (): void => {
			if (timer !== null) window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				timer = null;
				refreshIndex();
			}, 250);
		};

		const refMeta = app.metadataCache.on("changed", scheduleRefresh);
		const refCreate = app.vault.on("create", scheduleRefresh);
		const refDelete = app.vault.on("delete", scheduleRefresh);
		const refRename = app.vault.on("rename", scheduleRefresh);

		return () => {
			if (timer !== null) window.clearTimeout(timer);
			app.metadataCache.offref(refMeta);
			app.vault.offref(refCreate);
			app.vault.offref(refDelete);
			app.vault.offref(refRename);
		};
	}, [app, refreshIndex]);

	const filteredItems = useMemo(
		() => filterAndSortMedia(items, filters),
		[items, filters]
	);

	const selectedItem = useMemo(
		() => (selectedItemId ? items.find((i) => i.id === selectedItemId) ?? null : null),
		[items, selectedItemId]
	);

	const activeTheme = useMemo(
		() =>
			resolveCategoryTheme({
				enabled: settings.dynamicThemeEnabled,
				activeTab,
				selectedType: activeTab === "library" ? filters.type : "all",
				locale,
			}),
		[settings.dynamicThemeEnabled, activeTab, filters.type, locale]
	);

	const rootStyle = useMemo(
		() =>
			({
				...(activeTheme.active
					? {
							"--cvh-accent": activeTheme.accent,
							"--cvh-accent-fg": activeTheme.accentFg,
							"--cvh-accent-secondary": activeTheme.secondary,
						}
					: {}),
			}) as React.CSSProperties,
		[activeTheme]
	);

	const handleSelectItem = useCallback((item: MediaItem) => {
		setSelectedItemId(item.id);
	}, []);

	const handleToggleFavorite = useCallback(
		(item: MediaItem) => {
			void toggleMediaFavorite(app, item.filePath, !item.favorite).then(() => {
				refreshIndex();
			});
		},
		[app, refreshIndex]
	);

	const handleResetFilters = useCallback(() => {
		setFilters(DEFAULT_FILTER_STATE);
	}, []);

	const handleExploreGenre = useCallback((genre: string) => {
		setFilters({ ...DEFAULT_FILTER_STATE, genre });
		setActiveTab("library");
	}, []);

	const hasModalOpen = Boolean(selectedItem) || showAddModal;
	const initialAddType: ConcreteMediaType =
		filters.type !== "all" ? filters.type : "filme";

	// Phase 1 keeps toolbar clean with [Showcase | Library]; Diary & Lists arrive in Phase 3.
	const tabs: Array<{ id: HubTab; label: string }> = [
		{ id: "showcase", label: t("tabs.showcase") },
		{ id: "library", label: t("tabs.library") },
	];

	return (
		<div
			className={`cvh-root ${activeTheme.active ? "has-dynamic-theme" : ""} ${hasModalOpen ? "has-modal-open" : ""}`}
			style={rootStyle}
		>
			<header className="cvh-toolbar">
				<div className="cvh-toolbar-left">
					<div className="cvh-tabs" role="tablist">
						{tabs.map((tab) => (
							<button
								key={tab.id}
								type="button"
								role="tab"
								aria-selected={activeTab === tab.id}
								className={`cvh-tab ${activeTab === tab.id ? "is-active" : ""}`}
								onClick={() => setActiveTab(tab.id)}
							>
								{tab.label}
							</button>
						))}
					</div>
					{items.length > 0 && (
						<span className="cvh-badge">
							{t("toolbar.totalItems", { count: items.length })}
						</span>
					)}
				</div>

				<div className="cvh-toolbar-right">
					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => setShowAddModal(true)}
					>
						<PlusIcon size={14} />
						<span>{t("toolbar.addMedia")}</span>
					</button>
				</div>
			</header>

			{items.length === 0 ? (
				<main className="cvh-stage cvh-stage-empty">
					<section className="cvh-empty-card">
						<span className="cvh-badge">{t("empty.badge")}</span>
						<h1 className="cvh-empty-title">{t("empty.heading")}</h1>
						<p className="cvh-empty-subtitle">{t("app.subtitle")}</p>
						<p className="cvh-empty-body">
							{t("empty.body", {
								movies: settings.moviesFolder,
								series: settings.seriesFolder,
								anime: settings.animeFolder,
							})}
						</p>
						<div className="cvh-empty-cta">
							<button
								type="button"
								className="cvh-btn-primary"
								onClick={() => setShowAddModal(true)}
							>
								<PlusIcon size={15} />
								<span>{t("empty.addFirst")}</span>
							</button>
						</div>
					</section>
				</main>
			) : (
				<main className="cvh-stage">
					{activeTab === "showcase" ? (
						<ShowcaseView
							items={items}
							ratingDisplayMode={settings.ratingDisplayMode}
							onSelectItem={handleSelectItem}
							onExploreGenre={handleExploreGenre}
						/>
					) : (
						<div className="cvh-library">
							<FilterBar
								allItems={items}
								filteredCount={filteredItems.length}
								filters={filters}
								viewMode={viewMode}
								ratingDisplayMode={settings.ratingDisplayMode}
								onChangeFilters={setFilters}
								onResetFilters={handleResetFilters}
								onChangeViewMode={setViewMode}
							/>
							<MediaGrid
								items={filteredItems}
								viewMode={viewMode}
								sizingMode={settings.cardSizingMode}
								cardWidthPx={settings.cardWidthPx}
								gridColumns={settings.gridColumns}
								ratingDisplayMode={settings.ratingDisplayMode}
								badges={settings.cardBadges}
								onSelect={handleSelectItem}
								onToggleFavorite={handleToggleFavorite}
								onClearFilters={handleResetFilters}
							/>
						</div>
					)}
				</main>
			)}

			{selectedItem && (
				<MediaDetailModal
					app={app}
					item={selectedItem}
					allItems={items}
					settings={settings}
					onClose={() => setSelectedItemId(null)}
					onSaved={refreshIndex}
					onSelectItem={handleSelectItem}
				/>
			)}

			{showAddModal && (
				<AddMediaModal
					app={app}
					settings={settings}
					initialType={initialAddType}
					onClose={() => setShowAddModal(false)}
					onCreated={(createdPath) => {
						setShowAddModal(false);
						refreshIndex();
						window.setTimeout(() => {
							refreshIndex();
							setSelectedItemId(createdPath);
						}, 350);
					}}
				/>
			)}
		</div>
	);
};

export const CineHubApp: React.FC<CineHubAppProps> = (props) => {
	return (
		<I18nProvider
			language={props.settings.language}
			currency={props.settings.currency}
			systemLanguage={props.systemLanguage}
		>
			<CineHubInner {...props} />
		</I18nProvider>
	);
};
