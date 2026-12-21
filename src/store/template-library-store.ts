import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

/**
 * Saved fill-in sets per template (e.g. name slates). Up to LIBRARY_MAX entries per template, one JSON file per template.
 */
export const LIBRARY_MAX = 10;
export const LIBRARY_VALUE_MAX = 500;

export interface LibraryEntry {
  id: string;
  label?: string | undefined;
  values: Record<string, string>;
  savedAt: string;
  lastUsedAt?: string | undefined;
}

export class TemplateLibraryStore {
  private readonly dir: string;
  private readonly cache = new Map<string, LibraryEntry[]>();

  constructor(dir: string) {
    this.dir = dir;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      try {
        const templateId = file.slice(0, -".json".length);
        this.cache.set(templateId, JSON.parse(readFileSync(join(dir, file), "utf-8")) as LibraryEntry[]);
      } catch {
        // ignore a corrupted file
      }
    }
  }

  list(templateId: string): LibraryEntry[] {
    return [...(this.cache.get(templateId) ?? [])];
  }

  /** Adds an entry. When the library is full, `replaceId` names the entry to overwrite; otherwise the call is refused. */
  add(templateId: string, input: { label?: string | undefined; values: Record<string, string>; replaceId?: string | undefined }, now: string): LibraryEntry | { full: true; entries: LibraryEntry[] } {
    const entries = this.cache.get(templateId) ?? [];
    const entry: LibraryEntry = { id: `lib-${randomBytes(4).toString("hex")}`, values: input.values, savedAt: now, ...(input.label ? { label: input.label } : {}) };
    if (input.replaceId) {
      const idx = entries.findIndex((e) => e.id === input.replaceId);
      if (idx === -1) throw new Error("replaceId is not in this library");
      entries.splice(idx, 1, entry);
    } else if (entries.length >= LIBRARY_MAX) {
      return { full: true, entries: [...entries] };
    } else {
      entries.push(entry);
    }
    this.cache.set(templateId, entries);
    this.persist(templateId);
    return entry;
  }

  remove(templateId: string, entryId: string): boolean {
    const entries = this.cache.get(templateId) ?? [];
    const next = entries.filter((e) => e.id !== entryId);
    if (next.length === entries.length) return false;
    this.cache.set(templateId, next);
    this.persist(templateId);
    return true;
  }

  /** Called when a template is deleted, so its library goes with it. */
  removeTemplate(templateId: string): void {
    this.cache.delete(templateId);
    const file = join(this.dir, `${templateId}.json`);
    if (existsSync(file)) unlinkSync(file);
  }

  private persist(templateId: string): void {
    writeFileSync(join(this.dir, `${templateId}.json`), JSON.stringify(this.cache.get(templateId) ?? [], null, 2), "utf-8");
  }
}
