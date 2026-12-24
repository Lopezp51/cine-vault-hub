import React, { useEffect, useRef, useState } from "react";
import { App, Component, MarkdownRenderer, Notice } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import type { NotebookEntryTag, NotebookTemplateId } from "../../data/mediaNotebook";
import {
	appendMediaNotebookEntry,
	applyMediaNotebookTemplate,
	createOrOpenLinkedCanvas,
	readMediaNoteBody,
} from "../../data/mediaWriter";
import { useI18n } from "../../i18n/react";
import { CanvasIcon } from "../icons/MediaIcons";

export interface MediaNotebookPanelProps {
	app: App;
	item: MediaItem;
	settings: CineVaultSettings;
}

const ENTRY_TAGS: Array<{ id: NotebookEntryTag; icon: string }> = [
	{ id: "review", icon: "🎬" },
	{ id: "quote", icon: "💬" },
	{ id: "scene", icon: "⏱️" },
	{ id: "checkpoint", icon: "📍" },
];

const TEMPLATES: NotebookTemplateId[] = ["review", "episodes", "moments"];

export const MediaNotebookPanel: React.FC<MediaNotebookPanelProps> = ({
	app,
	item,
	settings,
}) => {
	const { t, locale } = useI18n();
	const [body, setBody] = useState("");
	const [linkedCanvases, setLinkedCanvases] = useState<string[]>([]);
	const [activeTag, setActiveTag] = useState<NotebookEntryTag>("review");
	const [entryText, setEntryText] = useState("");
	const [entryMeta, setEntryMeta] = useState("");
	const [busy, setBusy] = useState(false);

	const renderHostRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		let cancelled = false;
		void readMediaNoteBody(app, item.filePath).then((res) => {
			if (!cancelled) {
				setBody(res.body);
				setLinkedCanvases(res.linkedCanvases);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [app, item.filePath]);

	useEffect(() => {
		const host = renderHostRef.current;
		if (!host) return;
		host.replaceChildren();
		if (!body.trim()) return;

		const comp = new Component();
		comp.load();
		void MarkdownRenderer.render(app, body, host, item.filePath, comp);
		return () => {
			comp.unload();
		};
	}, [app, body, item.filePath]);

	const handleAppend = async (e: React.FormEvent): Promise<void> => {
		e.preventDefault();
		if (!entryText.trim() || busy) return;
		setBusy(true);
		try {
			const nextBody = await appendMediaNotebookEntry(
				app,
				item.filePath,
				{
					tag: activeTag,
					text: entryText.trim(),
					meta: entryMeta.trim() || undefined,
				},
				locale
			);
			setBody(nextBody);
			setEntryText("");
			setEntryMeta("");
			new Notice(t("notebook.addedNotice"));
		} finally {
			setBusy(false);
		}
	};

	const handleTemplate = async (templateId: NotebookTemplateId): Promise<void> => {
		if (busy) return;
		setBusy(true);
		try {
			const res = await applyMediaNotebookTemplate(app, item.filePath, templateId, locale);
			setBody(res.body);
			if (res.applied) {
				new Notice(t("notebook.templateApplied"));
			}
		} finally {
			setBusy(false);
		}
	};

	const handleCanvas = async (existingPath?: string): Promise<void> => {
		if (busy) return;
		setBusy(true);
		try {
			const createdPath = await createOrOpenLinkedCanvas(
				app,
				item,
				settings,
				locale,
				existingPath
			);
			const refreshed = await readMediaNoteBody(app, item.filePath);
			setBody(refreshed.body);
			setLinkedCanvases(
				refreshed.linkedCanvases.length > 0 ? refreshed.linkedCanvases : [createdPath]
			);
			new Notice(t("notebook.canvasReady"));
		} finally {
			setBusy(false);
		}
	};

	const showMetaField = activeTag !== "review";
	const metaPlaceholder =
		activeTag === "quote" ? t("notebook.meta.speaker") : t("notebook.meta.timestamp");

	return (
		<div className="cvh-notebook">
			<div className="cvh-notebook-toolbar">
				<div className="cvh-notebook-templates">
					<span className="cvh-muted">{t("notebook.templates")}:</span>
					{TEMPLATES.map((tpl) => (
						<button
							key={tpl}
							type="button"
							className="cvh-chip-btn"
							disabled={busy}
							onClick={() => void handleTemplate(tpl)}
						>
							{t(`notebook.template.${tpl}`)}
						</button>
					))}
				</div>

				<div className="cvh-notebook-canvas-actions">
					{linkedCanvases.length > 0 ? (
						linkedCanvases.map((cPath) => {
							const shortName = cPath.split("/").pop() ?? cPath;
							return (
								<button
									key={cPath}
									type="button"
									className="cvh-btn-secondary cvh-btn-xs"
									disabled={busy}
									onClick={() => void handleCanvas(cPath)}
								>
									<CanvasIcon size={13} />
									<span>{t("notebook.canvasOpen", { name: shortName })}</span>
								</button>
							);
						})
					) : (
						<button
							type="button"
							className="cvh-btn-secondary cvh-btn-xs"
							disabled={busy}
							onClick={() => void handleCanvas()}
						>
							<CanvasIcon size={13} />
							<span>{t("notebook.canvasCreate")}</span>
						</button>
					)}
				</div>
			</div>

			<form className="cvh-notebook-quickform" onSubmit={(e) => void handleAppend(e)}>
				<div className="cvh-notebook-tags">
					{ENTRY_TAGS.map((tag) => (
						<button
							key={tag.id}
							type="button"
							className={`cvh-chip-btn ${activeTag === tag.id ? "is-active" : ""}`}
							onClick={() => setActiveTag(tag.id)}
						>
							<span>{tag.icon}</span>
							<span>{t(`notebook.tag.${tag.id}`)}</span>
						</button>
					))}
				</div>

				<div className="cvh-notebook-inputs">
					<textarea
						rows={2}
						value={entryText}
						placeholder={t(`notebook.placeholder.${activeTag}`)}
						onChange={(e) => setEntryText(e.target.value)}
						onKeyDown={(e) => {
							if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && entryText.trim()) {
								e.preventDefault();
								void handleAppend(e as unknown as React.FormEvent);
							}
						}}
						className="cvh-textarea"
					/>
					<div className="cvh-notebook-submit-row">
						{showMetaField && (
							<input
								type="text"
								value={entryMeta}
								placeholder={metaPlaceholder}
								onChange={(e) => setEntryMeta(e.target.value)}
								className="cvh-input"
							/>
						)}
						<button
							type="submit"
							className="cvh-btn-primary cvh-btn-sm"
							disabled={busy || !entryText.trim()}
						>
							{t("notebook.addEntry")}
						</button>
					</div>
				</div>
			</form>

			<div className="cvh-notebook-body">
				{body.trim() ? (
					<div ref={renderHostRef} className="markdown-rendered cvh-markdown-host" />
				) : (
					<p className="cvh-muted">{t("notebook.emptyBody")}</p>
				)}
			</div>
		</div>
	);
};
