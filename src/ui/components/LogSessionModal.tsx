import React, { useEffect, useMemo, useState } from "react";
import { App, Notice } from "obsidian";
import {
	CINEMA_FORMATS,
	type CineVaultSettings,
	type MediaEditableFields,
	type MediaItem,
} from "../../types/media";
import { buildLogSessionPatch } from "../../data/diary";
import { mediaItemToEditable } from "../../data/normalize";
import { updateMediaFrontmatter } from "../../data/mediaWriter";
import { getLocalTodayIso } from "../../data/mediaNotebook";
import { useI18n } from "../../i18n/react";
import {
	CalendarIcon,
	CloseIcon,
	RepeatIcon,
	SearchIcon,
	TicketIcon,
} from "../icons/MediaIcons";
import { RatingEditor } from "./RatingControl";

export interface LogSessionModalProps {
	app: App;
	settings: CineVaultSettings;
	allItems: MediaItem[];
	initialItem?: MediaItem;
	initialDate?: string;
	onClose: () => void;
	onLogged: (filePath: string, patch: Partial<MediaEditableFields>) => void;
}

export const LogSessionModal: React.FC<LogSessionModalProps> = ({
	app,
	settings,
	allItems,
	initialItem,
	initialDate,
	onClose,
	onLogged,
}) => {
	const { t } = useI18n();
	const [selectedItem, setSelectedItem] = useState<MediaItem | null>(initialItem ?? null);
	const [searchQuery, setSearchQuery] = useState(initialItem ? initialItem.title : "");
	const [date, setDate] = useState(() => initialDate?.trim().slice(0, 10) || getLocalTodayIso());
	const [rewatch, setRewatch] = useState(() =>
		initialItem ? initialItem.watchCount >= 1 : false
	);
	const [inCinema, setInCinema] = useState(false);
	const [cinemaFormat, setCinemaFormat] = useState(initialItem?.cinemaFormat ?? "2D");
	const [cinemaVenue, setCinemaVenue] = useState(initialItem?.cinemaVenue ?? "");
	const [rating, setRating] = useState<number | undefined>(initialItem?.rating);
	const [updateMainRating, setUpdateMainRating] = useState(true);
	const [note, setNote] = useState("");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const candidateItems = useMemo(() => {
		if (initialItem) return [];
		const q = searchQuery.trim().toLowerCase();
		if (!q) {
			return [...allItems]
				.sort((a, b) => b.mtime - a.mtime)
				.slice(0, 8);
		}
		return allItems
			.filter((item) => {
				const hay = `${item.title} ${item.originalTitle ?? ""} ${item.year ?? ""}`.toLowerCase();
				return hay.includes(q);
			})
			.slice(0, 8);
	}, [allItems, initialItem, searchQuery]);

	const handlePickItem = (item: MediaItem): void => {
		setSelectedItem(item);
		setSearchQuery(item.title);
		setRating(item.rating);
		setRewatch(item.watchCount >= 1);
		setCinemaFormat(item.cinemaFormat ?? "2D");
		setCinemaVenue(item.cinemaVenue ?? "");
	};

	const handleSubmit = async (e: React.FormEvent): Promise<void> => {
		e.preventDefault();
		if (!selectedItem || !date.trim() || saving) return;
		setSaving(true);
		try {
			const patch = buildLogSessionPatch(selectedItem, {
				date: date.trim(),
				rating,
				rewatch,
				inCinema,
				cinemaFormat: inCinema ? cinemaFormat.trim() || undefined : undefined,
				cinemaVenue: inCinema ? cinemaVenue.trim() || undefined : undefined,
				note: note.trim() || undefined,
				updateItemRating: updateMainRating,
			});
			const fullFields: MediaEditableFields = {
				...mediaItemToEditable(selectedItem),
				...patch,
			};
			onLogged(selectedItem.filePath, patch);
			await updateMediaFrontmatter(app, selectedItem.filePath, fullFields);
			new Notice(t("diary.loggedNotice", { title: selectedItem.title }));
			onClose();
		} finally {
			setSaving(false);
		}
	};

	return (
		<div
			className="cvh-modal-backdrop"
			role="dialog"
			aria-modal="true"
			onClick={onClose}
		>
			<div className="cvh-modal cvh-log-modal" onClick={(e) => e.stopPropagation()}>
				<div className="cvh-modal-header">
					<div>
						<h2 className="cvh-modal-title">{t("diary.modal.title")}</h2>
					</div>
					<button type="button" className="cvh-icon-btn" onClick={onClose}>
						<CloseIcon size={16} />
					</button>
				</div>

				<form className="cvh-add-form" onSubmit={(e) => void handleSubmit(e)}>
					{!initialItem ? (
						<div className="cvh-field">
							<span>{t("diary.modal.selectMedia")} *</span>
							{selectedItem ? (
								<div className="cvh-log-selected-card">
									<div className="cvh-log-picker-thumb">
										{selectedItem.posterUrl ? (
											<img src={selectedItem.posterUrl} alt="" />
										) : (
											<CalendarIcon size={12} />
										)}
									</div>
									<div className="cvh-log-selected-card-info">
										<strong>{selectedItem.title}</strong>
										{selectedItem.year && (
											<span className="cvh-muted">{selectedItem.year}</span>
										)}
									</div>
									<button
										type="button"
										className="cvh-btn-ghost cvh-btn-xs"
										onClick={() => {
											setSelectedItem(null);
											setSearchQuery("");
										}}
									>
										{t("diary.modal.changeMedia")}
									</button>
								</div>
							) : (
								<>
									<div className="cvh-search-box">
										<SearchIcon size={14} className="cvh-search-icon" />
										<input
											type="text"
											autoFocus
											className="cvh-search-input"
											placeholder={t("diary.modal.searchMedia")}
											value={searchQuery}
											onChange={(e) => setSearchQuery(e.target.value)}
										/>
									</div>
									{candidateItems.length > 0 && (
										<div className="cvh-log-picker-list">
											{candidateItems.map((cand) => (
												<button
													key={cand.id}
													type="button"
													className="cvh-log-picker-item"
													onClick={() => handlePickItem(cand)}
												>
													<div className="cvh-log-picker-thumb">
														{cand.posterUrl ? (
															<img src={cand.posterUrl} alt="" />
														) : (
															<span>•</span>
														)}
													</div>
													<span className="cvh-log-picker-title">
														{cand.title}
													</span>
													{cand.year && (
														<span className="cvh-muted">
															{cand.year}
														</span>
													)}
												</button>
											))}
										</div>
									)}
								</>
							)}
						</div>
					) : (
						<div className="cvh-log-selected-pill">
							<CalendarIcon size={14} />
							<strong>{initialItem.title}</strong>
							{initialItem.year && (
								<span className="cvh-muted">({initialItem.year})</span>
							)}
						</div>
					)}

					<div className="cvh-form-grid">
						<label className="cvh-field">
							<span>{t("diary.modal.date")} *</span>
							<div className="cvh-input-with-btn">
								<input
									type="date"
									className="cvh-input"
									value={date}
									onChange={(e) => setDate(e.target.value)}
									required
								/>
								<button
									type="button"
									className="cvh-btn-secondary cvh-btn-xs"
									onClick={() => setDate(getLocalTodayIso())}
								>
									{t("detail.today")}
								</button>
							</div>
						</label>

						<div className="cvh-log-checks-stack">
							<label className="cvh-field cvh-field-check cvh-log-rewatch-check">
								<input
									type="checkbox"
									checked={rewatch}
									onChange={(e) => setRewatch(e.target.checked)}
								/>
								<RepeatIcon size={14} />
								<span>{t("diary.modal.rewatch")}</span>
							</label>

							<label className="cvh-field cvh-field-check cvh-log-rewatch-check">
								<input
									type="checkbox"
									checked={inCinema}
									onChange={(e) => setInCinema(e.target.checked)}
								/>
								<TicketIcon size={14} />
								<span>{t("cinema.modalCheck")}</span>
							</label>
						</div>
					</div>

					{inCinema && (
						<div className="cvh-cinema-inline-box">
							<div className="cvh-cinema-format-chips">
								{CINEMA_FORMATS.slice(0, 6).map((fmt) => (
									<button
										key={fmt}
										type="button"
										className={`cvh-dock-subpill ${cinemaFormat === fmt ? "is-active" : ""}`}
										onClick={() => setCinemaFormat(fmt)}
									>
										{fmt}
									</button>
								))}
							</div>
							<div className="cvh-form-grid">
								<label className="cvh-field">
									<span>{t("cinema.formatLabel")}</span>
									<input
										type="text"
										className="cvh-input"
										placeholder={t("cinema.formatPlaceholder")}
										value={cinemaFormat}
										onChange={(e) => setCinemaFormat(e.target.value)}
									/>
								</label>
								<label className="cvh-field">
									<span>{t("cinema.venueLabel")}</span>
									<input
										type="text"
										className="cvh-input"
										placeholder={t("cinema.venuePlaceholder")}
										value={cinemaVenue}
										onChange={(e) => setCinemaVenue(e.target.value)}
									/>
								</label>
							</div>
						</div>
					)}

					<div className="cvh-field">
						<span>{t("diary.modal.rating")}</span>
						<RatingEditor
							value={rating}
							mode={settings.ratingDisplayMode}
							onChange={setRating}
						/>
						<label className="cvh-field-check">
							<input
								type="checkbox"
								checked={updateMainRating}
								onChange={(e) => setUpdateMainRating(e.target.checked)}
							/>
							<span className="cvh-muted">
								{t("diary.modal.updateMainRating")}
							</span>
						</label>
					</div>

					<label className="cvh-field">
						<span>{t("diary.modal.note")}</span>
						<textarea
							rows={2}
							className="cvh-textarea"
							placeholder={t("diary.modal.notePlaceholder")}
							value={note}
							onChange={(e) => setNote(e.target.value)}
						/>
					</label>

					<div className="cvh-modal-footer">
						<button
							type="button"
							className="cvh-btn-secondary"
							onClick={onClose}
							disabled={saving}
						>
							{t("detail.cancel")}
						</button>
						<button
							type="submit"
							className="cvh-btn-primary"
							disabled={!selectedItem || !date.trim() || saving}
						>
							{saving ? t("detail.saving") : t("diary.modal.submit")}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
};
