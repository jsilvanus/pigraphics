import type { FastifyPluginAsync } from "fastify";
import type { TemplateStore } from "../store/template-store.js";
import { parseTagQuery, type GraphicTemplate } from "../types/index.js";

export const templateRoutes = (templateStore: TemplateStore): FastifyPluginAsync => {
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
      const saved = templateStore.save(body);
      return reply.code(201).send(saved);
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
