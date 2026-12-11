import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { hasMatchingTag, normalizeTags } from "../types/index.js";

export interface AssetMetadata {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  tags?: string[] | undefined;
  creator?: string | undefined;
  createdAt: string;
}

export interface SaveAssetOptions {
  tags?: string[] | undefined;
  creator?: string | undefined;
  createdAt?: string | undefined;
}

export class AssetStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
    if (!existsSync(this.dir)) {
      mkdirSync(this.dir, { recursive: true });
    }
  }

  list(filter?: { tags?: string[] | undefined }): AssetMetadata[] {
    const files = readdirSync(this.dir);
    const result: AssetMetadata[] = [];
    const wantedTags = filter?.tags?.length ? filter.tags : [];
    for (const file of files) {
      if (file.endsWith(".meta.json")) {
        try {
          const content = readFileSync(join(this.dir, file), "utf-8");
          const meta = JSON.parse(content) as AssetMetadata;
          if (!hasMatchingTag(meta.tags, wantedTags)) continue;
          result.push(meta);
        } catch {}
      }
    }
    return result;
  }

  get(id: string): { metadata: AssetMetadata; buffer: Buffer } | undefined {
    const metaPath = join(this.dir, `${id}.meta.json`);
    const dataPath = join(this.dir, id);
    if (!existsSync(metaPath) || !existsSync(dataPath)) return undefined;

    const metadata = JSON.parse(readFileSync(metaPath, "utf-8")) as AssetMetadata;
    const buffer = readFileSync(dataPath);
    return { metadata, buffer };
  }

  save(name: string, mimeType: string, buffer: Buffer, options: SaveAssetOptions = {}): AssetMetadata {
    const id = randomUUID();
    const tags = normalizeTags(options.tags);
    const creator = typeof options.creator === "string" && options.creator.trim() ? options.creator.trim().slice(0, 200) : undefined;
    const parsedTime = typeof options.createdAt === "string" && options.createdAt.trim() ? Date.parse(options.createdAt.trim()) : Number.NaN;
    const createdAt = !Number.isNaN(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString();
    const metadata: AssetMetadata = {
      id,
      name,
      mimeType,
      sizeBytes: buffer.length,
      ...(tags?.length ? { tags } : {}),
      ...(creator ? { creator } : {}),
      createdAt,
    };
    writeFileSync(join(this.dir, id), buffer);
    writeFileSync(join(this.dir, `${id}.meta.json`), JSON.stringify(metadata, null, 2), "utf-8");
    return metadata;
  }

  delete(id: string): boolean {
    const metaPath = join(this.dir, `${id}.meta.json`);
    const dataPath = join(this.dir, id);
    let deleted = false;
    if (existsSync(metaPath)) {
      unlinkSync(metaPath);
      deleted = true;
    }
    if (existsSync(dataPath)) {
      unlinkSync(dataPath);
      deleted = true;
    }
    return deleted;
  }
}
