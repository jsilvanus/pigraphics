import { resolve } from "node:path";

import { readAccessConfig, type AccessConfig } from "./access.js";

export interface Config {
  /** Access levels (docs/access-levels). */
  access?: AccessConfig | undefined;
  port: number;
  host: string;
  pageBaseUrl: string;
  dataDir: string;
  templatesDir: string;
  /** piprogram base URL, to copy the church faces from its font store. Unset: no copy, fallback fonts only. */
  piprogramUrl?: string | undefined;
  /** Where the copied church faces are kept. */
  fontsDir: string;
  assetsDir: string;
  gatewayUrl: string;
  piswitchUrl: string;
  fffleetUrl?: string | undefined;
  fffleetToken?: string | undefined;
  rtmpBase: string;
  ffmpegPath: string;
}

export function loadConfig(env = process.env): Config {
  const port = Number(env.PIGRAPHICS_PORT) || 3201;
  const host = env.PIGRAPHICS_HOST || "0.0.0.0";
  const pageBaseUrl = (env.PIGRAPHICS_PAGE_BASE_URL || `http://localhost:${port}`).replace(/\/+$/, "");
  const dataDir = resolve(process.cwd(), env.PIGRAPHICS_DATA_DIR || "data");
  const templatesDir = resolve(dataDir, "templates");
  const piprogramUrl = env.PIGRAPHICS_PIPROGRAM_URL?.trim() || undefined;
  const assetsDir = resolve(dataDir, "assets");

  return {
    access: readAccessConfig(env, "PIGRAPHICS"),
    port,
    host,
    pageBaseUrl,
    dataDir,
    templatesDir,
    piprogramUrl,
    fontsDir: resolve(dataDir, "fonts"),
    assetsDir,
    gatewayUrl: (env.PIGATEWAY_URL || "http://localhost:3000").replace(/\/+$/, ""),
    piswitchUrl: (env.PISWITCH_URL || "http://localhost:3103").replace(/\/+$/, ""),
    fffleetUrl: env.FFFLEET_URL ? env.FFFLEET_URL.replace(/\/+$/, "") : undefined,
    fffleetToken: env.FFFLEET_TOKEN || undefined,
    rtmpBase: (env.GRAPHICS_RTMP_BASE || "rtmp://localhost:1935/live").replace(/\/+$/, ""),
    ffmpegPath: env.FFMPEG_PATH || "ffmpeg",
  };
}
