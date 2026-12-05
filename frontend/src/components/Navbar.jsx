import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  RefreshCw,
  FileSpreadsheet,
  Download,
  LogOut,
  ExternalLink,
  Cpu,
} from 'lucide-react';

export default function Navbar({
  variant = 'user',
  adminEmail = '',
  onRefresh,
  onExportExcel,
  onDownloadFile,
  onLogout,
  isRefreshing = false,
  isExporting = false,
  isDownloading = false,
  liveConnected = false,
}) {
  if (variant === 'user') {
    return (
      <header className="no-print relative z-10 w-full border-b border-[#10b981]/15 bg-[#0d1117]/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between py-3 pl-4 pr-14 sm:pl-6 sm:pr-16">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#10b981]/35 bg-[#10b981]/10 text-[#10b981] shadow-[0_0_16px_rgba(16,185,129,0.2)]">
              <Cpu className="h-4 w-4" />
            </span>
            <span className="font-display text-sm font-bold tracking-wider text-[#f0fdf4]">
              NXGEN
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[#10b981]/20 bg-[#111820]/90 px-3 py-1 text-[11px] text-[#94a3b8] sm:text-xs">
            <span className="h-2 w-2 rounded-full bg-[#10b981] shadow-[0_0_8px_#10b981]" />
            <span>Registration Active</span>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#10b981]/20 bg-[#0d1117]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#10b981]/35 bg-[#10b981]/15 text-[#10b981] shadow-[0_0_18px_rgba(16,185,129,0.25)]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold tracking-wider text-[#f0fdf4]">
                  NXGEN HOST
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10b981]/25 bg-[#10b981]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#a3e635]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      liveConnected ? 'bg-[#a3e635] animate-pulse' : 'bg-[#94a3b8]'
                    }`}
                  />
                  {liveConnected ? 'Live Sync' : 'Sync Ready'}
                </span>
              </div>
              {adminEmail && (
                <p className="text-xs text-[#94a3b8]">Signed in as {adminEmail}</p>
              )}
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#10b981]/25 bg-[#111820] px-3 py-1.5 text-xs font-medium text-[#94a3b8] transition hover:border-[#10b981]/50 hover:text-[#f0fdf4] lg:hidden"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#10b981]" />
            Student Portal
          </Link>
        </div>

        <nav className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#10b981]/25 bg-[#161f29] px-3 py-2 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/55 hover:bg-[#10b981]/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#10b981] ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#10b981]/25 bg-[#161f29] px-3 py-2 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#a3e635]/50 hover:bg-[#a3e635]/10 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#a3e635]" />
            {isExporting ? 'Exporting...' : 'Export Excel'}
          </button>

          <button
            type="button"
            onClick={onDownloadFile}
            disabled={isDownloading}
            className="emerald-glow-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {isDownloading ? 'Preparing...' : 'Download Registration File'}
          </button>

          <Link
            to="/"
            className="hidden items-center gap-1.5 rounded-lg border border-[#10b981]/25 bg-[#111820] px-3 py-2 text-xs font-medium text-[#94a3b8] transition hover:border-[#10b981]/50 hover:text-[#f0fdf4] lg:inline-flex"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#10b981]" />
            Student Portal
          </Link>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 transition hover:border-red-400/60 hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </nav>
      </div>
    </header>
  );
}
