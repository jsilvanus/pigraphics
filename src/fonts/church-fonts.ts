import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The church's faces (Martti for headings, Aptos for body). piprogram keeps them in its font store; pigraphics copies
 * them once and serves them to the overlay pages, so the Pi does not need them installed. Files are never committed:
 * the Pi's copy is the only one used. Martti is the church's own face; Aptos is Microsoft's and may only be used on
 * machines where it is licensed.
 */
export interface ChurchFont {
  /** Name used in Canva and in plain text. */
  name: string;
  /** Content-hash id in piprogram's font store (without the "upload:" prefix). */
  id: string;
}

export const CHURCH_FONTS: readonly ChurchFont[] = [
  { name: "Martti", id: "54e69046ea0b" },
  { name: "Aptos", id: "01bbd2d3bd48" },
];

export const churchFontFamily = (id: string): string => `PiGraphicsChurch-${id}`;

/** CSS font-family list for a church face, with the system fallback. */
export function churchFontStack(name: string): string {
  const font = CHURCH_FONTS.find((f) => f.name.toLowerCase() === name.toLowerCase());
  const fallback = name.toLowerCase() === "martti" ? `Georgia, "Times New Roman", serif` : `"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  return font ? `"${churchFontFamily(font.id)}", ${fallback}` : fallback;
}

/** Which church faces are on disk, so the overlay CSS only names faces it can load. */
let cachedIds = new Set<string>();

export function churchFontFaceCss(): string {
  return [...cachedIds]
    .map((id) => `    @font-face { font-family: "${churchFontFamily(id)}"; src: url("/api/v1/graphics/fonts/${id}"); font-weight: 100 900; font-style: normal; font-display: block; }`)
    .join("\n");
}

export function churchFontFile(dir: string, id: string): string {
  return join(dir, `${id}.font`);
}

export function fontMimeType(data: Buffer): string {
  if (data.subarray(0, 4).toString("ascii") === "wOF2") return "font/woff2";
  if (data.subarray(0, 4).toString("ascii") === "OTTO") return "font/otf";
  return "font/ttf";
}

export interface SyncResult {
  id: string;
  name: string;
  ok: boolean;
  error?: string | undefined;
}

/**
 * Copies the church faces from piprogram into `dir` (skipping any already there). A face that fails stays off the
 * overlay CSS, so the stack falls back and the page still renders.
 */
export async function syncChurchFonts(opts: {
  dir: string;
  sourceUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncResult[]> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (!existsSync(opts.dir)) mkdirSync(opts.dir, { recursive: true });
  const base = opts.sourceUrl.replace(/\/+$/, "");
  const results: SyncResult[] = [];
  for (const font of CHURCH_FONTS) {
    const file = churchFontFile(opts.dir, font.id);
    if (existsSync(file)) {
      cachedIds.add(font.id);
      results.push({ id: font.id, name: font.name, ok: true });
      continue;
    }
    try {
      const res = await fetchImpl(`${base}/api/v1/pipgm/fonts/${font.id}/file`, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length < 64) throw new Error("file too small to be a font");
      writeFileSync(file, data);
      cachedIds.add(font.id);
      results.push({ id: font.id, name: font.name, ok: true });
    } catch (err) {
      results.push({ id: font.id, name: font.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}

/** Reads a cached face for the /api/v1/graphics/fonts/:id route. */
export function readChurchFont(dir: string, id: string): { data: Buffer; mimeType: string } | undefined {
  if (!CHURCH_FONTS.some((f) => f.id === id)) return undefined;
  const file = churchFontFile(dir, id);
  if (!existsSync(file)) return undefined;
  const data = readFileSync(file);
  return { data, mimeType: fontMimeType(data) };
}

/** Test helper: forget what is cached. */
export function resetChurchFontCache(): void {
  cachedIds = new Set<string>();
}
