import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  Upload,
  ScanLine,
  RefreshCw,
  AlertCircle,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { api } from '../services/api';

export default function StudentQRScanner({ pendingCount = 0, onStudentAccepted }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanCheckRef = useRef(0);
  const verifyingRef = useRef(false);
  const fileInputRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [scannedPass, setScannedPass] = useState(null);
  const [acceptedBanner, setAcceptedBanner] = useState(null);
  const [error, setError] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    async (qrText) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      stopCamera();
      setError('');
      setAcceptedBanner(null);
      setVerifying(true);
      try {
        const result = await api.verifyScannedStudentQr(qrText);
        setScannedPass(result);
      } catch (err) {
        setScannedPass(null);
        setError(err.message || 'Invalid or unrecognized QR code.');
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(
    async (overrideDeviceId = '') => {
      setError('');
      setScannedPass(null);
      setAcceptedBanner(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Camera access is unavailable in this browser context. Use HTTPS or localhost, or upload a QR image below.'
        );
        return;
      }

      stopCamera();

      try {
        const deviceToUse = overrideDeviceId || selectedDeviceId;
        const constraints = {
          video: deviceToUse
            ? { deviceId: { exact: deviceToUse } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        setCameraActive(true);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        // Enumerate cameras once permission is granted
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
          setDevices(videoDevices);
          if (!deviceToUse && videoDevices.length > 0) {
            const activeTrack = stream.getVideoTracks()[0];
            const settingsId = activeTrack?.getSettings?.()?.deviceId;
            if (settingsId) setSelectedDeviceId(settingsId);
          }
        } catch (_) {
          // ignore enumeration errors
        }

        const scanFrame = (timestamp) => {
          if (!streamRef.current || !videoRef.current || !canvasRef.current) {
            return;
          }

          const video = videoRef.current;
          if (video.readyState === video.HAVE_ENOUGH_DATA && timestamp - lastScanCheckRef.current > 140) {
            lastScanCheckRef.current = timestamp;
            const width = video.videoWidth;
            const height = video.videoHeight;

            if (width > 0 && height > 0) {
              const canvas = canvasRef.current;
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              ctx.drawImage(video, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const detected = jsQR(imageData.data, width, height, {
                inversionAttempts: 'attemptBoth',
              });

              if (detected?.data) {
                handleDecodedPayload(detected.data);
                return;
              }
            }
          }

          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        stopCamera();
        if (err.name === 'NotAllowedError') {
          setError('Camera permission was denied. Allow camera access in Chrome and try again.');
        } else if (err.name === 'NotFoundError') {
          setError('No camera was found on this device. You can use "Scan QR Image" instead.');
        } else {
          setError(err.message || 'Unable to start camera scanner.');
        }
      }
    },
    [handleDecodedPayload, selectedDeviceId, stopCamera]
  );

  function handleImageUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setAcceptedBanner(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, img.width, img.height);
        const decoded = jsQR(imageData.data, img.width, img.height, {
          inversionAttempts: 'attemptBoth',
        });

        if (!decoded?.data) {
          setError('Could not detect a valid QR code inside the selected image.');
          return;
        }
        handleDecodedPayload(decoded.data);
      };
      img.onerror = () => {
        setError('Unable to read the selected image file.');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  async function handleAcceptStudent() {
    if (!scannedPass?.passToken) return;
    setError('');
    setProcessingAction(true);
    try {
      const res = await api.acceptScannedStudent(scannedPass.passToken);
      setAcceptedBanner(res.student);
      setScannedPass(null);
      onStudentAccepted?.(res.student);
    } catch (err) {
      setError(err.message || 'Unable to accept and save student.');
    } finally {
      setProcessingAction(false);
    }
  }

  async function handleRejectStudent() {
    if (!scannedPass?.passToken) return;
    setError('');
    setProcessingAction(true);
    try {
      await api.rejectScannedStudent(scannedPass.passToken);
      setScannedPass(null);
      setError('Submission declined and discarded.');
    } catch (err) {
      setError(err.message || 'Unable to decline submission.');
    } finally {
      setProcessingAction(false);
    }
  }

  const canAccept =
    scannedPass &&
    scannedPass.status === 'pending' &&
    !scannedPass.isExpired &&
    !scannedPass.alreadyRegistered;

  return (
    <section className="cyber-card no-print rounded-2xl p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 border-b border-[#10b981]/15 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#10b981]/35 bg-[#10b981]/15 text-[#a3e635] shadow-[0_0_18px_rgba(16,185,129,0.2)]">
            <ScanLine className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-[#f0fdf4]">
              Host QR Scanner — Accept &amp; Save Student
            </h3>
            <p className="text-xs text-[#94a3b8]">
              Turn on the camera, scan a student&apos;s generated QR pass, and tap Accept to save their record.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingCount > 0 && (
            <span className="rounded-full border border-[#a3e635]/35 bg-[#a3e635]/10 px-3 py-1 text-xs font-semibold text-[#a3e635]">
              {pendingCount} Pending QR {pendingCount === 1 ? 'Pass' : 'Passes'}
            </span>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {!cameraActive ? (
          <button
            type="button"
            onClick={() => startCamera()}
            className="emerald-glow-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold tracking-wide"
          >
            <Camera className="h-4 w-4" />
            Turn On Camera Scanner
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs font-bold text-red-200 transition hover:bg-red-500/25"
          >
            <CameraOff className="h-4 w-4" />
            Stop Camera
          </button>
        )}

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl border border-[#10b981]/30 bg-[#111820] px-4 py-2.5 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/60 hover:bg-[#10b981]/10"
        >
          <Upload className="h-4 w-4 text-[#10b981]" />
          Scan QR Image
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        {cameraActive && devices.length > 1 && (
          <select
            aria-label="Select camera"
            value={selectedDeviceId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedDeviceId(id);
              startCamera(id);
            }}
            className="cyber-select rounded-xl border border-[#10b981]/25 bg-[#111820] px-3 py-2 text-xs text-[#f0fdf4] outline-none"
          >
            {devices.map((d, idx) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Hidden offscreen canvas used for jsQR decoding */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Live Video Viewfinder */}
      <div className={cameraActive ? 'block' : 'hidden'}>
        <div className="relative mx-auto max-w-md overflow-hidden rounded-2xl border-2 border-[#10b981]/50 bg-black shadow-[0_0_32px_rgba(16,185,129,0.25)]">
          <video
            ref={videoRef}
            playsInline
            muted
            className="aspect-square w-full object-cover sm:aspect-video"
          />
          {/* Cyber-Emerald Viewfinder Overlay */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative h-48 w-48 rounded-2xl border border-[#10b981]/50 shadow-[0_0_0_9999px_rgba(13,17,23,0.45)]">
              <span className="absolute -left-0.5 -top-0.5 h-6 w-6 rounded-tl-xl border-l-4 border-t-4 border-[#a3e635]" />
              <span className="absolute -right-0.5 -top-0.5 h-6 w-6 rounded-tr-xl border-r-4 border-t-4 border-[#a3e635]" />
              <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-4 border-l-4 border-[#a3e635]" />
              <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-xl border-b-4 border-r-4 border-[#a3e635]" />
            </div>
          </div>
          <div className="bg-[#0d1117]/90 px-4 py-2 text-center text-xs font-medium text-[#a3e635]">
            Point camera at student&apos;s QR code...
          </div>
        </div>
      </div>

      {verifying && (
        <div className="flex items-center justify-center gap-2.5 rounded-xl border border-[#10b981]/25 bg-[#111820] py-6 text-sm text-[#a3e635]">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Verifying scanned student QR pass...</span>
        </div>
      )}

      {/* Scanned Student Confirmation Tap Card */}
      {scannedPass && (
        <div className="rounded-2xl border border-[#10b981]/45 bg-[#111820]/95 p-5 shadow-[0_0_30px_rgba(16,185,129,0.2)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#10b981]/20 pb-3">
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[#a3e635]" />
              <h4 className="text-base font-bold text-[#f0fdf4]">
                Scanned Student Details
              </h4>
            </div>
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                canAccept
                  ? 'border border-[#10b981]/40 bg-[#10b981]/15 text-[#a3e635]'
                  : 'border border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              {scannedPass.alreadyRegistered
                ? 'Roll Number Already Registered'
                : scannedPass.status === 'accepted'
                ? `Already Accepted${scannedPass.acceptedBy ? ` by ${scannedPass.acceptedBy}` : ''}`
                : scannedPass.isExpired
                ? 'Pass Expired'
                : scannedPass.status === 'pending'
                ? 'Verified — Ready to Accept'
                : `Status: ${scannedPass.status}`}
            </span>
          </div>

          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-[#10b981]/15 bg-[#161f29]/80 p-3">
              <dt className="text-xs text-[#94a3b8]">Full Name</dt>
              <dd className="mt-1 font-semibold text-[#f0fdf4]">
                {scannedPass.student.fullName}
              </dd>
            </div>
            <div className="rounded-xl border border-[#10b981]/15 bg-[#161f29]/80 p-3">
              <dt className="text-xs text-[#94a3b8]">Roll Number</dt>
              <dd className="font-mono-code mt-1 font-semibold text-[#a3e635]">
                {scannedPass.student.rollNumber}
              </dd>
            </div>
            <div className="rounded-xl border border-[#10b981]/15 bg-[#161f29]/80 p-3">
              <dt className="text-xs text-[#94a3b8]">Email</dt>
              <dd className="mt-1 break-all font-medium text-[#f0fdf4]">
                {scannedPass.student.email || '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-[#10b981]/15 bg-[#161f29]/80 p-3">
              <dt className="text-xs text-[#94a3b8]">Section</dt>
              <dd className="mt-1 font-semibold text-[#f0fdf4]">
                {scannedPass.student.section}
              </dd>
            </div>
            <div className="rounded-xl border border-[#10b981]/15 bg-[#161f29]/80 p-3">
              <dt className="text-xs text-[#94a3b8]">Branch</dt>
              <dd className="mt-1 font-semibold text-[#f0fdf4]">
                {scannedPass.student.branch}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap gap-3">
            {canAccept && (
              <button
                type="button"
                onClick={handleAcceptStudent}
                disabled={processingAction}
                className="emerald-glow-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-extrabold tracking-wide disabled:opacity-60 sm:flex-initial"
              >
                {processingAction ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    SAVING...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-5 w-5" />
                    ACCEPT &amp; SAVE STUDENT
                  </>
                )}
              </button>
            )}

            {scannedPass.status === 'pending' && (
              <button
                type="button"
                onClick={handleRejectStudent}
                disabled={processingAction}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Decline
              </button>
            )}

            <button
              type="button"
              onClick={() => startCamera()}
              disabled={processingAction}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#10b981]/30 bg-[#161f29] px-4 py-3 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/60"
            >
              <RefreshCw className="h-4 w-4 text-[#10b981]" />
              Scan Again
            </button>
          </div>
        </div>
      )}

      {/* Accepted Success Confirmation */}
      {acceptedBanner && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#10b981]/45 bg-[#10b981]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#a3e635]" />
            <div>
              <p className="text-sm font-bold text-[#f0fdf4]">
                Accepted &amp; Saved: {acceptedBanner.full_name} ({acceptedBanner.roll_number})
              </p>
              <p className="text-xs text-[#a3e635]">
                Assigned Serial #{acceptedBanner.serial_number} &bull; Saved to database and synced to 1.xlsx
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => startCamera()}
            className="emerald-glow-btn inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold"
          >
            <Camera className="h-4 w-4" />
            Scan Next Student
          </button>
        </div>
      )}
    </section>
  );
}
