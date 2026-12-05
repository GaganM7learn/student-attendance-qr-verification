import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLocalFileRepository } from './db/localFileRepository.js';
import { createSupabaseRepository } from './db/repository.js';
import { errorHandler } from './middleware/security.js';
import { createPublicRouter } from './routes/publicRoutes.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createSseHub } from './services/sseHub.js';
import { createBoundedCache } from './utils/memoryCache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  config = loadConfig(),
  repo = null,
  sseHub = createSseHub(),
  serveStatic = false,
} = {}) {
  const resolvedRepo =
    repo ||
    (config.useLocalDevDb
      ? createLocalFileRepository()
      : createSupabaseRepository(config));
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  if (config.corsOrigins.length > 0) {
    app.use(
      cors({
        origin(origin, callback) {
          if (!origin || config.corsOrigins.includes(origin)) {
            return callback(null, true);
          }
          return callback(null, false);
        },
        credentials: true,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      })
    );
  }

  app.use(express.json({ limit: '2mb' }));

  const caches = {
    statusCache: createBoundedCache({ maxEntries: 10000, defaultTtlMs: 1500 }),
    dashboardCache: createBoundedCache({ maxEntries: 300, defaultTtlMs: 1500 }),
    exportCache: createBoundedCache({ maxEntries: 8, defaultTtlMs: 3000 }),
    qrCache: createBoundedCache({ maxEntries: 20, defaultTtlMs: 30000 }),
  };

  app.use('/api', createPublicRouter({ config, repo: resolvedRepo, caches }));
  app.use('/api/admin', createAdminRouter({ config, repo: resolvedRepo, sseHub, caches }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' });
  });

  if (serveStatic) {
    const distDir = path.resolve(__dirname, '..', '..', 'frontend', 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  }

  app.use(errorHandler(config.isProd));

  return { app, config, repo: resolvedRepo, sseHub };
}
