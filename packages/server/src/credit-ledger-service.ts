import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

/** Why a user's credit balance changed. */
export type CreditReason = 'diagnose' | 'nuclear' | 'report' | 'observations' | 'admin_adjust' | 'admin_create';

/** One append-only credit movement (spend or admin grant). */
export interface CreditEntry {
  id: string;
  /** ISO timestamp of the movement. */
  at: string;
  /** Whose balance changed. */
  username: string;
  /** Signed change (negative = spent, positive = granted). */
  delta: number;
  /** Balance immediately after this movement. */
  balanceAfter: number;
  reason: CreditReason;
  /** Who caused it (the user themselves for a spend; the admin for a grant/adjust). */
  by: string;
}

const EntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  username: z.string(),
  delta: z.number(),
  balanceAfter: z.number(),
  reason: z.enum(['diagnose', 'nuclear', 'report', 'observations', 'admin_adjust', 'admin_create']),
  by: z.string(),
});
const LedgerSchema = z.array(EntrySchema);

/**
 * Append-only ledger of credit movements. Every spend (diagnose / nuclear) and
 * every admin grant/adjust appends an entry so admins can audit who spent what,
 * when, and where points came from. Persisted as a JSON array under ./data.
 */
export interface CreditLedgerService {
  init(): Promise<void>;
  /** Append a movement (id + timestamp are generated). Returns the stored entry. */
  record(entry: Omit<CreditEntry, 'id' | 'at'>): Promise<CreditEntry>;
  /** All movements, newest first; optionally filtered to one user. */
  list(filter?: { username?: string }): CreditEntry[];
}

export class FileCreditLedgerService implements CreditLedgerService {
  private entries: CreditEntry[] = [];

  constructor(private readonly file: string) {}

  async init(): Promise<void> {
    try {
      const parsed = LedgerSchema.safeParse(JSON.parse(await readFile(this.file, 'utf8')));
      this.entries = parsed.success ? parsed.data : [];
    } catch {
      this.entries = [];
    }
  }

  async record(entry: Omit<CreditEntry, 'id' | 'at'>): Promise<CreditEntry> {
    const stored: CreditEntry = { id: randomUUID(), at: new Date().toISOString(), ...entry };
    this.entries.push(stored);
    await this.persist();
    return stored;
  }

  list(filter?: { username?: string }): CreditEntry[] {
    const all = filter?.username ? this.entries.filter((e) => e.username === filter.username) : this.entries;
    return [...all].reverse(); // newest first
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, `${JSON.stringify(this.entries, null, 2)}\n`);
  }
}
