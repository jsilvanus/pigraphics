import type { FastifyPluginAsync } from "fastify";
import { readChurchFont } from "../fonts/church-fonts.js";

/** GET /api/v1/graphics/fonts/:id: a church face copied from piprogram, for the overlay pages' @font-face. */
export const fontRoutes = (fontsDir: string): FastifyPluginAsync => {
  return async (app) => {
    app.get<{ Params: { id: string } }>("/api/v1/graphics/fonts/:id", async (req, reply) => {
      const font = readChurchFont(fontsDir, req.params.id);
      if (!font) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Font not available" } });
      return reply.header("cache-control", "public, max-age=86400").type(font.mimeType).send(font.data);
    });
  };
};
