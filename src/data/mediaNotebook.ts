import type { ResolvedLocale } from "../i18n/types";
import type { MediaItem } from "../types/media";
import { sanitizeFileName } from "./normalize";

export type NotebookEntryTag = "review" | "quote" | "scene" | "checkpoint";
export type NotebookTemplateId = "review" | "episodes" | "moments";

export interface NotebookEntryInput {
	tag: NotebookEntryTag;
	text: string;
	date?: string; // YYYY-MM-DD
	meta?: string; // Character/Speaker or Timestamp/Episode
}

const REVIEW_HEADING_RE = /^##\s+(Resenha|Cr[ií]tica|Review(?:\s*&\s*Analysis)?)\s*$/i;
const QUOTES_HEADING_RE = /^##\s+(Cita[cç][oõ]es Marcantes|Notable Quotes|Cita[cç][oõ]es|Quotes)\s*$/i;
const SCENES_HEADING_RE = /^##\s+(Cenas Marcantes|Memorable Scenes)\s*$/i;
const PROGRESS_HEADING_RE = /^##\s+(Di[aá]rio\s*&\s*Progresso|Watch Progress|Di[aá]rio de Epis[oó]dios|Episode Log)\s*$/i;
const CANVAS_HEADING_RE = /^##\s+(Mapas|Maps)\s*&\s*Canvas\s*$/i;
const ANY_H2_RE = /^##\s+/;

export function getLocalTodayIso(now: Date = new Date()): string {
	const y = now.getFullYear();
	const m = String(now.getMonth() + 1).padStart(2, "0");
	const d = String(now.getDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

export function splitFrontmatterAndBody(markdown: string): { fm: string; body: string } {
	const match = markdown.match(/^(---\r?\n[\s\S]*?\r?\n---\r?\n?)/);
	if (match) {
		return { fm: match[1], body: markdown.slice(match[1].length) };
	}
	return { fm: "", body: markdown };
}

function findH2SectionRange(
	lines: string[],
	headingRe: RegExp
): { start: number; end: number } | null {
	let start = -1;
	for (let i = 0; i < lines.length; i++) {
		if (headingRe.test(lines[i].trim())) {
			start = i;
			break;
		}
	}
	if (start === -1) return null;
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		if (ANY_H2_RE.test(lines[i].trim())) {
			end = i;
			break;
		}
	}
	return { start, end };
}

function getSectionTarget(
	tag: NotebookEntryTag,
	locale: ResolvedLocale
): { heading: string; regex: RegExp } {
	const pt = locale === "pt-BR";
	switch (tag) {
		case "review":
			return {
				heading: pt ? "## Resenha" : "## Review",
				regex: REVIEW_HEADING_RE,
			};
		case "quote":
			return {
				heading: pt ? "## Citações Marcantes" : "## Notable Quotes",
				regex: QUOTES_HEADING_RE,
			};
		case "scene":
			return {
				heading: pt ? "## Cenas Marcantes" : "## Memorable Scenes",
				regex: SCENES_HEADING_RE,
			};
		case "checkpoint":
			return {
				heading: pt ? "## Diário & Progresso" : "## Watch Progress",
				regex: PROGRESS_HEADING_RE,
			};
	}
}

export function formatNotebookEntryLine(
	input: NotebookEntryInput,
	locale: ResolvedLocale = "pt-BR"
): string {
	const cleanText = input.text.replace(/\r?\n+/g, " ").trim();
	const date = input.date?.trim() || getLocalTodayIso();
	const meta = input.meta?.trim();

	switch (input.tag) {
		case "review":
			return `- 🎬 **${date}** — ${cleanText}`;
		case "quote": {
			const quoted = cleanText.replace(/"/g, "'");
			const tail = meta ? ` — **${meta}**` : "";
			return `- 💬 *"${quoted}"*${tail}`;
		}
		case "scene": {
			const tail = meta ? ` (\`${meta}\`)` : "";
			return `- ⏱️ ${cleanText}${tail}`;
		}
		case "checkpoint": {
			const label = locale === "pt-BR" ? "Onde parei" : "Checkpoint";
			const tail = meta ? ` · \`${meta}\`` : "";
			return `- 📍 **${date}** (${label}${tail}) — ${cleanText}`;
		}
	}
}

function insertLineIntoSection(
	body: string,
	heading: string,
	regex: RegExp,
	lineToInsert: string
): string {
	const trimmedBody = body.replace(/\s+$/, "");
	const lines = trimmedBody ? trimmedBody.split(/\r?\n/) : [];
	const range = findH2SectionRange(lines, regex);

	if (range) {
		let insertAt = range.end;
		while (insertAt > range.start + 1 && lines[insertAt - 1].trim() === "") {
			insertAt -= 1;
		}
		lines.splice(insertAt, 0, lineToInsert);
		return `${lines.join("\n")}\n`;
	}

	if (lines.length === 0) {
		return `\n${heading}\n\n${lineToInsert}\n`;
	}
	return `${lines.join("\n")}\n\n${heading}\n\n${lineToInsert}\n`;
}

export function appendNotebookEntry(
	markdown: string,
	input: NotebookEntryInput,
	locale: ResolvedLocale = "pt-BR"
): string {
	if (!input.text.trim()) return markdown;
	const { fm, body } = splitFrontmatterAndBody(markdown);
	const { heading, regex } = getSectionTarget(input.tag, locale);
	const line = formatNotebookEntryLine(input, locale);
	const nextBody = insertLineIntoSection(body, heading, regex, line);
	return `${fm}${nextBody}`;
}

export function getTemplateContent(
	templateId: NotebookTemplateId,
	locale: ResolvedLocale = "pt-BR"
): { headingRegex: RegExp; block: string } {
	const pt = locale === "pt-BR";
	if (templateId === "review") {
		return {
			headingRegex: REVIEW_HEADING_RE,
			block: pt
				? [
						"## Resenha",
						"",
						"- **Impressões gerais:** ",
						"- **Direção & Fotografia:** ",
						"- **Atuações / Trilha:** ",
						"- **Veredito:** ",
					].join("\n")
				: [
						"## Review",
						"",
						"- **Overall impressions:** ",
						"- **Direction & Cinematography:** ",
						"- **Performances / Score:** ",
						"- **Verdict:** ",
					].join("\n"),
		};
	}

	if (templateId === "episodes") {
		return {
			headingRegex: PROGRESS_HEADING_RE,
			block: pt
				? [
						"## Diário & Progresso",
						"",
						"| Data | Temp / Ep | Nota | Impressões |",
						"| --- | --- | --- | --- |",
						`| ${getLocalTodayIso()} | T01E01 | | |`,
					].join("\n")
				: [
						"## Watch Progress",
						"",
						"| Date | Season / Ep | Rating | Notes |",
						"| --- | --- | --- | --- |",
						`| ${getLocalTodayIso()} | S01E01 | | |`,
					].join("\n"),
		};
	}

	return {
		headingRegex: QUOTES_HEADING_RE,
		block: pt
			? [
					"## Citações Marcantes",
					"",
					'- 💬 *"..."* — **Personagem**',
					"",
					"## Cenas Marcantes",
					"",
					"- ⏱️ Cena memorável (`00:00:00`)",
				].join("\n")
			: [
					"## Notable Quotes",
					"",
					'- 💬 *"..."* — **Character**',
					"",
					"## Memorable Scenes",
					"",
					"- ⏱️ Memorable scene (`00:00:00`)",
				].join("\n"),
	};
}

export function applyNotebookTemplate(
	markdown: string,
	templateId: NotebookTemplateId,
	locale: ResolvedLocale = "pt-BR"
): { markdown: string; applied: boolean } {
	const { fm, body } = splitFrontmatterAndBody(markdown);
	const { headingRegex, block } = getTemplateContent(templateId, locale);
	const lines = body.split(/\r?\n/);

	if (findH2SectionRange(lines, headingRegex)) {
		return { markdown, applied: false };
	}

	const trimmedBody = body.replace(/\s+$/, "");
	const nextBody = trimmedBody ? `${trimmedBody}\n\n${block}\n` : `\n${block}\n`;
	return { markdown: `${fm}${nextBody}`, applied: true };
}

export function extractLinkedCanvasPaths(markdown: string): string[] {
	const { body } = splitFrontmatterAndBody(markdown);
	const matches = Array.from(body.matchAll(/!?\[\[([^\]|]+\.canvas)(?:\|[^\]]+)?\]\]/gi));
	const seen = new Set<string>();
	const paths: string[] = [];
	for (const m of matches) {
		const target = m[1].trim();
		const key = target.toLowerCase();
		if (target && !seen.has(key)) {
			seen.add(key);
			paths.push(target);
		}
	}
	return paths;
}

export function appendCanvasLink(
	markdown: string,
	canvasPath: string,
	locale: ResolvedLocale = "pt-BR"
): string {
	const existing = extractLinkedCanvasPaths(markdown);
	if (existing.some((p) => p.toLowerCase() === canvasPath.toLowerCase())) {
		return markdown;
	}
	const { fm, body } = splitFrontmatterAndBody(markdown);
	const heading = locale === "pt-BR" ? "## Mapas & Canvas" : "## Maps & Canvas";
	const linkLine = `- 🗺️ [[${canvasPath}]]`;
	const nextBody = insertLineIntoSection(body, heading, CANVAS_HEADING_RE, linkLine);
	return `${fm}${nextBody}`;
}

export function buildDefaultCanvasPath(item: MediaItem, assetsFolder: string): string {
	const cleanAssets = assetsFolder.trim().replace(/^\/+|\/+$/g, "") || "assets";
	const safeName = sanitizeFileName(item.title) || "CineCanvas";
	const suffix = item.year ? ` (${Math.round(item.year)})` : "";
	return `${cleanAssets}/canvas/${safeName}${suffix}.canvas`;
}

export function buildInitialCanvasJson(
	item: MediaItem,
	locale: ResolvedLocale = "pt-BR"
): string {
	const pt = locale === "pt-BR";
	const canvas = {
		nodes: [
			{
				id: "cvh-note-root",
				type: "file",
				file: item.filePath,
				x: 0,
				y: 0,
				width: 360,
				height: 240,
			},
			{
				id: "cvh-themes",
				type: "text",
				text: pt
					? `### Temas & Direção\n\n- **Obra:** ${item.title}\n- Ideias centrais, simbolismos e fotografia...`
					: `### Themes & Direction\n\n- **Title:** ${item.title}\n- Core themes, symbolism, and cinematography...`,
				x: 440,
				y: -120,
				width: 320,
				height: 180,
				color: "3",
			},
			{
				id: "cvh-characters",
				type: "text",
				text: pt
					? "### Personagens & Conexões\n\n- Arcos, relações e referências a outras obras..."
					: "### Characters & Connections\n\n- Arcs, relationships, and references to other titles...",
				x: 440,
				y: 120,
				width: 320,
				height: 180,
				color: "5",
			},
		],
		edges: [
			{
				id: "cvh-edge-1",
				fromNode: "cvh-note-root",
				fromSide: "right",
				toNode: "cvh-themes",
				toSide: "left",
			},
			{
				id: "cvh-edge-2",
				fromNode: "cvh-note-root",
				fromSide: "right",
				toNode: "cvh-characters",
				toSide: "left",
			},
		],
	};

	return JSON.stringify(canvas, null, 2);
}
