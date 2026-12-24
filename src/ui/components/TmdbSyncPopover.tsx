import React, { useEffect, useMemo, useRef, useState } from "react";
import { App, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import { mediaItemToEditable } from "../../data/normalize";
import { mergeTmdbIntoEditable } from "../../data/tmdbNormalize";
import { resolveAndDownloadTmdbArtwork } from "../../data/posterDownloader";
import { updateMediaFrontmatter } from "../../data/mediaWriter";
import { findAndFetchTmdbForItem } from "../../providers/tmdbProvider";
import { useI18n } from "../../i18n/react";
import { CloseIcon, SettingsGearIcon, SparklesIcon } from "../icons/MediaIcons";

export interface TmdbSyncPopoverProps {
	app: App;
	settings: CineVaultSettings;
	items: MediaItem[];
	open: boolean;
	onToggle: () => void;
	onClose: () => void;
	onOpenSettings: () => void;
	onItemUpdated: () => void;
}

type SyncScope = "missing" | "incomplete";

function isMissingCoreTmdb(item: MediaItem): boolean {
	return !item.tmdbId || !item.poster;
}

function isIncompleteMetadata(item: MediaItem): boolean {
	return (
		!item.tmdbId ||
		!item.poster ||
		!item.overview ||
		item.genres.length === 0
	);
}

export const TmdbSyncPopover: React.FC<TmdbSyncPopoverProps> = ({
	app,
	settings,
	items,
	open,
	onToggle,
	onClose,
	onOpenSettings,
	onItemUpdated,
}) => {
	const { t } = useI18n();
	const wrapperRef = useRef<HTMLDivElement | null>(null);
	const pausedRef = useRef(false);
	const cancelledRef = useRef(false);

	const [scope, setScope] = useState<SyncScope>("missing");
	const [downloadLocally, setDownloadLocally] = useState(settings.downloadAssetsLocally);
	const [armed, setArmed] = useState(false);
	const [running, setRunning] = useState(false);
	const [paused, setPaused] = useState(false);
	const [currentTitle, setCurrentTitle] = useState("");
	const [stats, setStats] = useState({ done: 0, total: 0, updated: 0, notFound: 0 });

	useEffect(() => {
		setDownloadLocally(settings.downloadAssetsLocally);
	}, [settings.downloadAssetsLocally]);

	useEffect(() => {
		if (!open) {
			setArmed(false);
			return;
		}
		const onDocClick = (e: MouseEvent): void => {
			if (running) return;
			if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
				onClose();
			}
		};
		const onKeyDown = (e: KeyboardEvent): void => {
			if (e.key === "Escape" && !running) {
				e.preventDefault();
				onClose();
			}
		};
		window.addEventListener("mousedown", onDocClick);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mousedown", onDocClick);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [open, running, onClose]);

	const missingItems = useMemo(() => items.filter(isMissingCoreTmdb), [items]);
	const incompleteItems = useMemo(() => items.filter(isIncompleteMetadata), [items]);
	const targetQueue = scope === "missing" ? missingItems : incompleteItems;
	const hasKey = settings.tmdbApiKey.trim().length > 0;

	const startBatchSync = async (): Promise<void> => {
		if (running || targetQueue.length === 0 || !hasKey) return;
		const queueSnapshot = [...targetQueue];
		const effectiveSettings: CineVaultSettings = {
			...settings,
			downloadAssetsLocally: downloadLocally,
		};

		pausedRef.current = false;
		cancelledRef.current = false;
		setPaused(false);
		setArmed(false);
		setRunning(true);
		setStats({ done: 0, total: queueSnapshot.length, updated: 0, notFound: 0 });

		let updated = 0;
		let notFound = 0;

		for (let i = 0; i < queueSnapshot.length; i += 1) {
			while (pausedRef.current && !cancelledRef.current) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 180));
			}
			if (cancelledRef.current) break;

			const item = queueSnapshot[i];
			setCurrentTitle(item.title);

			try {
				const details = await findAndFetchTmdbForItem(item, effectiveSettings);
				if (details) {
					const artwork = await resolveAndDownloadTmdbArtwork(
						app,
						{
							title: item.title,
							tmdbId: details.tmdbId,
							posterPath: !item.poster ? details.posterPath : undefined,
							backdropPath: !item.backdrop ? details.backdropPath : undefined,
						},
						effectiveSettings
					);
					const merged = mergeTmdbIntoEditable(mediaItemToEditable(item), details, {
						localPosterPath: artwork.poster,
						localBackdropPath: artwork.backdrop,
						overwriteExisting: false,
						keepExistingType: true,
					});
					await updateMediaFrontmatter(app, item.filePath, merged);
					updated += 1;
					if (updated % 5 === 0) onItemUpdated();
				} else {
					notFound += 1;
				}
			} catch {
				notFound += 1;
			}

			setStats({
				done: i + 1,
				total: queueSnapshot.length,
				updated,
				notFound,
			});

			// Respectful rate limit between TMDB requests
			if (i < queueSnapshot.length - 1 && !cancelledRef.current) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 260));
			}
		}

		setRunning(false);
		setPaused(false);
		setCurrentTitle("");
		onItemUpdated();
		new Notice(t("tmdb.batch.doneNotice", { updated, notFound }));
	};

	const progressPct =
		stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

	return (
		<div className="cvh-popover-anchor" ref={wrapperRef}>
			<button
				type="button"
				className={`cvh-btn-secondary cvh-btn-sm ${open || running ? "is-active-tool" : ""}`}
				onClick={onToggle}
			>
				<SparklesIcon size={14} />
				<span>{t("toolbar.tmdbSync")}</span>
				{running && (
					<span className="cvh-sync-live-pill">
						{stats.done}/{stats.total}
					</span>
				)}
				{!running && hasKey && missingItems.length > 0 && (
					<span className="cvh-tool-count">{missingItems.length}</span>
				)}
			</button>

			{open && (
				<div className="cvh-popover cvh-tmdb-popover">
					<div className="cvh-popover-head">
						<div>
							<h3 className="cvh-popover-title">{t("tmdb.batch.title")}</h3>
							<p className="cvh-popover-desc">{t("tmdb.batch.subtitle")}</p>
						</div>
						{!running && (
							<button
								type="button"
								className="cvh-icon-btn"
								onClick={onClose}
							>
								<CloseIcon size={14} />
							</button>
						)}
					</div>

					{!hasKey ? (
						<div className="cvh-popover-empty">
							<p className="cvh-muted">{t("tmdb.notConfiguredHint")}</p>
							<button
								type="button"
								className="cvh-btn-primary cvh-btn-sm"
								onClick={() => {
									onClose();
									onOpenSettings();
								}}
							>
								<SettingsGearIcon size={14} />
								<span>{t("tmdb.openSettings")}</span>
							</button>
						</div>
					) : running ? (
						<div className="cvh-popover-running">
							<p className="cvh-popover-current">
								{t("tmdb.batch.current", { title: currentTitle || "..." })}
							</p>
							<div className="cvh-progress-track">
								<div
									className="cvh-progress-fill"
									style={{ width: `${progressPct}%` }}
								/>
							</div>
							<span className="cvh-muted">
								{t("tmdb.batch.progress", stats)}
							</span>
							<div className="cvh-popover-actions">
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-xs"
									onClick={() => {
										const next = !paused;
										pausedRef.current = next;
										setPaused(next);
									}}
								>
									{paused ? t("tmdb.batch.resume") : t("tmdb.batch.pause")}
								</button>
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-xs"
									onClick={() => {
										cancelledRef.current = true;
										pausedRef.current = false;
									}}
								>
									{t("tmdb.batch.cancel")}
								</button>
							</div>
						</div>
					) : incompleteItems.length === 0 ? (
						<p className="cvh-muted">{t("tmdb.batch.allComplete")}</p>
					) : (
						<div className="cvh-popover-body">
							<div className="cvh-popover-scopes" role="radiogroup">
								<button
									type="button"
									role="radio"
									aria-checked={scope === "missing"}
									className={`cvh-popover-scope-card ${scope === "missing" ? "is-selected" : ""}`}
									onClick={() => {
										setScope("missing");
										setArmed(false);
									}}
								>
									<span className="cvh-popover-scope-left">
										<span className="cvh-popover-radio-dot" />
										<span>{t("tmdb.batch.scopeMissingLabel")}</span>
									</span>
									<span className="cvh-popover-scope-count">
										{missingItems.length}
									</span>
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={scope === "incomplete"}
									className={`cvh-popover-scope-card ${scope === "incomplete" ? "is-selected" : ""}`}
									onClick={() => {
										setScope("incomplete");
										setArmed(false);
									}}
								>
									<span className="cvh-popover-scope-left">
										<span className="cvh-popover-radio-dot" />
										<span>{t("tmdb.batch.scopeIncompleteLabel")}</span>
									</span>
									<span className="cvh-popover-scope-count">
										{incompleteItems.length}
									</span>
								</button>
							</div>

							<label className="cvh-field-check cvh-popover-check">
								<input
									type="checkbox"
									checked={downloadLocally}
									onChange={(e) => setDownloadLocally(e.target.checked)}
								/>
								<span>{t("tmdb.batch.downloadAssets")}</span>
							</label>

							{armed && (
								<p className="cvh-popover-confirm-hint">
									{t("tmdb.batch.confirmHint")}
								</p>
							)}

							<div className="cvh-popover-actions">
								{!armed ? (
									<button
										type="button"
										className="cvh-btn-primary cvh-btn-sm cvh-popover-cta"
										disabled={targetQueue.length === 0}
										onClick={() => setArmed(true)}
									>
										<SparklesIcon size={14} />
										<span>
											{t("tmdb.batch.start", {
												count: targetQueue.length,
											})}
										</span>
									</button>
								) : (
									<>
										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-sm"
											onClick={() => setArmed(false)}
										>
											{t("detail.cancel")}
										</button>
										<button
											type="button"
											className="cvh-btn-primary cvh-btn-sm"
											onClick={() => void startBatchSync()}
										>
											<SparklesIcon size={13} />
											<span>
												{t("tmdb.batch.confirm", {
													count: targetQueue.length,
												})}
											</span>
										</button>
									</>
								)}
							</div>
						</div>
					)}
				</div>
			)}
		</div>
	);
};
