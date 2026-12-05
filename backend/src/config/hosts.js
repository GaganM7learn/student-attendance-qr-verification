import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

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
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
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

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derived = await scryptAsync(password, salt, expectedBuf.length, SCRYPT_PARAMS);
  const actualBuf = Buffer.from(derived);

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
