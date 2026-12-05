import { useEffect, useState } from 'react';
import {
  User,
  Hash,
  Mail,
  Layers,
  GitBranch,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  RotateCcw,
  QrCode,
  Download,
  Clock,
  XCircle,
} from 'lucide-react';
import { SECTION_OPTIONS, BRANCH_OPTIONS } from '../constants/registrationOptions';
import { api } from '../services/api';

const INITIAL_FORM = {
  fullName: '',
  rollNumber: '',
  email: '',
  section: '',
  branch: '',
};

export default function RegistrationForm() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedPass, setSubmittedPass] = useState(null);
  const [passStatus, setPassStatus] = useState('pending');
  const [acceptedSerial, setAcceptedSerial] = useState(null);

  useEffect(() => {
    if (!submittedPass?.passToken || passStatus !== 'pending') {
      return undefined;
    }

    let cancelled = false;
    let inFlight = false;
    let timer = null;
    let delayMs = 3000;

    function scheduleNext(ms) {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(checkStatus, ms);
    }

    async function checkStatus() {
      if (cancelled || document.hidden || inFlight) {
        scheduleNext(delayMs);
        return;
      }
      inFlight = true;
      try {
        const res = await api.getPassStatus(submittedPass.passToken);
        if (cancelled || !res) return;
        delayMs = 3000;
        if (res.status === 'accepted') {
          setPassStatus('accepted');
          setAcceptedSerial(res.serialNumber || null);
          return;
        }
        if (res.status === 'rejected') {
          setPassStatus('rejected');
          return;
        }
        if (res.status === 'expired') {
          setPassStatus('expired');
          return;
        }
      } catch (_) {
        delayMs = Math.min(delayMs * 2, 12000);
      } finally {
        inFlight = false;
        if (!cancelled) {
          scheduleNext(delayMs);
        }
      }
    }

    const handleVisibilityChange = () => {
      if (!document.hidden && !inFlight) {
        delayMs = 3000;
        checkStatus();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    scheduleNext(3000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [submittedPass, passStatus]);

  function validateClient(values) {
    const errors = {};
    const name = values.fullName.trim();
    const roll = values.rollNumber.trim().toUpperCase();
    const email = values.email.trim().toLowerCase();

    if (!name) {
      errors.fullName = 'Full Name is required.';
    } else if (name.length < 2 || name.length > 120) {
      errors.fullName = 'Full Name must be between 2 and 120 characters.';
    } else if (!/\p{L}/u.test(name) || /[<>]/.test(name)) {
      errors.fullName = 'Please enter a valid Full Name.';
    }

    if (!roll) {
      errors.rollNumber = 'Roll Number is required.';
    } else if (!/^[A-Z0-9][A-Z0-9\-_/]{0,39}$/.test(roll)) {
      errors.rollNumber =
        'Roll Number must be 1-40 characters (letters, digits, -, _, /).';
    }

    if (!email) {
      errors.email = 'Email Address is required.';
    } else if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      errors.email = 'Please enter a valid Email Address.';
    }

    if (!SECTION_OPTIONS.includes(values.section)) {
      errors.section = 'Please select your section.';
    }

    if (!BRANCH_OPTIONS.includes(values.branch)) {
      errors.branch = 'Please select your branch.';
    }

    return errors;
  }

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (serverError) {
      setServerError('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError('');

    const errors = validateClient(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.submitRegistration({
        fullName: form.fullName.trim(),
        rollNumber: form.rollNumber.trim(),
        email: form.email.trim().toLowerCase(),
        section: form.section,
        branch: form.branch,
      });

      setSubmittedPass(response);
      setPassStatus(response.status || 'pending');
      setAcceptedSerial(null);
      setForm(INITIAL_FORM);
      setFieldErrors({});
    } catch (err) {
      if (err.errors) {
        setFieldErrors(err.errors);
      }
      setServerError(err.message || 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadQrPass() {
    if (!submittedPass?.qrDataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = submittedPass.qrDataUrl;
    anchor.download = `nxgen-qr-${submittedPass.registration.rollNumber}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function handleRegisterAnother() {
    setSubmittedPass(null);
    setPassStatus('pending');
    setAcceptedSerial(null);
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setServerError('');
  }

  if (submittedPass) {
    const reg = submittedPass.registration;

    if (passStatus === 'accepted') {
      return (
        <div className="cyber-card mx-auto w-full max-w-lg rounded-2xl p-6 sm:p-8 transition-all duration-300">
          <div className="flex flex-col items-center text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#10b981]/40 bg-[#10b981]/15 text-[#a3e635] shadow-[0_0_32px_rgba(16,185,129,0.35)]">
              <CheckCircle2 className="h-9 w-9" />
            </div>

            <h3 className="text-2xl font-bold tracking-tight text-[#f0fdf4]">
              Registration Successful!
            </h3>
            <p className="mt-2 text-sm text-[#94a3b8]">
              Your information has been successfully submitted.
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#10b981]/35 bg-[#10b981]/15 px-3 py-1 text-xs font-semibold text-[#a3e635]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Accepted &amp; Saved by Host
            </span>

            <div className="mt-6 w-full rounded-xl border border-[#10b981]/20 bg-[#111820]/90 p-4 text-left">
              <div className="mb-3 flex items-center justify-between border-b border-[#10b981]/15 pb-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#10b981]">
                  Confirmed Student Record
                </span>
                {acceptedSerial && (
                  <span className="font-mono-code rounded-md border border-[#10b981]/30 bg-[#10b981]/10 px-2 py-0.5 text-xs text-[#a3e635]">
                    #{acceptedSerial}
                  </span>
                )}
              </div>

              <dl className="grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[#94a3b8]">Full Name</dt>
                  <dd className="font-medium text-[#f0fdf4]">{reg.fullName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#94a3b8]">Roll Number</dt>
                  <dd className="font-mono-code font-medium text-[#a3e635]">
                    {reg.rollNumber}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[#94a3b8]">Email</dt>
                  <dd className="break-all font-medium text-[#f0fdf4]">{reg.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#94a3b8]">Section</dt>
                  <dd className="font-medium text-[#f0fdf4]">{reg.section}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#94a3b8]">Branch</dt>
                  <dd className="font-medium text-[#f0fdf4]">{reg.branch}</dd>
                </div>
              </dl>
            </div>

            <button
              type="button"
              onClick={handleRegisterAnother}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#10b981]/30 bg-[#111820] px-5 py-3 text-sm font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/60 hover:bg-[#10b981]/10"
            >
              <RotateCcw className="h-4 w-4 text-[#10b981]" />
              Register Another Student
            </button>
          </div>
        </div>
      );
    }

    if (passStatus === 'rejected' || passStatus === 'expired') {
      return (
        <div className="cyber-card mx-auto w-full max-w-lg rounded-2xl p-6 sm:p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/40 bg-red-500/15 text-red-400">
            <XCircle className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-bold text-[#f0fdf4]">
            {passStatus === 'expired'
              ? 'QR Pass Expired'
              : 'Submission Declined by Host'}
          </h3>
          <p className="mt-2 text-sm text-[#94a3b8]">
            Please review your details and submit again to generate a fresh QR pass.
          </p>
          <button
            type="button"
            onClick={handleRegisterAnother}
            className="emerald-glow-btn mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold"
          >
            <RotateCcw className="h-4 w-4" />
            Submit New Registration
          </button>
        </div>
      );
    }

    // Pending Host Scan QR Screen
    return (
      <div className="cyber-card mx-auto w-full max-w-lg rounded-2xl p-5 sm:p-8 transition-all duration-300">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#a3e635]/35 bg-[#a3e635]/10 px-3.5 py-1 text-[11px] font-semibold text-[#a3e635] sm:text-xs">
            <Clock className="h-3.5 w-3.5 animate-pulse" />
            <span>Awaiting Host QR Scan &amp; Acceptance</span>
          </div>

          <h3 className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#f0fdf4] sm:text-2xl">
            <QrCode className="h-5 w-5 text-[#10b981] sm:h-6 sm:w-6" />
            <span>Your Registration QR Pass</span>
          </h3>
          <p className="mt-1.5 max-w-sm text-xs text-[#94a3b8] sm:text-sm">
            Present this QR code to the host camera. Once scanned and accepted, your record will be saved automatically.
          </p>

          {/* High-contrast scannable QR image */}
          <div className="mt-4 rounded-2xl border-2 border-[#10b981]/50 bg-[#ffffff] p-3 shadow-[0_0_36px_rgba(16,185,129,0.28)] sm:mt-5 sm:p-4">
            <img
              src={submittedPass.qrDataUrl}
              alt={`Student Registration QR Pass for ${reg.rollNumber}`}
              className="h-48 w-48 max-w-full object-contain sm:h-64 sm:w-64"
            />
          </div>

          <div className="mt-5 w-full rounded-xl border border-[#10b981]/20 bg-[#111820]/90 p-4 text-left">
            <dl className="grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#94a3b8]">Full Name</dt>
                <dd className="font-medium text-[#f0fdf4]">{reg.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#94a3b8]">Roll Number</dt>
                <dd className="font-mono-code font-medium text-[#a3e635]">
                  {reg.rollNumber}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#94a3b8]">Email</dt>
                <dd className="break-all font-medium text-[#f0fdf4]">{reg.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#94a3b8]">Section</dt>
                <dd className="font-medium text-[#f0fdf4]">{reg.section}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#94a3b8]">Branch</dt>
                <dd className="font-medium text-[#f0fdf4]">{reg.branch}</dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={handleDownloadQrPass}
              className="emerald-glow-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold tracking-wide"
            >
              <Download className="h-4 w-4" />
              Download QR Pass
            </button>

            <button
              type="button"
              onClick={handleRegisterAnother}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#10b981]/30 bg-[#111820] px-4 py-3 text-xs font-semibold text-[#f0fdf4] transition hover:border-[#10b981]/60 hover:bg-[#10b981]/10"
            >
              <RotateCcw className="h-4 w-4 text-[#10b981]" />
              New / Edit Details
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="cyber-card mx-auto w-full max-w-lg rounded-2xl p-4 sm:p-8"
    >
      <div className="mb-5 flex items-center justify-between border-b border-[#10b981]/15 pb-3.5 sm:mb-6 sm:pb-4">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#10b981] sm:text-xs">
          <Sparkles className="h-3.5 w-3.5 text-[#a3e635]" />
          <span>Student Intake Form</span>
        </div>
        <span className="text-[11px] text-[#94a3b8] sm:text-xs">All fields required</span>
      </div>

      {serverError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="space-y-4 sm:space-y-5">
        {/* Field 1: Full Name */}
        <div>
          <label
            htmlFor="fullName"
            className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-[#f0fdf4]"
          >
            <User className="h-4 w-4 text-[#10b981]" />
            Full Name
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            required
            autoComplete="name"
            placeholder="Enter your full name"
            value={form.fullName}
            onChange={(e) => handleChange('fullName', e.target.value)}
            aria-invalid={Boolean(fieldErrors.fullName)}
            className={`min-h-[48px] w-full rounded-xl border bg-[#111820]/90 px-4 py-3 text-base text-[#f0fdf4] placeholder-[#94a3b8]/60 outline-none transition sm:text-sm ${
              fieldErrors.fullName
                ? 'border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                : 'border-[#10b981]/25 focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20'
            }`}
          />
          {fieldErrors.fullName && (
            <p className="mt-1.5 text-xs text-red-300">{fieldErrors.fullName}</p>
          )}
        </div>

        {/* Field 2: Roll Number */}
        <div>
          <label
            htmlFor="rollNumber"
            className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-[#f0fdf4]"
          >
            <Hash className="h-4 w-4 text-[#10b981]" />
            Roll Number
          </label>
          <input
            id="rollNumber"
            name="rollNumber"
            type="text"
            required
            autoCapitalize="characters"
            placeholder="Enter your roll number"
            value={form.rollNumber}
            onChange={(e) => handleChange('rollNumber', e.target.value)}
            aria-invalid={Boolean(fieldErrors.rollNumber)}
            className={`font-mono-code min-h-[48px] w-full rounded-xl border bg-[#111820]/90 px-4 py-3 text-base text-[#f0fdf4] placeholder-[#94a3b8]/60 placeholder:font-sans outline-none transition sm:text-sm ${
              fieldErrors.rollNumber
                ? 'border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                : 'border-[#10b981]/25 focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20'
            }`}
          />
          {fieldErrors.rollNumber && (
            <p className="mt-1.5 text-xs text-red-300">{fieldErrors.rollNumber}</p>
          )}
        </div>

        {/* Field 3: Email Address */}
        <div>
          <label
            htmlFor="email"
            className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-[#f0fdf4]"
          >
            <Mail className="h-4 w-4 text-[#10b981]" />
            Email Address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="Enter your email address"
            value={form.email}
            onChange={(e) => handleChange('email', e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            className={`min-h-[48px] w-full rounded-xl border bg-[#111820]/90 px-4 py-3 text-base text-[#f0fdf4] placeholder-[#94a3b8]/60 outline-none transition sm:text-sm ${
              fieldErrors.email
                ? 'border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                : 'border-[#10b981]/25 focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20'
            }`}
          />
          {fieldErrors.email && (
            <p className="mt-1.5 text-xs text-red-300">{fieldErrors.email}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          {/* Field 3: Select Section */}
          <div>
            <label
              htmlFor="section"
              className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-[#f0fdf4]"
            >
              <Layers className="h-4 w-4 text-[#10b981]" />
              Select Section
            </label>
            <select
              id="section"
              name="section"
              required
              value={form.section}
              onChange={(e) => handleChange('section', e.target.value)}
              aria-invalid={Boolean(fieldErrors.section)}
              className={`cyber-select min-h-[48px] w-full rounded-xl border bg-[#111820]/90 px-4 py-3 text-base outline-none transition sm:text-sm ${
                form.section ? 'text-[#f0fdf4]' : 'text-[#94a3b8]'
              } ${
                fieldErrors.section
                  ? 'border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                  : 'border-[#10b981]/25 focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20'
              }`}
            >
              <option value="" disabled>
                Choose section
              </option>
              {SECTION_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
            {fieldErrors.section && (
              <p className="mt-1.5 text-xs text-red-300">{fieldErrors.section}</p>
            )}
          </div>

          {/* Field 4: Select Branch */}
          <div>
            <label
              htmlFor="branch"
              className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-[#f0fdf4]"
            >
              <GitBranch className="h-4 w-4 text-[#10b981]" />
              Select Branch
            </label>
            <select
              id="branch"
              name="branch"
              required
              value={form.branch}
              onChange={(e) => handleChange('branch', e.target.value)}
              aria-invalid={Boolean(fieldErrors.branch)}
              className={`cyber-select min-h-[48px] w-full rounded-xl border bg-[#111820]/90 px-4 py-3 text-base outline-none transition sm:text-sm ${
                form.branch ? 'text-[#f0fdf4]' : 'text-[#94a3b8]'
              } ${
                fieldErrors.branch
                  ? 'border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                  : 'border-[#10b981]/25 focus:border-[#10b981] focus:ring-2 focus:ring-[#10b981]/20'
              }`}
            >
              <option value="" disabled>
                Choose branch
              </option>
              {BRANCH_OPTIONS.map((br) => (
                <option key={br} value={br}>
                  {br}
                </option>
              ))}
            </select>
            {fieldErrors.branch && (
              <p className="mt-1.5 text-xs text-red-300">{fieldErrors.branch}</p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="emerald-glow-btn mt-2 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-extrabold tracking-wide disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              GENERATING QR PASS...
            </>
          ) : (
            'SUBMIT REGISTRATION'
          )}
        </button>
      </div>
    </form>
  );
}
