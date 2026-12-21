import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TemplateLibraryStore, LIBRARY_MAX } from "../src/store/template-library-store.js";

describe("TemplateLibraryStore", () => {
  it("adds up to ten entries per template, refuses an eleventh and replaces on request", () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-lib-"));
    try {
      const lib = new TemplateLibraryStore(dir);
      const ids: string[] = [];
      for (let i = 0; i < LIBRARY_MAX; i++) {
        const r = lib.add("name-slate", { values: { Title: `T${i}` } }, "2026-12-21T00:00:00.000Z");
        assert.ok(!("full" in r));
        if (!("full" in r)) ids.push(r.id);
      }
      const full = lib.add("name-slate", { values: { Title: "x" } }, "2026-12-21T00:00:00.000Z");
      assert.ok("full" in full);
      const replaced = lib.add("name-slate", { values: { Title: "new" }, replaceId: ids[0] }, "2026-12-21T00:00:00.000Z");
      assert.ok(!("full" in replaced));
      assert.equal(lib.list("name-slate").length, LIBRARY_MAX);
      assert.equal(lib.list("name-slate")[0]!.values.Title, "new");
      assert.equal(lib.list("other").length, 0, "libraries are per template");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("persists across restarts and removes entries and whole libraries", () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-lib-"));
    try {
      const a = new TemplateLibraryStore(dir);
      const e = a.add("hymn-slate", { label: "Sunday", values: { Title: "Hymn" } }, "2026-12-21T00:00:00.000Z");
      assert.ok(!("full" in e));
      const b = new TemplateLibraryStore(dir);
      assert.equal(b.list("hymn-slate")[0]!.label, "Sunday");
      if (!("full" in e)) assert.equal(b.remove("hymn-slate", e.id), true);
      assert.equal(b.list("hymn-slate").length, 0);
      b.add("hymn-slate", { values: {} }, "2026-12-21T00:00:00.000Z");
      b.removeTemplate("hymn-slate");
      assert.equal(new TemplateLibraryStore(dir).list("hymn-slate").length, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
