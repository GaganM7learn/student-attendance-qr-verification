const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function apiUrl(path) {
  return `${API_BASE}${path}`;
}

let cachedCsrfToken = '';
let pendingCsrfPromise = null;

export function clearCachedCsrfToken() {
  cachedCsrfToken = '';
}

function formatNonJsonHttpError(status, rawText, fallback) {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (trimmed && !trimmed.startsWith('<') && trimmed.length <= 220) {
    return `${trimmed} (HTTP ${status})`;
  }
  if (status === 405) {
    return 'API route rejected POST/PUT (HTTP 405). Redeploy from repo root with Vercel Root Directory empty (not "frontend") so /api serverless functions run.';
  }
  return status >= 500
    ? `${fallback} (HTTP ${status} — check Vercel backend logs and database settings.)`
    : `${fallback} (HTTP ${status})`;
}

async function parseResponseBody(response) {
  const rawText = await response.text();
  if (!rawText) {
    return { data: null, rawText: '' };
  }
  try {
    return { data: JSON.parse(rawText), rawText };
  } catch (_) {
    return { data: null, rawText };
  }
}

export async function ensureCsrfToken(forceRefresh = false) {
  if (!forceRefresh && cachedCsrfToken) {
    return cachedCsrfToken;
  }

  if (!forceRefresh && pendingCsrfPromise) {
    return pendingCsrfPromise;
  }

  const fetchPromise = (async () => {
    const res = await fetchWithTimeoutAndRetry(
      apiUrl('/api/csrf-token'),
      {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      },
      { canRetry: true }
    );
    const { data, rawText } = await parseResponseBody(res);
    if (!res.ok) {
      throw new Error(
        data?.error ||
          formatNonJsonHttpError(res.status, rawText, 'Failed to initialize security token')
      );
    }
    const token = data?.csrfToken || '';
    if (!token) {
      if (rawText.trim().startsWith('<')) {
        throw new Error(
          'Security token endpoint returned HTML instead of API JSON. Ensure Vercel Root Directory is empty (repo root) and redeploy.'
        );
      }
      throw new Error('Security token missing from server response.');
    }
    cachedCsrfToken = token;
    return cachedCsrfToken;
  })();

  if (!forceRefresh) {
    pendingCsrfPromise = fetchPromise;
  }

  try {
    return await fetchPromise;
  } finally {
    if (pendingCsrfPromise === fetchPromise) {
      pendingCsrfPromise = null;
    }
  }
}

function isCsrfRejection(status, code, message) {
  return (
    status === 403 &&
    ((typeof code === 'string' && code.startsWith('CSRF_')) ||
      /csrf/i.test(message || ''))
  );
}

async function fetchWithTimeoutAndRetry(url, fetchOptions, { timeoutMs = 25000, canRetry = false } = {}) {
  const maxAttempts = canRetry ? 2 : 1;
  let lastErr;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' && !fetchOptions.signal
      ? new AbortController()
      : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: fetchOptions.signal || controller?.signal,
      });
      if (timer) clearTimeout(timer);

      if (canRetry && attempt < maxAttempts && [502, 503, 504].includes(response.status)) {
        await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 250)));
        continue;
      }
      return response;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastErr = err?.name === 'AbortError'
        ? new Error('Request timed out due to slow network. Please retry.')
        : err;
      if (canRetry && attempt < maxAttempts && err?.name !== 'AbortError') {
        await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 250)));
        continue;
      }
      throw lastErr;
    }
  }

  throw lastErr;
}

async function request(path, options = {}) {
  const {
    csrf = false,
    responseType,
    forceCsrfRefresh = false,
    _csrfRetried = false,
    ...fetchOptions
  } = options;

  const method = (fetchOptions.method || 'GET').toUpperCase();
  const headers = new Headers(fetchOptions.headers || {});

  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (csrf && method !== 'GET' && method !== 'HEAD') {
    const token = await ensureCsrfToken(forceCsrfRefresh);
    if (token) {
      headers.set('X-CSRF-Token', token);
    }
  }

  const response = await fetchWithTimeoutAndRetry(
    apiUrl(path),
    {
      ...fetchOptions,
      method,
      headers,
      credentials: 'include',
      cache: fetchOptions.cache || 'no-store',
    },
    { canRetry: method === 'GET' || method === 'HEAD' }
  );

  if (responseType === 'blob') {
    if (!response.ok) {
      const { data: errJson, rawText } = await parseResponseBody(response);
      const msg =
        errJson?.error || formatNonJsonHttpError(response.status, rawText, 'Download failed');
      const code = errJson?.code || '';
      if (csrf && !_csrfRetried && isCsrfRejection(response.status, code, msg)) {
        cachedCsrfToken = '';
        await ensureCsrfToken(true);
        return request(path, { ...options, forceCsrfRefresh: false, _csrfRetried: true });
      }
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }
    return response;
  }

  const { data, rawText } = await parseResponseBody(response);

  if (!response.ok) {
    if (csrf && !_csrfRetried && isCsrfRejection(response.status, data?.code, data?.error)) {
      cachedCsrfToken = '';
      await ensureCsrfToken(true);
      return request(path, { ...options, forceCsrfRefresh: false, _csrfRetried: true });
    }
    const err = new Error(
      data?.error || formatNonJsonHttpError(response.status, rawText, 'Server request failed')
    );
    err.status = response.status;
    err.code = data?.code || null;
    err.errors = data?.errors || null;
    throw err;
  }

  return data;
}

export const api = {
  submitRegistration(payload) {
    return request('/api/registrations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getPassStatus(passToken) {
    return request(`/api/registrations/status/${encodeURIComponent(passToken)}`, {
      method: 'GET',
    });
  },

  async adminLogin({ email, password }) {
    const res = await request('/api/admin/login', {
      method: 'POST',
      csrf: true,
      body: JSON.stringify({ email, password }),
    });
    if (res?.csrfToken) {
      cachedCsrfToken = res.csrfToken;
    }
    return res;
  },

  async adminLogout() {
    const res = await request('/api/admin/logout', {
      method: 'POST',
      csrf: true,
    });
    if (res?.csrfToken) {
      cachedCsrfToken = res.csrfToken;
    }
    return res;
  },

  getAdminSession() {
    return request('/api/admin/me', { method: 'GET' });
  },

  getDashboardData(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    });
    return request(`/api/admin/students?${query.toString()}`, { method: 'GET' });
  },

  async exportExcel() {
    const res = await request('/api/admin/excel/export', {
      method: 'POST',
      csrf: true,
      responseType: 'blob',
    });
    return res.blob();
  },

  async downloadRegistrationFile() {
    const res = await request('/api/admin/excel/download', {
      method: 'GET',
      responseType: 'blob',
    });
    return res.blob();
  },

  getQrCode() {
    return request('/api/admin/qr', { method: 'GET' });
  },

  regenerateQrCode(url) {
    return request('/api/admin/qr/regenerate', {
      method: 'POST',
      csrf: true,
      body: JSON.stringify({ url }),
    });
  },

  async downloadQrPng() {
    const res = await request('/api/admin/qr/download', {
      method: 'GET',
      responseType: 'blob',
    });
    return res.blob();
  },

  verifyScannedStudentQr(qrData) {
    return request('/api/admin/scan/verify', {
      method: 'POST',
      csrf: true,
      body: JSON.stringify({ qrData }),
    });
  },

  acceptScannedStudent(passToken) {
    return request('/api/admin/scan/accept', {
      method: 'POST',
      csrf: true,
      body: JSON.stringify({ passToken }),
    });
  },

  rejectScannedStudent(passToken) {
    return request('/api/admin/scan/reject', {
      method: 'POST',
      csrf: true,
      body: JSON.stringify({ passToken }),
    });
  },
};
