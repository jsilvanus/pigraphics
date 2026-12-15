import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetStore } from "../src/store/asset-store.js";
import { CreatorMap } from "../src/store/creator-map.js";

test("assets store the creator UUID, and erasing the map leaves the asset with a UUID that points at nobody", () => {
  const dir = mkdtempSync(join(tmpdir(), "pg-assets-"));
  const map = new CreatorMap(join(dir, "map.json"));
  const store = new AssetStore(join(dir, "assets"), map);
  const asset = store.save("a.png", "image/png", Buffer.from("x"), { creator: "sub-1" });
  const uuid = asset.creator;
  assert.ok(uuid && uuid !== "sub-1");
  assert.equal(map.find(uuid)?.sub, "sub-1");
  assert.equal(map.erase({ sub: "sub-1" }), 1);
  assert.equal(store.list()[0]?.creator, uuid);
});

test("deleting the last asset of a creator prunes the mapping", () => {
  const dir = mkdtempSync(join(tmpdir(), "pg-assets-"));
  const map = new CreatorMap(join(dir, "map.json"));
  const store = new AssetStore(join(dir, "assets"), map);
  const asset = store.save("b.png", "image/png", Buffer.from("y"), { creator: "sub-2" });
  store.delete(asset.id);
  assert.equal(map.subjects().length, 0);
});
