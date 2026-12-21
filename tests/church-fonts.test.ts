import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHURCH_FONTS, churchFontStack, churchFontFaceCss, syncChurchFonts, readChurchFont, fontMimeType, resetChurchFontCache } from "../src/fonts/church-fonts.js";

const FAKE_TTF = Buffer.concat([Buffer.from([0x00, 0x01, 0x00, 0x00]), Buffer.alloc(128, 7)]);

describe("church fonts", () => {
  it("maps Martti and Aptos to their store ids and stacks", () => {
    assert.deepEqual(CHURCH_FONTS.map((f) => f.id), ["54e69046ea0b", "01bbd2d3bd48"]);
    assert.match(churchFontStack("Aptos"), /^"PiGraphicsChurch-01bbd2d3bd48", "Segoe UI"/);
    assert.match(churchFontStack("Martti"), /Georgia/);
    assert.doesNotMatch(churchFontStack("Comic Sans"), /PiGraphicsChurch/);
  });

  it("copies faces from piprogram once, serves them, and skips the copy when cached", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-fonts-"));
    resetChurchFontCache();
    try {
      const calls: string[] = [];
      const fetchImpl = (async (url: string) => {
        calls.push(url);
        return new Response(FAKE_TTF, { status: 200 });
      }) as unknown as typeof fetch;
      const first = await syncChurchFonts({ dir, sourceUrl: "http://pi.local:3500/", fetchImpl });
      assert.ok(first.every((r) => r.ok));
      assert.equal(calls[0], "http://pi.local:3500/api/v1/pipgm/fonts/54e69046ea0b/file");
      assert.match(churchFontFaceCss(), /PiGraphicsChurch-54e69046ea0b/);
      const second = await syncChurchFonts({ dir, sourceUrl: "http://pi.local:3500", fetchImpl });
      assert.equal(calls.length, 2, "cached faces are not fetched again");
      assert.ok(second.every((r) => r.ok));
      assert.equal(readChurchFont(dir, "01bbd2d3bd48")?.mimeType, "font/ttf");
      assert.equal(readChurchFont(dir, "deadbeef0000"), undefined, "only church faces are served");
    } finally {
      resetChurchFontCache();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports a failed copy and leaves it out of the CSS", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-fonts-"));
    resetChurchFontCache();
    try {
      const fetchImpl = (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch;
      const results = await syncChurchFonts({ dir, sourceUrl: "http://pi.local:3500", fetchImpl });
      assert.ok(results.every((r) => !r.ok));
      assert.equal(churchFontFaceCss(), "");
    } finally {
      resetChurchFontCache();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("detects woff2 and otf by their header", () => {
    assert.equal(fontMimeType(Buffer.from("wOF2xxxx")), "font/woff2");
    assert.equal(fontMimeType(Buffer.from("OTTOxxxx")), "font/otf");
  });
});
