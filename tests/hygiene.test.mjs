import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const DATA_DIR = path.join(SRC_DIR, "data");

function collectTsFiles(dir) {
	const results = [];
	if (!fs.existsSync(dir)) return results;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...collectTsFiles(fullPath));
		} else if (entry.isFile() && /\.tsx?$/.test(entry.name)) {
			results.push(fullPath);
		}
	}
	return results;
}

function stripComments(source) {
	return source
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function rel(filePath) {
	return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

// Explicit allowlist of Obsidian I/O adapters that intentionally live in src/data/.
const OBSIDIAN_DATA_ADAPTERS = new Set([
	"src/data/vaultIndex.ts",
	"src/data/mediaWriter.ts",
	"src/data/posterDownloader.ts",
]);

test("src/data/ stays pure with no unexpected runtime imports from obsidian", () => {
	const obsidianImportRe = /^\s*import\s+(?!type\b)[\s\S]*?\bfrom\s+["']obsidian["']/m;
	const violations = [];

	for (const file of collectTsFiles(DATA_DIR)) {
		const relative = rel(file);
		if (OBSIDIAN_DATA_ADAPTERS.has(relative)) continue;
		const code = stripComments(fs.readFileSync(file, "utf8"));
		if (obsidianImportRe.test(code)) {
			violations.push(relative);
		}
	}

	assert.deepEqual(
		violations,
		[],
		`Pure data modules must not import 'obsidian' at runtime: ${violations.join(", ")}`
	);
});

test("src/ avoids explicit any and unsafe DOM sinks (innerHTML / dangerouslySetInnerHTML)", () => {
	const forbiddenPatterns = [
		{ name: "explicit any annotation", re: /:\s*any\b/ },
		{ name: "any cast", re: /\bas\s+any\b/ },
		{ name: "innerHTML", re: /\binnerHTML\b/ },
		{ name: "dangerouslySetInnerHTML", re: /\bdangerouslySetInnerHTML\b/ },
	];
	const violations = [];

	for (const file of collectTsFiles(SRC_DIR)) {
		const lines = stripComments(fs.readFileSync(file, "utf8")).split(/\r?\n/);
		lines.forEach((line, index) => {
			for (const { name, re } of forbiddenPatterns) {
				if (re.test(line)) {
					violations.push(`${rel(file)}:${index + 1} (${name})`);
				}
			}
		});
	}

	assert.deepEqual(violations, [], `Code hygiene violations found:\n${violations.join("\n")}`);
});

test(".gitignore keeps secrets (data.json) and compiled bundle (main.js) untracked", () => {
	const gitignorePath = path.join(ROOT, ".gitignore");
	const lines = fs
		.readFileSync(gitignorePath, "utf8")
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"));

	assert.ok(lines.includes("data.json"), ".gitignore must ignore data.json");
	assert.ok(lines.includes("main.js"), ".gitignore must ignore main.js");
});
