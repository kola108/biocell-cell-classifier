import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

export type Role = 'admin' | 'user';

const StoredUserSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  role: z.enum(['admin', 'user']),
});
const UsersSchema = z.array(StoredUserSchema);

export type StoredUser = z.infer<typeof StoredUserSchema>;

/**
 * Load + validate the users file. Plaintext passwords for now (prototype) — see
 * CLAUDE.md §5: hash these (bcrypt/argon2) before any public exposure.
 */
export async function loadUsers(file: string): Promise<StoredUser[]> {
  const raw = await readFile(file, 'utf8');
  const parsed = UsersSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid users file (${file}): ${issues}`);
  }
  return parsed.data;
}

/** Constant-time string comparison — avoids leaking info via timing. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    return false;
  }
  return timingSafeEqual(ab, bb);
}

/**
 * Verify a password against a stored value. bcrypt hashes (start with `$2`) are
 * compared with bcrypt; anything else is treated as legacy plaintext (prototype
 * only — hash all passwords before/while public, see CLAUDE.md §5).
 */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  if (stored.startsWith('$2')) {
    return bcrypt.compare(plain, stored);
  }
  return safeEqual(plain, stored);
}

/** Hash a plaintext password (used by the hash-password CLI and future admin tooling). */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}
