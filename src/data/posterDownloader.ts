import { App, TFile, normalizePath, requestUrl } from "obsidian";
import type { CineVaultSettings } from "../types/media";
import { buildTmdbImageUrl, type TmdbImageKind } from "./tmdbNormalize";

export interface DownloadedArtworkPaths {
	poster?: string;
	backdrop?: string;
}

function slugifyAssetName(title: string, tmdbId?: number): string {
	const base = title
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 64);
	const safeBase = base || "media";
	return tmdbId ? `${safeBase}-${tmdbId}` : safeBase;
}

function extractExtensionFromPath(imagePath: string): string {
	const match = /\.(jpe?g|png|webp)(?:$|\?)/i.exec(imagePath);
	if (!match) return "jpg";
	const ext = match[1].toLowerCase();
	return ext === "jpeg" ? "jpg" : ext;
}

async function ensureFolder(app: App, folderPath: string): Promise<void> {
	const normalized = normalizePath(folderPath);
	if (!normalized || normalized === "." || normalized === "/") return;
	const parts = normalized.split("/");
	let current = "";
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		if (!app.vault.getAbstractFileByPath(current)) {
			try {
				await app.vault.createFolder(current);
			} catch {
				// Ignore race if folder was just created
			}
		}
	}
}

export async function downloadTmdbImageToVault(
	app: App,
	imagePath: string,
	kind: "poster" | "backdrop",
	title: string,
	tmdbId: number | undefined,
	assetsFolder: string,
	overwrite = false
): Promise<string | undefined> {
	const size = kind === "poster" ? "w500" : "w1280";
	const url = buildTmdbImageUrl(imagePath, size);
	if (!url) return undefined;

	const cleanAssets = assetsFolder.trim().replace(/^\/+|\/+$/g, "") || "assets";
	const subFolder = kind === "poster" ? "posters" : "backdrops";
	const targetDir = normalizePath(`${cleanAssets}/${subFolder}`);
	await ensureFolder(app, targetDir);

	const ext = extractExtensionFromPath(imagePath);
	const fileName = `${slugifyAssetName(title, tmdbId)}.${ext}`;
	const targetPath = normalizePath(`${targetDir}/${fileName}`);

	const exists = await app.vault.adapter.exists(targetPath);
	if (exists && !overwrite) {
		return targetPath;
	}

	const response = await requestUrl({
		url,
		method: "GET",
		throw: false,
	});
	if (
		response.status < 200 ||
		response.status >= 300 ||
		!response.arrayBuffer ||
		response.arrayBuffer.byteLength < 256
	) {
		return undefined;
	}

	const existingFile = app.vault.getAbstractFileByPath(targetPath);
	if (existingFile instanceof TFile) {
		await app.vault.modifyBinary(existingFile, response.arrayBuffer);
	} else {
		try {
			await app.vault.createBinary(targetPath, response.arrayBuffer);
		} catch {
			await app.vault.adapter.writeBinary(targetPath, response.arrayBuffer);
		}
	}
	return targetPath;
}

/**
 * Safely replaces a single poster or backdrop from a user-selected TMDB image path.
 * Downloads and verifies the new binary before overwriting the local vault asset.
 * Returns undefined on failure so callers never wipe an existing artwork field.
 */
export async function replaceMediaArtworkFromTmdb(
	app: App,
	params: {
		title: string;
		tmdbId?: number;
		imagePath: string;
		kind: TmdbImageKind;
	},
	settings: CineVaultSettings
): Promise<string | undefined> {
	const size = params.kind === "poster" ? "w500" : "w1280";
	if (!settings.downloadAssetsLocally) {
		return buildTmdbImageUrl(params.imagePath, size);
	}

	return downloadTmdbImageToVault(
		app,
		params.imagePath,
		params.kind,
		params.title,
		params.tmdbId,
		settings.assetsFolder,
		true
	);
}

/**
 * Downloads poster and/or backdrop locally when `settings.downloadAssetsLocally` is enabled;
 * otherwise returns the direct TMDB CDN URLs. Never throws on artwork failure.
 */
export async function resolveAndDownloadTmdbArtwork(
	app: App,
	params: {
		title: string;
		tmdbId?: number;
		posterPath?: string;
		backdropPath?: string;
		overwrite?: boolean;
	},
	settings: CineVaultSettings
): Promise<DownloadedArtworkPaths> {
	const result: DownloadedArtworkPaths = {};

	if (params.posterPath) {
		if (settings.downloadAssetsLocally) {
			try {
				result.poster =
					(await downloadTmdbImageToVault(
						app,
						params.posterPath,
						"poster",
						params.title,
						params.tmdbId,
						settings.assetsFolder,
						Boolean(params.overwrite)
					)) ?? buildTmdbImageUrl(params.posterPath, "w500");
			} catch {
				result.poster = buildTmdbImageUrl(params.posterPath, "w500");
			}
		} else {
			result.poster = buildTmdbImageUrl(params.posterPath, "w500");
		}
	}

	if (params.backdropPath) {
		if (settings.downloadAssetsLocally) {
			try {
				result.backdrop =
					(await downloadTmdbImageToVault(
						app,
						params.backdropPath,
						"backdrop",
						params.title,
						params.tmdbId,
						settings.assetsFolder,
						Boolean(params.overwrite)
					)) ?? buildTmdbImageUrl(params.backdropPath, "w1280");
			} catch {
				result.backdrop = buildTmdbImageUrl(params.backdropPath, "w1280");
			}
		} else {
			result.backdrop = buildTmdbImageUrl(params.backdropPath, "w1280");
		}
	}

	return result;
}
