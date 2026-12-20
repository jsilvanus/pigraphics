import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TemplateStore, HYMN_TEMPLATE_ID } from "../src/store/template-store.js";

test("hymn template is seeded on a fresh store and binds hymn_number and hymn_text", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-hymn-")));
  const hymn = store.get(HYMN_TEMPLATE_ID);
  assert.ok(hymn, "hymn template exists");
  const bindings = hymn.layers.map((l) => l.binding).filter(Boolean);
  assert.deepEqual(bindings.sort(), ["hymn_number", "hymn_text"]);
});

test("an existing store that predates the hymn template gets it once", () => {
  const dir = mkdtempSync(join(tmpdir(), "pgr-hymn-old-"));
  writeFileSync(join(dir, "ticker-banner.json"), JSON.stringify({ id: "ticker-banner", name: "x", layers: [], tags: [] }));
  const store = new TemplateStore(dir);
  assert.ok(store.get(HYMN_TEMPLATE_ID), "hymn template seeded into existing store");
  assert.ok(readdirSync(dir).includes(`${HYMN_TEMPLATE_ID}.json`));
});
