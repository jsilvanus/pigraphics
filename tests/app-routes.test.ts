import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { AtemAdapterClient } from "../src/switcher/piswitch-client.js";
import { TemplateStore } from "../src/store/template-store.js";
import { ActiveGraphicsStore } from "../src/store/active-graphics-store.js";
import { GraphicsEventBroker } from "../src/events.js";

describe("PiGraphics API Integration", () => {
  it("serves health, status, templates, and handles active graphics lifecycle", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "pigraphics-api-"));
    try {
      const config = loadConfig({
        PIGRAPHICS_PORT: "3201",
        PIGRAPHICS_DATA_DIR: tempDir,
      });

      const eventBroker = new GraphicsEventBroker();
      const templateStore = new TemplateStore(config.templatesDir);
      const activeStore = new ActiveGraphicsStore(eventBroker);

      // Mock fetch for piswitch to test atem push without physical ATEM
      const mockFetch: typeof fetch = async (url, opts) => {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      };

      const atemClient = new AtemAdapterClient({
        piswitchUrl: config.piswitchUrl,
        templateStore,
        activeStore,
        eventBroker,
        fetchFn: mockFetch,
      });

      const app = buildApp({
        config,
        templateStore,
        activeStore,
        eventBroker,
        atemClient,
      });

      await app.ready();

      // 1. Health check
      const healthRes = await app.inject({ method: "GET", url: "/health" });
      assert.equal(healthRes.statusCode, 200);
      const healthJson = JSON.parse(healthRes.body);
      assert.equal(healthJson.status, "ok");
      assert.equal(healthJson.service, "pigraphics");

      // 2. Status
      const statusRes = await app.inject({ method: "GET", url: "/api/v1/status" });
      assert.equal(statusRes.statusCode, 200);
      const statusJson = JSON.parse(statusRes.body);
      assert.ok(statusJson.templatesCount >= 4);

      // 3. Show graphic
      const showRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/active/show",
        payload: {
          templateId: "lower-third-speaker",
          bindings: { speaker: "Testi Puhuja", title: "Pastori" },
        },
      });
      assert.equal(showRes.statusCode, 200);
      const showJson = JSON.parse(showRes.body);
      assert.equal(showJson.active, true);
      assert.equal(showJson.templateId, "lower-third-speaker");

      // 4. Check active list
      const activeRes = await app.inject({ method: "GET", url: "/api/v1/graphics/active" });
      assert.equal(activeRes.statusCode, 200);
      const activeList = JSON.parse(activeRes.body);
      assert.equal(activeList.length, 1);

      // 5. Test display HTML page
      const displayRes = await app.inject({ method: "GET", url: "/display" });
      assert.equal(displayRes.statusCode, 200);
      assert.ok(displayRes.headers["content-type"]?.includes("text/html"));
      assert.ok(displayRes.body.includes("Testi Puhuja"));

      // 6. Push to ATEM (Method 1)
      const atemPushRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/atem/push",
        payload: {
          templateId: "lower-third-speaker",
          slot: 7,
          dsk: 1,
        },
      });
      assert.equal(atemPushRes.statusCode, 200);
      const atemJson = JSON.parse(atemPushRes.body);
      assert.equal(atemJson.ok, true);
      assert.equal(atemJson.slot, 7);

      // 6b. Push Canva graphic with DVE Flying Key
      const canvaPushRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/canva/push",
        payload: {
          title: "Sunday Sermon Lower Third",
          movement: "fly-left",
          slot: 8,
          mediaPlayer: 1,
          keyer: "usk",
          usk: 1,
          autoHideMs: 7000,
        },
      });
      assert.equal(canvaPushRes.statusCode, 200);
      const canvaJson = JSON.parse(canvaPushRes.body);
      assert.equal(canvaJson.ok, true);
      assert.equal(canvaJson.slot, 8);
      assert.equal(canvaJson.movement, "fly-left");
      assert.equal(canvaJson.keyer, "usk");

      // 6c. Take Canva graphic off air
      const offAirRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/canva/off-air",
        payload: { keyer: "usk", index: 1 },
      });
      assert.equal(offAirRes.statusCode, 200);

      // 7. Hide graphic
      const hideRes = await app.inject({
        method: "POST",
        url: `/api/v1/graphics/active/hide/${encodeURIComponent(showJson.instanceId)}`,
      });
      assert.equal(hideRes.statusCode, 200);

      await app.close();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("normalizes and filters tags on assets, templates, and canva push", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "pigraphics-tags-"));
    try {
      const config = loadConfig({
        PIGRAPHICS_PORT: "0",
        PIGRAPHICS_DATA_DIR: tempDir,
      });

      const app = await buildApp({ config });

      // Asset upload with tags
      const assetRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/assets",
        payload: {
          name: "banner.png",
          mimeType: "image/png",
          dataBase64: Buffer.from("fake").toString("base64"),
          tags: ["  messu ", "", "adventti", "messu"],
          creator: "kuva@riihimaenseurakunta.fi",
        },
      });
      assert.equal(assetRes.statusCode, 201);
      const assetMeta = JSON.parse(assetRes.body);
      assert.deepEqual(assetMeta.tags, ["messu", "adventti"]);
      // The creator is a random UUID from the creator map, never the email or name that was sent.
      assert.match(assetMeta.creator, /^[0-9a-f-]{36}$/);
      assert.notEqual(assetMeta.creator, "kuva@riihimaenseurakunta.fi");

      // Invalid tags rejected
      const badAssetRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/assets",
        payload: {
          name: "bad.png",
          mimeType: "image/png",
          dataBase64: Buffer.from("fake").toString("base64"),
          tags: "not-array",
        },
      });
      assert.equal(badAssetRes.statusCode, 400);

      // List assets filtered by tag
      const filteredAssets = JSON.parse((await app.inject({ method: "GET", url: "/api/v1/graphics/assets?tag=MESSU" })).body);
      assert.equal(filteredAssets.length, 1);
      assert.equal(filteredAssets[0].id, assetMeta.id);

      const metaRes = JSON.parse((await app.inject({ method: "GET", url: `/api/v1/graphics/assets/${assetMeta.id}/meta` })).body);
      assert.deepEqual(metaRes.tags, ["messu", "adventti"]);

      // Template with tags
      const tplRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/templates",
        payload: {
          id: "tagged-tpl",
          name: "Tagged",
          width: 1920,
          height: 1080,
          layers: [],
          tags: ["  joulu ", "joulu", " "],
        },
      });
      assert.equal(tplRes.statusCode, 201);
      assert.deepEqual(JSON.parse(tplRes.body).tags, ["joulu"]);

      const filteredTpls = JSON.parse((await app.inject({ method: "GET", url: "/api/v1/graphics/templates?tag=JOULU" })).body);
      assert.equal(filteredTpls.length, 1);
      assert.equal(filteredTpls[0].id, "tagged-tpl");

      // Canva push with tags
      const canvaPushRes = await app.inject({
        method: "POST",
        url: "/api/v1/graphics/canva/push",
        payload: {
          title: "Canva Tagged",
          tags: [" canva ", "canva", ""],
        },
      });
      assert.equal(canvaPushRes.statusCode, 200);
      assert.deepEqual(JSON.parse(canvaPushRes.body).tags, ["canva"]);

      await app.close();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
