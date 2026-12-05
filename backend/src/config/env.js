import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

function normalizeSupabaseUrl(rawUrl) {
  const fallback = 'https://kiqardymrpgqogusofgq.supabase.co';
  const trimmed = (rawUrl || fallback).trim().replace(/\/+$/, '');
  return trimmed.replace(/\/rest\/v1$/i, '');
}

function parseOriginList(raw) {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function parseNonNegativeInt(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 0) return fallback;
  return parsed;
}

function deriveFallbackSecret(seedKey, purpose) {
  if (seedKey) {
    return crypto
      .createHmac('sha256', `nxgen-derived-${purpose}`)
      .update(seedKey)
      .digest('hex');
  }
  return crypto.createHash('sha256').update(`nxgen-dev-${purpose}`).digest('hex');
}

export function loadConfig(overrides = {}) {
  const supabaseUrl = normalizeSupabaseUrl(overrides.supabaseUrl ?? process.env.SUPABASE_URL);
  const supabaseServiceRoleKey = (
    overrides.supabaseServiceRoleKey ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    ''
  ).trim();

  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const useLocalDevDb =
    !isProd &&
    !isServerless &&
    !supabaseServiceRoleKey &&
    String(overrides.useLocalDevDb ?? process.env.USE_LOCAL_DEV_DB ?? '').toLowerCase() === 'true';

  const sessionSecret =
    (overrides.sessionSecret ?? process.env.SESSION_SECRET ?? '').trim() ||
    deriveFallbackSecret(supabaseServiceRoleKey, 'session');

  const qrSigningSecret =
    (overrides.qrSigningSecret ?? process.env.QR_SIGNING_SECRET ?? '').trim() ||
    deriveFallbackSecret(supabaseServiceRoleKey, 'qr');

  const csrfSecret =
    (overrides.csrfSecret ?? process.env.CSRF_SECRET ?? '').trim() ||
    deriveFallbackSecret(sessionSecret, 'csrf');

  const publicUserUrl = (overrides.publicUserUrl ?? process.env.PUBLIC_USER_URL ?? '')
    .trim()
    .replace(/\/+$/, '');

  const corsOrigins = parseOriginList(overrides.corsOrigin ?? process.env.CORS_ORIGIN ?? '');

  return {
    nodeEnv,
    isProd,
    port: Math.min(Math.max(parseNonNegativeInt(overrides.port ?? process.env.PORT, 5000), 1), 65535),
    supabaseUrl,
    supabaseServiceRoleKey,
    sessionSecret,
    qrSigningSecret,
    csrfSecret,
    publicUserUrl,
    corsOrigins,
    // 0 = unlimited QR pass lifetime (never expires)
    qrPassTtlMinutes: parseNonNegativeInt(
      overrides.qrPassTtlMinutes ?? process.env.QR_PASS_TTL_MINUTES,
      0
    ),
    sessionTtlSeconds: Math.max(
      parseNonNegativeInt(
        overrides.sessionTtlSeconds ?? process.env.SESSION_TTL_SECONDS,
        7 * 24 * 60 * 60
      ),
      300
    ),
    isServerless,
    useLocalDevDb,
  };
}
