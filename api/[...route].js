import { createApp } from '../backend/src/app.js';
import { loadConfig } from '../backend/src/config/env.js';

const config = loadConfig();
const { app } = createApp({ config, serveStatic: false });

export default function handler(req, res) {
  if (typeof req.url === 'string' && !req.url.startsWith('/api')) {
    const routeParam = req.query?.route;
    const suffix = Array.isArray(routeParam)
      ? routeParam.join('/')
      : typeof routeParam === 'string'
        ? routeParam
        : '';
    const queryIdx = req.url.indexOf('?');
    const qs = queryIdx >= 0 ? req.url.slice(queryIdx) : '';
    req.url = `/api/${suffix}${qs}`;
  }

  return app(req, res);
}
