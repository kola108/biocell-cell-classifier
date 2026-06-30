/**
 * Print a bcrypt hash for a password, to paste into data/users.json.
 * Usage: npm run hash-password -- "the-password"
 */
import { hashPassword } from '../users.js';
import { logger } from '../logger.js';

async function main(): Promise<void> {
  const password = process.argv[2];
  if (!password) {
    logger.error('Usage: npm run hash-password -- "<password>"');
    process.exit(1);
  }
  const hash = await hashPassword(password);
  // Intentionally printed to stdout so it can be copied into users.json.
  process.stdout.write(`${hash}\n`);
}

main().catch((err) => {
  logger.error('hash-password failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
