import type { FastifyPluginAsync } from "fastify";
import type { AssetStore } from "../store/asset-store.js";
import { parseTagQuery } from "../types/index.js";

interface AssetUploadJsonBody {
  name: string;
  mimeType: string;
  dataBase64: string;
  tags?: unknown;
  creator?: unknown;
  createdAt?: unknown;
  datetime?: unknown;
}

export const assetRoutes = (assetStore: AssetStore): FastifyPluginAsync => {
  return async (app) => {
    app.get<{ Querystring: { tag?: string; tags?: string } }>("/api/v1/graphics/assets", async (req) => {
      const tags = parseTagQuery(req.query);
      return assetStore.list(tags.length ? { tags } : undefined);
    });

    app.get<{ Params: { id: string } }>("/api/v1/graphics/assets/:id", async (req, reply) => {
      const asset = assetStore.get(req.params.id);
      if (!asset) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Asset not found" } });
      }
      return reply.type(asset.metadata.mimeType).send(asset.buffer);
    });

    app.get<{ Params: { id: string } }>("/api/v1/graphics/assets/:id/meta", async (req, reply) => {
      const asset = assetStore.get(req.params.id);
      if (!asset) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Asset not found" } });
      }
      return asset.metadata;
    });

    // Upload via JSON (Base64)
    app.post<{ Body: AssetUploadJsonBody }>("/api/v1/graphics/assets", async (req, reply) => {
      const { name, mimeType, dataBase64, tags, creator, createdAt, datetime } = req.body || {};
      if (!name || !dataBase64) {
        return reply.code(400).send({
          error: { code: "INVALID_BODY", message: "name and dataBase64 are required" },
        });
      }
      if (tags !== undefined && (!Array.isArray(tags) || tags.some((t) => typeof t !== "string"))) {
        return reply.code(400).send({
          error: { code: "INVALID_BODY", message: "tags must be an array of strings" },
        });
      }

      const buffer = Buffer.from(dataBase64, "base64");
      const meta = assetStore.save(name, mimeType || "image/png", buffer, {
        ...(Array.isArray(tags) ? { tags: tags as string[] } : {}),
        ...(typeof creator === "string" ? { creator } : {}),
        ...(typeof createdAt === "string" ? { createdAt } : typeof datetime === "string" ? { createdAt: datetime } : {}),
      });
      return reply.code(201).send(meta);
    });

    app.delete<{ Params: { id: string } }>("/api/v1/graphics/assets/:id", async (req, reply) => {
      const ok = assetStore.delete(req.params.id);
      if (!ok) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Asset not found" } });
      }
      return reply.code(200).send({ ok: true, id: req.params.id });
    });
  };
};
