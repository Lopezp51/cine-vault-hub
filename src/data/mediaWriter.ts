import { App, TFile, TFolder, normalizePath } from "obsidian";
import type { ResolvedLocale } from "../i18n/types";
import type { CineVaultSettings, MediaEditableFields, MediaItem } from "../types/media";
import {
	appendLetterboxdReviewsToMarkdown,
	type LetterboxdInputFile,
	type LetterboxdReviewItem,
} from "./letterboxdParser";
import {
	buildCuratedListFileName,
	serializeCuratedListMarkdown,
	updateCuratedListMarkdownPreservingExtras,
	type CuratedListDraft,
} from "./curatedLists";
import {
	applyEditableFieldsToFrontmatter,
	buildMediaFileName,
	resolveTargetFolder,
} from "./normalize";
import {
	appendCanvasLink,
	appendNotebookEntry,
	applyNotebookTemplate,
	buildDefaultCanvasPath,
	buildInitialCanvasJson,
	extractLinkedCanvasPaths,
	splitFrontmatterAndBody,
	type NotebookEntryInput,
	type NotebookTemplateId,
} from "./mediaNotebook";

async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
	const normalized = normalizePath(folderPath);
	if (!normalized || normalized === "." || normalized === "/") return;
	const parts = normalized.split("/");
	let current = "";
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		if (!app.vault.getAbstractFileByPath(current)) {
			await app.vault.createFolder(current);
		}
	}
}

export function previewNewMediaPath(
	fields: Pick<MediaEditableFields, "type" | "title" | "year">,
	settings: CineVaultSettings
): string {
	const folder = resolveTargetFolder(fields.type, fields.year, settings);
	const baseName = buildMediaFileName(fields.title || "Untitled", fields.year);
	return normalizePath(`${folder}/${baseName}.md`);
}

function getUniqueMarkdownPath(app: App, folder: string, baseName: string): string {
	const firstCandidate = normalizePath(`${folder}/${baseName}.md`);
	if (!app.vault.getAbstractFileByPath(firstCandidate)) {
		return firstCandidate;
	}
	for (let suffix = 2; suffix < 1000; suffix += 1) {
		const candidate = normalizePath(`${folder}/${baseName} ${suffix}.md`);
		if (!app.vault.getAbstractFileByPath(candidate)) {
			return candidate;
		}
	}
	return normalizePath(`${folder}/${baseName} ${Date.now()}.md`);
}

export async function createMediaNote(
	app: App,
	fields: MediaEditableFields,
	settings: CineVaultSettings
): Promise<TFile> {
	const folder = resolveTargetFolder(fields.type, fields.year, settings);
	await ensureFolderExists(app, folder);

	const baseName = buildMediaFileName(fields.title, fields.year);
	const filePath = getUniqueMarkdownPath(app, folder, baseName);

	const file = await app.vault.create(filePath, "---\n---\n");
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		applyEditableFieldsToFrontmatter(fm, fields);
	});
	return file;
}

export async function updateMediaFrontmatter(
	app: App,
	filePath: string,
	fields: MediaEditableFields
): Promise<void> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) {
		throw new Error(`Note not found: ${filePath}`);
	}

	await app.fileManager.processFrontMatter(abstract, (fm: Record<string, unknown>) => {
		applyEditableFieldsToFrontmatter(fm, fields);
	});
}

export async function toggleMediaFavorite(
	app: App,
	filePath: string,
	favorite: boolean
): Promise<void> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return;
	await app.fileManager.processFrontMatter(abstract, (fm: Record<string, unknown>) => {
		delete fm.favorito;
		delete fm.liked;
		if (favorite) {
			fm.favorite = true;
		} else {
			delete fm.favorite;
		}
	});
}

export async function readMediaNoteBody(
	app: App,
	filePath: string
): Promise<{ body: string; linkedCanvases: string[] }> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) {
		return { body: "", linkedCanvases: [] };
	}
	const raw = await app.vault.cachedRead(abstract);
	const { body } = splitFrontmatterAndBody(raw);
	return {
		body: body.trim(),
		linkedCanvases: extractLinkedCanvasPaths(raw),
	};
}

export async function appendMediaNotebookEntry(
	app: App,
	filePath: string,
	input: NotebookEntryInput,
	locale: ResolvedLocale
): Promise<string> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) {
		throw new Error(`Note not found: ${filePath}`);
	}
	let nextRaw = "";
	await app.vault.process(abstract, (current) => {
		nextRaw = appendNotebookEntry(current, input, locale);
		return nextRaw;
	});
	return splitFrontmatterAndBody(nextRaw).body.trim();
}

export async function applyMediaNotebookTemplate(
	app: App,
	filePath: string,
	templateId: NotebookTemplateId,
	locale: ResolvedLocale
): Promise<{ body: string; applied: boolean }> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) {
		throw new Error(`Note not found: ${filePath}`);
	}
	let applied = false;
	let nextRaw = "";
	await app.vault.process(abstract, (current) => {
		const res = applyNotebookTemplate(current, templateId, locale);
		applied = res.applied;
		nextRaw = res.markdown;
		return nextRaw;
	});
	return {
		body: splitFrontmatterAndBody(nextRaw).body.trim(),
		applied,
	};
}

export async function createOrOpenLinkedCanvas(
	app: App,
	item: MediaItem,
	settings: CineVaultSettings,
	locale: ResolvedLocale,
	existingCanvasPath?: string
): Promise<string> {
	const targetPath = normalizePath(
		existingCanvasPath || buildDefaultCanvasPath(item, settings.assetsFolder)
	);
	const existing = app.vault.getAbstractFileByPath(targetPath);

	let canvasFile: TFile;
	if (existing instanceof TFile) {
		canvasFile = existing;
	} else {
		const lastSlash = targetPath.lastIndexOf("/");
		if (lastSlash > 0) {
			await ensureFolderExists(app, targetPath.slice(0, lastSlash));
		}
		const content = buildInitialCanvasJson(item, locale);
		canvasFile = await app.vault.create(targetPath, content);
	}

	const noteFile = app.vault.getAbstractFileByPath(normalizePath(item.filePath));
	if (noteFile instanceof TFile) {
		await app.vault.process(noteFile, (current) =>
			appendCanvasLink(current, canvasFile.path, locale)
		);
	}

	const leaf = app.workspace.getLeaf(true);
	await leaf.openFile(canvasFile);
	return canvasFile.path;
}

export async function openMediaNoteInObsidian(app: App, filePath: string): Promise<void> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return;
	const leaf = app.workspace.getLeaf(true);
	await leaf.openFile(abstract);
}

export async function appendLetterboxdReviewsToNote(
	app: App,
	filePath: string,
	reviews: LetterboxdReviewItem[]
): Promise<void> {
	if (reviews.length === 0) return;
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return;
	await app.vault.process(abstract, (current) =>
		appendLetterboxdReviewsToMarkdown(current, reviews)
	);
}

export function findLetterboxdFoldersInVault(app: App): string[] {
	const root = app.vault.getRoot();
	const matches: string[] = [];
	for (const child of root.children) {
		if (child instanceof TFolder && /^letterboxd/i.test(child.name)) {
			matches.push(child.path);
		}
	}
	return matches.sort();
}

export function findLetterboxdListCsvFilesInVault(
	app: App
): Array<{ path: string; name: string }> {
	const folders = findLetterboxdFoldersInVault(app);
	const results: Array<{ path: string; name: string }> = [];
	for (const folderPath of folders) {
		const listsDir = app.vault.getAbstractFileByPath(normalizePath(`${folderPath}/lists`));
		if (!(listsDir instanceof TFolder)) continue;
		for (const child of listsDir.children) {
			if (child instanceof TFile && child.extension.toLowerCase() === "csv") {
				results.push({ path: child.path, name: child.basename });
			}
		}
	}
	return results.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readVaultTextFile(app: App, filePath: string): Promise<string> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return "";
	return app.vault.cachedRead(abstract);
}

async function collectCsvFilesInFolder(
	app: App,
	folder: TFolder,
	out: LetterboxdInputFile[]
): Promise<void> {
	for (const child of folder.children) {
		if (child instanceof TFolder) {
			const lower = child.name.toLowerCase();
			if (lower === "deleted" || lower === "orphaned") continue;
			await collectCsvFilesInFolder(app, child, out);
		} else if (child instanceof TFile && child.extension.toLowerCase() === "csv") {
			const content = await app.vault.cachedRead(child);
			out.push({ path: child.path, content });
		}
	}
}

export async function readLetterboxdFolderFromVault(
	app: App,
	folderPath: string
): Promise<LetterboxdInputFile[]> {
	const target = app.vault.getAbstractFileByPath(normalizePath(folderPath));
	if (!(target instanceof TFolder)) return [];
	const files: LetterboxdInputFile[] = [];
	await collectCsvFilesInFolder(app, target, files);
	return files;
}

export async function createCuratedListNote(
	app: App,
	draft: CuratedListDraft,
	settings: CineVaultSettings
): Promise<TFile> {
	const folder = normalizePath(settings.listsFolder.trim() || "Listas");
	await ensureFolderExists(app, folder);
	const baseName = buildCuratedListFileName(draft.title);
	const filePath = getUniqueMarkdownPath(app, folder, baseName);
	const markdown = serializeCuratedListMarkdown(draft);
	return app.vault.create(filePath, markdown);
}

export async function saveCuratedListNote(
	app: App,
	filePath: string,
	draft: CuratedListDraft
): Promise<void> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) {
		throw new Error(`List note not found: ${filePath}`);
	}
	await app.vault.process(abstract, (current) =>
		updateCuratedListMarkdownPreservingExtras(current, draft)
	);
}

export async function deleteMediaNote(app: App, filePath: string): Promise<boolean> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return false;
	await app.vault.trash(abstract, true);
	return true;
}

export async function deleteCuratedListNote(app: App, filePath: string): Promise<void> {
	const abstract = app.vault.getAbstractFileByPath(normalizePath(filePath));
	if (!(abstract instanceof TFile)) return;
	await app.vault.trash(abstract, true);
}

export async function createWrappedMarkdownNote(
	app: App,
	baseName: string,
	markdown: string,
	settings: CineVaultSettings
): Promise<TFile> {
	const folder = normalizePath(settings.listsFolder.trim() || "Listas");
	await ensureFolderExists(app, folder);
	const filePath = getUniqueMarkdownPath(app, folder, baseName);
	const file = await app.vault.create(filePath, markdown);
	const leaf = app.workspace.getLeaf(true);
	await leaf.openFile(file);
	return file;
}
