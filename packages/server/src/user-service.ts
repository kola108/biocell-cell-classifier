import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { hashPassword, verifyPassword, type Role } from './users.js';

/** A user as exposed to the API (never includes the password hash). */
export interface PublicUser {
  username: string;
  role: Role;
  /** Credit points an admin grants to the user. */
  credits: number;
}

interface StoredUser {
  username: string;
  password: string; // bcrypt hash (or legacy plaintext during transition)
  role: Role;
  credits: number;
}

const StoredUserSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  role: z.enum(['admin', 'user']),
  // Legacy users.json predates credits; default to 0.
  credits: z.number().int().min(0).catch(0).default(0),
});
const UsersSchema = z.array(StoredUserSchema);

/**
 * Owns the users file (load + persist) and is the single source of truth for
 * credentials. Both login (verify) and the admin user-CRUD routes use it, so
 * changes take effect immediately without a restart.
 */
export interface UserService {
  init(): Promise<void>;
  list(): PublicUser[];
  /** The user by name (without the hash), or null. */
  get(username: string): PublicUser | null;
  has(username: string): boolean;
  /** Returns the created user, or null if the username is already taken. */
  create(username: string, password: string, role: Role, credits: number): Promise<PublicUser | null>;
  /** Returns the updated user, or null if not found. */
  update(
    username: string,
    patch: { password?: string | undefined; role?: Role | undefined; credits?: number | undefined },
  ): Promise<PublicUser | null>;
  remove(username: string): Promise<boolean>;
  /** Returns the user if the password matches, else null. */
  verify(username: string, password: string): Promise<PublicUser | null>;
}

/** Project a stored user to its public shape (no password hash). */
const toPublic = (u: StoredUser): PublicUser => ({ username: u.username, role: u.role, credits: u.credits });

export class FileUserService implements UserService {
  private users: StoredUser[] = [];

  constructor(private readonly file: string) {}

  async init(): Promise<void> {
    try {
      const parsed = UsersSchema.safeParse(JSON.parse(await readFile(this.file, 'utf8')));
      this.users = parsed.success ? parsed.data : [];
    } catch {
      this.users = [];
    }
  }

  list(): PublicUser[] {
    return this.users.map(toPublic);
  }

  get(username: string): PublicUser | null {
    const user = this.users.find((u) => u.username === username);
    return user ? toPublic(user) : null;
  }

  has(username: string): boolean {
    return this.users.some((u) => u.username === username);
  }

  async create(username: string, password: string, role: Role, credits: number): Promise<PublicUser | null> {
    if (this.has(username)) {
      return null;
    }
    const user: StoredUser = { username, password: await hashPassword(password), role, credits };
    this.users.push(user);
    await this.persist();
    return toPublic(user);
  }

  async update(
    username: string,
    patch: { password?: string | undefined; role?: Role | undefined; credits?: number | undefined },
  ): Promise<PublicUser | null> {
    const user = this.users.find((u) => u.username === username);
    if (!user) {
      return null;
    }
    if (patch.role) {
      user.role = patch.role;
    }
    if (patch.password) {
      user.password = await hashPassword(patch.password);
    }
    if (patch.credits !== undefined) {
      user.credits = patch.credits;
    }
    await this.persist();
    return toPublic(user);
  }

  async remove(username: string): Promise<boolean> {
    const before = this.users.length;
    this.users = this.users.filter((u) => u.username !== username);
    if (this.users.length === before) {
      return false;
    }
    await this.persist();
    return true;
  }

  async verify(username: string, password: string): Promise<PublicUser | null> {
    const user = this.users.find((u) => u.username === username);
    if (!user || !(await verifyPassword(password, user.password))) {
      return null;
    }
    return toPublic(user);
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, `${JSON.stringify(this.users, null, 2)}\n`);
  }
}
