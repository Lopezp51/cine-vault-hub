import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Notice, TFile, type App, type TAbstractFile } from "obsidian";
import type {
	CineVaultSettings,
	ConcreteMediaType,
	HubTab,
	MediaEditableFields,
	MediaItem,
	ViewMode,
} from "../types/media";
import {
	indexCuratedLists,
	indexSingleVaultFile,
	indexVaultMedia,
	resolveVaultAssetUrl,
} from "../data/vaultIndex";
import { toggleMediaFavorite, updateMediaFrontmatter } from "../data/mediaWriter";
import { mediaItemToEditable } from "../data/normalize";
import { getLocalTodayIso } from "../data/mediaNotebook";
import {
	buildChildCountMap,
	buildEpisodeDeltaPatch,
	computeFranchiseSummary,
	isChildEntry,
} from "../data/seriesTracker";
import type { CuratedList } from "../data/curatedLists";
import {
	DEFAULT_FILTER_STATE,
	filterAndSortMedia,
	type MediaFilterState,
} from "../data/filterAndSort";
import { resolveCategoryTheme } from "../data/categoryTheme";
import {
	canGoBack,
	canGoForward,
	createNavHistory,
	currentNavState,
	goBack,
	goForward,
	pushNavHistory,
	replaceNavHistory,
	type NavHistoryState,
} from "../data/navHistory";
import { I18nProvider, useI18n } from "../i18n/react";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	PlusIcon,
	SettingsGearIcon,
	TrophyIcon,
	UploadIcon,
	ZapIcon,
} from "./icons/MediaIcons";
import { FilterBar } from "./components/FilterBar";
import { FranchiseBanner } from "./components/FranchiseBanner";
import { MediaGrid } from "./components/MediaGrid";
import { ShowcaseView } from "./components/ShowcaseView";
import { DiaryView } from "./components/DiaryView";
import { ListsView } from "./components/ListsView";
import { AnalyticsView } from "./components/AnalyticsView";
import { MediaDetailModal } from "./components/MediaDetailModal";
import { AddMediaModal } from "./components/AddMediaModal";
import { LetterboxdImportModal } from "./components/LetterboxdImportModal";
import { TmdbSyncPopover } from "./components/TmdbSyncPopover";
import { TriageModal } from "./components/TriageModal";
import { WrappedModal } from "./components/WrappedModal";

export interface CineHubAppProps {
	app: App;
	settings: CineVaultSettings;
	systemLanguage?: string;
	initialOpenAddModal?: boolean;
	onConsumeOpenAddModal?: () => void;
	initialOpenImportModal?: boolean;
	onConsumeOpenImportModal?: () => void;
	initialOpenTriageModal?: boolean;
	onConsumeOpenTriageModal?: () => void;
	initialOpenWrappedModal?: boolean;
	onConsumeOpenWrappedModal?: () => void;
	onOpenSettings?: () => void;
}

interface HubNavSnapshot {
	tab: HubTab;
	filters: MediaFilterState;
	selectedItemId: string | null;
	selectedListId: string | null;
}

function areFiltersEqual(a: MediaFilterState, b: MediaFilterState): boolean {
	return (
		a.searchQuery === b.searchQuery &&
		a.type === b.type &&
		a.source === b.source &&
		a.status === b.status &&
		a.genre === b.genre &&
		a.franchise === b.franchise &&
		a.decade === b.decade &&
		a.releaseYear === b.releaseYear &&
		a.runtimeBucket === b.runtimeBucket &&
		a.minRating === b.minRating &&
		a.exactRating === b.exactRating &&
		a.onlyFavorites === b.onlyFavorites &&
		a.onlyOwned === b.onlyOwned &&
		a.onlyCinema === b.onlyCinema &&
		a.onlyOwnedUnwatched === b.onlyOwnedUnwatched &&
		(a.childFilter ?? "default") === (b.childFilter ?? "default") &&
		a.sortBy === b.sortBy
	);
}

function areSnapshotsEqual(a: HubNavSnapshot, b: HubNavSnapshot): boolean {
	return (
		a.tab === b.tab &&
		a.selectedItemId === b.selectedItemId &&
		a.selectedListId === b.selectedListId &&
		areFiltersEqual(a.filters, b.filters)
	);
}

const CineHubInner: React.FC<CineHubAppProps> = ({
	app,
	settings,
	initialOpenAddModal = false,
	onConsumeOpenAddModal,
	initialOpenImportModal = false,
	onConsumeOpenImportModal,
	initialOpenTriageModal = false,
	onConsumeOpenTriageModal,
	initialOpenWrappedModal = false,
	onConsumeOpenWrappedModal,
	onOpenSettings,
}) => {
	const { t, locale } = useI18n();
	const rootRef = useRef<HTMLDivElement | null>(null);

	const [items, setItems] = useState<MediaItem[]>(() => indexVaultMedia(app, settings));
	const [curatedLists, setCuratedLists] = useState<CuratedList[]>([]);
	const [navHistory, setNavHistory] = useState<NavHistoryState<HubNavSnapshot>>(() =>
		createNavHistory<HubNavSnapshot>({
			tab: "showcase",
			filters: DEFAULT_FILTER_STATE,
			selectedItemId: null,
			selectedListId: null,
		})
	);
	const [viewMode, setViewMode] = useState<ViewMode>(settings.defaultViewMode);
	const [showAddModal, setShowAddModal] = useState<boolean>(initialOpenAddModal);
	const [showImportModal, setShowImportModal] = useState<boolean>(initialOpenImportModal);
	const [showTriageModal, setShowTriageModal] = useState<boolean>(initialOpenTriageModal);
	const [showWrappedModal, setShowWrappedModal] = useState<boolean>(initialOpenWrappedModal);
	const [wrappedInitialYear, setWrappedInitialYear] = useState<number | "all" | undefined>(
		undefined
	);
	const [showTmdbPopover, setShowTmdbPopover] = useState<boolean>(false);
	const [scrollResetNonce, setScrollResetNonce] = useState<number>(0);

	const currentSnap = currentNavState(navHistory);
	const activeTab = currentSnap.tab;
	const filters = currentSnap.filters;
	const selectedItemId = currentSnap.selectedItemId;
	const selectedListId = currentSnap.selectedListId;
	const backEnabled = canGoBack(navHistory);
	const forwardEnabled = canGoForward(navHistory);

	const navigateTo = useCallback((next: HubNavSnapshot) => {
		setNavHistory((prev) => pushNavHistory(prev, next, areSnapshotsEqual));
	}, []);

	const handleGoBack = useCallback(() => {
		setNavHistory((prev) => goBack(prev));
	}, []);

	const handleGoForward = useCallback(() => {
		setNavHistory((prev) => goForward(prev));
	}, []);

	const handleChangeTab = useCallback(
		(tab: HubTab) => {
			setNavHistory((prev) => {
				const cur = currentNavState(prev);
				return pushNavHistory(
					prev,
					{
						...cur,
						tab,
						selectedItemId: null,
						selectedListId: tab === "lists" ? cur.selectedListId : null,
					},
					areSnapshotsEqual
				);
			});
			setScrollResetNonce((n) => n + 1);
		},
		[]
	);

	const handleSelectListId = useCallback((listId: string | null) => {
		setNavHistory((prev) => {
			const cur = currentNavState(prev);
			return pushNavHistory(
				prev,
				{ ...cur, tab: "lists", selectedListId: listId },
				areSnapshotsEqual
			);
		});
	}, []);

	const handleChangeFilters = useCallback((nextFilters: MediaFilterState) => {
		setNavHistory((prev) => {
			const cur = currentNavState(prev);
			const nextSnap: HubNavSnapshot = { ...cur, filters: nextFilters };
			// Keep search keystrokes in-place so typing doesn't flood navigation history.
			const onlySearchChanged =
				cur.filters.searchQuery !== nextFilters.searchQuery &&
				areFiltersEqual(
					{ ...cur.filters, searchQuery: "" },
					{ ...nextFilters, searchQuery: "" }
				);
			if (onlySearchChanged) {
				return replaceNavHistory(prev, nextSnap);
			}
			return pushNavHistory(prev, nextSnap, areSnapshotsEqual);
		});
	}, []);

	const handleResetFilters = useCallback(() => {
		setNavHistory((prev) => {
			const cur = currentNavState(prev);
			return pushNavHistory(
				prev,
				{ ...cur, filters: DEFAULT_FILTER_STATE },
				areSnapshotsEqual
			);
		});
	}, []);

	const handleSelectItem = useCallback((item: MediaItem) => {
		setNavHistory((prev) => {
			const cur = currentNavState(prev);
			return pushNavHistory(
				prev,
				{ ...cur, selectedItemId: item.id },
				areSnapshotsEqual
			);
		});
	}, []);

	const handleCloseDetailModal = useCallback(() => {
		setNavHistory((prev) => {
			const cur = currentNavState(prev);
			if (!cur.selectedItemId) return prev;
			// If previous history entry is the exact underlying screen without the modal, step back cleanly.
			if (prev.index > 0) {
				const prevSnap = prev.entries[prev.index - 1];
				if (
					prevSnap &&
					prevSnap.selectedItemId === null &&
					prevSnap.tab === cur.tab &&
					areFiltersEqual(prevSnap.filters, cur.filters)
				) {
					return goBack(prev);
				}
			}
			return pushNavHistory(
				prev,
				{ ...cur, selectedItemId: null },
				areSnapshotsEqual
			);
		});
	}, []);

	const handleExploreGenre = useCallback(
		(genre: string) => {
			navigateTo({
				tab: "library",
				filters: { ...DEFAULT_FILTER_STATE, genre },
				selectedItemId: null,
				selectedListId: null,
			});
			setScrollResetNonce((n) => n + 1);
		},
		[navigateTo]
	);

	const handleExploreFranchise = useCallback(
		(franchise: string) => {
			navigateTo({
				tab: "library",
				filters: { ...DEFAULT_FILTER_STATE, franchise, sortBy: "year_asc" },
				selectedItemId: null,
				selectedListId: null,
			});
			setScrollResetNonce((n) => n + 1);
		},
		[navigateTo]
	);

	const handleApplyAnalyticsFilter = useCallback(
		(patch: Partial<MediaFilterState>) => {
			navigateTo({
				tab: "library",
				filters: { ...DEFAULT_FILTER_STATE, ...patch },
				selectedItemId: null,
				selectedListId: null,
			});
			setScrollResetNonce((n) => n + 1);
		},
		[navigateTo]
	);

	// Reset scroll container to top whenever switching tabs, lists, or jumping via genre/franchise/analytics filters
	useEffect(() => {
		const rootEl = rootRef.current;
		if (!rootEl) return;
		const scrollContainer =
			(rootEl.closest(".view-content") as HTMLElement | null) ?? rootEl.parentElement;
		if (scrollContainer) {
			scrollContainer.scrollTop = 0;
		}
		if (rootEl.scrollTop > 0) {
			rootEl.scrollTop = 0;
		}
	}, [activeTab, selectedListId, scrollResetNonce]);

	const handleOpenWrapped = useCallback((year?: number | "all") => {
		setShowTmdbPopover(false);
		setWrappedInitialYear(year);
		setShowWrappedModal(true);
	}, []);

	// Mouse side buttons (Back = 3, Forward = 4) and Alt+Left / Alt+Right keyboard navigation
	useEffect(() => {
		const isEventInsideHub = (target: EventTarget | null): boolean => {
			const rootEl = rootRef.current;
			if (!rootEl || rootEl.offsetParent === null) return false;
			if (target instanceof Node && rootEl.contains(target)) return true;
			return false;
		};

		const onMouseDown = (e: MouseEvent): void => {
			if (e.button !== 3 && e.button !== 4) return;
			if (!isEventInsideHub(e.target)) return;
			if (
				(e.button === 3 &&
					(showAddModal ||
						showImportModal ||
						showTriageModal ||
						showWrappedModal ||
						backEnabled)) ||
				(e.button === 4 && forwardEnabled)
			) {
				e.preventDefault();
				e.stopPropagation();
			}
		};

		const onMouseUp = (e: MouseEvent): void => {
			if (e.button !== 3 && e.button !== 4) return;
			if (!isEventInsideHub(e.target)) return;

			if (e.button === 3) {
				if (showAddModal) {
					e.preventDefault();
					e.stopPropagation();
					setShowAddModal(false);
					return;
				}
				if (showImportModal) {
					e.preventDefault();
					e.stopPropagation();
					setShowImportModal(false);
					return;
				}
				if (showTriageModal) {
					e.preventDefault();
					e.stopPropagation();
					setShowTriageModal(false);
					return;
				}
				if (showWrappedModal) {
					e.preventDefault();
					e.stopPropagation();
					setShowWrappedModal(false);
					return;
				}
				if (backEnabled) {
					e.preventDefault();
					e.stopPropagation();
					handleGoBack();
				}
				return;
			}

			if (e.button === 4 && forwardEnabled) {
				e.preventDefault();
				e.stopPropagation();
				handleGoForward();
			}
		};

		const onKeyDown = (e: KeyboardEvent): void => {
			if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
			const target = e.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}
			const rootEl = rootRef.current;
			if (!rootEl || rootEl.offsetParent === null) return;

			if (e.key === "ArrowLeft" && backEnabled) {
				e.preventDefault();
				handleGoBack();
			} else if (e.key === "ArrowRight" && forwardEnabled) {
				e.preventDefault();
				handleGoForward();
			}
		};

		window.addEventListener("mousedown", onMouseDown, true);
		window.addEventListener("mouseup", onMouseUp, true);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mousedown", onMouseDown, true);
			window.removeEventListener("mouseup", onMouseUp, true);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [
		backEnabled,
		forwardEnabled,
		handleGoBack,
		handleGoForward,
		showAddModal,
		showImportModal,
		showTriageModal,
		showWrappedModal,
	]);

	useEffect(() => {
		setViewMode(settings.defaultViewMode);
	}, [settings.defaultViewMode]);

	useEffect(() => {
		if (initialOpenAddModal) {
			setShowAddModal(true);
			onConsumeOpenAddModal?.();
		}
	}, [initialOpenAddModal, onConsumeOpenAddModal]);

	useEffect(() => {
		if (initialOpenImportModal) {
			setShowImportModal(true);
			onConsumeOpenImportModal?.();
		}
	}, [initialOpenImportModal, onConsumeOpenImportModal]);

	useEffect(() => {
		if (initialOpenTriageModal) {
			setShowTriageModal(true);
			onConsumeOpenTriageModal?.();
		}
	}, [initialOpenTriageModal, onConsumeOpenTriageModal]);

	useEffect(() => {
		if (initialOpenWrappedModal) {
			setWrappedInitialYear(undefined);
			setShowWrappedModal(true);
			onConsumeOpenWrappedModal?.();
		}
	}, [initialOpenWrappedModal, onConsumeOpenWrappedModal]);

	const refreshIndex = useCallback(() => {
		setItems(indexVaultMedia(app, settings));
	}, [app, settings]);

	const refreshLists = useCallback(async () => {
		const loaded = await indexCuratedLists(app, settings);
		setCuratedLists(loaded);
	}, [app, settings]);

	const handlePatchItem = useCallback(
		(filePath: string, patch: Partial<MediaEditableFields>) => {
			setItems((prev) => {
				const idx = prev.findIndex((entry) => entry.filePath === filePath);
				if (idx < 0) return prev;
				const current = prev[idx];
				const nextPoster = patch.poster !== undefined ? patch.poster : current.poster;
				const nextBackdrop =
					patch.backdrop !== undefined ? patch.backdrop : current.backdrop;
				const stamp = Date.now();
				const updated: MediaItem = {
					...current,
					...patch,
					watchLog: patch.watchLog ?? current.watchLog,
					posterUrl:
						patch.poster !== undefined
							? nextPoster
								? resolveVaultAssetUrl(app, nextPoster, filePath, stamp)
								: null
							: current.posterUrl,
					backdropUrl:
						patch.backdrop !== undefined
							? nextBackdrop
								? resolveVaultAssetUrl(app, nextBackdrop, filePath, stamp)
								: null
							: current.backdropUrl,
					mtime: stamp,
				};
				const nextList = prev.slice();
				nextList[idx] = updated;
				return nextList;
			});
		},
		[app]
	);

	useEffect(() => {
		refreshIndex();
		void refreshLists();

		const pendingFiles = new Set<TFile>();
		let batchTimer: number | null = null;
		let fullTimer: number | null = null;
		const listsPrefix = `${settings.listsFolder.trim().replace(/^\/+|\/+$/g, "")}/`;

		const flushPendingFiles = (): void => {
			batchTimer = null;
			const toUpdate = Array.from(pendingFiles);
			pendingFiles.clear();
			if (toUpdate.length === 0) return;

			if (toUpdate.some((f) => f.path.startsWith(listsPrefix))) {
				void refreshLists();
			}

			// If many files changed at once (e.g. bulk import), do one clean full scan.
			if (toUpdate.length > 25) {
				refreshIndex();
				return;
			}

			setItems((prev) => {
				const byPath = new Map<string, MediaItem>();
				for (const entry of prev) byPath.set(entry.filePath, entry);
				let changed = false;

				for (const file of toUpdate) {
					const indexed = indexSingleVaultFile(app, file, settings);
					if (indexed) {
						byPath.set(file.path, indexed);
						changed = true;
					} else if (byPath.delete(file.path)) {
						changed = true;
					}
				}
				return changed ? Array.from(byPath.values()) : prev;
			});
		};

		const queueSingleFile = (file: TAbstractFile): void => {
			if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md") return;
			pendingFiles.add(file);
			if (batchTimer !== null) window.clearTimeout(batchTimer);
			batchTimer = window.setTimeout(flushPendingFiles, 120);
		};

		const handleDelete = (file: TAbstractFile): void => {
			if (!(file instanceof TFile)) return;
			if (file.path.startsWith(listsPrefix)) {
				void refreshLists();
			}
			setItems((prev) => {
				const filtered = prev.filter((entry) => entry.filePath !== file.path);
				return filtered.length === prev.length ? prev : filtered;
			});
		};

		const scheduleFullRefresh = (): void => {
			if (fullTimer !== null) window.clearTimeout(fullTimer);
			fullTimer = window.setTimeout(() => {
				fullTimer = null;
				refreshIndex();
				void refreshLists();
			}, 250);
		};

		const refMeta = app.metadataCache.on("changed", queueSingleFile);
		const refCreate = app.vault.on("create", queueSingleFile);
		const refDelete = app.vault.on("delete", handleDelete);
		const refRename = app.vault.on("rename", scheduleFullRefresh);

		return () => {
			if (batchTimer !== null) window.clearTimeout(batchTimer);
			if (fullTimer !== null) window.clearTimeout(fullTimer);
			app.metadataCache.offref(refMeta);
			app.vault.offref(refCreate);
			app.vault.offref(refDelete);
			app.vault.offref(refRename);
		};
	}, [app, settings, refreshIndex, refreshLists]);

	const primaryItems = useMemo(
		() =>
			settings.hideChildrenFromLibrary
				? items.filter((entry) => !isChildEntry(entry))
				: items,
		[items, settings.hideChildrenFromLibrary]
	);

	const childCountByParentId = useMemo(() => buildChildCountMap(items), [items]);

	const filteredItems = useMemo(
		() =>
			filterAndSortMedia(items, filters, {
				hideChildrenFromLibrary: settings.hideChildrenFromLibrary,
			}),
		[items, filters, settings.hideChildrenFromLibrary]
	);

	const franchiseSummary = useMemo(
		() =>
			filters.franchise !== "all"
				? computeFranchiseSummary(
						items,
						filters.franchise,
						settings.hideChildrenFromLibrary &&
							(filters.childFilter ?? "default") === "default"
					)
				: null,
		[items, filters.franchise, filters.childFilter, settings.hideChildrenFromLibrary]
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

	const handleToggleFavorite = useCallback(
		(item: MediaItem) => {
			const nextFav = !item.favorite;
			handlePatchItem(item.filePath, { favorite: nextFav });
			void toggleMediaFavorite(app, item.filePath, nextFav);
		},
		[app, handlePatchItem]
	);

	const handleIncrementEpisode = useCallback(
		(item: MediaItem) => {
			const patch = buildEpisodeDeltaPatch(item, 1, getLocalTodayIso());
			if (Object.keys(patch).length === 0) return;
			handlePatchItem(item.filePath, patch);
			const fullFields: MediaEditableFields = {
				...mediaItemToEditable(item),
				...patch,
			};
			if (patch.status === "Assistido" && item.status !== "Assistido") {
				new Notice(t("series.completedNotice", { title: item.title }));
			}
			void updateMediaFrontmatter(app, item.filePath, fullFields);
		},
		[app, handlePatchItem, t]
	);

	const hasModalOpen =
		Boolean(selectedItem) ||
		showAddModal ||
		showImportModal ||
		showTriageModal ||
		showWrappedModal;
	const initialAddType: ConcreteMediaType =
		filters.type !== "all" ? filters.type : "filme";

	const tabs: Array<{ id: HubTab; label: string }> = [
		{ id: "showcase", label: t("tabs.showcase") },
		{ id: "library", label: t("tabs.library") },
		{ id: "diary", label: t("tabs.diary") },
		{ id: "lists", label: t("tabs.lists") },
		{ id: "analytics", label: t("tabs.analytics") },
	];

	return (
		<div
			ref={rootRef}
			className={`cvh-root ${activeTheme.active ? "has-dynamic-theme" : ""} ${hasModalOpen ? "has-modal-open" : ""}`}
			style={rootStyle}
		>
			<header className="cvh-toolbar">
				<div className="cvh-toolbar-left">
					<div className="cvh-nav-history" role="group">
						<button
							type="button"
							className="cvh-nav-btn"
							title={t("toolbar.back")}
							disabled={!backEnabled}
							onClick={handleGoBack}
						>
							<ChevronLeftIcon size={14} />
						</button>
						<button
							type="button"
							className="cvh-nav-btn"
							title={t("toolbar.forward")}
							disabled={!forwardEnabled}
							onClick={handleGoForward}
						>
							<ChevronRightIcon size={14} />
						</button>
					</div>

					<div className="cvh-tabs" role="tablist">
						{tabs.map((tab) => (
							<button
								key={tab.id}
								type="button"
								role="tab"
								aria-selected={activeTab === tab.id}
								className={`cvh-tab ${activeTab === tab.id ? "is-active" : ""}`}
								onClick={() => handleChangeTab(tab.id)}
							>
								{tab.label}
							</button>
						))}
					</div>
					{primaryItems.length > 0 && (
						<span className="cvh-badge">
							{t("toolbar.totalItems", { count: primaryItems.length })}
						</span>
					)}
				</div>

				<div className="cvh-toolbar-right">
					{items.length > 0 && (
						<>
							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								onClick={() => {
									setShowTmdbPopover(false);
									setShowTriageModal(true);
								}}
							>
								<ZapIcon size={14} />
								<span>{t("toolbar.triage")}</span>
							</button>

							<button
								type="button"
								className="cvh-btn-secondary cvh-btn-sm"
								onClick={() => handleOpenWrapped(undefined)}
							>
								<TrophyIcon size={14} />
								<span>{t("toolbar.wrapped")}</span>
							</button>
						</>
					)}

					<button
						type="button"
						className="cvh-btn-secondary cvh-btn-sm"
						onClick={() => {
							setShowTmdbPopover(false);
							setShowImportModal(true);
						}}
					>
						<UploadIcon size={14} />
						<span>{t("toolbar.importLetterboxd")}</span>
					</button>

					<TmdbSyncPopover
						app={app}
						settings={settings}
						items={items}
						open={showTmdbPopover}
						onToggle={() => setShowTmdbPopover((prev) => !prev)}
						onClose={() => setShowTmdbPopover(false)}
						onOpenSettings={() => onOpenSettings?.()}
						onItemUpdated={refreshIndex}
					/>

					<button
						type="button"
						className="cvh-btn-primary cvh-btn-sm"
						onClick={() => {
							setShowTmdbPopover(false);
							setShowAddModal(true);
						}}
					>
						<PlusIcon size={14} />
						<span>{t("toolbar.addMedia")}</span>
					</button>

					{onOpenSettings && (
						<button
							type="button"
							className="cvh-icon-btn cvh-toolbar-gear-btn"
							title={t("toolbar.settings")}
							onClick={onOpenSettings}
						>
							<SettingsGearIcon size={15} />
						</button>
					)}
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
							<button
								type="button"
								className="cvh-btn-secondary"
								onClick={() => setShowImportModal(true)}
							>
								<UploadIcon size={15} />
								<span>{t("empty.importLetterboxd")}</span>
							</button>
						</div>
					</section>
				</main>
			) : (
				<main className="cvh-stage">
					{activeTab === "showcase" ? (
						<ShowcaseView
							items={primaryItems}
							ratingDisplayMode={settings.ratingDisplayMode}
							onSelectItem={handleSelectItem}
							onExploreGenre={handleExploreGenre}
							onOpenLibraryFilter={handleApplyAnalyticsFilter}
							onOpenDiary={() => handleChangeTab("diary")}
							onOpenAnalytics={() => handleChangeTab("analytics")}
						/>
					) : activeTab === "diary" ? (
						<DiaryView
							app={app}
							settings={settings}
							items={items}
							onSelectItem={handleSelectItem}
							onPatchItem={handlePatchItem}
							onOpenWrapped={(yr) => handleOpenWrapped(yr)}
						/>
					) : activeTab === "lists" ? (
						<ListsView
							app={app}
							settings={settings}
							allItems={items}
							lists={curatedLists}
							selectedListId={selectedListId}
							onSelectListId={handleSelectListId}
							onRefreshLists={refreshLists}
							onSelectItem={handleSelectItem}
						/>
					) : activeTab === "analytics" ? (
						<AnalyticsView
							items={primaryItems}
							settings={settings}
							onApplyLibraryFilter={handleApplyAnalyticsFilter}
							onSelectItem={handleSelectItem}
							onOpenWrapped={() => handleOpenWrapped(undefined)}
							onOpenTriage={() => setShowTriageModal(true)}
						/>
					) : (
						<div className="cvh-library">
							<FilterBar
								allItems={items}
								filteredCount={filteredItems.length}
								filters={filters}
								hideChildrenFromLibrary={settings.hideChildrenFromLibrary}
								viewMode={viewMode}
								ratingDisplayMode={settings.ratingDisplayMode}
								onChangeFilters={handleChangeFilters}
								onResetFilters={handleResetFilters}
								onChangeViewMode={setViewMode}
							/>
							{franchiseSummary && (
								<FranchiseBanner
									summary={franchiseSummary}
									ratingDisplayMode={settings.ratingDisplayMode}
									currentSort={filters.sortBy}
									includingChildren={
										!settings.hideChildrenFromLibrary ||
										filters.childFilter === "include"
									}
									onToggleIncludeChildren={
										settings.hideChildrenFromLibrary
											? () =>
													handleChangeFilters({
														...filters,
														childFilter:
															filters.childFilter === "include"
																? "default"
																: "include",
													})
											: undefined
									}
									onToggleChronological={() =>
										handleChangeFilters({
											...filters,
											sortBy:
												filters.sortBy === "year_asc"
													? DEFAULT_FILTER_STATE.sortBy
													: "year_asc",
										})
									}
									onClearFranchise={() =>
										handleChangeFilters({
											...filters,
											franchise: "all",
										})
									}
								/>
							)}
							<MediaGrid
								items={filteredItems}
								childCountByParentId={childCountByParentId}
								viewMode={viewMode}
								sizingMode={settings.cardSizingMode}
								cardWidthPx={settings.cardWidthPx}
								gridColumns={settings.gridColumns}
								ratingDisplayMode={settings.ratingDisplayMode}
								badges={settings.cardBadges}
								onSelect={handleSelectItem}
								onToggleFavorite={handleToggleFavorite}
								onIncrementEpisode={handleIncrementEpisode}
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
					curatedLists={curatedLists}
					settings={settings}
					onClose={handleCloseDetailModal}
					onSaved={refreshIndex}
					onDeleted={(deletedPath) => {
						setItems((prev) => prev.filter((entry) => entry.filePath !== deletedPath));
						handleCloseDetailModal();
					}}
					onPatchItem={handlePatchItem}
					onSelectItem={handleSelectItem}
					onExploreFranchise={handleExploreFranchise}
					onListsChanged={refreshLists}
				/>
			)}

			{showAddModal && (
				<AddMediaModal
					app={app}
					settings={settings}
					initialType={initialAddType}
					onClose={() => setShowAddModal(false)}
					onOpenSettings={onOpenSettings}
					onCreated={(createdPath) => {
						setShowAddModal(false);
						refreshIndex();
						window.setTimeout(() => {
							refreshIndex();
							setNavHistory((prev) => {
								const cur = currentNavState(prev);
								return pushNavHistory(
									prev,
									{ ...cur, selectedItemId: createdPath },
									areSnapshotsEqual
								);
							});
						}, 350);
					}}
				/>
			)}

			{showImportModal && (
				<LetterboxdImportModal
					app={app}
					settings={settings}
					existingItems={items}
					onClose={() => setShowImportModal(false)}
					onCompleted={refreshIndex}
					onOpenTmdbSync={() => setShowTmdbPopover(true)}
				/>
			)}

			{showTriageModal && (
				<TriageModal
					app={app}
					settings={settings}
					items={items}
					onClose={() => setShowTriageModal(false)}
					onPatchItem={handlePatchItem}
					onSelectItem={handleSelectItem}
				/>
			)}

			{showWrappedModal && (
				<WrappedModal
					app={app}
					settings={settings}
					items={items}
					initialYear={wrappedInitialYear}
					onClose={() => setShowWrappedModal(false)}
					onSelectItem={handleSelectItem}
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
