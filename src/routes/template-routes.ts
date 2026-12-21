import type { FastifyPluginAsync } from "fastify";
import type { TemplateStore } from "../store/template-store.js";
import { parseTagQuery, type GraphicTemplate } from "../types/index.js";
import type { AssetStore } from "../store/asset-store.js";
import { parseCanvaImport, buildCanvaTemplate, canvaTemplateId, CANVA_MAX_BACKGROUND_BYTES } from "../canva/import-template.js";
import { randomBytes } from "node:crypto";
import { validateFields, normaliseFields, duplicateTemplate } from "../templates/fields.js";
import { LIBRARY_MAX, LIBRARY_VALUE_MAX, type TemplateLibraryStore } from "../store/template-library-store.js";

/** Fastify's default body limit is 1 MiB; a base64 background of CANVA_MAX_BACKGROUND_BYTES needs about 4/3 of that, plus the fields. */
export const CANVA_IMPORT_BODY_LIMIT = Math.ceil((CANVA_MAX_BACKGROUND_BYTES * 4) / 3) + 1024 * 1024;

export const templateRoutes = (templateStore: TemplateStore, assetStore?: AssetStore, library?: TemplateLibraryStore): FastifyPluginAsync => {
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

    /** GET /api/v1/graphics/templates/:id/library: the saved fill-in sets for this template (up to 10). */
    app.get<{ Params: { id: string } }>("/api/v1/graphics/templates/:id/library", async (req, reply) => {
      if (!templateStore.get(req.params.id)) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
      return { max: LIBRARY_MAX, entries: library?.list(req.params.id) ?? [] };
    });

    /**
     * POST /api/v1/graphics/templates/:id/library { label?, values, replaceId? }
     * values keys must be fields of the template. A full library answers 409 with its entries; send replaceId to overwrite one.
     */
    app.post<{ Params: { id: string }; Body: { label?: string; values?: Record<string, unknown>; replaceId?: string } }>(
      "/api/v1/graphics/templates/:id/library",
      async (req, reply) => {
        const template = templateStore.get(req.params.id);
        if (!template) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
        if (!library) return reply.code(503).send({ error: { code: "SERVICE_UNAVAILABLE", message: "Library is not configured" } });
        const body = req.body ?? {};
        const fieldKeys = new Set((template.fields ?? []).map((f) => f.key));
        const issues: { path: string; message: string }[] = [];
        const values: Record<string, string> = {};
        if (!body.values || typeof body.values !== "object" || Array.isArray(body.values)) {
          issues.push({ path: "values", message: "values must be an object of field key to text" });
        } else {
          for (const [key, value] of Object.entries(body.values)) {
            if (!fieldKeys.has(key)) issues.push({ path: `values.${key}`, message: "not a field of this template" });
            else if (typeof value !== "string" || value.length > LIBRARY_VALUE_MAX) issues.push({ path: `values.${key}`, message: `must be text up to ${LIBRARY_VALUE_MAX} characters` });
            else values[key] = value;
          }
        }
        if (body.label !== undefined && (typeof body.label !== "string" || body.label.length > 60)) {
          issues.push({ path: "label", message: "label must be text up to 60 characters" });
        }
        if (issues.length) return reply.code(400).send({ error: { code: "INVALID_BODY", message: "Library entry is invalid" }, details: issues });
        try {
          const result = library.add(req.params.id, { label: body.label, values, replaceId: body.replaceId }, new Date().toISOString());
          if ("full" in result) {
            return reply.code(409).send({ error: { code: "LIBRARY_FULL", message: `The library holds ${LIBRARY_MAX} entries; replace one` }, entries: result.entries });
          }
          return reply.code(201).send(result);
        } catch (err) {
          return reply.code(400).send({ error: { code: "INVALID_BODY", message: err instanceof Error ? err.message : String(err) } });
        }
      }
    );

    /** DELETE /api/v1/graphics/templates/:id/library/:entryId */
    app.delete<{ Params: { id: string; entryId: string } }>("/api/v1/graphics/templates/:id/library/:entryId", async (req, reply) => {
      if (!library?.remove(req.params.id, req.params.entryId)) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Library entry not found" } });
      }
      return { ok: true, id: req.params.entryId };
    });

    app.delete<{ Params: { id: string } }>("/api/v1/graphics/templates/:id", async (req, reply) => {
      const ok = templateStore.delete(req.params.id);
      if (!ok) {
        return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Template not found" } });
      }
      library?.removeTemplate(req.params.id);
      return reply.code(200).send({ ok: true, id: req.params.id });
    });
  };
};
