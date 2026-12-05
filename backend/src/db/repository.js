import { AppError } from '../middleware/errors.js';
import { parseLimitParam } from '../services/studentQuery.js';
import {
  ALLOWED_SORT_COLUMNS,
  BRANCH_OPTIONS,
  SECTION_OPTIONS,
  sanitizePostgrestSearch,
} from '../services/validation.js';
import { createSupabaseAdminClient } from './supabaseClient.js';

function mapSupabaseFailure(error, fallbackMessage) {
  const code = error?.code || '';
  const msg = error?.message || fallbackMessage;

  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202') {
    return new AppError(
      503,
      'Supabase tables or functions are missing. Run supabase/schema.sql in Supabase SQL Editor first.',
      { code: 'SCHEMA_MISSING' }
    );
  }

  if (code === '23505') {
    return new AppError(409, 'Duplicate record conflict.', { code: 'DUPLICATE_RECORD' });
  }

  if (msg.toLowerCase().includes('invalid api key') || error?.status === 401) {
    return new AppError(
      503,
      'Supabase API key was rejected. Check SUPABASE_SERVICE_ROLE_KEY in environment configuration.',
      { code: 'SUPABASE_AUTH_FAILED' }
    );
  }

  return new AppError(502, `${fallbackMessage}: ${msg}`, { code: 'SUPABASE_ERROR' });
}

async function fetchPagedRows(makeQuery, startOffset, maxRows, fallbackErrorMsg) {
  const batchSize = 1000;
  const rows = [];
  let offset = Math.max(0, startOffset);
  let totalCount = null;

  while (true) {
    const remaining = maxRows === Infinity ? batchSize : Math.min(batchSize, maxRows - rows.length);
    if (remaining <= 0) break;

    const { data, error, count } = await makeQuery(rows.length === 0 ? { count: 'exact' } : undefined)
      .range(offset, offset + remaining - 1);

    if (error) {
      throw mapSupabaseFailure(error, fallbackErrorMsg);
    }

    if (totalCount === null && typeof count === 'number') {
      totalCount = count;
    }

    const chunk = data || [];
    rows.push(...chunk);

    if (chunk.length === 0) break;
    offset += chunk.length;
    if (totalCount !== null && offset >= totalCount) break;
  }

  return {
    rows,
    totalCount: totalCount ?? rows.length,
  };
}

export function createSupabaseRepository(config) {
  const client = createSupabaseAdminClient(config);

  function ensureClient() {
    if (!client) {
      throw new AppError(
        503,
        'Supabase is not connected yet. Set SUPABASE_SERVICE_ROLE_KEY in .env or Vercel Environment Variables.',
        { code: 'SUPABASE_NOT_CONFIGURED' }
      );
    }
    return client;
  }

  return {
    storageMode: 'supabase',
    isConfigured() {
      return Boolean(client);
    },

    async findHostByEmail(email) {
      const db = ensureClient();
      const { data, error } = await db
        .from('host_accounts')
        .select('id, email, display_name, password_hash, role, is_active')
        .eq('email', email.toLowerCase().trim())
        .maybeSingle();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to query host account');
      }
      return data;
    },

    async touchHostLastLogin(hostId) {
      const db = ensureClient();
      const { error } = await db
        .from('host_accounts')
        .update({ last_login_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', hostId);
      if (error) {
        console.warn('[Host Login] Unable to update last_login_at:', error.message);
      }
    },

    async upsertHostAccounts(records) {
      const db = ensureClient();
      const { data, error } = await db
        .from('host_accounts')
        .upsert(records, { onConflict: 'email' })
        .select('id, email, display_name');

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to seed host accounts');
      }
      return data || [];
    },

    async findStudentByRollNumber(rollNumber) {
      const db = ensureClient();
      const { data, error } = await db
        .from('students')
        .select('id, serial_number, full_name, roll_number, email, section, branch, accepted_by, registered_at')
        .eq('roll_number', rollNumber.toUpperCase().trim())
        .maybeSingle();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to check student roll number');
      }
      return data;
    },

    async createPendingPass({ passToken, fullName, rollNumber, email, section, branch, expiresAt }) {
      const db = ensureClient();
      const { data, error } = await db
        .from('pending_passes')
        .insert({
          pass_token: passToken,
          full_name: fullName,
          roll_number: rollNumber,
          email,
          section,
          branch,
          status: 'pending',
          expires_at: expiresAt,
        })
        .select('*')
        .single();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to create pending QR pass');
      }
      return data;
    },

    async getPendingPassByToken(passToken) {
      const db = ensureClient();
      const { data, error } = await db
        .from('pending_passes')
        .select('*')
        .eq('pass_token', passToken)
        .maybeSingle();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to fetch QR pass status');
      }
      return data;
    },

    async acceptStudentPass(passToken, hostEmail) {
      const db = ensureClient();
      const { data, error } = await db.rpc('accept_student_pass', {
        p_pass_token: passToken,
        p_host_email: hostEmail,
      });

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to accept student QR pass');
      }
      return data;
    },

    async rejectStudentPass(passToken, hostEmail) {
      const db = ensureClient();
      const { data, error } = await db.rpc('reject_student_pass', {
        p_pass_token: passToken,
        p_host_email: hostEmail,
      });

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to decline student QR pass');
      }
      return data;
    },

    async getSummaryStats() {
      const db = ensureClient();
      const { data, error } = await db.rpc('get_registration_summary');
      if (!error && data) {
        return {
          totalStudents: Number(data.totalStudents || 0),
          cseStudents: Number(data.cseStudents || 0),
          aimlStudents: Number(data.aimlStudents || 0),
          otherBranchStudents: Number(data.otherBranchStudents || 0),
          pendingCount: Number(data.pendingCount || 0),
        };
      }

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to compute registration statistics');
      }
      return {
        totalStudents: 0,
        cseStudents: 0,
        aimlStudents: 0,
        otherBranchStudents: 0,
        pendingCount: 0,
      };
    },

    async queryStudents({
      search = '',
      branch = 'ALL',
      section = 'ALL',
      sortBy = 'serial_number',
      sortOrder = 'desc',
      page = 1,
      limit = 10,
    }) {
      const db = ensureClient();
      const safeLimit = parseLimitParam(limit);
      const safePage = safeLimit === Infinity ? 1 : Math.max(1, Number.parseInt(page, 10) || 1);
      const safeSortBy = ALLOWED_SORT_COLUMNS.includes(sortBy) ? sortBy : 'serial_number';
      const ascending = String(sortOrder).toLowerCase() === 'asc';
      const offset = safeLimit === Infinity ? 0 : (safePage - 1) * safeLimit;
      const cleanedSearch = sanitizePostgrestSearch(search);

      const makeQuery = (selectOpts) => {
        let query = db
          .from('students')
          .select(
            'id, serial_number, full_name, roll_number, email, section, branch, accepted_by, registered_at',
            selectOpts
          );

        if (branch && branch !== 'ALL' && BRANCH_OPTIONS.includes(branch)) {
          query = query.eq('branch', branch);
        }

        if (section && section !== 'ALL' && SECTION_OPTIONS.includes(section)) {
          query = query.eq('section', section);
        }

        if (cleanedSearch) {
          query = query.or(
            `full_name.ilike.*${cleanedSearch}*,roll_number.ilike.*${cleanedSearch}*,email.ilike.*${cleanedSearch}*,accepted_by.ilike.*${cleanedSearch}*`
          );
        }

        return query.order(safeSortBy, { ascending });
      };

      const { rows, totalCount } = await fetchPagedRows(
        makeQuery,
        offset,
        safeLimit,
        'Failed to query registered students'
      );

      const totalPages =
        safeLimit === Infinity ? 1 : Math.max(1, Math.ceil(totalCount / safeLimit));

      return {
        students: rows,
        pagination: {
          page: Math.min(safePage, totalPages),
          limit: safeLimit === Infinity ? Math.max(totalCount, 1) : safeLimit,
          totalItems: totalCount,
          totalPages,
        },
      };
    },

    async fetchAllStudentsForExport() {
      const db = ensureClient();
      const makeQuery = (selectOpts) =>
        db
          .from('students')
          .select(
            'serial_number, full_name, roll_number, email, section, branch, accepted_by, registered_at',
            selectOpts
          )
          .order('serial_number', { ascending: true });

      const { rows } = await fetchPagedRows(
        makeQuery,
        0,
        Infinity,
        'Failed to fetch student records for export'
      );
      return rows;
    },

    async getSetting(key) {
      const db = ensureClient();
      const { data, error } = await db
        .from('app_settings')
        .select('key, value, updated_by, updated_at')
        .eq('key', key)
        .maybeSingle();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to read application setting');
      }
      return data;
    },

    async setSetting(key, value, updatedBy = null) {
      const db = ensureClient();
      const { data, error } = await db
        .from('app_settings')
        .upsert(
          {
            key,
            value,
            updated_by: updatedBy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        )
        .select('key, value, updated_by, updated_at')
        .single();

      if (error) {
        throw mapSupabaseFailure(error, 'Failed to update application setting');
      }
      return data;
    },
  };
}
