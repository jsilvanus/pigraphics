import type { FastifyPluginAsync } from "fastify";
import type { TemplateStore } from "../store/template-store.js";
import { parseTagQuery, type GraphicTemplate } from "../types/index.js";
import type { AssetStore } from "../store/asset-store.js";
import { parseCanvaImport, buildCanvaTemplate, canvaTemplateId, CANVA_MAX_BACKGROUND_BYTES } from "../canva/import-template.js";
import { randomBytes } from "node:crypto";
import { validateFields, normaliseFields, duplicateTemplate } from "../templates/fields.js";

/** Fastify's default body limit is 1 MiB; a base64 background of CANVA_MAX_BACKGROUND_BYTES needs about 4/3 of that, plus the fields. */
export const CANVA_IMPORT_BODY_LIMIT = Math.ceil((CANVA_MAX_BACKGROUND_BYTES * 4) / 3) + 1024 * 1024;

export const templateRoutes = (templateStore: TemplateStore, assetStore?: AssetStore): FastifyPluginAsync => {
  return async (app) => {
    app.get<{ Querystring: { tag?: string; tags?: string } }>("/api/v1/graphics/templates", async (req) => {
      const tags = parseTagQuery(req.query);
      return templateStore.list(tags.length ? { tags } : undefined);
    });

    app.get<{ Params: { id: string } }>("/api/v1/graphics/templates/:id", async (req, reply) => {
      const template = templateStore.get(req.params.id);
      if (!template) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
      }
      return template;
    });

    app.post<{ Body: GraphicTemplate }>("/api/v1/graphics/templates", async (req, reply) => {
      const body = req.body;
      if (!body || !body.id || !body.name || !Array.isArray(body.layers)) {
        return reply.code(400).send({
          error: { code: "INVALID_BODY", message: "Template requires id, name, and layers array" },
        });
      }
      if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== "string"))) {
        return reply.code(400).send({
          error: { code: "INVALID_BODY", message: "tags must be an array of strings" },
        });
      }
      const fieldIssues = validateFields(body.fields);
      if (fieldIssues.length) {
        return reply.code(400).send({ error: { code: "INVALID_BODY", message: "Template fields are invalid" }, details: fieldIssues });
      }
      const saved = templateStore.save({ ...body, fields: normaliseFields(body.fields) });
      return reply.code(201).send(saved);
    });

    /**
     * POST /api/v1/graphics/templates/import-canva
     * A Canva design exported by simple-canva-utility: background image plus {Key} text boxes as fields.
     * Creates a normal template; nothing goes on air. Auth is applied by the Canva listener in front of this route.
     */
    app.post("/api/v1/graphics/templates/import-canva", { bodyLimit: CANVA_IMPORT_BODY_LIMIT }, async (req, reply) => {
      const parsed = parseCanvaImport(req.body);
      if (!parsed.ok) {
        return reply.code(400).send({
          error: { code: "INVALID_BODY", message: "Canva template import is invalid" },
          details: parsed.issues,
        });
      }
      if (!assetStore) {
        return reply.code(503).send({
          error: { code: "SERVICE_UNAVAILABLE", message: "Asset store is not configured" },
        });
      }
      const { value, background } = parsed;
      const ext = background.mimeType.split("/")[1]!.replace("jpeg", "jpg");
      const asset = assetStore.save(`canva-${value.name}.${ext}`, background.mimeType, background.buffer, {});
      const id = canvaTemplateId(value.name, randomBytes(3).toString("hex"));
      const template = buildCanvaTemplate(value, id, `/api/v1/graphics/assets/${asset.id}`, new Date().toISOString());
      templateStore.save(template);
      return reply.code(201).send({ id });
    });

    /** POST /api/v1/graphics/templates/:id/duplicate: a copy with a new id and "(copy)" name. The copy starts with an empty library. */
    app.post<{ Params: { id: string } }>("/api/v1/graphics/templates/:id/duplicate", async (req, reply) => {
      const source = templateStore.get(req.params.id);
      if (!source) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
      }
      const id = `${source.id}-copy-${randomBytes(3).toString("hex")}`;
      const copy = templateStore.save(duplicateTemplate(source, id, new Date().toISOString()));
      return reply.code(201).send(copy);
    });

    app.delete<{ Params: { id: string } }>("/api/v1/graphics/templates/:id", async (req, reply) => {
      const ok = templateStore.delete(req.params.id);
      if (!ok) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
      }
      return reply.code(200).send({ ok: true, id: req.params.id });
    });
  };
};
