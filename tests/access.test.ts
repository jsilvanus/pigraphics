import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { decide, readAccessKeys, readEnforceMode, routeLevel, levelFromAuthorization } from "../src/access.js";

const KEYS = {
  PIGRAPHICS_KEY_VIEW: "key-view",
  PIGRAPHICS_KEY_CONTENT_CREATION: "key-content",
  PIGRAPHICS_KEY_OPERATE: "key-operate",
  PIGRAPHICS_KEY_SETUP: "key-setup",
  PIGRAPHICS_KEY_ADMIN: "key-admin",
};

function appFor(mode: "off" | "log" | "on", dir: string) {
  const config = loadConfig({ PIGRAPHICS_PORT: "3201", PIGRAPHICS_DATA_DIR: dir, ...KEYS });
  config.access = { mode, keys: readAccessKeys(KEYS, "PIGRAPHICS") };
  return buildApp({ config });
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

describe("pigraphics access levels", () => {
  it("flag, keys and classes", () => {
    assert.equal(readEnforceMode({}, "PIGRAPHICS"), "off");
    const keys = readAccessKeys(KEYS, "PIGRAPHICS");
    assert.equal(levelFromAuthorization("Bearer key-setup", keys), "setup");
    assert.equal(routeLevel("POST", "/api/v1/graphics/atem/push"), "operate");
    assert.equal(routeLevel("POST", "/api/v1/graphics/templates"), "content-creation");
    assert.equal(decide("POST", "/api/v1/graphics/atem/push", "Bearer key-content", keys).status, 403);
  });

  it("off, log and on behave as specified", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pigraphics-access-"));
    try {
      const off = await appFor("off", dir);
      assert.notEqual((await off.inject({ method: "POST", url: "/api/v1/graphics/active/clear" })).statusCode, 401);
      await off.close();

      const log = await appFor("log", dir);
      assert.notEqual((await log.inject({ method: "POST", url: "/api/v1/graphics/active/clear" })).statusCode, 401);
      await log.close();

      const on = await appFor("on", dir);
      assert.equal((await on.inject({ method: "GET", url: "/health" })).statusCode, 200);
      assert.equal((await on.inject({ method: "GET", url: "/api/v1/graphics/active" })).statusCode, 401);
      assert.equal((await on.inject({ method: "GET", url: "/api/v1/graphics/active", headers: bearer("key-view") })).statusCode, 200);
      assert.equal((await on.inject({ method: "POST", url: "/api/v1/graphics/active/clear", headers: bearer("key-content") })).statusCode, 403);
      assert.equal((await on.inject({ method: "POST", url: "/api/v1/graphics/bindings", headers: bearer("key-operate") })).statusCode, 403);
      const ok = await on.inject({ method: "POST", url: "/api/v1/graphics/active/clear", headers: bearer("key-operate") });
      assert.notEqual(ok.statusCode, 401);
      assert.notEqual(ok.statusCode, 403);
      await on.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
