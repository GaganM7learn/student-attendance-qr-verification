import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { signTag, verifyTag } from '../utils/cryptoTokens.js';

const QR_PREFIX = 'NXGEN1:';

export function generatePassToken() {
  return crypto.randomBytes(18).toString('base64url');
}

export function buildStudentQrPayload(passToken, qrSecret) {
  return `${QR_PREFIX}${signTag(passToken, qrSecret)}`;
}

export function parseAndVerifyStudentQrPayload(rawQrData, qrSecret) {
  if (typeof rawQrData !== 'string') {
    return { valid: false, error: 'Invalid QR code data.' };
  }

  let candidate = rawQrData.trim();
  if (!candidate || candidate.length > 1024) {
    return { valid: false, error: 'Unrecognized QR code format.' };
  }

  if (candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate);
      if (typeof parsed?.qrData === 'string') {
        candidate = parsed.qrData.trim();
      } else if (typeof parsed?.passToken === 'string') {
        candidate = parsed.passToken.trim();
      }
    } catch {
      return { valid: false, error: 'Unrecognized QR code format.' };
    }
  }

  const tagged = candidate.startsWith(QR_PREFIX)
    ? candidate.slice(QR_PREFIX.length)
    : candidate;

  const passToken = verifyTag(tagged, qrSecret);
  if (!passToken) {
    return {
      valid: false,
      error: 'Unrecognized or tampered QR code. Scan a valid Nxgen Student QR Pass.',
    };
  }

  return { valid: true, passToken };
}

export async function generateQrDataUrl(text, width = 256) {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width,
    color: {
      dark: '#052e16',
      light: '#ffffff',
    },
  });
}

export async function generateQrPngBuffer(text, width = 512) {
  return QRCode.toBuffer(text, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width,
    color: {
      dark: '#052e16',
      light: '#ffffff',
    },
  });
}

export function isLocalhostUrl(urlString) {
  try {
    const { hostname } = new URL(urlString);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '[::1]'
    );
  } catch {
    return false;
  }
}
