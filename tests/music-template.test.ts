import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TemplateStore, MUSIC_TEMPLATE_ID, NAME_TEMPLATE_ID } from "../src/store/template-store.js";

test("music template is seeded on a fresh store and binds name and description", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-music-")));
  const music = store.get(MUSIC_TEMPLATE_ID);
  assert.ok(music, "music template exists");
  const bindings = music.layers.map((l) => l.binding).filter(Boolean);
  assert.deepEqual(bindings.sort(), ["description", "name"]);
});

test("an existing store that predates the music template gets it once", () => {
  const dir = mkdtempSync(join(tmpdir(), "pgr-music-old-"));
  writeFileSync(join(dir, "ticker-banner.json"), JSON.stringify({ id: "ticker-banner", name: "x", layers: [], tags: [] }));
  const store = new TemplateStore(dir);
  assert.ok(store.get(MUSIC_TEMPLATE_ID), "music template seeded into existing store");
  assert.ok(readdirSync(dir).includes(`${MUSIC_TEMPLATE_ID}.json`));
});

test("name lower-third template is seeded and binds name and description", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-name-")));
  const name = store.get(NAME_TEMPLATE_ID);
  assert.ok(name, "name template exists");
  assert.deepEqual(name.layers.map((l) => l.binding).filter(Boolean).sort(), ["description", "name"]);
});

test("name-strap alternative is kept, and name and music use the logo layout", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-strap-")));
  assert.ok(store.get("name-strap"), "alternative exists");
  for (const id of ["name", "music"]) {
    const t = store.get(id)!;
    assert.ok(t.layers.some((l) => l.type === "image" && l.src?.startsWith("data:image/png")), `${id} has the logo`);
  }
});
