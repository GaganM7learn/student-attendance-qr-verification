import express from 'express';
import { AppError, asyncHandler } from '../middleware/errors.js';
import { issueCsrfToken } from '../middleware/csrf.js';
import { validateRegistrationInput } from '../services/validation.js';
import {
  buildStudentQrPayload,
  generatePassToken,
  generateQrDataUrl,
} from '../services/qrService.js';
import { createBoundedCache, createInFlightCoalescer } from '../utils/memoryCache.js';

export function isPassExpired(pass) {
  if (!pass) return false;
  if (pass.status === 'expired') return true;
  if (pass.status !== 'pending' || !pass.expires_at) return false;
  return new Date(pass.expires_at).getTime() <= Date.now();
}

export function createPublicRouter({ config, repo, caches = {} }) {
  const router = express.Router();
  const statusCache =
    caches.statusCache || createBoundedCache({ maxEntries: 10000, defaultTtlMs: 1500 });
  const statusCoalescer = createInFlightCoalescer();

  function sendHealth(_req, res) {
    res.json({
      ok: true,
      service: 'nxgen-registration-backend',
      storageMode: repo.storageMode || 'supabase',
      supabaseUrl: config.supabaseUrl,
      supabaseConfigured: repo.isConfigured(),
      timestamp: new Date().toISOString(),
    });
  }

  router.get('/', sendHealth);
  router.get('/health', sendHealth);

  router.get('/csrf-token', (req, res) => {
    const csrfToken = issueCsrfToken(req, res, config);
    res.json({ csrfToken });
  });

  router.post(
    '/registrations',
    asyncHandler(async (req, res) => {
      const { valid, errors, normalized } = validateRegistrationInput(req.body);
      if (!valid) {
        throw new AppError(400, 'Please correct the highlighted registration fields.', {
          code: 'VALIDATION_ERROR',
          errors,
        });
      }

      const passToken = generatePassToken();
      const expiresAt =
        config.qrPassTtlMinutes > 0
          ? new Date(Date.now() + config.qrPassTtlMinutes * 60 * 1000).toISOString()
          : null;

      await repo.createPendingPass({
        passToken,
        fullName: normalized.fullName,
        rollNumber: normalized.rollNumber,
        email: normalized.email,
        section: normalized.section,
        branch: normalized.branch,
        expiresAt,
      });

      statusCache.set(passToken, { status: 'pending', serialNumber: null }, 2500);

      const qrPayload = buildStudentQrPayload(passToken, config.qrSigningSecret);
      const qrDataUrl = await generateQrDataUrl(qrPayload);

      return res.status(201).json({
        passToken,
        status: 'pending',
        qrDataUrl,
        expiresAt,
        registration: normalized,
      });
    })
  );

  router.get(
    '/registrations/status/:passToken',
    asyncHandler(async (req, res) => {
      const passToken = typeof req.params.passToken === 'string' ? req.params.passToken.trim() : '';
      if (!passToken || passToken.length > 512 || !/^[A-Za-z0-9_-]+$/.test(passToken)) {
        throw new AppError(400, 'Invalid registration pass token.', { code: 'INVALID_TOKEN' });
      }

      const cached = statusCache.get(passToken);
      if (cached) {
        return res.json(cached);
      }

      const payload = await statusCoalescer.run(passToken, async () => {
        const pass = await repo.getPendingPassByToken(passToken);
        if (!pass) {
          throw new AppError(404, 'Registration pass not found.', { code: 'NOT_FOUND' });
        }

        const effectiveStatus = isPassExpired(pass) ? 'expired' : pass.status;
        const result = {
          status: effectiveStatus,
          serialNumber: pass.serial_number ?? null,
        };
        // Cache final statuses longer; keep pending brief so host scan reflects promptly
        const ttl = effectiveStatus === 'pending' ? 2500 : 60000;
        statusCache.set(passToken, result, ttl);
        return result;
      });

      return res.json(payload);
    })
  );

  return router;
}
