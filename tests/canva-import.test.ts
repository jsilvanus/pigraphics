import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCanvaImport, buildCanvaTemplate, canvaTemplateId } from "../src/canva/import-template.js";

const PNG = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString("base64");

function body(overrides: Record<string, unknown> = {}) {
  return {
    name: "Name slate",
    description: "Lower third, title and description",
    width: 1920,
    height: 1080,
    background: PNG,
    fields: [
      { key: "Title", sample: "Name", top: 800, left: 100, width: 900, height: 120, fontSize: 72, color: "#7e003f", fontWeight: 700, textAlign: "left" },
      { key: "Description", top: 930, left: 100, width: 900, height: 60, fontSize: 36 },
    ],
    ...overrides,
  };
}

describe("parseCanvaImport", () => {
  it("accepts a valid contract body", () => {
    const r = parseCanvaImport(body());
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.fields.length, 2);
      assert.equal(r.background.mimeType, "image/png");
    }
  });

  it("rejects bad keys, duplicates and out-of-page fields with details", () => {
    const r = parseCanvaImport(body({ fields: [
      { key: "1Bad", top: 0, left: 0, width: 10, height: 10, fontSize: 20 },
      { key: "Title", top: 0, left: 0, width: 10, height: 10, fontSize: 20 },
      { key: "Title", top: 0, left: 1900, width: 100, height: 10, fontSize: 20 },
    ] }));
    assert.equal(r.ok, false);
    if (!r.ok) {
      const paths = r.issues.map((i) => i.path);
      assert.ok(paths.includes("fields[0].key"));
      assert.ok(paths.includes("fields[2].key"), "second Title is a duplicate");
      assert.ok(paths.includes("fields[2]"));
    }
  });

  it("rejects a non-image background and missing fields", () => {
    const r = parseCanvaImport(body({ background: "data:text/html;base64,PGgxPg==", fields: [] }));
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.issues.some((i) => i.path === "background"));
      assert.ok(r.issues.some((i) => i.path === "fields"));
    }
  });

  it("refuses bad colours and text alignment", () => {
    const r = parseCanvaImport(body({ fields: [{ key: "Title", top: 0, left: 0, width: 10, height: 10, fontSize: 20, color: "red", textAlign: "middle" }] }));
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.issues.some((i) => i.path === "fields[0].color"));
      assert.ok(r.issues.some((i) => i.path === "fields[0].textAlign"));
    }
  });
});

describe("buildCanvaTemplate", () => {
  it("makes a background layer plus one bound text layer per field", () => {
    const parsed = parseCanvaImport(body());
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const id = canvaTemplateId(parsed.value.name, "abc123");
    assert.equal(id, "canva-name-slate-abc123");
    const t = buildCanvaTemplate(parsed.value, id, "/api/v1/graphics/assets/x", "2026-12-21T00:00:00.000Z");
    assert.equal(t.layers[0]!.type, "image");
    const texts = t.layers.filter((l) => l.type === "text");
    assert.deepEqual(texts.map((l) => l.binding), ["Title", "Description"]);
    assert.equal(texts[0]!.x, 100);
    assert.equal(texts[0]!.y, 800);
    assert.equal(texts[0]!.style?.["font-size"], "72px");
    assert.equal(texts[1]!.text, "{Description}", "no sample: the placeholder text stays visible");
  });
});

describe("import body limit", () => {
  it("is large enough for a maximum background once base64 encoded", async () => {
    const { CANVA_IMPORT_BODY_LIMIT } = await import("../src/routes/template-routes.js");
    const { CANVA_MAX_BACKGROUND_BYTES } = await import("../src/canva/import-template.js");
    assert.ok(CANVA_IMPORT_BODY_LIMIT > Math.ceil((CANVA_MAX_BACKGROUND_BYTES * 4) / 3));
  });
});
