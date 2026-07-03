import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * An admin-defined cytomorphology reference ("etalon") parameter: a name, an
 * optional free-text description (extra criteria/characteristics beyond the
 * name), plus one example image. The AI-analyze cytology agent compares a
 * probe's images against every defined parameter (see ai-observation-service.ts),
 * using the description as extra context alongside the image. Metadata only —
 * image bytes live on disk by id, fetched separately via `getImage`.
 */
export interface CytomorphologyParam {
  id: string;
  name: string;
  description: string;
  ext: string;
  createdAt: string;
}

/** Partial edit: only the fields present are changed; omit `file` to keep the existing image. */
export interface CytomorphologyParamPatch {
  name?: string;
  description?: string;
  file?: { data: Buffer; ext: string };
}

export interface CytomorphologyService {
  init(): Promise<void>;
  list(): Promise<CytomorphologyParam[]>;
  add(name: string, description: string, file: { data: Buffer; ext: string }): Promise<CytomorphologyParam>;
  update(id: string, patch: CytomorphologyParamPatch): Promise<CytomorphologyParam | null>;
  remove(id: string): Promise<void>;
  getImage(id: string): Promise<{ ext: string; data: Buffer } | null>;
}

/**
 * File-backed: metadata in params.jsonl, image bytes under <id>.<ext> — same
 * layout as the chat-attachment store in communication-service.ts. The route
 * grayscales the image before it reaches this service (same `grayscaleImages`
 * ingestion step every other image route uses — see upload.ts), so an etalon
 * matches what the probe images actually look like when Claude compares them
 * (see docs/ARCHITECTURE.md §4E).
 */
export class FileCytomorphologyService implements CytomorphologyService {
  private mutations: Promise<unknown> = Promise.resolve();

  constructor(private readonly dir: string) {}

  async init(): Promise<void> {
    /* nothing to preload; params.jsonl is read lazily on first list/add */
  }

  private get indexFile(): string {
    return join(this.dir, 'params.jsonl');
  }

  private imagePath(id: string, ext: string): string {
    return join(this.dir, `${id}.${ext}`);
  }

  async list(): Promise<CytomorphologyParam[]> {
    return (await this.readIndex()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  add(name: string, description: string, file: { data: Buffer; ext: string }): Promise<CytomorphologyParam> {
    return this.enqueue(async () => {
      const id = randomUUID();
      await mkdir(this.dir, { recursive: true });
      await this.writeFileSafe(this.imagePath(id, file.ext), file.data);
      const param: CytomorphologyParam = { id, name, description, ext: file.ext, createdAt: new Date().toISOString() };
      const all = await this.readIndex();
      all.push(param);
      await this.rewrite(all);
      return param;
    });
  }

  update(id: string, patch: CytomorphologyParamPatch): Promise<CytomorphologyParam | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((p) => p.id === id);
      if (index < 0) return null;
      const existing = all[index]!;
      let ext = existing.ext;
      if (patch.file) {
        if (patch.file.ext !== existing.ext) {
          try {
            await unlink(this.imagePath(id, existing.ext));
          } catch {
            // already gone — fine.
          }
        }
        ext = patch.file.ext;
        await mkdir(this.dir, { recursive: true });
        await this.writeFileSafe(this.imagePath(id, ext), patch.file.data);
      }
      const updated: CytomorphologyParam = {
        ...existing,
        name: patch.name ?? existing.name,
        description: patch.description ?? existing.description,
        ext,
      };
      all[index] = updated;
      await this.rewrite(all);
      return updated;
    });
  }

  remove(id: string): Promise<void> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const found = all.find((p) => p.id === id);
      if (!found) return;
      await this.rewrite(all.filter((p) => p.id !== id));
      try {
        await unlink(this.imagePath(id, found.ext));
      } catch {
        // already gone — fine.
      }
    });
  }

  async getImage(id: string): Promise<{ ext: string; data: Buffer } | null> {
    const found = (await this.readIndex()).find((p) => p.id === id);
    if (!found) return null;
    try {
      const data = await readFile(this.imagePath(id, found.ext));
      return { ext: found.ext, data };
    } catch {
      return null;
    }
  }

  private async readIndex(): Promise<CytomorphologyParam[]> {
    try {
      const raw = await readFile(this.indexFile, 'utf8');
      return raw
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => JSON.parse(l) as CytomorphologyParam)
        .map((p) => ({ ...p, description: p.description ?? '' }));
    } catch {
      return [];
    }
  }

  private async rewrite(params: CytomorphologyParam[]): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await this.writeFileSafe(this.indexFile, params.map((p) => JSON.stringify(p)).join('\n') + (params.length ? '\n' : ''));
  }

  /** Write a file, retrying briefly on transient Windows locks (EBUSY/EPERM). */
  private async writeFileSafe(path: string, data: string | Buffer): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await writeFile(path, data);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < 6) {
          await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  }

  /** Run mutating ops one at a time (queued), regardless of prior success/failure. */
  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const result = this.mutations.then(op, op);
    this.mutations = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
