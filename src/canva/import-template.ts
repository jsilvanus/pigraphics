import type { GraphicLayer, GraphicTemplate } from "../types/index.js";

/**
 * Validates and converts a Canva export (POST /api/v1/graphics/templates/import-canva) into a PiGraphics template.
 * Contract agreed with Seurakunnan appit (simple-canva-utility): see graphics/canva-template-export-handoff-2026-12-21.md.
 * Pure: no I/O. The caller stores the background image and passes its src in.
 */

export const CANVA_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9 _-]{0,31}$/;
export const CANVA_MAX_FIELDS = 32;
export const CANVA_MAX_DIMENSION = 7680;
export const CANVA_MAX_BACKGROUND_BYTES = 8 * 1024 * 1024;
const TEXT_ALIGNS = ["left", "center", "right", "justify", "start", "end"] as const;
const BACKGROUND_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Church face (Aptos, from piprogram's store) first, then the system fallback. The contract has no fontFamily yet. */
export const CANVA_DEFAULT_FONT_STACK = `"PiGraphicsChurch-01bbd2d3bd48", Aptos, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

export interface CanvaFieldInput {
  key: string;
  sample?: string;
  top: number;
  left: number;
  width: number;
  height: number;
  rotation?: number;
  fontSize: number;
  color?: string;
  fontWeight?: number;
  textAlign?: string;
}

export interface CanvaImportInput {
  name: string;
  description?: string | undefined;
  width: number;
  height: number;
  fields: CanvaFieldInput[];
}

export interface CanvaIssue {
  path: string;
  message: string;
}

export type CanvaImportParse =
  | { ok: true; value: CanvaImportInput; background: { mimeType: string; buffer: Buffer } }
  | { ok: false; issues: CanvaIssue[] };

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function parseCanvaImport(input: unknown): CanvaImportParse {
  const issues: CanvaIssue[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, issues: [{ path: "", message: "body must be a JSON object" }] };
  }
  const b = input as Record<string, unknown>;

  if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 120) {
    issues.push({ path: "name", message: "name is required (1-120 characters)" });
  }
  if (b.description !== undefined && (typeof b.description !== "string" || b.description.length > 500)) {
    issues.push({ path: "description", message: "description must be a string up to 500 characters" });
  }
  for (const dim of ["width", "height"] as const) {
    const v = b[dim];
    if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > CANVA_MAX_DIMENSION) {
      issues.push({ path: dim, message: `${dim} must be an integer 1-${CANVA_MAX_DIMENSION}` });
    }
  }

  let background: { mimeType: string; buffer: Buffer } | undefined;
  const match = typeof b.background === "string" ? /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.+)$/i.exec(b.background) : null;
  if (!match || !(BACKGROUND_TYPES as readonly string[]).includes(match[1]!.toLowerCase())) {
    issues.push({ path: "background", message: "background must be a PNG, JPEG or WebP data URL" });
  } else {
    const buffer = Buffer.from(match[2]!, "base64");
    if (buffer.length === 0 || buffer.length > CANVA_MAX_BACKGROUND_BYTES) {
      issues.push({ path: "background", message: `background must be 1 byte to ${CANVA_MAX_BACKGROUND_BYTES} bytes` });
    } else {
      background = { mimeType: match[1]!.toLowerCase(), buffer };
    }
  }

  const fields: CanvaFieldInput[] = [];
  if (!Array.isArray(b.fields) || b.fields.length === 0 || b.fields.length > CANVA_MAX_FIELDS) {
    issues.push({ path: "fields", message: `fields must be an array of 1-${CANVA_MAX_FIELDS} items` });
  } else {
    const seen = new Set<string>();
    const w = b.width as number;
    const h = b.height as number;
    b.fields.forEach((raw, i) => {
      const at = `fields[${i}]`;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        issues.push({ path: at, message: "field must be an object" });
        return;
      }
      const f = raw as Record<string, unknown>;
      if (typeof f.key !== "string" || !CANVA_KEY_PATTERN.test(f.key)) {
        issues.push({ path: `${at}.key`, message: "key must match ^[A-Za-z][A-Za-z0-9 _-]{0,31}$" });
      } else if (seen.has(f.key)) {
        issues.push({ path: `${at}.key`, message: `duplicate key "${f.key}"` });
      } else {
        seen.add(f.key);
      }
      for (const n of ["top", "left", "width", "height"] as const) {
        if (!isFiniteNumber(f[n]) || (f[n] as number) < 0) {
          issues.push({ path: `${at}.${n}`, message: `${n} must be a number >= 0 (page px)` });
        }
      }
      if (isFiniteNumber(f.left) && isFiniteNumber(f.width) && Number.isInteger(w) && f.left + f.width > w + 1) {
        issues.push({ path: `${at}`, message: "field extends past the right edge of the page" });
      }
      if (isFiniteNumber(f.top) && isFiniteNumber(f.height) && Number.isInteger(h) && f.top + f.height > h + 1) {
        issues.push({ path: `${at}`, message: "field extends past the bottom edge of the page" });
      }
      if (f.rotation !== undefined && !isFiniteNumber(f.rotation)) {
        issues.push({ path: `${at}.rotation`, message: "rotation must be a number" });
      }
      if (f.sample !== undefined && (typeof f.sample !== "string" || f.sample.length > 500)) {
        issues.push({ path: `${at}.sample`, message: "sample must be a string up to 500 characters" });
      }
      if (!isFiniteNumber(f.fontSize) || f.fontSize < 8 || f.fontSize > 1000) {
        issues.push({ path: `${at}.fontSize`, message: "fontSize must be a number 8-1000 (px)" });
      }
      if (f.color !== undefined && (typeof f.color !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(f.color))) {
        issues.push({ path: `${at}.color`, message: "color must be a hex colour such as #7e003f" });
      }
      if (f.fontWeight !== undefined && (!isFiniteNumber(f.fontWeight) || f.fontWeight < 100 || f.fontWeight > 900)) {
        issues.push({ path: `${at}.fontWeight`, message: "fontWeight must be a number 100-900" });
      }
      if (f.textAlign !== undefined && !(TEXT_ALIGNS as readonly string[]).includes(f.textAlign as string)) {
        issues.push({ path: `${at}.textAlign`, message: `textAlign must be one of ${TEXT_ALIGNS.join(", ")}` });
      }
      fields.push(f as unknown as CanvaFieldInput);
    });
  }

  if (issues.length || !background) {
    return { ok: false, issues };
  }
  return {
    ok: true,
    value: {
      name: (b.name as string).trim(),
      description: typeof b.description === "string" ? b.description : undefined,
      width: b.width as number,
      height: b.height as number,
      fields,
    },
    background,
  };
}

/** Lower-case slug for the template id, with a short random suffix so repeated imports do not collide. */
export function canvaTemplateId(name: string, suffix: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "template";
  return `canva-${slug}-${suffix}`;
}

/** Builds the GraphicTemplate: background image layer first, then one text layer per field, bound by key. */
export function buildCanvaTemplate(
  input: CanvaImportInput,
  id: string,
  backgroundSrc: string,
  now: string
): GraphicTemplate {
  const layers: GraphicLayer[] = [
    {
      id: "background",
      type: "image",
      x: 0,
      y: 0,
      width: input.width,
      height: input.height,
      zIndex: 0,
      src: backgroundSrc,
    },
  ];
  input.fields.forEach((f, i) => {
    const style: Record<string, string | number> = {
      "font-family": CANVA_DEFAULT_FONT_STACK,
      "font-size": `${f.fontSize}px`,
      "font-weight": f.fontWeight ?? 400,
      "text-align": f.textAlign ?? "left",
      "line-height": 1.2,
      overflow: "hidden",
    };
    if (f.color) style.color = f.color;
    layers.push({
      id: `field-${i}`,
      type: "text",
      x: f.left,
      y: f.top,
      width: f.width,
      height: f.height,
      rotation: f.rotation,
      zIndex: i + 1,
      text: f.sample ?? `{${f.key}}`,
      binding: f.key,
      style,
    });
  });
  return {
    id,
    name: input.name,
    description: input.description,
    width: input.width,
    height: input.height,
    layers,
    fields: input.fields.map((f) => ({ key: f.key, label: f.key, kind: "text" as const })),
    tags: ["canva", "fill-in"],
    createdAt: now,
    updatedAt: now,
  };
}
