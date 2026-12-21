import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deriveFields, validateFields, normaliseFields, duplicateTemplate } from "../src/templates/fields.js";
import { TemplateStore } from "../src/store/template-store.js";
import type { GraphicTemplate } from "../src/types/index.js";

const layers: GraphicTemplate["layers"] = [
  { id: "bg", type: "rect", x: 0, y: 0, width: 1920, height: 1080 },
  { id: "t", type: "text", x: 100, y: 800, text: "", binding: "Title" },
  { id: "d", type: "text", x: 100, y: 900, text: "", binding: "Description" },
  { id: "t2", type: "text", x: 100, y: 950, text: "", binding: "Title" },
];

describe("template fields", () => {
  it("derives one field per distinct binding, in layer order", () => {
    assert.deepEqual(deriveFields(layers).map((f) => f.key), ["Title", "Description"]);
    assert.equal(deriveFields(layers)[0]!.kind, "text");
  });

  it("validates keys, duplicates, kinds and label length", () => {
    assert.deepEqual(validateFields(undefined), []);
    assert.deepEqual(validateFields([{ key: "Title" }, { key: "Description", kind: "person", label: "Role" }]), []);
    const issues = validateFields([{ key: "Title" }, { key: "Title" }, { key: "9no" }, { key: "A", kind: "date" }]).map((i) => i.path);
    assert.ok(issues.includes("fields[1].key"));
    assert.ok(issues.includes("fields[2].key"));
    assert.ok(issues.includes("fields[3].kind"));
  });

  it("normalises label to the key and kind to text", () => {
    assert.deepEqual(normaliseFields([{ key: "Hymn", kind: "hymn" }]), [{ key: "Hymn", label: "Hymn", kind: "hymn" }]);
  });

  it("duplicates with a new id, a (copy) name and its own layers", () => {
    const src: GraphicTemplate = { id: "name-slate", name: "Name slate", width: 1920, height: 1080, layers, createdAt: "a", updatedAt: "a" };
    const copy = duplicateTemplate(src, "name-slate-copy-1", "2026-12-21T00:00:00.000Z");
    assert.equal(copy.id, "name-slate-copy-1");
    assert.equal(copy.name, "Name slate (copy)");
    assert.equal(copy.layers.length, layers.length);
    assert.notEqual(copy.layers, src.layers);
    assert.deepEqual(copy.fields?.map((f) => f.key), ["Title", "Description"]);
  });

  it("store derives fields on save and keeps stored ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-fields-"));
    try {
      const store = new TemplateStore(dir);
      const saved = store.save({ id: "x", name: "X", width: 10, height: 10, layers, createdAt: "", updatedAt: "" });
      assert.deepEqual(saved.fields?.map((f) => f.key), ["Title", "Description"]);
      const kept = store.save({ ...saved, fields: [{ key: "Title", label: "Title", kind: "text" }] });
      assert.equal(kept.fields?.length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
