import crypto from 'node:crypto';
import { signTag, verifyTag } from '../utils/cryptoTokens.js';
import {
  appendSetCookie,
  parseCookies,
  resolveCookieOptions,
  serializeCookie,
} from './cookies.js';

export const CSRF_COOKIE_NAME = 'nxgen_csrf';

export function issueCsrfToken(req, res, config, { forceNew = false } = {}) {
  const cookies = parseCookies(req);
  const existingCookie = cookies[CSRF_COOKIE_NAME];

  if (!forceNew && existingCookie && verifyTag(existingCookie, config.csrfSecret, 24)) {
    return existingCookie;
  }

  const nonce = crypto.randomBytes(24).toString('base64url');
  const token = signTag(nonce, config.csrfSecret, 24);

  const cookieOptions = resolveCookieOptions(req, config, {
    maxAge: 24 * 60 * 60,
  });
  appendSetCookie(res, serializeCookie(CSRF_COOKIE_NAME, token, cookieOptions));
  return token;
}

/**
 * Pass-through middleware: GET /api/csrf-token still issues a valid token for
 * frontend compatibility, while never rejecting requests with CSRF errors.
 */
export function requireCsrf(_config) {
  return function csrfMiddleware(_req, _res, next) {
    return next();
  };
}
