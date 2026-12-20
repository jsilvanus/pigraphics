import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  TemplateStore,
  STREAM_SOON_TEMPLATE_ID,
  TECH_DIFFICULTIES_TEMPLATE_ID,
} from "../src/store/template-store.js";

test("full-screen stream cards are seeded on a fresh store", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-fs-")));
  const soon = store.get(STREAM_SOON_TEMPLATE_ID);
  const tech = store.get(TECH_DIFFICULTIES_TEMPLATE_ID);
  assert.ok(soon && tech, "both cards exist");
  assert.equal(soon.width, 1920);
  assert.equal(soon.height, 1080);
  assert.equal(soon.background, "#ffffff");
  assert.equal(soon.layers.find((l) => l.text)?.text, "Striimi alkaa pian");
  assert.equal(tech.layers.find((l) => l.text)?.text, "Teknisiä vaikeuksia");
});

test("each card has the logo in the upper third and burgundy centred text below it", () => {
  const store = new TemplateStore(mkdtempSync(join(tmpdir(), "pgr-fs-layout-")));
  for (const id of [STREAM_SOON_TEMPLATE_ID, TECH_DIFFICULTIES_TEMPLATE_ID]) {
    const t = store.get(id)!;
    const logo = t.layers.find((l) => l.type === "image")!;
    assert.ok(logo.src?.startsWith("data:image/png"), `${id} has the logo`);
    assert.ok(logo.y + (logo.height ?? 0) <= t.height / 3, `${id} logo ends inside the upper third`);
    const text = t.layers.find((l) => l.type === "text")!;
    assert.ok(text.y >= t.height / 3, `${id} text starts below the upper third`);
    assert.equal(text.style?.color, "#7e003f");
    assert.equal(text.style?.["text-align"], "center");
  }
});

test("existing stores that predate the cards get them once", () => {
  const dir = mkdtempSync(join(tmpdir(), "pgr-fs-old-"));
  writeFileSync(join(dir, "ticker-banner.json"), JSON.stringify({ id: "ticker-banner", name: "x", layers: [], tags: [] }));
  const store = new TemplateStore(dir);
  assert.ok(store.get(STREAM_SOON_TEMPLATE_ID));
  assert.ok(store.get(TECH_DIFFICULTIES_TEMPLATE_ID));
  const files = readdirSync(dir);
  assert.ok(files.includes(`${STREAM_SOON_TEMPLATE_ID}.json`));
  assert.ok(files.includes(`${TECH_DIFFICULTIES_TEMPLATE_ID}.json`));
});
