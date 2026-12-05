import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Inbox,
} from 'lucide-react';
import { BRANCH_OPTIONS, SECTION_OPTIONS } from '../constants/registrationOptions';

function formatDisplayDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const COLUMNS = [
  { key: 'serial_number', label: 'Serial Number', align: 'text-center' },
  { key: 'full_name', label: 'Name', align: 'text-left' },
  { key: 'roll_number', label: 'Roll Number', align: 'text-left' },
  { key: 'email', label: 'Email', align: 'text-left' },
  { key: 'section', label: 'Section', align: 'text-center' },
  { key: 'branch', label: 'Branch', align: 'text-left' },
  { key: 'accepted_by', label: 'Accepted By', align: 'text-left' },
  { key: 'registered_at', label: 'Registration Date', align: 'text-left' },
];

export default function StudentTable({
  students,
  pagination,
  totalRegistered,
  search,
  onSearchChange,
  branch,
  onBranchChange,
  section,
  onSectionChange,
  sortBy,
  sortOrder,
  onSortChange,
  onPageChange,
  selectedLimit,
  onLimitChange,
  onResetFilters,
  loading,
}) {
  const hasActiveFilters = Boolean(search.trim() || branch !== 'ALL' || section !== 'ALL');

  function renderSortIcon(columnKey) {
    if (sortBy !== columnKey) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-[#94a3b8]/60" />;
    }
    return sortOrder === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#a3e635]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#a3e635]" />
    );
  }

  const startIndex =
    pagination.totalItems === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endIndex = Math.min(pagination.page * pagination.limit, pagination.totalItems);

  return (
    <section className="cyber-card rounded-2xl p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="text-lg font-bold text-[#f0fdf4]">Registered Students</h3>
          <p className="text-xs text-[#94a3b8]">
            Showing {startIndex}–{endIndex} of {pagination.totalItems} matching records
          </p>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
            <input
              type="search"
              aria-label="Search by name, roll number, or email"
              placeholder="Search name, roll, email, or host..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#10b981]/25 bg-[#111820] py-2.5 pl-10 pr-3.5 text-base text-[#f0fdf4] placeholder-[#94a3b8]/60 outline-none transition focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20 sm:text-sm"
            />
          </div>

          <select
            aria-label="Filter by branch"
            value={branch}
            onChange={(e) => onBranchChange(e.target.value)}
            className="cyber-select min-h-[44px] rounded-xl border border-[#10b981]/25 bg-[#111820] px-3.5 py-2.5 text-base text-[#f0fdf4] outline-none transition focus:border-[#10b981] sm:text-sm"
          >
            <option value="ALL">All Branches</option>
            {BRANCH_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by section"
            value={section}
            onChange={(e) => onSectionChange(e.target.value)}
            className="cyber-select min-h-[44px] rounded-xl border border-[#10b981]/25 bg-[#111820] px-3.5 py-2.5 text-base text-[#f0fdf4] outline-none transition focus:border-[#10b981] sm:text-sm"
          >
            <option value="ALL">All Sections</option>
            {SECTION_OPTIONS.map((s) => (
              <option key={s} value={s}>
                Section {s}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#10b981]/30 bg-[#111820] px-3 py-2.5 text-xs font-semibold text-[#a3e635] transition hover:bg-[#10b981]/10"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {!loading && students.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#10b981]/25 bg-[#111820]/60 px-4 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#10b981]/25 bg-[#10b981]/10 text-[#10b981]">
            <Inbox className="h-6 w-6" />
          </div>
          <h4 className="text-base font-semibold text-[#f0fdf4]">
            {totalRegistered === 0
              ? 'No students are registered yet.'
              : 'No matching student records found.'}
          </h4>
          <p className="mt-1 max-w-md text-xs text-[#94a3b8]">
            {totalRegistered === 0
              ? 'Share the QR code below so students can submit their registration from any mobile phone or browser.'
              : 'Try adjusting your search query, branch filter, or section filter.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card Layout (phones < 640px) */}
          <div className="space-y-3 sm:hidden">
            {students.map((student) => (
              <div
                key={student.id}
                className="rounded-xl border border-[#10b981]/20 bg-[#111820]/90 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#f0fdf4]">{student.full_name}</p>
                    <p className="font-mono-code mt-0.5 text-xs text-[#a3e635]">
                      {student.roll_number}
                    </p>
                    {student.email && (
                      <p className="mt-0.5 truncate text-xs text-[#94a3b8]">{student.email}</p>
                    )}
                  </div>
                  <span className="font-mono-code rounded-md border border-[#10b981]/30 bg-[#10b981]/10 px-2 py-0.5 text-xs text-[#10b981]">
                    #{student.serial_number}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md border border-[#10b981]/20 bg-[#161f29] px-2.5 py-1 text-[#f0fdf4]">
                    Sec {student.section}
                  </span>
                  <span className="rounded-md border border-[#10b981]/20 bg-[#161f29] px-2.5 py-1 text-[#a3e635]">
                    {student.branch}
                  </span>
                  {student.accepted_by && (
                    <span className="rounded-md border border-[#10b981]/15 bg-[#0d1117] px-2 py-1 text-[11px] text-[#94a3b8]">
                      {student.accepted_by}
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-[#94a3b8]">
                    {formatDisplayDate(student.registered_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop & Tablet Table with Horizontal Scroll */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#10b981]/20 bg-[#111820]/70 sm:block">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#10b981]/25 bg-[#0d1117]/80 text-xs font-semibold uppercase tracking-wider text-[#94a3b8]">
                  {COLUMNS.map((col) => (
                    <th key={col.key} className={`px-4 py-3.5 ${col.align}`}>
                      <button
                        type="button"
                        onClick={() => onSortChange(col.key)}
                        className={`inline-flex items-center gap-1.5 transition hover:text-[#f0fdf4] ${
                          col.align === 'text-center' ? 'justify-center' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {renderSortIcon(col.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#10b981]/10">
                {students.map((student) => (
                  <tr
                    key={student.id}
                    className="transition hover:bg-[#10b981]/[0.06]"
                  >
                    <td className="font-mono-code px-4 py-3.5 text-center text-xs font-semibold text-[#10b981]">
                      {student.serial_number}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#f0fdf4]">
                      {student.full_name}
                    </td>
                    <td className="font-mono-code px-4 py-3.5 text-xs font-medium text-[#a3e635]">
                      {student.roll_number}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3.5 text-xs text-[#94a3b8]">
                      {student.email || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex min-w-[2.2rem] items-center justify-center rounded-md border border-[#10b981]/25 bg-[#161f29] px-2 py-0.5 text-xs font-semibold text-[#f0fdf4]">
                        {student.section}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center rounded-md border border-[#10b981]/25 bg-[#10b981]/10 px-2.5 py-0.5 text-xs font-semibold text-[#6ee7b7]">
                        {student.branch}
                      </span>
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3.5 text-xs text-[#94a3b8]">
                      {student.accepted_by || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#94a3b8]">
                      {formatDisplayDate(student.registered_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Pagination Controls */}
      <div className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-[#10b981]/15 pt-4 sm:flex-row">
        <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={selectedLimit ?? pagination.limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            className="cyber-select rounded-lg border border-[#10b981]/25 bg-[#111820] px-2.5 py-1.5 text-xs text-[#f0fdf4] outline-none"
          >
            {[10, 25, 50, 100, 500, 1000].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
            <option value={0}>All (Unlimited)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => onPageChange(pagination.page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#10b981]/25 bg-[#111820] px-3 py-1.5 text-xs font-medium text-[#f0fdf4] transition hover:border-[#10b981]/50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>

          <span className="px-2 text-xs text-[#94a3b8]">
            Page <strong className="text-[#f0fdf4]">{pagination.page}</strong> of{' '}
            <strong className="text-[#f0fdf4]">{pagination.totalPages}</strong>
          </span>

          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => onPageChange(pagination.page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#10b981]/25 bg-[#111820] px-3 py-1.5 text-xs font-medium text-[#f0fdf4] transition hover:border-[#10b981]/50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
