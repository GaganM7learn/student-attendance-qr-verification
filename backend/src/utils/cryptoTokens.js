import crypto from 'node:crypto';

export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function hmacBase64Url(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

export function signPayload(payload, secret, ttlSeconds) {
  const nowSec = Math.floor(Date.now() / 1000);
  const envelope = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  const signature = hmacBase64Url(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifyPayload(token, secret) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = hmacBase64Url(encoded, secret);
  if (!timingSafeEqualStrings(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signTag(value, secret, sigLength = 16) {
  const sig = hmacBase64Url(value, secret).slice(0, sigLength);
  return `${value}.${sig}`;
}

export function verifyTag(taggedValue, secret, sigLength = 16) {
  if (typeof taggedValue !== 'string') {
    return null;
  }
  const dotIdx = taggedValue.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === taggedValue.length - 1) {
    return null;
  }
  const value = taggedValue.slice(0, dotIdx);
  const providedSig = taggedValue.slice(dotIdx + 1);
  const expectedSig = hmacBase64Url(value, secret).slice(0, sigLength);

  if (!timingSafeEqualStrings(providedSig, expectedSig)) {
    return null;
  }
  return value;
}
