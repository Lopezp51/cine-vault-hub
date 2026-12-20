import test from "node:test";
import assert from "node:assert/strict";
import { importTs } from "./_loader.mjs";

function extractPlaceholders(str) {
	return Array.from(str.matchAll(/\{([a-zA-Z0-9_]+)\}/g))
		.map((m) => m[1])
		.sort();
}

test("pt-BR and en locales have 100% key and placeholder parity", async () => {
	const { ptBR, en } = await importTs("src/i18n/index.ts");
	const ptKeys = Object.keys(ptBR).sort();
	const enKeys = Object.keys(en).sort();

	assert.deepEqual(enKeys, ptKeys, "en and pt-BR must have identical translation keys");

	for (const key of ptKeys) {
		assert.deepEqual(
			extractPlaceholders(en[key]),
			extractPlaceholders(ptBR[key]),
			`Placeholders mismatch for key "${key}"`
		);
	}
});

test("resolveLocale and resolveCurrency honor Auto and explicit overrides", async () => {
	const { resolveLocale, resolveCurrency } = await importTs("src/i18n/index.ts");

	assert.equal(resolveLocale("auto", "pt-BR"), "pt-BR");
	assert.equal(resolveLocale("auto", "en-US"), "en");
	assert.equal(resolveLocale("en", "pt-BR"), "en");
	assert.equal(resolveCurrency("auto", "pt-BR"), "BRL");
	assert.equal(resolveCurrency("auto", "en"), "USD");
	assert.equal(resolveCurrency("EUR", "pt-BR"), "EUR");
});
