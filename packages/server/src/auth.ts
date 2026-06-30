import type { RequestHandler } from 'express';
import type { AuthService, AuthUser } from './auth-service.js';
import type { Role } from './users.js';

/** Verify the Bearer token and attach the user to res.locals.user. */
export function requireAuth(auth: AuthService): RequestHandler {
  return (req, res, next) => {
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'unauthorized', message: 'Missing bearer token.' });
      return;
    }
    auth
      .verify(token)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: 'unauthorized', message: 'Invalid or expired token.' });
          return;
        }
        res.locals.user = user;
        next();
      })
      .catch(next);
  };
}

/** Require a specific role. Must run after requireAuth. */
export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    const user = res.locals.user as AuthUser | undefined;
    if (!user) {
      res.status(401).json({ error: 'unauthorized', message: 'Not authenticated.' });
      return;
    }
    if (user.role !== role) {
      res.status(403).json({ error: 'forbidden', message: `This action requires the ${role} role.` });
      return;
    }
    next();
  };
}
