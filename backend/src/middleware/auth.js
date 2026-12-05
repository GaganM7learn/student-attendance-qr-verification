import { signPayload, verifyPayload } from '../utils/cryptoTokens.js';
import {
  appendSetCookie,
  parseCookies,
  resolveCookieOptions,
  serializeCookie,
} from './cookies.js';

export const SESSION_COOKIE_NAME = 'nxgen_host_session';

export function setHostSessionCookie(req, res, admin, config) {
  const token = signPayload(
    {
      sub: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: admin.role || 'host',
    },
    config.sessionSecret,
    config.sessionTtlSeconds
  );

  const cookieOptions = resolveCookieOptions(req, config, {
    maxAge: config.sessionTtlSeconds,
  });
  appendSetCookie(res, serializeCookie(SESSION_COOKIE_NAME, token, cookieOptions));
  return token;
}

export function clearHostSessionCookie(req, res, config) {
  const cookieOptions = resolveCookieOptions(req, config, {
    maxAge: 0,
    expires: new Date(0),
  });
  appendSetCookie(res, serializeCookie(SESSION_COOKIE_NAME, '', cookieOptions));
}

export function readHostSession(req, config) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const claims = verifyPayload(token, config.sessionSecret);
  if (!claims || typeof claims.email !== 'string') {
    return null;
  }

  return {
    id: claims.sub,
    email: claims.email,
    displayName: claims.displayName || claims.email,
    role: claims.role || 'host',
  };
}

export function requireHostAuth(config) {
  return function authMiddleware(req, res, next) {
    const admin = readHostSession(req, config);
    if (!admin) {
      return res.status(401).json({
        authenticated: false,
        error: 'Host authentication required. Please sign in again.',
      });
    }
    req.admin = admin;
    return next();
  };
}
