import { useEffect, useState } from 'react';
import {
  QrCode,
  Download,
  Printer,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Globe,
} from 'lucide-react';
import { api } from '../services/api';

function triggerBlobDownload(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export default function QRCodeGenerator() {
  const [qrData, setQrData] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function loadQr() {
      try {
        const data = await api.getQrCode();
        if (active) {
          setQrData(data);
          setUrlInput(data.url || '');
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load QR code.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadQr();
    return () => {
      active = false;
    };
  }, []);

  async function handleRegenerate(e) {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setRegenerating(true);
    try {
      const updated = await api.regenerateQrCode(urlInput);
      setQrData(updated);
      setUrlInput(updated.url);
      setStatusMessage('QR code updated for the public registration URL.');
    } catch (err) {
      setError(err.message || 'Unable to regenerate QR code.');
    } finally {
      setRegenerating(false);
    }
  }

  async function handleDownloadPng() {
    setError('');
    setDownloading(true);
    try {
      const blob = await api.downloadQrPng();
      triggerBlobDownload(blob, 'nxgen-registration-qr.png');
    } catch (err) {
      setError(err.message || 'Failed to download QR PNG.');
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <section className="cyber-card no-print rounded-2xl p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#10b981]/15 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#10b981]/30 bg-[#10b981]/15 text-[#10b981]">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[#f0fdf4]">
                Student Registration QR Code
              </h3>
              <p className="text-xs text-[#94a3b8]">
                Students scan this QR code on mobile phones to open the public registration form directly.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          {/* QR Visual Card */}
          <div className="flex flex-col items-center lg:col-span-5">
            <div className="rounded-2xl border border-[#10b981]/35 bg-[#ffffff] p-4 shadow-[0_0_32px_rgba(16,185,129,0.2)]">
              {loading ? (
                <div className="flex h-52 w-52 items-center justify-center text-xs text-slate-600">
                  Generating QR...
                </div>
              ) : qrData?.dataUrl ? (
                <img
                  src={qrData.dataUrl}
                  alt={`QR Code pointing to ${qrData.url}`}
                  className="h-52 w-52 object-contain sm:h-56 sm:w-56"
                />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center text-xs text-red-600">
                  QR unavailable
                </div>
              )}
            </div>

            {qrData?.url && (
              <div className="mt-3 max-w-full rounded-lg border border-[#10b981]/25 bg-[#111820] px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                  Registration Website URL
                </p>
                <a
                  href={qrData.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono-code mt-0.5 block break-all text-xs font-medium text-[#a3e635] underline decoration-[#10b981]/40 underline-offset-2 hover:text-[#f0fdf4]"
                >
                  {qrData.url}
                </a>
              </div>
            )}
          </div>

          {/* QR Controls & URL Config */}
          <div className="space-y-4 lg:col-span-7">
            {qrData?.isLocalhost && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  A localhost URL is currently active. Mobile phones cannot reach localhost over cellular/external networks—update this to your deployed public URL (<code className="font-mono-code">PUBLIC_USER_URL</code>) before distributing the QR code.
                </span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            {statusMessage && (
              <div className="flex items-center gap-2 rounded-xl border border-[#10b981]/40 bg-[#10b981]/10 px-4 py-3 text-xs text-[#a3e635]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            <form onSubmit={handleRegenerate} className="space-y-3">
              <label
                htmlFor="public-user-url"
                className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94a3b8]"
              >
                <Globe className="h-3.5 w-3.5 text-[#10b981]" />
                Public User Registration URL (PUBLIC_USER_URL)
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="public-user-url"
                  type="url"
                  required
                  placeholder="https://your-deployed-registration-site.com"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="font-mono-code flex-1 rounded-xl border border-[#10b981]/25 bg-[#111820] px-4 py-2.5 text-xs text-[#f0fdf4] placeholder-[#94a3b8]/50 outline-none transition focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20"
                />
                <button
                  type="submit"
                  disabled={regenerating}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#10b981]/35 bg-[#111820] px-4 py-2.5 text-xs font-semibold text-[#10b981] transition hover:border-[#10b981] hover:bg-[#10b981]/10 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                  {regenerating ? 'Updating...' : 'Regenerate QR Code'}
                </button>
              </div>
            </form>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={loading || downloading}
                className="emerald-glow-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {downloading ? 'Downloading...' : 'Download QR PNG'}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                disabled={loading || !qrData?.dataUrl}
                className="inline-flex items-center gap-2 rounded-xl border border-[#10b981]/30 bg-[#111820] px-4 py-2.5 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/60 hover:bg-[#10b981]/10 disabled:opacity-50"
              >
                <Printer className="h-4 w-4 text-[#a3e635]" />
                Print QR Code
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Print-only Poster View */}
      {qrData?.dataUrl && (
        <div className="print-only-poster hidden">
          <h1 className="text-4xl font-bold tracking-wider text-emerald-950">NXGEN</h1>
          <p className="mt-1 text-lg font-semibold uppercase tracking-widest text-emerald-800">
            Student Registration Portal
          </p>
          <p className="mt-3 text-sm text-slate-600">
            Scan the QR code below with your smartphone camera to register your student information.
          </p>
          <div className="my-6 rounded-2xl border-2 border-emerald-700 p-4">
            <img
              src={qrData.dataUrl}
              alt="Printable Student Registration QR Code"
              className="h-72 w-72"
            />
          </div>
          <p className="font-mono-code text-sm font-semibold text-emerald-900">
            {qrData.url}
          </p>
        </div>
      )}
    </>
  );
}
