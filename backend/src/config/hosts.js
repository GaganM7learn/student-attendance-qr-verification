import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { createAsyncSemaphore, createBoundedCache } from '../utils/memoryCache.js';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

// Cap concurrent scrypt evaluations to 4 (~64 MB RAM max even under 1,000 simultaneous logins)
const scryptSemaphore = createAsyncSemaphore(4);
const VERIFY_CACHE_KEY = crypto.randomBytes(32);
const verifyDigestCache = createBoundedCache({ maxEntries: 500, defaultTtlMs: 60000 });

/**
 * 30 canonical host accounts for Nxgen event staff.
 * Note: Confirm with owner if host12/host14 copy-paste typos should remain fixed as below.
 */
export const DEFAULT_HOST_ACCOUNTS = Array.from({ length: 30 }, (_, index) => {
  const num = index + 1;
  const padded = String(num).padStart(2, '0');
  return {
    email: `host${num}@nxgen.edu`,
    displayName: `Host ${padded}`,
    password: `NxgenHost${padded}@2026`,
    role: 'host',
  };
});

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptSemaphore.run(() =>
    scryptAsync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS)
  );
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const cacheKey = crypto
    .createHmac('sha256', VERIFY_CACHE_KEY)
    .update(storedHash)
    .update('\0')
    .update(password)
    .digest('hex');

  if (verifyDigestCache.get(cacheKey) === true) {
    return true;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derived = await scryptSemaphore.run(() =>
    scryptAsync(password, salt, expectedBuf.length, SCRYPT_PARAMS)
  );
  const actualBuf = Buffer.from(derived);

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  const matched = crypto.timingSafeEqual(actualBuf, expectedBuf);
  if (matched) {
    verifyDigestCache.set(cacheKey, true);
  }
  return matched;
}
