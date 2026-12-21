import type { GraphicLayer, GraphicTemplate, TemplateField, TemplateFieldKind } from "../types/index.js";

/**
 * Fill-in fields of a template. A field is one bound value a template takes at show time (Title, Description, ...).
 * Keys match a layer's `binding`. Names are generic: a field names what goes in the box, never a person or hymn.
 */
export const FIELD_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9 _-]{0,31}$/;
export const FIELD_KINDS: readonly TemplateFieldKind[] = ["text", "hymn", "person", "multiline"];
export const FIELD_KIND_DEFAULT: TemplateFieldKind = "text";

/** Fields used when a template stores none: one per distinct layer binding, in layer order. */
export function deriveFields(layers: GraphicLayer[]): TemplateField[] {
  const seen = new Set<string>();
  const out: TemplateField[] = [];
  for (const layer of layers) {
    const key = layer.binding;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: key, kind: FIELD_KIND_DEFAULT });
  }
  return out;
}

export interface FieldIssue {
  path: string;
  message: string;
}

/** Checks a `fields` array from a request. Returns the issues, or an empty list when it is valid. */
export function validateFields(input: unknown): FieldIssue[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 32) return [{ path: "fields", message: "fields must be an array of up to 32 items" }];
  const issues: FieldIssue[] = [];
  const seen = new Set<string>();
  input.forEach((raw, i) => {
    const at = `fields[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push({ path: at, message: "field must be an object" });
      return;
    }
    const f = raw as Record<string, unknown>;
    if (typeof f.key !== "string" || !FIELD_KEY_PATTERN.test(f.key)) {
      issues.push({ path: `${at}.key`, message: "key must match ^[A-Za-z][A-Za-z0-9 _-]{0,31}$" });
    } else if (seen.has(f.key)) {
      issues.push({ path: `${at}.key`, message: `duplicate key "${f.key}"` });
    } else {
      seen.add(f.key);
    }
    if (f.label !== undefined && (typeof f.label !== "string" || f.label.length > 60)) {
      issues.push({ path: `${at}.label`, message: "label must be a string up to 60 characters" });
    }
    if (f.kind !== undefined && !(FIELD_KINDS as readonly unknown[]).includes(f.kind)) {
      issues.push({ path: `${at}.kind`, message: `kind must be one of ${FIELD_KINDS.join(", ")}` });
    }
    if (f.placeholder !== undefined && (typeof f.placeholder !== "string" || f.placeholder.length > 120)) {
      issues.push({ path: `${at}.placeholder`, message: "placeholder must be a string up to 120 characters" });
    }
    if (f.required !== undefined && typeof f.required !== "boolean") {
      issues.push({ path: `${at}.required`, message: "required must be true or false" });
    }
  });
  return issues;
}

/** Normalises validated input to TemplateField[]; label defaults to the key and kind to text. */
export function normaliseFields(input: unknown): TemplateField[] | undefined {
  if (!Array.isArray(input)) return undefined;
  return input.map((raw) => {
    const f = raw as Record<string, unknown>;
    const key = f.key as string;
    const out: TemplateField = { key, label: typeof f.label === "string" && f.label ? f.label : key, kind: (f.kind as TemplateFieldKind) ?? FIELD_KIND_DEFAULT };
    if (typeof f.placeholder === "string") out.placeholder = f.placeholder;
    if (typeof f.required === "boolean") out.required = f.required;
    return out;
  });
}

/** A copy of a template with a new id, "(copy)" name, fresh timestamps and its own layer list. */
export function duplicateTemplate(source: GraphicTemplate, newId: string, now: string): GraphicTemplate {
  const copy: GraphicTemplate = {
    ...structuredClone(source),
    id: newId,
    name: `${source.name} (copy)`,
    createdAt: now,
    updatedAt: now,
  };
  copy.fields = source.fields ? structuredClone(source.fields) : deriveFields(source.layers);
  return copy;
}
