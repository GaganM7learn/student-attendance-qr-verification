import express from 'express';
import { DEFAULT_HOST_ACCOUNTS, hashPassword, verifyPassword } from '../config/hosts.js';
import { AppError, asyncHandler } from '../middleware/errors.js';
import {
  clearHostSessionCookie,
  readHostSession,
  requireHostAuth,
  setHostSessionCookie,
} from '../middleware/auth.js';
import { issueCsrfToken, requireCsrf } from '../middleware/csrf.js';
import { buildStudentsWorkbookBuffer } from '../services/excelService.js';
import {
  generateQrDataUrl,
  generateQrPngBuffer,
  isLocalhostUrl,
  parseAndVerifyStudentQrPayload,
} from '../services/qrService.js';
import { validateHttpUrl } from '../services/validation.js';
import { createBoundedCache, createInFlightCoalescer } from '../utils/memoryCache.js';
import { isPassExpired } from './publicRoutes.js';

const PORTAL_URL_SETTING_KEY = 'public_user_url';

function resolveRequestOrigin(req) {
  const forwardedProto = req.headers?.['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'http';
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:5173';
  return `${proto}://${host}`.replace(/\/+$/, '');
}

async function resolvePortalUrl(req, config, repo) {
  try {
    const saved = await repo.getSetting(PORTAL_URL_SETTING_KEY);
    if (saved?.value) {
      return saved.value;
    }
  } catch (err) {
    if (err instanceof AppError && err.code === 'SUPABASE_NOT_CONFIGURED') {
      throw err;
    }
  }

  if (config.publicUserUrl) {
    return config.publicUserUrl;
  }

  return resolveRequestOrigin(req);
}

function buildCsvContent(students) {
  const headers = [
    'Serial Number',
    'Full Name',
    'Roll Number',
    'Email',
    'Section',
    'Branch',
    'Accepted By',
    'Registration Date',
  ];

  const escapeCsv = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
    if (/[",\r\n]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const lines = [headers.map(escapeCsv).join(',')];
  for (const s of students) {
    lines.push(
      [
        s.serial_number,
        s.full_name,
        s.roll_number,
        s.email,
        s.section,
        s.branch,
        s.accepted_by,
        s.registered_at,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

function extractPassToken(rawPassToken, qrSecret) {
  if (typeof rawPassToken !== 'string') {
    return '';
  }
  const trimmed = rawPassToken.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('NXGEN1:') || trimmed.includes('.') || trimmed.startsWith('{')) {
    const parsed = parseAndVerifyStudentQrPayload(trimmed, qrSecret);
    return parsed.valid ? parsed.passToken : '';
  }
  return /^[A-Za-z0-9_-]{10,128}$/.test(trimmed) ? trimmed : '';
}

export function createAdminRouter({ config, repo, sseHub, caches = {} }) {
  const router = express.Router();
  const csrfCheck = requireCsrf(config);
  const authCheck = requireHostAuth(config);

  const statusCache =
    caches.statusCache || createBoundedCache({ maxEntries: 10000, defaultTtlMs: 1500 });
  const dashboardCache =
    caches.dashboardCache || createBoundedCache({ maxEntries: 300, defaultTtlMs: 1500 });
  const exportCache =
    caches.exportCache || createBoundedCache({ maxEntries: 8, defaultTtlMs: 3000 });
  const qrCache =
    caches.qrCache || createBoundedCache({ maxEntries: 20, defaultTtlMs: 30000 });

  const dashboardCoalescer = createInFlightCoalescer();
  const exportCoalescer = createInFlightCoalescer();
  const qrCoalescer = createInFlightCoalescer();

  router.post(
    '/login',
    csrfCheck,
    asyncHandler(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        throw new AppError(400, 'Please enter both Email and Password.', {
          code: 'MISSING_CREDENTIALS',
        });
      }

      let host = await repo.findHostByEmail(email);

      // Auto-seed default host if host_accounts table has not been seeded yet after schema.sql
      if (!host) {
        const defaultAccount = DEFAULT_HOST_ACCOUNTS.find(
          (item) => item.email.toLowerCase() === email
        );
        if (defaultAccount) {
          const hashed = await hashPassword(defaultAccount.password);
          await repo.upsertHostAccounts([
            {
              email: defaultAccount.email.toLowerCase(),
              display_name: defaultAccount.displayName,
              password_hash: hashed,
              role: defaultAccount.role,
              is_active: true,
              updated_at: new Date().toISOString(),
            },
          ]);
          host = await repo.findHostByEmail(email);
        }
      }

      const passwordMatches =
        host && host.is_active ? await verifyPassword(password, host.password_hash) : false;

      if (!passwordMatches) {
        throw new AppError(401, 'Invalid email or password.', { code: 'INVALID_CREDENTIALS' });
      }

      repo.touchHostLastLogin(host.id).catch(() => {});

      const admin = {
        id: host.id,
        email: host.email,
        displayName: host.display_name,
        role: host.role || 'host',
      };

      setHostSessionCookie(req, res, admin, config);
      const csrfToken = issueCsrfToken(req, res, config, { forceNew: true });

      return res.json({
        authenticated: true,
        admin,
        csrfToken,
      });
    })
  );

  router.post('/logout', csrfCheck, (req, res) => {
    clearHostSessionCookie(req, res, config);
    const csrfToken = issueCsrfToken(req, res, config, { forceNew: true });
    return res.json({
      ok: true,
      csrfToken,
    });
  });

  router.get('/me', (req, res) => {
    const admin = readHostSession(req, config);
    if (!admin) {
      return res.status(401).json({
        authenticated: false,
        error: 'Authentication required.',
      });
    }
    return res.json({
      authenticated: true,
      admin,
    });
  });

  // Protect all endpoints below with host session auth
  router.use(authCheck);

  router.get(
    '/students',
    asyncHandler(async (req, res) => {
      const queryParams = {
        search: req.query.search || '',
        branch: req.query.branch || 'ALL',
        section: req.query.section || 'ALL',
        sortBy: req.query.sortBy || 'serial_number',
        sortOrder: req.query.sortOrder || 'desc',
        page: req.query.page || '1',
        limit: req.query.limit ?? '10',
      };
      const cacheKey = JSON.stringify(queryParams);
      const cached = dashboardCache.get(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const payload = await dashboardCoalescer.run(cacheKey, async () => {
        const [summary, listResult] = await Promise.all([
          repo.getSummaryStats(),
          repo.queryStudents(queryParams),
        ]);

        const responsePayload = {
          stats: {
            totalStudents: summary.totalStudents,
            cseStudents: summary.cseStudents,
            aimlStudents: summary.aimlStudents,
            otherBranchStudents: summary.otherBranchStudents,
          },
          pendingCount: summary.pendingCount,
          students: listResult.students,
          pagination: listResult.pagination,
          excelSync: {
            storageMode: repo.storageMode || 'supabase',
            ephemeralStorage: false,
            pendingSync: false,
            lastError: null,
            recordCount: summary.totalStudents,
          },
        };
        dashboardCache.set(cacheKey, responsePayload, 1500);
        return responsePayload;
      });

      return res.json(payload);
    })
  );

  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    res.write(`event: connected\ndata: ${JSON.stringify({ host: req.admin.email })}\n\n`);

    if (config.isServerless) {
      // On serverless runtimes, close cleanly so client falls back to 15s polling instead of timing out
      res.end();
      return;
    }

    sseHub.addClient(res);
  });

  async function sendWorkbookDownload(res) {
    let buffer = exportCache.get('xlsx');
    if (!buffer) {
      buffer = await exportCoalescer.run('xlsx', async () => {
        const students = await repo.fetchAllStudentsForExport();
        const built = await buildStudentsWorkbookBuffer(students);
        exportCache.set('xlsx', built, 3000);
        return built;
      });
    }
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="1.xlsx"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(buffer.length));
    return res.send(buffer);
  }

  router.post(
    '/excel/export',
    csrfCheck,
    asyncHandler(async (_req, res) => sendWorkbookDownload(res))
  );

  router.get(
    '/excel/download',
    asyncHandler(async (req, res) => {
      if (String(req.query.format).toLowerCase() === 'csv') {
        let csv = exportCache.get('csv');
        if (!csv) {
          csv = await exportCoalescer.run('csv', async () => {
            const students = await repo.fetchAllStudentsForExport();
            const built = buildCsvContent(students);
            exportCache.set('csv', built, 3000);
            return built;
          });
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="nxgen-students.csv"');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(csv);
      }
      return sendWorkbookDownload(res);
    })
  );

  router.get(
    '/qr',
    asyncHandler(async (req, res) => {
      const url = await resolvePortalUrl(req, config, repo);
      const cacheKey = `dataurl:${url}`;
      let payload = qrCache.get(cacheKey);
      if (!payload) {
        payload = await qrCoalescer.run(cacheKey, async () => {
          const dataUrl = await generateQrDataUrl(url, 320);
          const result = {
            url,
            dataUrl,
            isLocalhost: isLocalhostUrl(url),
          };
          qrCache.set(cacheKey, result, 30000);
          return result;
        });
      }
      return res.json(payload);
    })
  );

  router.post(
    '/qr/regenerate',
    csrfCheck,
    asyncHandler(async (req, res) => {
      const check = validateHttpUrl(req.body?.url);
      if (!check.valid) {
        throw new AppError(400, check.error, { code: 'INVALID_URL' });
      }

      await repo.setSetting(PORTAL_URL_SETTING_KEY, check.url, req.admin.email);
      qrCache.clear();
      const dataUrl = await generateQrDataUrl(check.url, 320);
      const result = {
        url: check.url,
        dataUrl,
        isLocalhost: isLocalhostUrl(check.url),
      };
      qrCache.set(`dataurl:${check.url}`, result, 30000);

      return res.json(result);
    })
  );

  router.get(
    '/qr/download',
    asyncHandler(async (req, res) => {
      const url = await resolvePortalUrl(req, config, repo);
      const cacheKey = `png:${url}`;
      let pngBuffer = qrCache.get(cacheKey);
      if (!pngBuffer) {
        pngBuffer = await qrCoalescer.run(cacheKey, async () => {
          const built = await generateQrPngBuffer(url, 512);
          qrCache.set(cacheKey, built, 30000);
          return built;
        });
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', 'attachment; filename="nxgen-registration-qr.png"');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(pngBuffer.length));
      return res.send(pngBuffer);
    })
  );

  router.post(
    '/scan/verify',
    csrfCheck,
    asyncHandler(async (req, res) => {
      const parsed = parseAndVerifyStudentQrPayload(req.body?.qrData, config.qrSigningSecret);
      if (!parsed.valid) {
        throw new AppError(400, parsed.error, { code: 'INVALID_QR' });
      }

      const pass = await repo.getPendingPassByToken(parsed.passToken);
      if (!pass) {
        throw new AppError(404, 'Student QR pass not found.', { code: 'NOT_FOUND' });
      }

      const expired = isPassExpired(pass);
      const effectiveStatus = expired && pass.status === 'pending' ? 'expired' : pass.status;

      return res.json({
        passToken: pass.pass_token,
        status: effectiveStatus,
        isExpired: expired,
        alreadyRegistered: false,
        acceptedBy: pass.accepted_by || null,
        student: {
          fullName: pass.full_name,
          rollNumber: pass.roll_number,
          email: pass.email,
          section: pass.section,
          branch: pass.branch,
        },
      });
    })
  );

  router.post(
    '/scan/accept',
    csrfCheck,
    asyncHandler(async (req, res) => {
      const passToken = extractPassToken(req.body?.passToken, config.qrSigningSecret);
      if (!passToken) {
        throw new AppError(400, 'Invalid or missing student pass token.', { code: 'INVALID_TOKEN' });
      }

      const result = await repo.acceptStudentPass(passToken, req.admin.email);
      if (!result?.ok) {
        const code = result?.code || 'ACCEPT_FAILED';
        if (code === 'NOT_FOUND') {
          throw new AppError(404, result?.error || 'Student QR pass not found.', { code });
        }
        if (code === 'EXPIRED') {
          throw new AppError(410, result?.error || 'Student QR pass has expired.', { code });
        }
        throw new AppError(
          409,
          result?.error || 'Unable to accept this student QR pass.',
          { code }
        );
      }

      statusCache.set(
        passToken,
        { status: 'accepted', serialNumber: result.student?.serial_number ?? null },
        60000
      );
      dashboardCache.clear();
      exportCache.clear();

      sseHub.broadcast('student_registered', {
        serialNumber: result.student?.serial_number,
        rollNumber: result.student?.roll_number,
        acceptedBy: req.admin.email,
      });

      return res.json({
        ok: true,
        student: result.student,
      });
    })
  );

  router.post(
    '/scan/reject',
    csrfCheck,
    asyncHandler(async (req, res) => {
      const passToken = extractPassToken(req.body?.passToken, config.qrSigningSecret);
      if (!passToken) {
        throw new AppError(400, 'Invalid or missing student pass token.', { code: 'INVALID_TOKEN' });
      }

      const result = await repo.rejectStudentPass(passToken, req.admin.email);
      if (!result?.ok) {
        const code = result?.code || 'REJECT_FAILED';
        if (code === 'NOT_FOUND') {
          throw new AppError(404, result?.error || 'Student QR pass not found.', { code });
        }
        throw new AppError(409, result?.error || 'Unable to decline student pass.', { code });
      }

      statusCache.set(passToken, { status: 'rejected', serialNumber: null }, 60000);
      dashboardCache.clear();

      return res.json({
        ok: true,
        status: 'rejected',
      });
    })
  );

  return router;
}
