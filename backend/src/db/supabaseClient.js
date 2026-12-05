import { createClient } from '@supabase/supabase-js';

const RETRYABLE_STATUSES = new Set([502, 503, 504, 520, 522, 524]);

async function resilientFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  const maxAttempts = canRetry ? 3 : 1;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(url, {
        ...options,
        signal: options.signal || controller.signal,
      });

      clearTimeout(timeoutId);

      if (canRetry && RETRYABLE_STATUSES.has(response.status) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 120 * attempt));
        continue;
      }

      return response;
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 120 * attempt));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError;
}

export function createSupabaseAdminClient(config) {
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    return null;
  }

  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: resilientFetch,
      headers: {
        'x-application-name': 'nxgen-registration-backend',
      },
    },
  });
}
