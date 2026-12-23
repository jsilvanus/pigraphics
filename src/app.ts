import { decide, PUBLIC_ROUTES } from "./access.js";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import type { Config } from "./config.js";
import { GraphicsEventBroker } from "./events.js";
import { TemplateStore } from "./store/template-store.js";
import { ActiveGraphicsStore } from "./store/active-graphics-store.js";
import { AssetStore } from "./store/asset-store.js";
import { AtemAdapterClient } from "./switcher/piswitch-client.js";
import { FleetStreamSupervisor } from "./fleet/fleet-client.js";
import { GatewayClient } from "./gateway/gateway-client.js";
import { templateRoutes } from "./routes/template-routes.js";
import { TemplateLibraryStore } from "./store/template-library-store.js";
import { fontRoutes } from "./routes/font-routes.js";
import { syncChurchFonts } from "./fonts/church-fonts.js";
import { activeRoutes } from "./routes/active-routes.js";
import { displayRoutes } from "./routes/display-routes.js";
import { eventRoutes } from "./routes/event-routes.js";
import { assetRoutes } from "./routes/asset-routes.js";
import { switcherRoutes } from "./routes/switcher-routes.js";
import { streamRoutes } from "./routes/stream-routes.js";
import { CreatorMap } from "./store/creator-map.js";
import { join } from "node:path";
import { canvaRoutes } from "./routes/canva-routes.js";

export interface AppDependencies {
  config: Config;
  eventBroker?: GraphicsEventBroker | undefined;
  templateStore?: TemplateStore | undefined;
  activeStore?: ActiveGraphicsStore | undefined;
  assetStore?: AssetStore | undefined;
  atemClient?: AtemAdapterClient | undefined;
  fleetSupervisor?: FleetStreamSupervisor | undefined;
  gatewayClient?: GatewayClient | undefined;
}

export function buildApp(deps: AppDependencies): FastifyInstance {
  const { config } = deps;
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || "info",
    },
  });

  const eventBroker = deps.eventBroker ?? new GraphicsEventBroker();
  const templateStore = deps.templateStore ?? new TemplateStore(config.templatesDir);
  const templateLibrary = new TemplateLibraryStore(join(config.templatesDir, "library"));
  const activeStore = deps.activeStore ?? new ActiveGraphicsStore(eventBroker);
  // Creator map (Tunnus subject to random UUID) kept on the Pi. PIGRAPHICS_CREATOR_MAP sets the file.
  const assetStore = deps.assetStore ?? new AssetStore(config.assetsDir, new CreatorMap(process.env.PIGRAPHICS_CREATOR_MAP?.trim() || join(process.cwd(), "data", "creator-map.json")));

  const atemClient =
    deps.atemClient ??
    new AtemAdapterClient({
      piswitchUrl: config.piswitchUrl,
      templateStore,
      activeStore,
      eventBroker,
      logger: app.log,
    });

  const fleetSupervisor =
    deps.fleetSupervisor ??
    new FleetStreamSupervisor({
      fffleetUrl: config.fffleetUrl,
      fffleetToken: config.fffleetToken,
      pageBaseUrl: config.pageBaseUrl,
      rtmpBase: config.rtmpBase,
      ffmpegPath: config.ffmpegPath,
      eventBroker,
      logger: app.log,
    });

  const gatewayClient =
    deps.gatewayClient ??
    new GatewayClient({
      gatewayUrl: config.gatewayUrl,
      activeStore,
      eventBroker,
      atemClient,
      logger: app.log,
    });

  // Enable CORS
  void app.register(cors, { origin: true });

  // Access levels (docs/access-levels in piecosystem). `off` serves everything as before.
  const access = config.access ?? { mode: "off" as const, keys: [] };
  if (access.mode !== "off") {
    app.addHook("onRequest", async (request, reply) => {
      if (request.method === "OPTIONS") return; // CORS preflight carries no token
      const pattern = request.routeOptions?.url ?? (request.url.split("?")[0] ?? "");
      if (PUBLIC_ROUTES.has(`${request.method} ${pattern}`)) return;
      const decision = decide(request.method, pattern, request.headers.authorization, access.keys);
      if (decision.allowed) return;
      if (access.mode === "log") {
        request.log.warn({ event: "access_would_refuse", route: `${request.method} ${pattern}`, required: decision.required, presented: decision.presented ?? null });
        return;
      }
      return reply.code(decision.status).send({ error: decision.status === 401 ? "Unauthorized" : "Forbidden" });
    });
  }

  // Health and status
  app.get("/health", async () => ({ status: "ok", service: "pigraphics", port: config.port }));
  app.get("/api/v1/status", async () => ({
    service: "pigraphics",
    version: "0.1.0",
    port: config.port,
    templatesCount: templateStore.list().length,
    activeCount: activeStore.getActive().length,
    stream: fleetSupervisor.getStatus(),
    gatewayConnected: gatewayClient.isConnected(),
  }));

  // Mount route modules
  void app.register(templateRoutes(templateStore, assetStore, templateLibrary));
  void app.register(activeRoutes(activeStore, templateStore));
  void app.register(displayRoutes(activeStore, templateStore, config.pageBaseUrl));
  void app.register(eventRoutes(eventBroker));
  void app.register(assetRoutes(assetStore));
  void app.register(switcherRoutes(atemClient));
  void app.register(streamRoutes(fleetSupervisor));
  void app.register(canvaRoutes(atemClient));
  void app.register(fontRoutes(config.fontsDir));

  // Attach services to Fastify instance for lifecycle management
  app.decorate("gatewayClient", gatewayClient);
  app.decorate("fleetSupervisor", fleetSupervisor);

  return app;
}
