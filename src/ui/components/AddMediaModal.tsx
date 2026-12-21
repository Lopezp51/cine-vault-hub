import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import {
	CONCRETE_MEDIA_TYPES,
	MEDIA_FORMATS,
	WATCH_STATUSES,
	isEpisodicType,
	type CineVaultSettings,
	type ConcreteMediaType,
	type MediaEditableFields,
	type MediaFormat,
	type WatchStatus,
} from "../../types/media";
import { createMediaNote, previewNewMediaPath } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { useI18n } from "../../i18n/react";
import { CloseIcon } from "../icons/MediaIcons";
import { RatingEditor } from "./RatingControl";

export interface AddMediaModalProps {
	app: App;
	settings: CineVaultSettings;
	initialType?: ConcreteMediaType;
	onClose: () => void;
	onCreated: (filePath: string) => void;
}

export const AddMediaModal: React.FC<AddMediaModalProps> = ({
	app,
	settings,
	initialType = "filme",
	onClose,
	onCreated,
}) => {
	const { t, mediaTypeLabel, statusLabel } = useI18n();
	const [title, setTitle] = useState("");
	const [type, setType] = useState<ConcreteMediaType>(initialType);
	const [yearText, setYearText] = useState("");
	const [status, setStatus] = useState<WatchStatus>("Watchlist");
	const [rating, setRating] = useState<number | undefined>(undefined);
	const [favorite, setFavorite] = useState(false);
	const [genresText, setGenresText] = useState("");
	const [directorsText, setDirectorsText] = useState("");
	const [streamingText, setStreamingText] = useState("");
	const [mediaFormat, setMediaFormat] = useState<MediaFormat | "">("");
	const [poster, setPoster] = useState("");
	const [episodesTotalText, setEpisodesTotalText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const parsedYear = useMemo(() => {
		const num = Number(yearText.trim());
		return Number.isFinite(num) && num >= 1880 && num <= 2200 ? Math.round(num) : undefined;
	}, [yearText]);

	const previewPath = useMemo(
		() => previewNewMediaPath({ type, title: title.trim() || "Título", year: parsedYear }, settings),
		[type, title, parsedYear, settings]
	);

	const handleSubmit = async (e: React.FormEvent): Promise<void> => {
		e.preventDefault();
		if (!title.trim()) {
			setError(t("addModal.titleRequired"));
			return;
		}
		if (submitting) return;
		setError(null);
		setSubmitting(true);

		try {
			const today = getLocalTodayIso();
			const episodesTotal = Number(episodesTotalText.trim());
			const fields: MediaEditableFields = {
				type,
				title: title.trim(),
				year: parsedYear,
				status,
				favorite,
				rating,
				genres: genresText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				directors: directorsText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				cast: [],
				episodesTotal:
					isEpisodicType(type) && Number.isFinite(episodesTotal) && episodesTotal > 0
						? Math.round(episodesTotal)
						: undefined,
				watchCount: status === "Assistido" ? 1 : 0,
				firstWatched: status === "Assistido" ? today : undefined,
				lastWatched: status === "Assistido" ? today : undefined,
				owned: Boolean(mediaFormat && mediaFormat !== "Streaming"),
				mediaFormat: mediaFormat || undefined,
				streamingServices: streamingText
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				poster: poster.trim() || undefined,
				tags: [],
				notebookEnabled: false,
			};

			const created = await createMediaNote(app, fields, settings);
			new Notice(t("addModal.createdNotice", { path: created.path }));
			onCreated(created.path);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div className="cvh-modal cvh-add-modal" onClick={(e) => e.stopPropagation()}>
				<div className="cvh-modal-header">
					<div>
						<h2 className="cvh-modal-title">{t("addModal.title")}</h2>
						<p className="cvh-modal-subtitle">{t("addModal.subtitle")}</p>
					</div>
					<button type="button" className="cvh-icon-btn" onClick={onClose}>
						<CloseIcon size={16} />
					</button>
				</div>

				<form className="cvh-add-form" onSubmit={(e) => void handleSubmit(e)}>
					<div className="cvh-form-grid">
						<label className="cvh-field cvh-field-span2">
							<span>{t("detail.field.title")} *</span>
							<input
								type="text"
								autoFocus
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.type")}</span>
							<select
								className="dropdown"
								value={type}
								onChange={(e) => setType(e.target.value as ConcreteMediaType)}
							>
								{CONCRETE_MEDIA_TYPES.map((tp) => (
									<option key={tp} value={tp}>
										{mediaTypeLabel(tp)}
									</option>
								))}
							</select>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.year")}</span>
							<input
								type="number"
								placeholder="2024"
								value={yearText}
								onChange={(e) => setYearText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.status")}</span>
							<select
								className="dropdown"
								value={status}
								onChange={(e) => setStatus(e.target.value as WatchStatus)}
							>
								{WATCH_STATUSES.map((st) => (
									<option key={st} value={st}>
										{statusLabel(st)}
									</option>
								))}
							</select>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.mediaFormat")}</span>
							<select
								className="dropdown"
								value={mediaFormat}
								onChange={(e) => setMediaFormat(e.target.value as MediaFormat | "")}
							>
								<option value="">{t("detail.noneFormat")}</option>
								{MEDIA_FORMATS.map((fmt) => (
									<option key={fmt} value={fmt}>
										{fmt}
									</option>
								))}
							</select>
						</label>

						{isEpisodicType(type) && (
							<label className="cvh-field">
								<span>{t("detail.field.episodesTotal")}</span>
								<input
									type="number"
									min={1}
									value={episodesTotalText}
									onChange={(e) => setEpisodesTotalText(e.target.value)}
									className="cvh-input"
								/>
							</label>
						)}

						<label className="cvh-field">
							<span>{t("detail.field.genres")}</span>
							<input
								type="text"
								placeholder="Sci-Fi, Drama"
								value={genresText}
								onChange={(e) => setGenresText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.directors")}</span>
							<input
								type="text"
								value={directorsText}
								onChange={(e) => setDirectorsText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field">
							<span>{t("detail.field.streaming")}</span>
							<input
								type="text"
								placeholder="Netflix, MUBI"
								value={streamingText}
								onChange={(e) => setStreamingText(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field cvh-field-span2">
							<span>{t("detail.field.poster")}</span>
							<input
								type="text"
								placeholder="assets/posters/duna.jpg ou https://..."
								value={poster}
								onChange={(e) => setPoster(e.target.value)}
								className="cvh-input"
							/>
						</label>

						<label className="cvh-field cvh-field-check">
							<input
								type="checkbox"
								checked={favorite}
								onChange={(e) => setFavorite(e.target.checked)}
							/>
							<span>{t("detail.favorite")}</span>
						</label>
					</div>

					<div className="cvh-field">
						<span>{t("detail.field.rating")}</span>
						<RatingEditor
							value={rating}
							mode={settings.ratingDisplayMode}
							onChange={setRating}
						/>
					</div>

					<div className="cvh-path-preview">
						<span className="cvh-muted">{t("addModal.filePreview")}</span>
						<code>{previewPath}</code>
					</div>

					{error && <p className="cvh-error-text">{error}</p>}

					<div className="cvh-modal-footer">
						<button
							type="button"
							className="cvh-btn-secondary"
							onClick={onClose}
							disabled={submitting}
						>
							{t("detail.cancel")}
						</button>
						<button type="submit" className="cvh-btn-primary" disabled={submitting}>
							{submitting ? t("addModal.creating") : t("addModal.submit")}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
};
