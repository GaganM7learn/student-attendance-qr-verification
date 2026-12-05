import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './src/app.js';
import { loadConfig } from './src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();

function attachStaticFrontend(app) {
  const distDir = path.resolve(__dirname, '..', 'frontend', 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtml);
    });
  }
}

const { app, sseHub } = createApp({ config, attachStatic: attachStaticFrontend });

const server = http.createServer(app);

// High-concurrency HTTP server tuning (prevents slow-client hangs and premature keep-alive drops)
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 30000;

server.listen({ port: config.port, backlog: 4096 }, () => {
  console.log(`[Nxgen Backend] Listening on http://localhost:${config.port}`);
  if (config.useLocalDevDb) {
    console.log('[Nxgen Backend] Storage Mode: Local Preview Store (backend/.local-preview-data.json)');
  } else {
    console.log(`[Nxgen Backend] Supabase URL: ${config.supabaseUrl}`);
    if (!config.supabaseServiceRoleKey) {
      console.warn(
        '[Nxgen Backend] WARNING: SUPABASE_SERVICE_ROLE_KEY is not set. Database endpoints will return 503 until configured.'
      );
    }
  }
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Nxgen Backend] Received ${signal}, shutting down gracefully...`);
  sseHub.closeAll();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('[Nxgen Backend] Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Nxgen Backend] Uncaught Exception:', err);
});
