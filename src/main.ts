import { loadConfig } from "./config.js";
import { buildApp } from "./app.js";
import type { GatewayClient } from "./gateway/gateway-client.js";
import type { FleetStreamSupervisor } from "./fleet/fleet-client.js";
import { simerRegistrationFromEnv, startSimerRegistration } from "./simer-register.js";
import { syncChurchFonts } from "./fonts/church-fonts.js";

async function main() {
  const config = loadConfig();
  const app = buildApp({ config });

  try {
    await app.listen({ port: config.port, host: config.host });
    app.log.info(`PiGraphics microservice listening on http://${config.host}:${config.port}`);

    // The church faces (Martti, Aptos) are copied from piprogram's font store once at start-up. Without piprogram
    // the overlays fall back to system fonts.
    if (config.piprogramUrl) {
      const fonts = await syncChurchFonts({ dir: config.fontsDir, sourceUrl: config.piprogramUrl }).catch((err: unknown) => {
        app.log.warn({ err }, "church fonts not copied; overlays use fallback fonts");
        return [];
      });
      app.log.info({ fonts: fonts.length }, "church fonts synced");
    }

    const gatewayClient = (app as any).gatewayClient as GatewayClient | undefined;
    if (gatewayClient) {
      gatewayClient.start();
    }

    // Self-registration with the media relay (Simer): PiGraphics shows as "Pi - Graphics <Venue>" in discovery.
    const simer = simerRegistrationFromEnv(process.env, "graphics");
    const simerTimer = simer ? startSimerRegistration(simer, app.log) : undefined;

    const shutdown = async (signal: string) => {
      app.log.info(`Received ${signal}, shutting down gracefully...`);
      simerTimer?.stop();
      if (gatewayClient) {
        gatewayClient.stop();
      }
      const fleetSupervisor = (app as any).fleetSupervisor as FleetStreamSupervisor | undefined;
      if (fleetSupervisor) {
        await fleetSupervisor.stopStream();
      }
      await app.close();
      process.exit(0);
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith("main.ts") || process.argv[1]?.endsWith("main.js")) {
  void main();
}
