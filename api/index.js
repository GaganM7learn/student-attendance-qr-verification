import { createApp } from '../backend/src/app.js';
import { loadConfig } from '../backend/src/config/env.js';

let cachedApp = null;

export function createVercelHandler({ app: customApp } = {}) {
  return function vercelHandler(req, res) {
    let targetApp = customApp;
    if (!targetApp) {
      if (!cachedApp) {
        cachedApp = createApp({ config: loadConfig() }).app;
      }
      targetApp = cachedApp;
    }

    if (typeof req.url === 'string') {
      const parsed = new URL(req.url, 'http://localhost');
      const querySubPath = parsed.searchParams.has('__nxgen_path')
        ? parsed.searchParams.get('__nxgen_path')
        : typeof req.query?.__nxgen_path === 'string'
          ? req.query.__nxgen_path
          : null;

      if (querySubPath !== null) {
        parsed.searchParams.delete('__nxgen_path');
        const qs = parsed.searchParams.toString();
        const cleanSubPath = String(querySubPath).replace(/^\/+/, '');
        req.url = cleanSubPath
          ? `/api/${cleanSubPath}${qs ? `?${qs}` : ''}`
          : `/api${qs ? `?${qs}` : ''}`;
      }
    }

    // @vercel/node may pre-parse the body stream before invoking Express
    if (req.body !== undefined && req._body === undefined) {
      if (
        typeof req.body === 'string' &&
        req.headers?.['content-type']?.toLowerCase().includes('application/json')
      ) {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          return res.status(400).json({
            error: 'Malformed JSON request body.',
            code: 'INVALID_JSON',
          });
        }
      }
      req._body = true;
    }

    return targetApp(req, res);
  };
}

export default createVercelHandler();
