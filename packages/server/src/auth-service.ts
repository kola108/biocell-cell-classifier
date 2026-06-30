import { SignJWT, jwtVerify } from 'jose';
import type { Role } from './users.js';
import type { PublicUser, UserService } from './user-service.js';

export interface AuthUser {
  username: string;
  role: Role;
}
export interface LoginResult {
  token: string;
  /** Full public user (incl. credits) for the client; the token only carries identity. */
  user: PublicUser;
}

/** What the HTTP layer needs from auth — defined as an interface so routes can be
 * tested with a fake (no real JWT/users file). */
export interface AuthService {
  login(username: string, password: string): Promise<LoginResult | null>;
  verify(token: string): Promise<AuthUser | null>;
}

/** JWT (HS256) auth. Credentials are checked against the shared UserService, so
 * user changes (add/modify/delete) take effect immediately. */
export class JwtAuthService implements AuthService {
  private readonly secret: Uint8Array;

  constructor(
    private readonly users: UserService,
    jwtSecret: string,
    private readonly tokenTtlSeconds: number,
  ) {
    this.secret = new TextEncoder().encode(jwtSecret);
  }

  async login(username: string, password: string): Promise<LoginResult | null> {
    const user = await this.users.verify(username, password);
    if (!user) {
      return null;
    }
    const token = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.username)
      .setIssuedAt()
      .setExpirationTime(`${this.tokenTtlSeconds}s`)
      .sign(this.secret);
    return { token, user };
  }

  async verify(token: string): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret);
      const role = payload.role;
      if (typeof payload.sub !== 'string' || (role !== 'admin' && role !== 'user')) {
        return null;
      }
      return { username: payload.sub, role };
    } catch {
      return null;
    }
  }
}
