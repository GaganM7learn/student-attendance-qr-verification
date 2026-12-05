import {
  ALLOWED_SORT_COLUMNS,
  BRANCH_OPTIONS,
  SECTION_OPTIONS,
  sanitizePostgrestSearch,
} from './validation.js';

export function parseLimitParam(limit) {
  if (limit === undefined || limit === null || limit === '') return 10;
  if (String(limit).trim().toLowerCase() === 'all') return Infinity;
  const parsed = Number.parseInt(limit, 10);
  if (Number.isNaN(parsed)) return 10;
  if (parsed <= 0) return Infinity;
  return parsed;
}

export function filterAndPaginateStudents(
  students,
  {
    search = '',
    branch = 'ALL',
    section = 'ALL',
    sortBy = 'serial_number',
    sortOrder = 'desc',
    page = 1,
    limit = 10,
  } = {}
) {
  let filtered = [...students];

  if (branch && branch !== 'ALL' && BRANCH_OPTIONS.includes(branch)) {
    filtered = filtered.filter((s) => s.branch === branch);
  }

  if (section && section !== 'ALL' && SECTION_OPTIONS.includes(section)) {
    filtered = filtered.filter((s) => s.section === section);
  }

  const q = sanitizePostgrestSearch(search).toLowerCase();
  if (q) {
    filtered = filtered.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.roll_number.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.accepted_by.toLowerCase().includes(q)
    );
  }

  const safeSort = ALLOWED_SORT_COLUMNS.includes(sortBy) ? sortBy : 'serial_number';
  const asc = String(sortOrder).toLowerCase() === 'asc';
  filtered.sort((a, b) => {
    const av = a[safeSort];
    const bv = b[safeSort];
    if (av === bv) return 0;
    if (typeof av === 'number' && typeof bv === 'number') {
      return asc ? av - bv : bv - av;
    }
    return asc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });

  const safeLimit = parseLimitParam(limit);
  const totalItems = filtered.length;
  const totalPages = safeLimit === Infinity ? 1 : Math.max(1, Math.ceil(totalItems / safeLimit));
  const safePage =
    safeLimit === Infinity ? 1 : Math.min(Math.max(1, Number.parseInt(page, 10) || 1), totalPages);
  const start = safeLimit === Infinity ? 0 : (safePage - 1) * safeLimit;
  const slice = safeLimit === Infinity ? filtered : filtered.slice(start, start + safeLimit);

  return {
    students: slice,
    pagination: {
      page: safePage,
      limit: safeLimit === Infinity ? Math.max(totalItems, 1) : safeLimit,
      totalItems,
      totalPages,
    },
  };
}
