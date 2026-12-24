import { App, TFile, normalizePath } from "obsidian";
import type { CineVaultSettings, MediaItem } from "../types/media";
import { normalizeMediaItem } from "./normalize";
import {
	isCuratedListFrontmatter,
	parseCuratedListMarkdown,
	type CuratedList,
} from "./curatedLists";

function stripWikilink(raw: string): string {
	return raw
		.trim()
		.replace(/^!\[\[/, "")
		.replace(/^\[\[/, "")
		.replace(/\]\]$/, "")
		.split("|")[0]
		.trim();
}

function appendCacheBust(url: string, cacheBust?: number): string {
	if (!cacheBust) return url;
	if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
	const sep = url.includes("?") ? "&" : "?";
	return `${url}${sep}cvh_v=${cacheBust}`;
}

export function resolveVaultAssetUrl(
	app: App,
	rawPath: string,
	sourceFilePath: string,
	cacheBust?: number
): string | null {
	const cleaned = stripWikilink(rawPath);
	if (!cleaned) return null;
	if (/^https?:\/\//i.test(cleaned) || cleaned.startsWith("data:")) {
		return cleaned;
	}

	const normalized = normalizePath(cleaned);
	const direct = app.vault.getAbstractFileByPath(normalized);
	if (direct instanceof TFile) {
		return appendCacheBust(app.vault.getResourcePath(direct), cacheBust);
	}

	const resolved = app.metadataCache.getFirstLinkpathDest(cleaned, sourceFilePath);
	if (resolved instanceof TFile) {
		return appendCacheBust(app.vault.getResourcePath(resolved), cacheBust);
	}

	try {
		return appendCacheBust(app.vault.adapter.getResourcePath(normalized), cacheBust);
	} catch {
		return null;
	}
}

function isInsideFolder(filePath: string, folder: string): boolean {
	const clean = normalizePath(folder.trim());
	if (!clean || clean === "/" || clean === ".") return false;
	return filePath === clean || filePath.startsWith(`${clean}/`);
}

const EXCLUDED_YAML_TYPES = new Set([
	"lista",
	"list",
	"curated-list",
	"retrospectiva",
	"wrapped",
	"painel",
	"dashboard",
	"graph-hub",
]);

export function indexSingleVaultFile(
	app: App,
	file: TFile,
	settings: CineVaultSettings
): MediaItem | null {
	if (file.extension.toLowerCase() !== "md") return null;

	const mediaFolders = [
		settings.moviesFolder,
		settings.seriesFolder,
		settings.animeFolder,
	]
		.map((f) => normalizePath(f.trim()))
		.filter((f) => f.length > 0 && f !== "." && f !== "/");

	const listsFolder = normalizePath(settings.listsFolder.trim());
	if (listsFolder && isInsideFolder(file.path, listsFolder)) return null;

	const inMediaFolder = mediaFolders.some((folder) => isInsideFolder(file.path, folder));
	if (!inMediaFolder) return null;

	const cache = app.metadataCache.getFileCache(file);
	const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
	const rawType = typeof fm.type === "string" ? fm.type.trim().toLowerCase() : "";
	if (rawType && EXCLUDED_YAML_TYPES.has(rawType)) return null;

	return normalizeMediaItem(fm, file.path, file.basename, {
		mtime: file.stat.mtime,
		ctime: file.stat.ctime,
		resolveAsset: (raw, srcPath) => resolveVaultAssetUrl(app, raw, srcPath),
	});
}

export function indexVaultMedia(app: App, settings: CineVaultSettings): MediaItem[] {
	const mediaFolders = [
		settings.moviesFolder,
		settings.seriesFolder,
		settings.animeFolder,
	]
		.map((f) => normalizePath(f.trim()))
		.filter((f) => f.length > 0 && f !== "." && f !== "/");

	const listsFolder = normalizePath(settings.listsFolder.trim());
	const files = app.vault.getMarkdownFiles();
	const items: MediaItem[] = [];

	const resolveAsset = (raw: string, srcPath: string): string | null =>
		resolveVaultAssetUrl(app, raw, srcPath);

	for (const file of files) {
		if (listsFolder && isInsideFolder(file.path, listsFolder)) continue;

		const inMediaFolder = mediaFolders.some((folder) => isInsideFolder(file.path, folder));
		if (!inMediaFolder) continue;

		const cache = app.metadataCache.getFileCache(file);
		const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
		const rawType = typeof fm.type === "string" ? fm.type.trim().toLowerCase() : "";
		if (rawType && EXCLUDED_YAML_TYPES.has(rawType)) continue;

		const item = normalizeMediaItem(fm, file.path, file.basename, {
			mtime: file.stat.mtime,
			ctime: file.stat.ctime,
			resolveAsset,
		});
		items.push(item);
	}

	return items;
}

export async function indexCuratedLists(
	app: App,
	settings: CineVaultSettings
): Promise<CuratedList[]> {
	const listsFolder = normalizePath(settings.listsFolder.trim());
	if (!listsFolder || listsFolder === "." || listsFolder === "/") return [];

	const files = app.vault.getMarkdownFiles().filter((file) => isInsideFolder(file.path, listsFolder));
	const lists: CuratedList[] = [];

	for (const file of files) {
		const cache = app.metadataCache.getFileCache(file);
		const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
		if (!isCuratedListFrontmatter(fm)) continue;
		const raw = await app.vault.cachedRead(file);
		lists.push(
			parseCuratedListMarkdown(raw, fm, file.path, file.basename, {
				mtime: file.stat.mtime,
				ctime: file.stat.ctime,
			})
		);
	}

	return lists.sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title));
}
