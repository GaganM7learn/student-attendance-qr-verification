import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCheck2, AlertTriangle, Sparkles } from 'lucide-react';
import AnimatedBackground from '../components/AnimatedBackground';
import Navbar from '../components/Navbar';
import DashboardCards from '../components/DashboardCards';
import StudentQRScanner from '../components/StudentQRScanner';
import StudentTable from '../components/StudentTable';
import QRCodeGenerator from '../components/QRCodeGenerator';
import { api, apiUrl } from '../services/api';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminDashboard({ admin, onSessionInvalid, onLogoutSuccess }) {
  const navigate = useNavigate();

  const [stats, setStats] = useState({
    totalStudents: 0,
    cseStudents: 0,
    aimlStudents: 0,
    otherBranchStudents: 0,
  });
  const [students, setStudents] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    totalItems: 0,
    totalPages: 1,
  });
  const [excelSync, setExcelSync] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [branch, setBranch] = useState('ALL');
  const [section, setSection] = useState('ALL');
  const [sortBy, setSortBy] = useState('serial_number');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [toast, setToast] = useState(null);

  function showToast(message, type = 'success') {
    setToast({ message, type });
  }

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchDashboard = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setRefreshing(true);
      }
      try {
        const data = await api.getDashboardData({
          search: debouncedSearch,
          branch,
          section,
          sortBy,
          sortOrder,
          page,
          limit,
        });
        setStats(data.stats);
        setPendingCount(data.pendingCount ?? 0);
        setStudents(data.students);
        setPagination(data.pagination);
        setExcelSync(data.excelSync);
      } catch (err) {
        if (err.status === 401) {
          onSessionInvalid?.();
          navigate('/admin/login', { replace: true });
          return;
        }
        showToast(err.message || 'Failed to load student records.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [debouncedSearch, branch, section, sortBy, sortOrder, page, limit, navigate, onSessionInvalid]
  );

  const fetchDashboardRef = useRef(fetchDashboard);
  useEffect(() => {
    fetchDashboardRef.current = fetchDashboard;
  }, [fetchDashboard]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Real-time Server-Sent Events with 300ms coalescing & polling fallback (stable across filter/search changes)
  useEffect(() => {
    let eventSource = null;
    let pollTimer = null;
    let coalesceTimer = null;
    let pollInFlight = false;
    let errorCount = 0;

    function startFallbackPolling() {
      if (!pollTimer) {
        pollTimer = setInterval(async () => {
          if (document.hidden || pollInFlight) return;
          pollInFlight = true;
          try {
            await fetchDashboardRef.current({ silent: true });
          } finally {
            pollInFlight = false;
          }
        }, 15000);
      }
    }

    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource(apiUrl('/api/admin/events'), {
        withCredentials: true,
      });

      eventSource.addEventListener('connected', () => {
        errorCount = 0;
        setLiveConnected(true);
      });

      eventSource.addEventListener('student_registered', () => {
        if (coalesceTimer) clearTimeout(coalesceTimer);
        coalesceTimer = setTimeout(() => {
          fetchDashboardRef.current({ silent: true });
          showToast('New student accepted — records and 1.xlsx updated!');
        }, 300);
      });

      eventSource.onerror = () => {
        errorCount += 1;
        setLiveConnected(false);
        if (errorCount >= 2 && eventSource) {
          eventSource.close();
          eventSource = null;
          startFallbackPolling();
        }
      };
    } else {
      startFallbackPolling();
    }

    return () => {
      if (coalesceTimer) {
        clearTimeout(coalesceTimer);
      }
      if (eventSource) {
        eventSource.close();
      }
      if (pollTimer) {
        clearInterval(pollTimer);
      }
      setLiveConnected(false);
    };
  }, []);

  function handleBranchChange(value) {
    setBranch(value);
    setPage(1);
  }

  function handleSectionChange(value) {
    setSection(value);
    setPage(1);
  }

  function handleSortChange(columnKey) {
    if (sortBy === columnKey) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(columnKey);
      setSortOrder(columnKey === 'serial_number' || columnKey === 'registered_at' ? 'desc' : 'asc');
    }
    setPage(1);
  }

  function handleLimitChange(newLimit) {
    setLimit(newLimit);
    setPage(1);
  }

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setBranch('ALL');
    setSection('ALL');
    setPage(1);
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      const blob = await api.exportExcel();
      downloadBlob(blob, '1.xlsx');
      await fetchDashboard({ silent: true });
      showToast('Workbook synced and exported as 1.xlsx.');
    } catch (err) {
      if (err.status === 401) {
        onSessionInvalid?.();
        navigate('/admin/login', { replace: true });
        return;
      }
      showToast(err.message || 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleDownloadFile() {
    setDownloading(true);
    try {
      const blob = await api.downloadRegistrationFile();
      downloadBlob(blob, '1.xlsx');
      showToast('Downloaded latest 1.xlsx registration file.');
    } catch (err) {
      if (err.status === 401) {
        onSessionInvalid?.();
        navigate('/admin/login', { replace: true });
        return;
      }
      showToast(err.message || 'Download failed.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  async function handleLogout() {
    try {
      await api.adminLogout();
    } catch (_) {
      // Clear local state regardless
    } finally {
      onLogoutSuccess?.();
    }
  }

  return (
    <div className="relative min-h-screen bg-[#0d1117] text-[#f0fdf4]">
      <AnimatedBackground />

      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-x-0 top-0 z-0 mx-auto h-[380px] max-w-5xl rounded-full bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.12)_0%,transparent_72%)] blur-2xl"
      />

      <Navbar
        variant="admin"
        adminEmail={admin?.email}
        onRefresh={() => fetchDashboard()}
        onExportExcel={handleExportExcel}
        onDownloadFile={handleDownloadFile}
        onLogout={handleLogout}
        isRefreshing={refreshing}
        isExporting={exporting}
        isDownloading={downloading}
        liveConnected={liveConnected}
      />

      <main className="no-print relative z-10 mx-auto max-w-7xl space-y-5 px-3 py-5 sm:space-y-7 sm:px-6 sm:py-8">
        {/* Toast feedback */}
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md ${
              toast.type === 'error'
                ? 'border-red-500/50 bg-red-950/90 text-red-200'
                : 'border-[#10b981]/50 bg-[#111820]/95 text-[#a3e635]'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{toast.message}</span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-wide text-[#f0fdf4] sm:text-3xl">
              STUDENT REGISTRATION — ADMIN PANEL
            </h1>
            <p className="mt-1.5 text-sm text-[#94a3b8]">
              Manage and view all registered student information.
            </p>
          </div>

          {excelSync && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                excelSync.pendingSync
                  ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                  : 'border-[#10b981]/25 bg-[#161f29]/90 text-[#94a3b8]'
              }`}
            >
              {excelSync.pendingSync ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{excelSync.lastError || '1.xlsx sync pending retry'}</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                  <span>
                    {excelSync.storageMode === 'postgres' || excelSync.storageMode === 'supabase'
                      ? 'Online Unified Storage • '
                      : ''}
                    <strong className="font-mono-code text-[#f0fdf4]">1.xlsx</strong> synced (
                    {excelSync.recordCount} records)
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Ephemeral serverless notice when deployed on Vercel without a shared online Postgres DB */}
        {excelSync?.ephemeralStorage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Vercel is currently using temporary per-instance <code className="font-mono-code">/tmp</code> storage. To save all 30 hosts&apos; scans online into one shared persistent database and unified <code className="font-mono-code">1.xlsx</code> file, connect a Postgres database in <strong>Vercel Dashboard → Storage → Neon Postgres</strong> (which sets <code className="font-mono-code">POSTGRES_URL</code> / <code className="font-mono-code">DATABASE_URL</code> automatically) and redeploy.
            </span>
          </div>
        )}

        {/* 4 Statistics Cards */}
        <DashboardCards stats={stats} />

        {/* Host Camera QR Scanner for Accepting Student QR Passes */}
        <StudentQRScanner
          pendingCount={pendingCount}
          onStudentAccepted={(student) => {
            fetchDashboard({ silent: true });
            showToast(`Accepted & saved ${student.full_name} (${student.roll_number})!`);
          }}
        />

        {/* Student Records Table */}
        <StudentTable
          students={students}
          pagination={pagination}
          totalRegistered={stats.totalStudents}
          search={searchInput}
          onSearchChange={setSearchInput}
          branch={branch}
          onBranchChange={handleBranchChange}
          section={section}
          onSectionChange={handleSectionChange}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSortChange}
          onPageChange={setPage}
          selectedLimit={limit}
          onLimitChange={handleLimitChange}
          onResetFilters={handleResetFilters}
          loading={loading}
        />

        {/* QR Code Generator Section */}
        <QRCodeGenerator />
      </main>
    </div>
  );
}
