import 'dotenv/config';
import type { Server } from 'node:http';
import { MobileNetEmbedder, OnnxConvNextEmbedder } from '@biocell/ml-core';
import { loadConfig } from './config.js';
import { BioCellMlService } from './ml-service.js';
import { JwtAuthService } from './auth-service.js';
import { FileUserService } from './user-service.js';
import { FileAlbumService } from './album-service.js';
import { FileCommunicationService } from './communication-service.js';
import { FileCreditLedgerService } from './credit-ledger-service.js';
import { FilePhysiologyService } from './physiology.js';
import { FileCytomorphologyService } from './cytomorphology-service.js';
import { ClaudeObservationService, NullAiObservationService } from './ai-observation-service.js';
import { createApp } from './app.js';
import { logger } from './logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  const config = loadConfig();

  logger.info('Loading users, MobileNet, and any saved model…');
  const users = new FileUserService(config.usersFile);
  await users.init();
  const auth = new JwtAuthService(users, config.jwtSecret, config.tokenTtlSeconds);
  const ledger = new FileCreditLedgerService(config.creditLedgerFile);
  await ledger.init();

  const embedder =
    config.embedder === 'convnext'
      ? new OnnxConvNextEmbedder({ modelPath: config.convnextOnnxPath })
      : new MobileNetEmbedder();
  logger.info('Backbone', { embedder: config.embedder });
  const ml = new BioCellMlService({ modelPath: config.modelPath, examplesDir: config.examplesDir, embedder });
  await ml.init();
  logger.info('Model ready', { classes: ml.getClasses() });

  const album = new FileAlbumService(config.albumsDir);
  const communication = new FileCommunicationService(config.messagesDir);
  const physiology = new FilePhysiologyService(config.physiologyFile);
  await physiology.init();
  const cytomorphology = new FileCytomorphologyService(config.cytomorphologyDir);
  await cytomorphology.init();

  const ai = config.anthropicApiKey
    ? new ClaudeObservationService({
        apiKey: config.anthropicApiKey,
        agentModel: config.anthropicAgentModel,
        synthesisModel: config.anthropicSynthesisModel,
      })
    : new NullAiObservationService();
  logger.info('AI observations', { available: ai.available });

  const app = createApp(ml, auth, album, users, communication, ledger, physiology, ai, cytomorphology, {
    maxUploadBytes: config.maxUploadBytes,
    maxImagesPerRequest: config.maxImagesPerRequest,
    allowedOrigins: config.allowedOrigins,
    rateLimit: config.rateLimit,
    trustProxy: config.trustProxy,
    staticDir: config.staticDir,
  });

  const server = app.listen(config.port, () => {
    logger.info('BioCell API listening', { url: `http://localhost:${config.port}` });
  });

  installShutdownHandlers(server);
}

/** Drain in-flight requests on signal, and never let an unhandled error linger. */
function installShutdownHandlers(server: Server): void {
  let shuttingDown = false;

  const shutdown = (signal: string, code: number): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });
    server.close(() => {
      logger.info('HTTP server closed; exiting');
      process.exit(code);
    });
    // Force-exit if connections don't drain in time.
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { reason: String(reason) });
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err: Error) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    shutdown('uncaughtException', 1);
  });
}

main().catch((err: unknown) => {
  logger.error('Fatal startup error', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
