type Level = 'info' | 'warn' | 'error';

/** Structured (JSON) logging to stdout/stderr. No console.* — keeps logs parseable
 * and avoids leaking objects. Swap for pino/winston later without changing callers. */
function emit(level: Level, message: string, meta?: Record<string, unknown>): void {
  const line = JSON.stringify({ level, time: new Date().toISOString(), message, ...(meta ?? {}) });
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>): void => emit('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>): void => emit('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>): void => emit('error', message, meta),
};
