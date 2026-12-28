import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TemplateStore } from "../src/store/template-store.js";

describe("templates saved before fields existed", () => {
  it("get fields derived from their bindings on load", () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-load-"));
    try {
      const old = { id: "dsk-old", name: "DSK old", width: 1920, height: 1080, createdAt: "a", updatedAt: "a",
        layers: [{ id: "a", type: "text", x: 1, y: 1, text: "", binding: "Title" }, { id: "b", type: "text", x: 1, y: 2, text: "", binding: "Description" }] };
      writeFileSync(join(dir, "dsk-old.json"), JSON.stringify(old));
      const store = new TemplateStore(dir);
      assert.deepEqual(store.get("dsk-old")?.fields?.map((f) => f.key), ["Title", "Description"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
