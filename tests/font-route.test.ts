import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

// The church font route is registered: an unknown face answers the route's own JSON 404, not Fastify's default.
it("registers the church font route", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "pigraphics-font-"));
  const config = loadConfig({ PIGRAPHICS_PORT: "0", PIGRAPHICS_DATA_DIR: tempDir });
  const app = await buildApp({ config });
  try {
    const res = await app.inject({ method: "GET", url: "/api/v1/graphics/fonts/not-a-face" });
    assert.equal(res.statusCode, 404);
    assert.equal(JSON.parse(res.body).error.code, "NOT_FOUND");
  } finally {
    await app.close();
  }
});
